"use strict";

const {
  db,
  _,
  ITEM_COLLECTION,
  RECORD_COLLECTION,
  BATCH_COLLECTION,
  MOVEMENT_COLLECTION,
  WAREHOUSE_COLLECTION,
  ensureCollection,
  addStockMovement,
  success,
  failure,
  getCreatedByName,
  makeStockDocumentCode,
  toStockRecord,
  isWarehouseLocationManagementEnabled,
  getActiveWarehouseLocation,
} = require("../shared");

async function handleTransferAction({ action, tenantId, openid, data }) {
  if (action === "listTransferRecords") {
    const requestedPage = Number(data.page);
    const page =
      Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;
    const pageSize = 20;
    const warehouse =
      typeof data.warehouse === "string" ? data.warehouse.trim() : "";
    const filter = warehouse
      ? _.and([
          { tenantId, type: "transfer" },
          _.or([
            { sourceWarehouse: warehouse },
            { destinationWarehouse: warehouse },
          ]),
        ])
      : { tenantId, type: "transfer" };

    await ensureCollection(RECORD_COLLECTION);
    const [countResult, result] = await Promise.all([
      db.collection(RECORD_COLLECTION).where(filter).count(),
      db
        .collection(RECORD_COLLECTION)
        .where(filter)
        .orderBy("createdAt", "desc")
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .get(),
    ]);
    return success({
      records: result.data.map(toStockRecord),
      total: Number(countResult.total || 0),
      page,
      pageSize,
    });
  }

  if (action !== "createTransferRecord") return null;

  const date = typeof data.date === "string" ? data.date.trim() : "";
  const sourceWarehouse =
    typeof data.sourceWarehouse === "string" ? data.sourceWarehouse.trim() : "";
  const destinationWarehouse =
    typeof data.destinationWarehouse === "string"
      ? data.destinationWarehouse.trim()
      : "";
  const notes = typeof data.notes === "string" ? data.notes.trim() : "";
  const imageFileIds = Array.isArray(data.imageFileIds)
    ? data.imageFileIds.filter(
        (fileId) =>
          typeof fileId === "string" && fileId.startsWith("cloud://"),
      )
    : [];
  const items = Array.isArray(data.items) ? data.items : [];

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return failure(400, "调拨日期无效");
  }
  if (!sourceWarehouse || !destinationWarehouse) {
    return failure(400, "请选择调出仓库和调入仓库");
  }
  if (sourceWarehouse === destinationWarehouse) {
    return failure(400, "调出仓库和调入仓库不能相同");
  }
  if (notes.length > 500 || imageFileIds.length > 9) {
    return failure(400, "备注或图片凭证超出限制");
  }
  const locationManagementEnabled =
    await isWarehouseLocationManagementEnabled(tenantId);
  if (items.length === 0 || items.length > 100) {
    return failure(400, "请至少选择一个调拨商品");
  }

  const normalizedItems = [];
  const itemKeys = new Set();
  for (const item of items) {
    const productId =
      item && typeof item.productId === "string" ? item.productId.trim() : "";
    const skuId = item && typeof item.skuId === "string" ? item.skuId.trim() : "";
    const name = item && typeof item.name === "string" ? item.name.trim() : "";
    const quantity = Number(item && item.quantity);
    const strategy =
      item && item.outboundStrategy !== undefined
        ? item.outboundStrategy
        : "fifo";
    if (!["fifo", "expiry", "manual"].includes(strategy)) {
      return failure(400, `商品${name || "调拨商品"}的批次分配方式无效`);
    }
    if (
      !productId ||
      !name ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    ) {
      return failure(400, "调拨商品或数量无效");
    }
    const itemKey = `${productId}::${skuId}`;
    if (itemKeys.has(itemKey)) {
      return failure(400, `商品${name}存在重复规格`);
    }
    itemKeys.add(itemKey);

    let locationFields = {};
    if (locationManagementEnabled) {
      const sourceLocationId =
        item && typeof item.sourceLocationId === "string"
          ? item.sourceLocationId.trim()
          : "";
      const destinationLocationId =
        item && typeof item.destinationLocationId === "string"
          ? item.destinationLocationId.trim()
          : "";
      const [sourceLocation, destinationLocation] = await Promise.all([
        sourceLocationId
          ? getActiveWarehouseLocation(tenantId, sourceWarehouse, sourceLocationId)
          : Promise.resolve(null),
        getActiveWarehouseLocation(
          tenantId,
          destinationWarehouse,
          destinationLocationId,
        ),
      ]);
      if (!sourceLocation || !destinationLocation) {
        return failure(400, `请选择${name || "调拨商品"}的有效调出和调入库位`);
      }
      locationFields = {
        destinationWarehouseId: destinationLocation.warehouseId,
        destinationLocationId,
        destinationLocationName: destinationLocation.name,
        ...(sourceLocation
          ? {
              sourceWarehouseId: sourceLocation.warehouseId,
              sourceLocationId,
              sourceLocationName: sourceLocation.name,
            }
          : {}),
      };
    }

    const entry = {
      productId,
      ...(skuId ? { skuId } : {}),
      ...(typeof item.skuName === "string" ? { skuName: item.skuName.trim() } : {}),
      name,
      code: typeof item.code === "string" ? item.code.trim() : "",
      unit: typeof item.unit === "string" ? item.unit.trim() : "",
      quantity,
      outboundStrategy: strategy,
      ...locationFields,
    };

    if (strategy === "manual") {
      if (!Array.isArray(item.batchAllocations) || !item.batchAllocations.length) {
        return failure(400, `请为${name}选择调拨批次`);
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
        return failure(400, `商品${name}的批次数量合计与调拨数量不一致`);
      }
      entry.batchAllocations = batchAllocations;
    }
    normalizedItems.push(entry);
  }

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
        "调拨审批已完成",
      );
    }
  }
  const [sourceResult, destinationResult] = await Promise.all([
    db
      .collection(WAREHOUSE_COLLECTION)
      .where({ tenantId, name: sourceWarehouse })
      .limit(1)
      .get(),
    db
      .collection(WAREHOUSE_COLLECTION)
      .where({ tenantId, name: destinationWarehouse })
      .limit(1)
      .get(),
  ]);
  if (!sourceResult.data.length || !destinationResult.data.length) {
    return failure(404, "调拨仓库不存在或不属于当前租户");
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
    const now = Date.now();
    const record = {
      tenantId,
      date,
      title: "仓库调拨",
      supplier: "",
      warehouse: sourceWarehouse,
      sourceWarehouse,
      destinationWarehouse,
      recorder: recordCreatorName,
      recorderId: recordCreatorOpenid,
      items: normalizedItems,
      totalQuantity: normalizedItems.reduce(
        (total, entry) => total + entry.quantity,
        0,
      ),
      imageFileIds,
      notes,
      type: "transfer",
      status: "completed",
      ...(approvalTaskId
        ? { approvalTaskId, approvalStatus: "approved" }
        : {}),
      createdBy: recordCreatorOpenid,
      createdByName: recordCreatorName,
      createdAt: now,
      updatedAt: now,
    };
    const recordResult = await transaction
      .collection(RECORD_COLLECTION)
      .add({ data: record });
    const recordId = recordResult._id;
    const documentCode = makeStockDocumentCode("stock-record");
    const movementRows = [];

    for (const [entryIndex, entry] of normalizedItems.entries()) {
      const itemResult = await transaction
        .collection(ITEM_COLLECTION)
        .where({ _id: entry.productId, tenantId })
        .limit(1)
        .get();
      const product = itemResult.data[0];
      if (!product) {
        await transaction.rollback();
        return failure(404, `商品不存在：${entry.name}`);
      }
      if (product.isDelisted === true) {
        await transaction.rollback();
        return failure(409, `商品已下架，不能调拨：${entry.name}`);
      }

      if (Array.isArray(product.skus) && product.skus.length) {
        const skuIndex = entry.skuId
          ? product.skus.findIndex((sku) => sku.skuId === entry.skuId)
          : product.skus.length === 1
            ? 0
            : -1;
        if (skuIndex < 0) {
          await transaction.rollback();
          return failure(400, `请选择${entry.name}的有效规格`);
        }
        const sku = product.skus[skuIndex];
        entry.skuId = sku.skuId;
        entry.skuName = entry.skuName || sku.name || "默认规格";
        entry.code = entry.code || sku.code || product.code || "";
      } else if (entry.skuId) {
        await transaction.rollback();
        return failure(404, `商品规格不存在：${entry.name}`);
      }

      const batchWhere = {
        tenantId,
        productId: entry.productId,
        warehouse: sourceWarehouse,
        status: "active",
        remainingQuantity: _.gt(0),
        ...(entry.sourceLocationId
          ? { locationId: entry.sourceLocationId }
          : {}),
      };
      if (entry.skuId) batchWhere.skuId = entry.skuId;
      const batchResult = await transaction
        .collection(BATCH_COLLECTION)
        .where(batchWhere)
        .limit(100)
        .get();
      const batches = (batchResult.data || []).sort((first, second) => {
        if (entry.outboundStrategy === "expiry") {
          const expiryA = first.expiryDate || "9999-12-31";
          const expiryB = second.expiryDate || "9999-12-31";
          if (expiryA !== expiryB) return expiryA.localeCompare(expiryB);
        }
        const inboundA = first.inboundDate || "";
        const inboundB = second.inboundDate || "";
        if (inboundA !== inboundB) return inboundA.localeCompare(inboundB);
        return Number(first.createdAt || 0) - Number(second.createdAt || 0);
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
        return failure(400, `商品${entry.name}没有有效期批次`);
      }

      const allocations = [];
      if (entry.outboundStrategy === "manual") {
        for (const selected of entry.batchAllocations) {
          const batch = batches.find((candidate) => candidate._id === selected.batchId);
          if (!batch) {
            await transaction.rollback();
            return failure(409, `商品${entry.name}选择的批次已不可用，请重新选择`);
          }
          const available = Number(batch.remainingQuantity || 0);
          if (selected.quantity > available) {
            await transaction.rollback();
            return failure(409, `商品${entry.name}的批次库存不足，请重新选择`);
          }
          allocations.push({ batch, quantity: selected.quantity });
        }
      } else {
        let required = entry.quantity;
        for (const batch of batches) {
          if (required <= 0) break;
          const allocated = Math.min(
            required,
            Number(batch.remainingQuantity || 0),
          );
          if (allocated <= 0) continue;
          allocations.push({ batch, quantity: allocated });
          required -= allocated;
        }
        if (required > 0) {
          await transaction.rollback();
          return failure(409, `调出仓库库存不足：${entry.name}`);
        }
      }

      const recordAllocations = [];
      for (const [allocationIndex, allocation] of allocations.entries()) {
        const sourceBatch = allocation.batch;
        const sourceBefore = Number(sourceBatch.remainingQuantity || 0);
        const sourceAfter = sourceBefore - allocation.quantity;
        await transaction
          .collection(BATCH_COLLECTION)
          .doc(sourceBatch._id)
          .update({
            data: {
              remainingQuantity: sourceAfter,
              status: sourceAfter === 0 ? "depleted" : "active",
              lastTransferRecordId: recordId,
              updatedAt: now,
            },
          });
        const destinationBatchResult = await transaction
          .collection(BATCH_COLLECTION)
          .add({
            data: {
              tenantId,
              productId: entry.productId,
              skuId: entry.skuId || "",
              skuName: entry.skuName || "",
              productName: entry.name,
              productCode: entry.code,
              batchNo: sourceBatch.batchNo || "",
              warehouse: destinationWarehouse,
              ...(entry.destinationLocationId
                ? {
                    warehouseId: entry.destinationWarehouseId,
                    locationId: entry.destinationLocationId,
                    locationName: entry.destinationLocationName,
                  }
                : {}),
              inboundDate: sourceBatch.inboundDate || date,
              productionDate: sourceBatch.productionDate || "",
              shelfLifeDays: Number(sourceBatch.shelfLifeDays || 0),
              expiryDate: sourceBatch.expiryDate || "",
              initialQuantity: allocation.quantity,
              remainingQuantity: allocation.quantity,
              inboundRecordId: sourceBatch.inboundRecordId || "",
              transferRecordId: recordId,
              transferSourceBatchId: sourceBatch._id,
              status: "active",
              createdBy: openid,
              createdByName,
              createdAt: now,
              updatedAt: now,
            },
          });
        const destinationBatchId = destinationBatchResult._id;
        const batchNo = sourceBatch.batchNo || "";
        recordAllocations.push({
          batchId: sourceBatch._id,
          destinationBatchId,
          batchNo,
          ...(sourceBatch.locationId
            ? {
                sourceLocationId: sourceBatch.locationId,
                sourceLocationName: sourceBatch.locationName || "",
                destinationLocationId: entry.destinationLocationId,
                destinationLocationName: entry.destinationLocationName,
              }
            : {}),
          quantity: allocation.quantity,
        });
        movementRows.push(
          {
            tenantId,
            productId: entry.productId,
            productName: entry.name,
            skuId: entry.skuId || "",
            skuName: entry.skuName || "默认规格",
            warehouse: sourceWarehouse,
            locationId: sourceBatch.locationId || "",
            locationName: sourceBatch.locationName || "",
            batchId: sourceBatch._id,
            batchNo,
            movementType: "transfer-out",
            quantityDelta: -allocation.quantity,
            beforeQuantity: sourceBefore,
            afterQuantity: sourceAfter,
            sourceType: "stock-record",
            sourceLineId: `transfer-out:${entryIndex}:${allocationIndex}:${sourceBatch._id}`,
            createdBy: openid,
            createdByName,
            unit: entry.unit || "",
          },
          {
            tenantId,
            productId: entry.productId,
            productName: entry.name,
            skuId: entry.skuId || "",
            skuName: entry.skuName || "默认规格",
            warehouse: destinationWarehouse,
            locationId: entry.destinationLocationId || "",
            locationName: entry.destinationLocationName || "",
            batchId: destinationBatchId,
            batchNo,
            movementType: "transfer-in",
            quantityDelta: allocation.quantity,
            beforeQuantity: 0,
            afterQuantity: allocation.quantity,
            sourceType: "stock-record",
            sourceLineId: `transfer-in:${entryIndex}:${allocationIndex}:${destinationBatchId}`,
            createdBy: openid,
            createdByName,
            unit: entry.unit || "",
          },
        );
      }
      entry.batchAllocations = recordAllocations;
    }

    await transaction.collection(RECORD_COLLECTION).doc(recordId).update({
      data: {
        items: normalizedItems,
        documentCode,
        documentCodeVersion: 2,
        updatedAt: now,
      },
    });
    for (const movement of movementRows) {
      await addStockMovement(transaction, {
        ...movement,
        sourceId: recordId,
        date,
        title: record.title,
        recorder: createdByName,
        createdAt: now,
        notes,
      });
    }
    await transaction.commit();
    return success(
      {
        record: {
          recordId,
          ...record,
          documentCode,
          items: normalizedItems,
        },
      },
      "调拨保存成功",
    );
  } catch (error) {
    try {
      await transaction.rollback();
    } catch (rollbackError) {
      console.error("调拨事务回滚失败", rollbackError);
    }
    throw error;
  }
}

module.exports = handleTransferAction;
