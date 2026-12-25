"use strict";

const {
  cloud,
  db,
  _,
  crypto,
  ITEM_COLLECTION,
  RECORD_COLLECTION,
  BATCH_COLLECTION,
  MOVEMENT_COLLECTION,
  isWarehouseLocationManagementEnabled,
  getActiveWarehouseLocation,
  getShanghaiDatePrefix,
  ensureCollection,
  addStockMovement,
  addDaysToDate,
  success,
  failure,
  getCreatedByName,
  makeStockDocumentCode
} = require("../shared");
const { expandStockPackageSelections } = require("./stock-packages");

async function handleStockRecordAction({ action, event, openid, tenantId, member, data }) {
  if (action === "createInboundRecord") {
    const date = typeof data.date === "string" ? data.date.trim() : "";
    const title = typeof data.title === "string" ? data.title.trim() : "";
    const supplier =
      typeof data.supplier === "string" ? data.supplier.trim() : "";
    const warehouse =
      typeof data.warehouse === "string" ? data.warehouse.trim() : "";
    const recorder =
      typeof data.recorder === "string" ? data.recorder.trim() : "";
    const recorderId =
      typeof data.recorderId === "string" ? data.recorderId.trim() : "";
    const notes = typeof data.notes === "string" ? data.notes.trim() : "";
    const imageFileIds = Array.isArray(data.imageFileIds)
      ? data.imageFileIds.filter(
          (fileId) =>
            typeof fileId === "string" && fileId.startsWith("cloud://"),
        )
      : [];
    const items = Array.isArray(data.items) ? data.items : [];

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return failure(400, "入库日期无效");
    }
    if (!title) {
      return failure(400, "请选择入库标题");
    }
    if (!supplier) {
      return failure(400, "请选择供应商");
    }
    if (!warehouse) {
      return failure(400, "请选择存储仓库");
    }
    if (!recorder) {
      return failure(400, "请选择记录人");
    }
    if (items.length === 0) {
      return failure(400, "请至少添加一个入库商品");
    }

    const locationManagementEnabled =
      await isWarehouseLocationManagementEnabled(tenantId);
    await ensureCollection(RECORD_COLLECTION);
    await ensureCollection(BATCH_COLLECTION);
    await ensureCollection(MOVEMENT_COLLECTION);
    const approvalTaskId =
      typeof data.approvalTaskId === "string" ? data.approvalTaskId.trim() : "";
    if (approvalTaskId) {
      const existingResult = await db
        .collection(RECORD_COLLECTION)
        .where({ tenantId, approvalTaskId })
        .limit(1)
        .get();
      if (existingResult.data[0]) {
        return success(
          { record: existingResult.data[0] },
          "入库审批已完成",
        );
      }
    }

    const normalizedItems = [];
    for (const item of items) {
      const productId =
        typeof item.productId === "string" ? item.productId.trim() : "";
      const skuId = typeof item.skuId === "string" ? item.skuId.trim() : "";
      const skuName =
        typeof item.skuName === "string" ? item.skuName.trim() : "";
      const quantity = Number(item.quantity);
      const name = typeof item.name === "string" ? item.name.trim() : "";
      const code = typeof item.code === "string" ? item.code.trim() : "";
      const unit = typeof item.unit === "string" ? item.unit.trim() : "";
      const batchNo =
        typeof item.batchNo === "string" ? item.batchNo.trim() : "";
      const expiryDate =
        typeof item.expiryDate === "string" ? item.expiryDate.trim() : "";
      const productionDate =
        typeof item.productionDate === "string"
          ? item.productionDate.trim()
          : "";
      const shelfLifeDays =
        item.shelfLifeDays === undefined ? undefined : Number(item.shelfLifeDays);
      const locationId =
        typeof item.locationId === "string" ? item.locationId.trim() : "";
      if (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
        return failure(400, "商品到期日期无效");
      }
      if (productionDate && !/^\d{4}-\d{2}-\d{2}$/.test(productionDate)) {
        return failure(400, "商品生产日期无效");
      }
      if (
        shelfLifeDays !== undefined &&
        (!Number.isSafeInteger(shelfLifeDays) || shelfLifeDays <= 0)
      ) {
        return failure(400, "商品保质期天数无效");
      }
      if (!productId || !name || !Number.isSafeInteger(quantity) || quantity <= 0) {
        return failure(400, "入库商品或数量无效");
      }
      let locationFields = {};
      if (locationManagementEnabled) {
        const location = await getActiveWarehouseLocation(
          tenantId,
          warehouse,
          locationId,
        );
        if (!location) {
          return failure(400, `请选择${name}在所选仓库中的有效库位`);
        }
        locationFields = {
          locationId,
          locationName: location.name,
          warehouseId: location.warehouseId,
        };
      }
      normalizedItems.push({
        productId,
        ...(skuId ? { skuId } : {}),
        ...(skuName ? { skuName } : {}),
        name,
        code,
        unit,
        quantity,
        batchNo,
        expiryDate,
        ...locationFields,
        ...(productionDate ? { productionDate } : {}),
        ...(shelfLifeDays !== undefined ? { shelfLifeDays } : {}),
      });
    }

    const createdByName = await getCreatedByName(openid);
    const recordCreatorOpenid =
      typeof data.approvalSubmitterOpenid === "string"
        ? data.approvalSubmitterOpenid
        : openid;
    const recordCreatorName =
      recordCreatorOpenid === openid
        ? createdByName
        : await getCreatedByName(recordCreatorOpenid);
    const transaction = await db.startTransaction();
    try {
      for (const entry of normalizedItems) {
        const itemResult = await transaction
          .collection(ITEM_COLLECTION)
          .where({ _id: entry.productId, tenantId })
          .limit(1)
          .get();
        const existing = itemResult.data[0];
        if (!existing) {
          await transaction.rollback();
          return failure(404, `商品不存在：${entry.name}`);
        }
        if (existing.isDelisted === true) {
          await transaction.rollback();
          return failure(409, `商品已下架，不能入库：${entry.name}`);
        }
        if (existing.requiresExpiry === true && !entry.expiryDate) {
          await transaction.rollback();
          return failure(400, `请填写${entry.name}的到期日期`);
        }
        const hasProductionDate = Boolean(entry.productionDate);
        const hasShelfLifeDays = entry.shelfLifeDays !== undefined;
        if (hasProductionDate !== hasShelfLifeDays) {
          await transaction.rollback();
          return failure(400, `商品${entry.name}的生产日期和保质期需要同时填写`);
        }
        if (hasProductionDate && hasShelfLifeDays) {
          const calculatedExpiryDate = addDaysToDate(
            entry.productionDate,
            entry.shelfLifeDays,
          );
          if (!calculatedExpiryDate || calculatedExpiryDate !== entry.expiryDate) {
            await transaction.rollback();
            return failure(400, `商品${entry.name}的到期日期与生产日期和保质期不一致`);
          }
        }

        const updatePayload = {
          quantity: existing.quantity + entry.quantity,
          updatedAt: Date.now(),
        };
        if (Array.isArray(existing.skus) && existing.skus.length > 0) {
          let targetSkuIndex = -1;
          if (entry.skuId) {
            targetSkuIndex = existing.skus.findIndex(
              (sku) => sku.skuId === entry.skuId,
            );
            if (targetSkuIndex === -1) {
              await transaction.rollback();
              return failure(404, `商品规格不存在：${entry.name}`);
            }
          } else if (existing.skus.length === 1) {
            targetSkuIndex = 0;
          } else {
            await transaction.rollback();
            return failure(400, `请选择${entry.name}的规格`);
          }
          const targetSku = existing.skus[targetSkuIndex];
          entry.skuId = targetSku.skuId;
          entry.skuName = entry.skuName || targetSku.name;
          entry.code = entry.code || targetSku.code || existing.code || "";
          updatePayload.skus = existing.skus.map((sku, idx) =>
            idx === targetSkuIndex
              ? { ...sku, quantity: Number(sku.quantity || 0) + entry.quantity }
              : sku,
          );
        }

        await transaction.collection(ITEM_COLLECTION).doc(existing._id).update({
          data: updatePayload,
        });
      }

      const now = Date.now();
      for (let index = 0; index < normalizedItems.length; index += 1) {
        normalizedItems[index].batchNo =
          normalizedItems[index].batchNo ||
          `B${String(now).slice(-8)}${String(index + 1).padStart(2, "0")}`;
      }
      const record = {
        tenantId,
        date,
        title,
        supplier,
        warehouse,
        recorder,
        recorderId,
        items: normalizedItems,
        totalQuantity: normalizedItems.reduce(
          (total, entry) => total + entry.quantity,
          0,
        ),
        imageFileIds,
        notes,
        type: "inbound",
        status: "completed",
        ...(approvalTaskId
          ? { approvalTaskId, approvalStatus: "approved" }
          : {}),
        createdBy: recordCreatorOpenid,
        createdByName: recordCreatorName,
        createdAt: now,
        updatedAt: now,
      };
      const result = await transaction.collection(RECORD_COLLECTION).add({
        data: record,
      });
      const documentCode = makeStockDocumentCode("stock-record");
      await transaction.collection(RECORD_COLLECTION).doc(result._id).update({
        data: { documentCode, documentCodeVersion: 2 },
      });
      for (let index = 0; index < normalizedItems.length; index += 1) {
        const entry = normalizedItems[index];
        const batchNo =
          entry.batchNo ||
          `B${String(now).slice(-8)}${String(index + 1).padStart(2, "0")}`;
        entry.batchNo = batchNo;
        const batchResult = await transaction.collection(BATCH_COLLECTION).add({
          data: {
            tenantId,
            productId: entry.productId,
            skuId: entry.skuId || "",
            skuName: entry.skuName || "",
            productName: entry.name,
            productCode: entry.code,
            batchNo,
            warehouse,
            ...(entry.locationId
              ? {
                  warehouseId: entry.warehouseId,
                  locationId: entry.locationId,
                  locationName: entry.locationName,
                }
              : {}),
            inboundDate: date,
            productionDate: entry.productionDate || "",
            shelfLifeDays: entry.shelfLifeDays || 0,
            expiryDate: entry.expiryDate,
            initialQuantity: entry.quantity,
            remainingQuantity: entry.quantity,
            inboundRecordId: result._id,
            status: "active",
            createdBy: openid,
            createdByName,
            createdAt: now,
            updatedAt: now,
          },
        });
        await addStockMovement(transaction, {
          tenantId,
          productId: entry.productId,
          productName: entry.name,
          skuId: entry.skuId || "",
          skuName: entry.skuName || "默认规格",
          warehouse,
          ...(entry.locationId
            ? {
                warehouseId: entry.warehouseId,
                locationId: entry.locationId,
                locationName: entry.locationName,
              }
            : {}),
          batchId: batchResult._id,
          batchNo,
          movementType: "inbound",
          quantityDelta: entry.quantity,
          beforeQuantity: 0,
          afterQuantity: entry.quantity,
          sourceType: "stock-record",
          sourceId: result._id,
          sourceLineId: `inbound:${index}:${batchResult._id}`,
          date,
          title,
          recorder,
          createdBy: openid,
          createdByName,
          createdAt: now,
          notes,
          unit: entry.unit || "",
        });
      }
      await transaction.commit();
      return success(
        { record: { _id: result._id, ...record, documentCode } },
        "入库保存成功",
      );
    } catch (error) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("入库事务回滚失败", rollbackError);
      }
      throw error;
    }
  }

  if (action === "createOutboundRecord") {
    const date = typeof data.date === "string" ? data.date.trim() : "";
    const title = typeof data.title === "string" ? data.title.trim() : "";
    const supplier =
      typeof data.supplier === "string" ? data.supplier.trim() : "";
    const warehouse =
      typeof data.warehouse === "string" ? data.warehouse.trim() : "";
    const recorder =
      typeof data.recorder === "string" ? data.recorder.trim() : "";
    const recorderId =
      typeof data.recorderId === "string" ? data.recorderId.trim() : "";
    const notes = typeof data.notes === "string" ? data.notes.trim() : "";
    const trackingNumber =
      typeof data.trackingNumber === "string"
        ? data.trackingNumber.trim()
        : "";
    const imageFileIds = Array.isArray(data.imageFileIds)
      ? data.imageFileIds.filter(
          (fileId) =>
            typeof fileId === "string" && fileId.startsWith("cloud://"),
        )
      : [];
    const submittedItems = Array.isArray(data.items) ? data.items : [];
    let items = submittedItems;
    const packageSelections = Array.isArray(data.packages) ? data.packages : [];
    const normalizedPackages = [];
    if (data.packages !== undefined && !Array.isArray(data.packages)) {
      return failure(400, "套餐出库明细无效");
    }

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return failure(400, "出库日期无效");
    }
    if (!title) {
      return failure(400, "请选择出库类型");
    }
    if (!supplier) {
      return failure(400, "请选择供应商");
    }
    if (!warehouse) {
      return failure(400, "请选择出货仓库");
    }
    if (!recorder) {
      return failure(400, "请选择记录人");
    }
    if (trackingNumber.length > 128) {
      return failure(400, "快递单号不能超过 128 个字符");
    }
    if (packageSelections.length > 0) {
      const expansion = await expandStockPackageSelections(
        tenantId,
        packageSelections,
      );
      if (expansion.error) {
        return failure(expansion.code, expansion.error);
      }
      normalizedPackages.push(...expansion.packages);
      const submittedLocations = new Map(
        submittedItems
          .filter(
            (item) =>
              item &&
              typeof item.productId === "string" &&
              typeof item.locationId === "string",
          )
          .map((item) => [
            `${item.productId.trim()}::${typeof item.skuId === "string" ? item.skuId.trim() : ""}`,
            item.locationId.trim(),
          ]),
      );
      items = expansion.items.map((item) => {
        const key = `${item.productId}::${item.skuId || ""}`;
        const locationId = submittedLocations.get(key);
        return locationId ? { ...item, locationId } : item;
      });
    }
    if (items.length === 0) {
      return failure(400, "请至少添加一个出库商品或套餐");
    }

    const locationManagementEnabled =
      await isWarehouseLocationManagementEnabled(tenantId);
    await ensureCollection(RECORD_COLLECTION);
    await ensureCollection(BATCH_COLLECTION);
    await ensureCollection(MOVEMENT_COLLECTION);
    const approvalTaskId =
      typeof data.approvalTaskId === "string" ? data.approvalTaskId.trim() : "";
    if (approvalTaskId) {
      const existingResult = await db
        .collection(RECORD_COLLECTION)
        .where({ tenantId, approvalTaskId })
        .limit(1)
        .get();
      if (existingResult.data[0]) {
        return success(
          { record: existingResult.data[0] },
          "出库审批已完成",
        );
      }
    }

    const normalizedItems = [];
    for (const item of items) {
      const productId =
        typeof item.productId === "string" ? item.productId.trim() : "";
      const skuId = typeof item.skuId === "string" ? item.skuId.trim() : "";
      const skuName =
        typeof item.skuName === "string" ? item.skuName.trim() : "";
      const quantity = Number(item.quantity);
      const name = typeof item.name === "string" ? item.name.trim() : "";
      const code = typeof item.code === "string" ? item.code.trim() : "";
      const unit = typeof item.unit === "string" ? item.unit.trim() : "";
      const locationId =
        typeof item.locationId === "string" ? item.locationId.trim() : "";
      if (
        item.outboundStrategy !== undefined &&
        !["fifo", "expiry", "manual"].includes(item.outboundStrategy)
      ) {
        return failure(400, `商品${name || "出库商品"}的批次分配方式无效`);
      }
      const outboundStrategy = item.outboundStrategy || "fifo";
      if (!productId || !name || !Number.isSafeInteger(quantity) || quantity <= 0) {
        return failure(400, "出库商品或数量无效");
      }
      let locationFields = {};
      if (locationManagementEnabled && !locationId) {
        return failure(400, `请选择${name}的出库库位`);
      }
      if (locationManagementEnabled) {
        const location = await getActiveWarehouseLocation(
          tenantId,
          warehouse,
          locationId,
        );
        if (!location) {
          return failure(400, `请选择${name}在所选仓库中的有效出库库位`);
        }
        locationFields = {
          locationId,
          locationName: location.name,
          warehouseId: location.warehouseId,
        };
      }
      const normalizedItem = {
        productId,
        ...(skuId ? { skuId } : {}),
        ...(skuName ? { skuName } : {}),
        name,
        code,
        unit,
        quantity,
        outboundStrategy,
        ...locationFields,
      };
      if (outboundStrategy === "manual") {
        if (!Array.isArray(item.batchAllocations) || item.batchAllocations.length === 0) {
          return failure(400, `请为${name}选择出库批次`);
        }
        const selectedBatchIds = new Set();
        const batchAllocations = [];
        for (const allocation of item.batchAllocations) {
          const batchId =
            allocation && typeof allocation.batchId === "string"
              ? allocation.batchId.trim()
              : "";
          const allocationQuantity = Number(allocation && allocation.quantity);
          if (
            !batchId ||
            selectedBatchIds.has(batchId) ||
            !Number.isSafeInteger(allocationQuantity) ||
            allocationQuantity <= 0
          ) {
            return failure(400, `商品${name}的批次数量无效`);
          }
          selectedBatchIds.add(batchId);
          batchAllocations.push({ batchId, quantity: allocationQuantity });
        }
        if (
          batchAllocations.reduce(
            (total, allocation) => total + allocation.quantity,
            0,
          ) !== quantity
        ) {
          return failure(400, `商品${name}的批次数量合计与出库数量不一致`);
        }
        normalizedItem.batchAllocations = batchAllocations;
      }
      normalizedItems.push(normalizedItem);
    }

    const createdByName = await getCreatedByName(openid);
    const recordCreatorOpenid =
      typeof data.approvalSubmitterOpenid === "string"
        ? data.approvalSubmitterOpenid
        : openid;
    const recordCreatorName =
      recordCreatorOpenid === openid
        ? createdByName
        : await getCreatedByName(recordCreatorOpenid);
    const transaction = await db.startTransaction();
    try {
      const movementRows = [];
      for (const [entryIndex, entry] of normalizedItems.entries()) {
        const itemResult = await transaction
          .collection(ITEM_COLLECTION)
          .where({ _id: entry.productId, tenantId })
          .limit(1)
          .get();
        const existing = itemResult.data[0];
        if (!existing) {
          await transaction.rollback();
          return failure(404, `商品不存在：${entry.name}`);
        }
        if (existing.isDelisted === true) {
          await transaction.rollback();
          return failure(409, `商品已下架，不能出库：${entry.name}`);
        }
        const quantity = existing.quantity - entry.quantity;
        if (quantity < 0) {
          await transaction.rollback();
          return failure(409, `库存不足：${entry.name}`);
        }

        let updatedSkus;
        if (Array.isArray(existing.skus) && existing.skus.length > 0) {
          let targetSkuIndex = -1;
          if (entry.skuId) {
            targetSkuIndex = existing.skus.findIndex(
              (sku) => sku.skuId === entry.skuId,
            );
            if (targetSkuIndex === -1) {
              await transaction.rollback();
              return failure(404, `商品规格不存在：${entry.name}`);
            }
          } else if (existing.skus.length === 1) {
            targetSkuIndex = 0;
          } else {
            await transaction.rollback();
            return failure(400, `请选择${entry.name}的规格`);
          }
          const targetSku = existing.skus[targetSkuIndex];
          entry.skuId = targetSku.skuId;
          entry.skuName = entry.skuName || targetSku.name;
          entry.code = entry.code || targetSku.code || existing.code || "";
          const skuRemaining = Number(targetSku.quantity || 0) - entry.quantity;
          if (skuRemaining < 0) {
            await transaction.rollback();
            return failure(
              409,
              `库存不足：${entry.name}${targetSku.name ? ` (${targetSku.name})` : ""}`,
            );
          }
          updatedSkus = existing.skus.map((sku, idx) =>
            idx === targetSkuIndex ? { ...sku, quantity: skuRemaining } : sku,
          );
        }

        const batchWhere = {
          tenantId,
          productId: entry.productId,
          warehouse,
          remainingQuantity: _.gt(0),
          ...(entry.locationId ? { locationId: entry.locationId } : {}),
        };
        if (entry.skuId) {
          batchWhere.skuId = entry.skuId;
        }
        const batchResult = await transaction
          .collection(BATCH_COLLECTION)
          .where(batchWhere)
          .limit(100)
          .get();
        const getInboundDate = (batch) => {
          if (typeof batch.inboundDate === "string" && batch.inboundDate) {
            return batch.inboundDate;
          }
          const createdAt = Number(batch.createdAt || 0);
          if (!Number.isFinite(createdAt) || createdAt <= 0) return "";
          const createdDate = new Date(createdAt);
          return Number.isNaN(createdDate.getTime())
            ? ""
            : createdDate.toISOString().slice(0, 10);
        };
        const batches = (batchResult.data || [])
          .filter((batch) => !batch.status || batch.status === "active")
          .sort((a, b) => {
            if (entry.outboundStrategy === "expiry") {
              const expiryA = a.expiryDate || "9999-12-31";
              const expiryB = b.expiryDate || "9999-12-31";
              if (expiryA !== expiryB) return expiryA.localeCompare(expiryB);
            }
            const inboundA = getInboundDate(a);
            const inboundB = getInboundDate(b);
            if (inboundA !== inboundB) return inboundA.localeCompare(inboundB);
            return Number(a.createdAt || 0) - Number(b.createdAt || 0);
          });
        if (
          locationManagementEnabled &&
          batches.some((batch) => !batch.locationId || !batch.locationName)
        ) {
          await transaction.rollback();
          return failure(409, `商品${entry.name}有批次尚未分配库位，请先完成库存迁移`);
        }

        if (
          entry.outboundStrategy === "expiry" &&
          !batches.some((batch) => Boolean(batch.expiryDate))
        ) {
          await transaction.rollback();
          return failure(400, `商品${entry.name}没有有效期批次，无法按到期时间出库`);
        }

        let required = entry.quantity;
        const allocations = [];
        if (entry.outboundStrategy === "manual") {
          for (const selectedBatch of entry.batchAllocations) {
            const batch = batches.find(
              (candidate) => candidate._id === selectedBatch.batchId,
            );
            if (!batch) {
              await transaction.rollback();
              return failure(409, `商品${entry.name}选择的批次已不可用，请重新选择`);
            }
            const available = Number(batch.remainingQuantity || 0);
            if (selectedBatch.quantity > available) {
              await transaction.rollback();
              return failure(409, `商品${entry.name}的批次库存不足，请重新选择`);
            }
            const remainingQuantity = available - selectedBatch.quantity;
            await transaction.collection(BATCH_COLLECTION).doc(batch._id).update({
              data: {
                remainingQuantity,
                status: remainingQuantity === 0 ? "depleted" : "active",
                updatedAt: Date.now(),
              },
            });
            movementRows.push({
              tenantId,
              productId: entry.productId,
              productName: entry.name,
              skuId: entry.skuId || "",
              skuName: entry.skuName || "默认规格",
              warehouse,
              locationId: batch.locationId || "",
              locationName: batch.locationName || "",
              warehouseId: batch.warehouseId || "",
              batchId: batch._id,
              batchNo: batch.batchNo || "",
              movementType: "outbound",
              quantityDelta: -selectedBatch.quantity,
              beforeQuantity: available,
              afterQuantity: remainingQuantity,
              sourceType: "stock-record",
              sourceLineId: `outbound:${entryIndex}:${allocations.length}:${batch._id}`,
              createdBy: openid,
              createdByName,
              unit: entry.unit || "",
            });
            allocations.push({
              batchId: batch._id,
              batchNo: batch.batchNo || "",
              locationId: batch.locationId || "",
              locationName: batch.locationName || "",
              quantity: selectedBatch.quantity,
            });
          }
          required = 0;
        } else {
          for (const batch of batches) {
            if (required <= 0) break;
            const available = Number(batch.remainingQuantity || 0);
            const allocated = Math.min(required, available);
            if (allocated <= 0) continue;
            const remainingQuantity = available - allocated;
            await transaction.collection(BATCH_COLLECTION).doc(batch._id).update({
              data: {
                remainingQuantity,
                status: remainingQuantity === 0 ? "depleted" : "active",
                updatedAt: Date.now(),
              },
            });
            movementRows.push({
              tenantId,
              productId: entry.productId,
              productName: entry.name,
              skuId: entry.skuId || "",
              skuName: entry.skuName || "默认规格",
              warehouse,
              locationId: batch.locationId || "",
              locationName: batch.locationName || "",
              warehouseId: batch.warehouseId || "",
              batchId: batch._id,
              batchNo: batch.batchNo || "",
              movementType: "outbound",
              quantityDelta: -allocated,
              beforeQuantity: available,
              afterQuantity: remainingQuantity,
              sourceType: "stock-record",
              sourceLineId: `outbound:${entryIndex}:${allocations.length}:${batch._id}`,
              createdBy: openid,
              createdByName,
              unit: entry.unit || "",
            });
            allocations.push({
              batchId: batch._id,
              batchNo: batch.batchNo || "",
              locationId: batch.locationId || "",
              locationName: batch.locationName || "",
              quantity: allocated,
            });
            required -= allocated;
          }
        }
        if (required > 0) {
          await transaction.rollback();
          return failure(409, `可扣减批次库存不足：${entry.name}`);
        }
        entry.batchAllocations = allocations;

        await transaction.collection(ITEM_COLLECTION).doc(existing._id).update({
          data: {
            quantity,
            ...(updatedSkus ? { skus: updatedSkus } : {}),
            updatedAt: Date.now(),
          },
        });
      }

      const now = Date.now();
      const record = {
        tenantId,
        date,
        title,
        supplier,
        warehouse,
        recorder,
        recorderId,
        ...(trackingNumber ? { trackingNumber } : {}),
        items: normalizedItems,
        ...(normalizedPackages.length > 0
          ? { packages: normalizedPackages }
          : {}),
        totalQuantity: normalizedItems.reduce(
          (total, entry) => total + entry.quantity,
          0,
        ),
        imageFileIds,
        notes,
        type: "outbound",
        status: "completed",
        ...(approvalTaskId
          ? { approvalTaskId, approvalStatus: "approved" }
          : {}),
        createdBy: recordCreatorOpenid,
        createdByName: recordCreatorName,
        createdAt: now,
        updatedAt: now,
      };
      const result = await transaction.collection(RECORD_COLLECTION).add({
        data: record,
      });
      const documentCode = makeStockDocumentCode("stock-record");
      await transaction.collection(RECORD_COLLECTION).doc(result._id).update({
        data: { documentCode, documentCodeVersion: 2 },
      });
      for (const movement of movementRows) {
        await addStockMovement(transaction, {
          ...movement,
          sourceId: result._id,
          date,
          title,
          recorder,
          createdAt: now,
          notes,
        });
      }
      await transaction.commit();
      return success(
        { record: { _id: result._id, ...record, documentCode } },
        "出库保存成功",
      );
    } catch (error) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("出库事务回滚失败", rollbackError);
      }
      throw error;
    }
  }

  if (action === "adjustInventoryItem") {
    const id = typeof data.id === "string" ? data.id : "";
    const delta = Number(data.delta);
    if (!id || !Number.isSafeInteger(delta) || Math.abs(delta) !== 1) {
      return failure(400, "商品 ID 及库存调整值无效");
    }

    await ensureCollection(MOVEMENT_COLLECTION);
    const createdByName = await getCreatedByName(openid);
    const transaction = await db.startTransaction();
    try {
      const itemResult = await transaction
        .collection(ITEM_COLLECTION)
        .where({ _id: id, tenantId })
        .limit(1)
        .get();
      const existing = itemResult.data[0];
      if (!existing) {
        await transaction.rollback();
        return failure(404, "商品不存在");
      }
      if (existing.isDelisted === true) {
        await transaction.rollback();
        return failure(409, "商品已下架，不能调整库存");
      }

      const quantity = existing.quantity + delta;
      if (quantity < 0) {
        await transaction.rollback();
        return failure(409, "库存不能小于零");
      }

      const updatedAt = Date.now();
      await transaction.collection(ITEM_COLLECTION).doc(id).update({
        data: { quantity, updatedAt },
      });
      await addStockMovement(transaction, {
        tenantId,
        productId: id,
        productName: existing.name || "",
        skuId: "",
        skuName: "商品总库存",
        warehouse: "",
        movementType: "manual-adjustment",
        quantityDelta: delta,
        beforeQuantity: existing.quantity,
        afterQuantity: quantity,
        sourceType: "manual-adjustment",
        sourceId: crypto.randomBytes(12).toString("hex"),
        sourceLineId: "product-total",
        title: "手动库存调整",
        date: getShanghaiDatePrefix(updatedAt),
        recorder: createdByName,
        createdBy: openid,
        createdByName,
        createdAt: updatedAt,
        unit: existing.unit || "",
      });
      await transaction.commit();
      return success(
        { item: { ...existing, quantity, updatedAt } },
        "库存更新成功",
      );
    } catch (error) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("库存调整事务回滚失败", rollbackError);
      }
      throw error;
    }
  }

  return null;
}

module.exports = handleStockRecordAction;
