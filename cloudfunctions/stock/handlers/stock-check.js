"use strict";

const {
  db,
  _,
  ITEM_COLLECTION,
  WAREHOUSE_COLLECTION,
  WAREHOUSE_LOCATION_COLLECTION,
  BATCH_COLLECTION,
  CHECK_COLLECTION,
  MOVEMENT_COLLECTION,
  ensureCollection,
  addStockMovement,
  getAllQueryData,
  buildStockCheckSnapshots,
  getActiveStockChecks,
  getActiveStockCheck,
  findConflictingStockCheck,
  toActiveStockCheck,
  normalizeStockCheckNotesAndEvidence,
  normalizeStockCheckCounts,
  success,
  failure,
  getCreatedByName,
  makeStockDocumentCode,
  isWarehouseLocationManagementEnabled,
} = require("../shared");

async function handleStockCheckAction({ action, event, openid, tenantId, member, data }) {
  if (
    action === "getStockCheckStatus" ||
    action === "listStockChecks" ||
    action === "getStockCheck"
  ) {
    await ensureCollection(CHECK_COLLECTION);
    if (action === "getStockCheckStatus") {
      const activeChecks = await getActiveStockChecks(tenantId);
      const checkId = typeof data.checkId === "string" ? data.checkId.trim() : "";
      const warehouse = typeof data.warehouse === "string" ? data.warehouse.trim() : "";
      const productIds = Array.isArray(data.productIds)
        ? data.productIds.filter((id) => typeof id === "string").map((id) => id.trim()).filter(Boolean)
        : [];
      const matchingChecks = checkId
        ? activeChecks.filter((check) => check._id === checkId)
        : warehouse && productIds.length
          ? activeChecks.filter((check) =>
              findConflictingStockCheck([check], warehouse, productIds),
            )
          : activeChecks;
      return success({
        check: toActiveStockCheck(matchingChecks[0] || null),
        checks: activeChecks.map(toActiveStockCheck),
      });
    }
    if (action === "getStockCheck") {
      const checkId = typeof data.checkId === "string" ? data.checkId.trim() : "";
      if (!checkId) return failure(400, "盘点编号无效");
      const result = await db
        .collection(CHECK_COLLECTION)
        .where({ _id: checkId, tenantId })
        .limit(1)
        .get();
      const check = result.data[0];
      return success({
        check: check
          ? {
              checkId: check._id,
              documentCode: check.documentCode || "",
              mode: check.mode,
              status: check.status,
              ...(check.source ? { source: check.source } : {}),
              warehouse: check.warehouse || "",
              selectedProductIds: check.selectedProductIds || [],
              items: check.items || [],
              counts: check.counts || [],
              legacyCounts: check.legacyCounts || [],
              notes: check.notes || "",
              evidenceFileIds: check.evidenceFileIds || [],
              approvalStatus: check.approvalStatus || "",
              createdByName: check.createdByName || "",
              createdAt: check.createdAt || 0,
              completedAt: check.completedAt || 0,
            }
          : null,
      });
    }

    const requestedPage = Number(data.page);
    const pageSize = 50;
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;
    const keyword =
      typeof data.keyword === "string" ? data.keyword.trim().slice(0, 100) : "";
    const filter = keyword
      ? _.and([
          { tenantId },
          _.or([
            {
              createdByName: db.RegExp({
                regexp: keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                options: "i",
              }),
            },
            {
              notes: db.RegExp({
                regexp: keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                options: "i",
              }),
            },
          ]),
        ])
      : { tenantId };
    const countResult = await db
      .collection(CHECK_COLLECTION)
      .where(filter)
      .count();
    const total = Number(countResult.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(page, totalPages);
    const result = await db
      .collection(CHECK_COLLECTION)
      .where(filter)
      .orderBy("createdAt", "desc")
      .skip((currentPage - 1) * pageSize)
      .limit(pageSize)
      .field({
        _id: true,
        mode: true,
        status: true,
        warehouse: true,
        selectedProductIds: true,
        createdByName: true,
        notes: true,
        approvalStatus: true,
        createdAt: true,
        completedAt: true,
      })
      .get();
    return success({
      checks: result.data.map((check) => ({
        checkId: check._id,
        mode: check.mode,
        status: check.status,
        warehouse: check.warehouse || "",
        itemCount: (check.selectedProductIds || []).length,
        notes: check.notes || "",
        approvalStatus: check.approvalStatus || "",
        createdByName: check.createdByName || "",
        createdAt: check.createdAt,
        completedAt: check.completedAt || 0,
      })),
      total,
      page: currentPage,
      pageSize,
    });
  }

  if (action === "startStockCheck") {
    const mode = data.mode === "partial" ? "partial" : "all";
    const warehouseName =
      typeof data.warehouse === "string" ? data.warehouse.trim() : "";
    if (!warehouseName) {
      return failure(400, "请先选择盘点仓库");
    }
    await ensureCollection(WAREHOUSE_COLLECTION);
    const warehouseResult = await db
      .collection(WAREHOUSE_COLLECTION)
      .where({ tenantId, name: warehouseName })
      .limit(1)
      .get();
    if (!warehouseResult.data.length) {
      return failure(400, "所选仓库不存在，请刷新后重试");
    }
    const requestedIds = Array.isArray(data.productIds)
      ? data.productIds.filter((id) => typeof id === "string").map((id) => id.trim()).filter(Boolean)
      : [];
    await ensureCollection(ITEM_COLLECTION);
    const inventory = await getAllQueryData(
      db.collection(ITEM_COLLECTION).where({ tenantId }).orderBy("updatedAt", "desc"),
    );
    const activeInventory = inventory.filter((item) => item.isDelisted !== true);
    const selectedSet = new Set(requestedIds);
    const selectedItems = mode === "all"
      ? activeInventory
      : activeInventory.filter((item) => selectedSet.has(item._id));
    if (
      mode === "partial" &&
      selectedSet.size !== selectedItems.length
    ) {
      return failure(409, "所选商品不存在或已下架，请刷新商品列表");
    }
    if (mode === "partial" && selectedItems.length === 0) {
      return failure(400, "请至少选择一个盘点商品");
    }

    const now = Date.now();
    const snapshots = await buildStockCheckSnapshots(
      tenantId,
      selectedItems,
      warehouseName,
    );
    const activeChecks = await getActiveStockChecks(tenantId);
    const conflictingCheck = findConflictingStockCheck(
      activeChecks,
      warehouseName,
      snapshots.map((item) => item.productId),
    );
    if (conflictingCheck) {
      return failure(
        409,
        `所选仓库中有商品正在盘点（${conflictingCheck.warehouse}），请先完成或取消冲突范围`,
      );
    }
    const check = {
      tenantId,
      mode,
      status: "active",
      ...(data.source === "product-correction"
        ? { source: "product-correction" }
        : {}),
      warehouse: warehouseName,
      selectedProductIds: snapshots.map((item) => item.productId),
      items: snapshots,
      counts: [],
      notes: "",
      evidenceFileIds: [],
      createdBy: openid,
      createdByName: await getCreatedByName(openid),
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection(CHECK_COLLECTION).add({ data: check });
    const documentCode = makeStockDocumentCode("stock-check");
    await db.collection(CHECK_COLLECTION).doc(result._id).update({
      data: { documentCode, documentCodeVersion: 2 },
    });
    return success({
      check: {
        checkId: result._id,
        documentCode,
        mode,
        status: "active",
        ...(check.source ? { source: check.source } : {}),
        warehouse: warehouseName,
        selectedProductIds: check.selectedProductIds,
        items: snapshots,
        counts: [],
        notes: check.notes,
        evidenceFileIds: check.evidenceFileIds,
        createdAt: now,
      },
    }, "盘点已开始，所选仓库和商品库存已锁定");
  }

  if (action === "saveStockCheckDraft") {
    const checkId = typeof data.checkId === "string" ? data.checkId.trim() : "";
    const counts = Array.isArray(data.counts) ? data.counts : [];
    if (!checkId) {
      return failure(400, "盘点编号无效");
    }
    if (counts.length > 5000) {
      return failure(400, "暂存数量过多");
    }

    const activeCheck = await getActiveStockCheck(tenantId, checkId);
    if (!activeCheck || activeCheck._id !== checkId) {
      return failure(404, "没有可暂存的进行中盘点");
    }
    if (activeCheck.approvalStatus === "pending") {
      return failure(409, "盘点已提交审批，不能继续修改");
    }
    const normalized = await normalizeStockCheckCounts(activeCheck, counts);
    if (normalized.error) return failure(400, normalized.error);

    const details = normalizeStockCheckNotesAndEvidence(data);
    if (details.error) return failure(400, details.error);
    const savedAt = Date.now();
    await db.collection(CHECK_COLLECTION).doc(checkId).update({
      data: { counts: normalized.counts, ...details.details, updatedAt: savedAt },
    });
    return success({ counts: normalized.counts, savedAt }, "盘点数据已暂存");
  }

  if (action === "cancelStockCheck") {
    const checkId = typeof data.checkId === "string" ? data.checkId.trim() : "";
    if (!checkId) {
      return failure(400, "盘点编号无效");
    }
    const activeCheck = await getActiveStockCheck(tenantId, checkId);
    if (!activeCheck || activeCheck._id !== checkId) {
      return failure(404, "没有可取消的进行中盘点");
    }
    if (activeCheck.approvalStatus === "pending") {
      return failure(409, "盘点已提交审批，请通过审批处理驳回或完成");
    }
    await db.collection(CHECK_COLLECTION).doc(checkId).update({
      data: { status: "cancelled", updatedAt: Date.now(), completedAt: Date.now() },
    });
    return success({ check: null }, "盘点已取消，库存已解锁");
  }

  if (action === "prepareStockCheckApproval") {
    const checkId = typeof data.checkId === "string" ? data.checkId.trim() : "";
    const rawCounts = Array.isArray(data.counts) ? data.counts : [];
    if (!checkId) return failure(400, "盘点编号无效");
    const activeCheck = await getActiveStockCheck(tenantId, checkId);
    if (!activeCheck || activeCheck._id !== checkId) {
      return failure(404, "没有可提交审批的进行中盘点");
    }
    if (activeCheck.approvalStatus === "pending") {
      return failure(409, "盘点已提交审批");
    }

    const normalized = await normalizeStockCheckCounts(activeCheck, rawCounts);
    if (normalized.error) return failure(400, normalized.error);
    const counts = normalized.counts;
    const countKeys = new Set(
      counts.map((count) => `${count.productId}::${count.skuId || ""}`),
    );
    for (const snapshot of activeCheck.items || []) {
      for (const sku of snapshot.skus || []) {
        if (!countKeys.has(`${snapshot.productId}::${sku.skuId || ""}`)) {
          return failure(400, `请先盘点 ${snapshot.name} · ${sku.name}`);
        }
      }
    }
    return success({ counts }, "盘点数据校验通过");
  }

  if (action === "completeStockCheck") {
    const checkId = typeof data.checkId === "string" ? data.checkId.trim() : "";
    const rawCounts = Array.isArray(data.counts) ? data.counts : [];
    if (!checkId) {
      return failure(400, "盘点编号无效");
    }
    const activeCheck = await getActiveStockCheck(tenantId, checkId);
    if (!activeCheck || activeCheck._id !== checkId) {
      if (data.approvalTaskId) {
        const completedResult = await db
          .collection(CHECK_COLLECTION)
          .where({
            _id: checkId,
            tenantId,
            status: "completed",
            approvalTaskId: data.approvalTaskId,
          })
          .limit(1)
          .get();
        if (completedResult.data[0]) {
          return success(
            { check: { checkId } },
            "盘点已完成，库存已更新并解锁",
          );
        }
      }
      return failure(404, "没有可完成的进行中盘点");
    }
    if (
      activeCheck.approvalStatus === "pending" &&
      !data.approvalTaskId
    ) {
      return failure(409, "盘点已提交审批，须由审批流程完成");
    }

    const normalized = await normalizeStockCheckCounts(activeCheck, rawCounts);
    if (normalized.error) return failure(400, normalized.error);
    const counts = normalized.counts;
    const countBySku = new Map();
    for (const count of counts) {
      countBySku.set(`${count.productId}::${count.skuId || ""}`, count);
    }

    for (const snapshot of activeCheck.items || []) {
      for (const sku of snapshot.skus || []) {
        if (!countBySku.has(`${snapshot.productId}::${sku.skuId || ""}`)) {
          return failure(400, `请先盘点 ${snapshot.name} · ${sku.name}`);
        }
      }
    }

    await ensureCollection(BATCH_COLLECTION);
    await ensureCollection(MOVEMENT_COLLECTION);
    const locationManagementEnabled =
      await isWarehouseLocationManagementEnabled(tenantId);
    const createdByName = await getCreatedByName(openid);
    const datePrefix = new Date(Date.now() + 8 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const transaction = await db.startTransaction();
    try {
      const movementRows = [];
      for (const snapshot of activeCheck.items || []) {
        const itemResult = await transaction
          .collection(ITEM_COLLECTION)
          .doc(snapshot.productId)
          .get();
        const existing = itemResult.data;
        if (!existing) {
          await transaction.rollback();
          return failure(404, "盘点商品已不存在");
        }

        const batchResult = await getAllQueryData(
          transaction
            .collection(BATCH_COLLECTION)
            .where({ tenantId, productId: snapshot.productId }),
        );
        const remainingByBatch = new Map(
          batchResult.map((batch) => [
            batch._id,
            Number(batch.remainingQuantity || 0),
          ]),
        );
        for (const batchSnapshot of snapshot.batches || []) {
          const batch = batchResult.find((entry) => entry._id === batchSnapshot.batchId);
          if (!batch || batch.warehouse !== activeCheck.warehouse) {
            await transaction.rollback();
            return failure(409, "盘点批次已变化，请取消后重新开始盘点");
          }
        }

        const addedBatches = [];
        for (const sku of snapshot.skus || []) {
          const skuId = sku.skuId || "";
          const count = countBySku.get(`${snapshot.productId}::${skuId}`);
          const skuBatches = (snapshot.batches || []).filter(
            (batch) => (batch.skuId || "") === skuId,
          );
          const bookQuantity = skuBatches.reduce(
            (total, batch) => total + batch.quantity,
            0,
          );
          const delta = count.actualQuantity - bookQuantity;
          if (skuBatches.length) {
            const actualByBatch = new Map(
              (count.batchQuantities || []).map((entry) => [
                entry.batchId,
                entry.actualQuantity,
              ]),
            );
            for (const batchSnapshot of skuBatches) {
              const batch = batchResult.find(
                (entry) => entry._id === batchSnapshot.batchId,
              );
              if (!batch || batch.warehouse !== activeCheck.warehouse) {
                await transaction.rollback();
                return failure(409, "盘点批次已变化，请取消后重新开始盘点");
              }
              const remainingQuantity = actualByBatch.get(batch._id);
              if (!Number.isSafeInteger(remainingQuantity)) {
                await transaction.rollback();
                return failure(409, "批次实盘数量无效，请重新录入");
              }
              const beforeQuantity = Number(batch.remainingQuantity || 0);
              await transaction.collection(BATCH_COLLECTION).doc(batch._id).update({
                data: {
                  remainingQuantity,
                  status: remainingQuantity === 0 ? "depleted" : "active",
                  updatedAt: Date.now(),
                },
              });
              remainingByBatch.set(batch._id, remainingQuantity);
              if (remainingQuantity !== beforeQuantity) {
                movementRows.push({
                  tenantId,
                  productId: snapshot.productId,
                  productName: snapshot.name,
                  skuId,
                  skuName: sku.name || "默认规格",
                  warehouse: activeCheck.warehouse,
                  locationId: batch.locationId || "",
                  locationName: batch.locationName || "",
                  warehouseId: batch.warehouseId || "",
                  batchId: batch._id,
                  batchNo: batch.batchNo || "",
                  movementType: "stock-check",
                  quantityDelta: remainingQuantity - beforeQuantity,
                  beforeQuantity,
                  afterQuantity: remainingQuantity,
                  sourceType: "stock-check",
                  sourceId: checkId,
                  sourceLineId: `sku:${skuId}:batch:${batch._id}`,
                  createdBy: openid,
                  createdByName,
                  unit: snapshot.unit || "",
                  notes: count.notes || activeCheck.notes || "",
                });
              }
            }
          } else if (delta > 0) {
            const now = Date.now();
            let locationFields = {};
            if (locationManagementEnabled) {
              const warehouseResult = await transaction
                .collection(WAREHOUSE_COLLECTION)
                .where({ tenantId, name: activeCheck.warehouse })
                .limit(1)
                .get();
              const warehouse = warehouseResult.data[0];
              if (!warehouse) {
                await transaction.rollback();
                return failure(409, "盘点仓库不存在，无法创建库位库存");
              }
              const locationResult = await transaction
                .collection(WAREHOUSE_LOCATION_COLLECTION)
                .where({
                  tenantId,
                  warehouseId: warehouse._id,
                  isDefault: true,
                  status: "active",
                })
                .limit(1)
                .get();
              const location = locationResult.data[0];
              if (!location) {
                await transaction.rollback();
                return failure(409, "盘点仓库缺少有效默认库位，请先维护库位");
              }
              locationFields = {
                warehouseId: warehouse._id,
                locationId: location._id,
                locationName: location.name,
              };
            }
            const batchNo =
              count.batchNo ||
              `C${String(now).slice(-8)}${String(addedBatches.length + 1).padStart(2, "0")}`;
            const batchData = {
              tenantId,
              productId: snapshot.productId,
              skuId,
              skuName: sku.name || "默认",
              productName: snapshot.name,
              productCode: existing.code || "",
              batchNo,
              warehouse: activeCheck.warehouse,
              ...locationFields,
              inboundDate: datePrefix,
              productionDate: "",
              shelfLifeDays: 0,
              expiryDate: count.expiryDate || "",
              initialQuantity: delta,
              remainingQuantity: count.actualQuantity,
              inboundRecordId: "",
              status: "active",
              createdBy: openid,
              createdByName,
              createdAt: now,
              updatedAt: now,
              stockCheckId: checkId,
            };
            const added = await transaction
              .collection(BATCH_COLLECTION)
              .add({ data: batchData });
            movementRows.push({
              tenantId,
              productId: snapshot.productId,
              productName: snapshot.name,
              skuId,
              skuName: sku.name || "默认规格",
              warehouse: activeCheck.warehouse,
              ...locationFields,
              batchId: added._id,
              batchNo,
              movementType: "stock-check",
              quantityDelta: count.actualQuantity,
              beforeQuantity: 0,
              afterQuantity: count.actualQuantity,
              sourceType: "stock-check",
              sourceId: checkId,
              sourceLineId: `sku:${skuId}:batch:${added._id}`,
              createdBy: openid,
              createdByName,
              unit: snapshot.unit || "",
              notes: count.notes || activeCheck.notes || "",
            });
            addedBatches.push({
              skuId,
              quantity: count.actualQuantity,
              batchId: added._id,
            });
            remainingByBatch.set(added._id, count.actualQuantity);
          }
        }

        const quantityBySku = new Map();
        let nextQuantity = 0;
        for (const batch of batchResult) {
          const quantity = remainingByBatch.get(batch._id) || 0;
          const skuId = batch.skuId || "";
          quantityBySku.set(skuId, (quantityBySku.get(skuId) || 0) + quantity);
          nextQuantity += quantity;
        }
        for (const addedBatch of addedBatches) {
          const skuId = addedBatch.skuId;
          quantityBySku.set(
            skuId,
            (quantityBySku.get(skuId) || 0) + addedBatch.quantity,
          );
          nextQuantity += addedBatch.quantity;
        }
        const existingSkus = Array.isArray(existing.skus) ? existing.skus : [];
        const nextSkus = existingSkus.map((sku) => ({
          ...sku,
          quantity: quantityBySku.get(sku.skuId || "") || 0,
        }));
        await transaction.collection(ITEM_COLLECTION).doc(snapshot.productId).update({
          data: {
            quantity: nextQuantity,
            ...(existingSkus.length ? { skus: nextSkus } : {}),
            updatedAt: Date.now(),
          },
        });
      }
      const completedAt = Date.now();
      for (const movement of movementRows) {
        await addStockMovement(transaction, {
          ...movement,
          date: datePrefix,
          title: "盘点调整",
          recorder: createdByName,
          createdAt: completedAt,
        });
      }
      await transaction.collection(CHECK_COLLECTION).doc(checkId).update({
        data: {
          status: "completed",
          counts,
          ...(data.approvalTaskId
            ? {
                approvalStatus: "approved",
                approvalCompletedAt: completedAt,
                approvalTaskId: data.approvalTaskId,
              }
            : {}),
          completedAt,
          updatedAt: completedAt,
        },
      });
      await transaction.commit();
    } catch (error) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("盘点事务回滚失败", rollbackError);
      }
      throw error;
    }

    return success({ check: null }, "盘点完成，库存已更新并解锁");
  }

  return null;
}

module.exports = handleStockCheckAction;
