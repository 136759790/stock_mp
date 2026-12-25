"use strict";

const crypto = require("crypto");
const cloud = require("wx-server-sdk");

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
});

const db = cloud.database();
const _ = db.command;
const USER_COLLECTION = "st_users";
const LOGIN_COLLECTION = "st_login_logs";
const TENANT_COLLECTION = "st_tenants";
const MEMBER_COLLECTION = "st_members";
const INVITE_COLLECTION = "st_tenant_invites";
const TENANT_ROLE_COLLECTION = "st_tenant_roles";
const ITEM_COLLECTION = "st_products";
const GROUP_COLLECTION = "st_groups";
const OPTION_COLLECTION = "st_stock_options";
const CONTACT_COLLECTION = "st_contacts";
const WAREHOUSE_COLLECTION = "st_warehouses";
const WAREHOUSE_LOCATION_COLLECTION = "st_warehouse_locations";
const RECORD_COLLECTION = "st_stock_records";
const BATCH_COLLECTION = "st_stock_batches";
const CHECK_COLLECTION = "st_stock_checks";
const MOVEMENT_COLLECTION = "st_stock_movements";
const APPROVAL_COLLECTION = "st_approval_tasks";
const SETTING_COLLECTION = "st_setting";
const PACKAGE_COLLECTION = "st_stock_packages";
const FIXED_STOCK_TYPES = {
  inbound: ["采购入库", "退货入库", "调拨入库", "盘点入库"],
  outbound: ["销售出库", "套餐出库", "采购退货", "调拨出库", "盘点出库"],
};

function getShanghaiDatePrefix(timestamp = Date.now()) {
  const date = new Date(timestamp + 8 * 60 * 60 * 1000);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

function createSkuId() {
  return `sku_${crypto.randomBytes(6).toString("hex")}`;
}

function makeStockDocumentCode(kind) {
  const prefix = kind === "stock-check" ? "C" : "R";
  return `${prefix}${crypto.randomBytes(15).toString("hex")}`;
}

async function isBarcodeTaken(tenantId, barcode, reservedBarcodes = new Set()) {
  if (!barcode) return false;
  if (reservedBarcodes.has(barcode)) return true;
  const duplicate = await db
    .collection(ITEM_COLLECTION)
    .where(
      _.and([
        { tenantId },
        _.or([{ barcode }, { "skus.barcode": barcode }]),
      ]),
    )
    .limit(1)
    .get();
  return duplicate.data.length > 0;
}

async function isCodeTaken(tenantId, code, reservedCodes = new Set()) {
  if (!code) return false;
  if (reservedCodes.has(code)) return true;
  const duplicate = await db
    .collection(ITEM_COLLECTION)
    .where(
      _.and([
        { tenantId },
        _.or([{ code }, { "skus.code": code }]),
      ]),
    )
    .limit(1)
    .get();
  return duplicate.data.length > 0;
}

async function generateUniqueBarcode(tenantId, reservedBarcodes = new Set()) {
  const datePrefix = getShanghaiDatePrefix();
  const existingItems = await getAllQueryData(
    db
      .collection(ITEM_COLLECTION)
      .where({ tenantId })
      .field({ barcode: true, "skus.barcode": true }),
  );
  let sequence = 1;
  const recordBarcode = (candidate) => {
    if (
      typeof candidate === "string" &&
      candidate.startsWith(datePrefix) &&
      /^\d{4}$/.test(candidate.slice(datePrefix.length))
    ) {
      const seq = Number(candidate.slice(datePrefix.length));
      if (Number.isSafeInteger(seq)) {
        sequence = Math.max(sequence, seq + 1);
      }
    }
  };
  for (const item of existingItems) {
    recordBarcode(item.barcode);
    if (Array.isArray(item.skus)) {
      for (const sku of item.skus) {
        recordBarcode(sku && sku.barcode);
      }
    }
  }
  for (const reserved of reservedBarcodes) {
    recordBarcode(reserved);
  }

  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (sequence > 9999) {
      throw new Error("今日商品条码已达到生成上限");
    }
    const candidate = `${datePrefix}${String(sequence).padStart(4, "0")}`;
    const taken = await isBarcodeTaken(tenantId, candidate, reservedBarcodes);
    if (!taken) {
      reservedBarcodes.add(candidate);
      return candidate;
    }
    sequence += 1;
  }
  throw new Error("生成商品条码失败，请重试");
}

function parseOptionalPrice(value, label) {
  if (value === undefined || value === null || value === "") {
    return { provided: false, value: undefined };
  }
  const num = typeof value === "number" ? value : Number(value);
  if (
    !Number.isFinite(num) ||
    num < 0 ||
    num > 999999999.99 ||
    Math.abs(num * 100 - Math.round(num * 100)) > 1e-8
  ) {
    return { error: `${label}格式无效或最多保留两位小数` };
  }
  return { provided: true, value: Math.round(num * 100) / 100 };
}

async function ensureCollection(collectionName) {
  try {
    await db.collection(collectionName).limit(1).get();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const normalizedMessage = message.replace(/[_-]+/g, " ");
    const collectionNotFound =
      /(collection|table|集合|表).*(not exist|not found|does not exist|不存在)|不存在.*(集合|collection|table|表)/i.test(
        normalizedMessage,
      );
    if (!collectionNotFound) {
      throw error;
    }
    if (typeof db.createCollection === "function") {
      try {
        await db.createCollection(collectionName);
        return;
      } catch (createError) {
        const createMessage =
          createError instanceof Error
            ? createError.message
            : String(createError);
        if (
          !/(exist|已存在|already)/i.test(createMessage)
        ) {
          throw createError;
        }
        return;
      }
    }
    const bootstrap = await db.collection(collectionName).add({
      data: {
        __bootstrap: true,
        createdAt: 0,
      },
    });
    if (bootstrap._id) {
      await db.collection(collectionName).doc(bootstrap._id).remove();
    }
  }
}

function makeStockMovement(movement) {
  const movementKey = [
    movement.sourceType,
    movement.sourceId,
    movement.productId,
    movement.sourceLineId,
  ].join(":");
  return { ...movement, movementKey };
}

async function addStockMovement(transaction, movement) {
  if (!movement.quantityDelta) return;
  if (!movement.tenantId || !movement.productId) {
    throw new Error("库存流水缺少租户或商品信息");
  }
  await transaction.collection(MOVEMENT_COLLECTION).add({
    data: makeStockMovement(movement),
  });
}

async function isWarehouseLocationManagementEnabled(tenantId) {
  const tenantResult = await db.collection(TENANT_COLLECTION).doc(tenantId).get();
  return tenantResult.data?.locationManagementEnabled === true;
}

async function getActiveWarehouseLocation(tenantId, warehouseName, locationId) {
  if (!warehouseName || !locationId) return null;
  const [warehouseResult, locationResult] = await Promise.all([
    db.collection(WAREHOUSE_COLLECTION)
      .where({ tenantId, name: warehouseName })
      .limit(1)
      .get(),
    db.collection(WAREHOUSE_LOCATION_COLLECTION)
      .where({ _id: locationId, tenantId })
      .limit(1)
      .get(),
  ]);
  const warehouse = warehouseResult.data[0];
  const location = locationResult.data[0];
  if (
    !warehouse ||
    !location ||
    location.warehouseId !== warehouse._id ||
    location.status !== "active"
  ) {
    return null;
  }
  return { ...location, warehouse };
}

async function backfillProductStockMovements(tenantId, productId) {
  const markerKey = `legacy-backfill-v1:${productId}`;
  const markerResult = await db.collection(MOVEMENT_COLLECTION)
    .where({ tenantId, movementKey: markerKey })
    .limit(1)
    .get();
  if (markerResult.data.length) return;

  const [existingMovements, records, batches, checks] = await Promise.all([
    getAllQueryData(
      db.collection(MOVEMENT_COLLECTION).where({ tenantId, productId }),
    ),
    getAllQueryData(
      db.collection(RECORD_COLLECTION)
        .where({ tenantId })
        .orderBy("createdAt", "desc"),
    ),
    getAllQueryData(
      db.collection(BATCH_COLLECTION).where({ tenantId, productId }),
    ),
    getAllQueryData(
      db.collection(CHECK_COLLECTION)
        .where({ tenantId, status: "completed" })
        .orderBy("createdAt", "desc"),
    ),
  ]);
  const existingKeys = new Set(existingMovements.map((entry) => entry.movementKey));
  const insertIfMissing = async (movement) => {
    if (!movement.quantityDelta) return;
    const normalized = makeStockMovement(movement);
    if (existingKeys.has(normalized.movementKey)) return;
    await db.collection(MOVEMENT_COLLECTION).add({ data: normalized });
    existingKeys.add(normalized.movementKey);
  };

  for (const record of records) {
    if (record.type !== "inbound" && record.type !== "outbound") continue;
    const items = Array.isArray(record.items) ? record.items : [];
    for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
      const item = items[itemIndex];
      if (!item || item.productId !== productId) continue;
      if (record.type === "inbound") {
        const batch = batches.find(
          (entry) =>
            entry.inboundRecordId === record._id &&
            (entry.skuId || "") === (item.skuId || "") &&
            entry.batchNo === (item.batchNo || ""),
        );
        const quantity = Number(item.quantity || 0);
        await insertIfMissing({
          tenantId,
          productId,
          productName: item.name || "",
          skuId: item.skuId || "",
          skuName: item.skuName || "默认规格",
          warehouse: record.warehouse || "",
          ...(batch ? { batchId: batch._id } : {}),
          batchNo: item.batchNo || "",
          movementType: "inbound",
          quantityDelta: quantity,
          beforeQuantity: 0,
          afterQuantity: quantity,
          sourceType: "stock-record",
          sourceId: record._id,
          sourceLineId: `inbound:${itemIndex}:${batch?._id || "unbatched"}`,
          date: record.date || "",
          title: record.title || "入库",
          recorder: record.recorder || "",
          createdBy: record.createdBy || "",
          createdByName: record.createdByName || "",
          createdAt: Number(record.createdAt || 0),
          notes: record.notes || "",
          unit: item.unit || "",
        });
        continue;
      }

      const allocations = Array.isArray(item.batchAllocations)
        ? item.batchAllocations
        : [];
      if (!allocations.length) {
        await insertIfMissing({
          tenantId,
          productId,
          productName: item.name || "",
          skuId: item.skuId || "",
          skuName: item.skuName || "默认规格",
          warehouse: record.warehouse || "",
          movementType: "outbound",
          quantityDelta: -Number(item.quantity || 0),
          sourceType: "stock-record",
          sourceId: record._id,
          sourceLineId: `outbound:${itemIndex}:unbatched`,
          date: record.date || "",
          title: record.title || "出库",
          recorder: record.recorder || "",
          createdBy: record.createdBy || "",
          createdByName: record.createdByName || "",
          createdAt: Number(record.createdAt || 0),
          notes: record.notes || "",
          unit: item.unit || "",
        });
        continue;
      }
      for (let allocationIndex = 0; allocationIndex < allocations.length; allocationIndex += 1) {
        const allocation = allocations[allocationIndex];
        const batchId = allocation.batchId || "";
        await insertIfMissing({
          tenantId,
          productId,
          productName: item.name || "",
          skuId: item.skuId || "",
          skuName: item.skuName || "默认规格",
          warehouse: record.warehouse || "",
          ...(batchId ? { batchId } : {}),
          batchNo: allocation.batchNo || "",
          movementType: "outbound",
          quantityDelta: -Number(allocation.quantity || 0),
          sourceType: "stock-record",
          sourceId: record._id,
          sourceLineId: `outbound:${itemIndex}:${allocationIndex}:${batchId || "unbatched"}`,
          date: record.date || "",
          title: record.title || "出库",
          recorder: record.recorder || "",
          createdBy: record.createdBy || "",
          createdByName: record.createdByName || "",
          createdAt: Number(record.createdAt || 0),
          notes: record.notes || "",
          unit: item.unit || "",
        });
      }
    }
  }

  for (const check of checks) {
    const itemSnapshot = (Array.isArray(check.items) ? check.items : [])
      .find((entry) => entry.productId === productId);
    if (!itemSnapshot) continue;
    const counts = Array.isArray(check.counts) ? check.counts : [];
    const checkCreatedAt = Number(check.completedAt || check.updatedAt || check.createdAt || 0);
    for (const sku of Array.isArray(itemSnapshot.skus) ? itemSnapshot.skus : []) {
      const skuId = sku.skuId || "";
      const count = counts.find(
        (entry) => entry.productId === productId && (entry.skuId || "") === skuId,
      );
      if (!count) continue;

      const skuBatches = (Array.isArray(itemSnapshot.batches) ? itemSnapshot.batches : [])
        .filter((batch) => (batch.skuId || "") === skuId);
      if (skuBatches.length) {
        const allocations = Array.isArray(count.batchQuantities)
          ? count.batchQuantities
          : allocateStockCheckQuantity(
              skuBatches,
              Number(count.actualQuantity || 0),
              count.adjustBatchId || "",
            );
        const actualByBatch = new Map(
          allocations.map((entry) => [entry.batchId, Number(entry.actualQuantity || 0)]),
        );
        for (const batch of skuBatches) {
          const beforeQuantity = Number(batch.quantity || 0);
          const afterQuantity = actualByBatch.get(batch.batchId) ?? beforeQuantity;
          await insertIfMissing({
            tenantId,
            productId,
            productName: itemSnapshot.name || "",
            skuId,
            skuName: sku.name || "默认规格",
            warehouse: check.warehouse || "",
            batchId: batch.batchId,
            batchNo: batch.batchNo || "",
            movementType: "stock-check",
            quantityDelta: afterQuantity - beforeQuantity,
            beforeQuantity,
            afterQuantity,
            sourceType: "stock-check",
            sourceId: check._id,
            sourceLineId: `sku:${skuId}:batch:${batch.batchId}`,
            date: getShanghaiDatePrefix(checkCreatedAt),
            title: "盘点调整",
            recorder: check.createdByName || "",
            createdBy: check.createdBy || "",
            createdByName: check.createdByName || "",
            createdAt: checkCreatedAt,
            notes: count.notes || check.notes || "",
            unit: itemSnapshot.unit || "",
          });
        }
        continue;
      }

      const actualQuantity = Number(count.actualQuantity || 0);
      const beforeQuantity = Number(sku.quantity || 0);
      const difference = actualQuantity - beforeQuantity;
      if (!difference) continue;
      const stockCheckBatches = batches.filter(
        (batch) =>
          batch.stockCheckId === check._id &&
          (batch.skuId || "") === skuId,
      );
      if (stockCheckBatches.length) {
        for (const batch of stockCheckBatches) {
          const batchQuantity = Number(batch.initialQuantity || batch.remainingQuantity || 0);
          await insertIfMissing({
            tenantId,
            productId,
            productName: itemSnapshot.name || "",
            skuId,
            skuName: sku.name || "默认规格",
            warehouse: check.warehouse || "",
            batchId: batch._id,
            batchNo: batch.batchNo || "",
            movementType: "stock-check",
            quantityDelta: batchQuantity,
            beforeQuantity: 0,
            afterQuantity: batchQuantity,
            sourceType: "stock-check",
            sourceId: check._id,
            sourceLineId: `sku:${skuId}:batch:${batch._id}`,
            date: getShanghaiDatePrefix(checkCreatedAt),
            title: "盘点调整",
            recorder: check.createdByName || "",
            createdBy: check.createdBy || "",
            createdByName: check.createdByName || "",
            createdAt: checkCreatedAt,
            notes: count.notes || check.notes || "",
            unit: itemSnapshot.unit || "",
          });
        }
      } else {
        await insertIfMissing({
          tenantId,
          productId,
          productName: itemSnapshot.name || "",
          skuId,
          skuName: sku.name || "默认规格",
          warehouse: check.warehouse || "",
          movementType: "stock-check",
          quantityDelta: difference,
          beforeQuantity,
          afterQuantity: actualQuantity,
          sourceType: "stock-check",
          sourceId: check._id,
          sourceLineId: `sku:${skuId}:unbatched`,
          date: getShanghaiDatePrefix(checkCreatedAt),
          title: "盘点调整",
          recorder: check.createdByName || "",
          createdBy: check.createdBy || "",
          createdByName: check.createdByName || "",
          createdAt: checkCreatedAt,
          notes: count.notes || check.notes || "",
          unit: itemSnapshot.unit || "",
        });
      }
    }
  }

  await db.collection(MOVEMENT_COLLECTION).add({
    data: {
      tenantId,
      productId: "",
      movementType: "migration-marker",
      sourceType: "migration",
      sourceId: productId,
      sourceLineId: markerKey,
      movementKey: markerKey,
      quantityDelta: 0,
      createdAt: Date.now(),
    },
  });
}

async function getAllQueryData(query) {
  const data = [];
  let offset = 0;
  while (true) {
    const result = await query.skip(offset).limit(100).get();
    data.push(...result.data);
    if (result.data.length < 100) break;
    offset += result.data.length;
  }
  return data;
}

async function buildStockCheckSnapshots(tenantId, selectedItems, warehouse = "") {
  await ensureCollection(BATCH_COLLECTION);
  const allBatches = await getAllQueryData(
    db.collection(BATCH_COLLECTION).where({ tenantId }).orderBy("createdAt", "desc"),
  );
  const activeBatches = allBatches.filter(
    (batch) =>
      (!batch.status || batch.status === "active") &&
      (!warehouse || batch.warehouse === warehouse) &&
      Number(batch.remainingQuantity || 0) > 0,
  );
  return selectedItems.map((item) => {
    const itemBatches = activeBatches
      .filter((batch) => batch.productId === item._id)
      .map((batch) => ({
        batchId: batch._id,
        skuId: batch.skuId || "",
        skuName: batch.skuName || "",
        batchNo: batch.batchNo || "",
        warehouse: batch.warehouse || "",
        locationId: batch.locationId || "",
        locationName: batch.locationName || "",
        quantity: Number(batch.remainingQuantity || 0),
        expiryDate: batch.expiryDate || "",
      }));
    const skus = Array.isArray(item.skus) && item.skus.length
      ? item.skus.map((sku) => ({
          skuId: sku.skuId || "",
          name: sku.name || "默认",
          code: sku.code || "",
          barcode: sku.barcode || "",
          quantity: Number(sku.quantity || 0),
        }))
      : [{
          skuId: "",
          name: "默认",
          code: item.code || "",
          barcode: item.barcode || "",
          quantity: Number(item.quantity || 0),
        }];
    const batchTotals = new Map();
    for (const batch of itemBatches) {
      batchTotals.set(
        batch.skuId,
        (batchTotals.get(batch.skuId) || 0) + batch.quantity,
      );
    }
    const warehouseSkus = skus.map((sku) => ({
      ...sku,
      quantity: batchTotals.get(sku.skuId) || 0,
    }));
    return {
      productId: item._id,
      name: item.name || "",
      unit: item.unit || "件",
      quantity: warehouseSkus.reduce((total, sku) => total + sku.quantity, 0),
      skus: warehouseSkus,
      batches: itemBatches,
      unbatched: [],
      requiresExpiry: Boolean(item.requiresExpiry),
    };
  });
}

async function normalizeActiveStockCheck(tenantId, check) {
  if (
    !check ||
    !(check.items || []).some(
      (item) => !Array.isArray(item.batches) || !Array.isArray(item.unbatched),
    )
  ) {
    return check;
  }
  const selectedIds = new Set(
    check.selectedProductIds || (check.items || []).map((item) => item.productId),
  );
  await ensureCollection(ITEM_COLLECTION);
  const inventory = await getAllQueryData(
    db.collection(ITEM_COLLECTION).where({ tenantId }),
  );
  const selectedItems = inventory.filter((item) => selectedIds.has(item._id));
  const snapshots = await buildStockCheckSnapshots(
    tenantId,
    selectedItems,
    check.warehouse || "",
  );
  const legacyCounts = check.legacyCounts || check.counts || [];
  const updatedAt = Date.now();
  await db.collection(CHECK_COLLECTION).doc(check._id).update({
    data: {
      items: snapshots,
      counts: [],
      ...(legacyCounts.length ? { legacyCounts } : {}),
      updatedAt,
    },
  });
  return {
    ...check,
    items: snapshots,
    counts: [],
    legacyCounts,
    updatedAt,
  };
}

async function getActiveStockChecks(tenantId) {
  await ensureCollection(CHECK_COLLECTION);
  const activeChecks = await getAllQueryData(
    db.collection(CHECK_COLLECTION)
      .where({ tenantId, status: "active" })
      .orderBy("createdAt", "desc"),
  );
  return Promise.all(
    activeChecks.map((check) => normalizeActiveStockCheck(tenantId, check)),
  );
}

async function getActiveStockCheck(tenantId, checkId) {
  if (!checkId) return null;
  await ensureCollection(CHECK_COLLECTION);
  const result = await db.collection(CHECK_COLLECTION)
    .where({ _id: checkId, tenantId, status: "active" })
    .limit(1)
    .get();
  return normalizeActiveStockCheck(tenantId, result.data[0] || null);
}

function findConflictingStockCheck(
  checks,
  warehouse,
  productIds,
  allowAnyWarehouse = false,
) {
  const requestedProducts = new Set(productIds.filter(Boolean));
  if (!requestedProducts.size) return null;
  return checks.find((check) => {
    if (!allowAnyWarehouse && (check.warehouse || "") !== warehouse) return false;
    const checkedProducts = new Set(
      check.selectedProductIds || (check.items || []).map((item) => item.productId),
    );
    return [...requestedProducts].some((productId) => checkedProducts.has(productId));
  }) || null;
}

function toActiveStockCheck(check) {
  if (!check) return null;
  return {
    checkId: check._id,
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
    createdAt: check.createdAt,
  };
}

function allocateStockCheckQuantity(batches, actualQuantity, preferredBatchId = "") {
  const orderedBatches = [...batches];
  const preferredIndex = orderedBatches.findIndex(
    (batch) => batch.batchId === preferredBatchId,
  );
  if (preferredIndex > 0) {
    orderedBatches.unshift(...orderedBatches.splice(preferredIndex, 1));
  }
  const quantities = new Map(
    orderedBatches.map((batch) => [batch.batchId, batch.quantity]),
  );
  const bookQuantity = orderedBatches.reduce(
    (total, batch) => total + batch.quantity,
    0,
  );
  const difference = actualQuantity - bookQuantity;
  if (difference > 0 && orderedBatches.length) {
    const newestBatch = orderedBatches[0];
    quantities.set(
      newestBatch.batchId,
      (quantities.get(newestBatch.batchId) || 0) + difference,
    );
  } else if (difference < 0) {
    let remaining = -difference;
    for (const batch of orderedBatches) {
      const current = quantities.get(batch.batchId) || 0;
      const reduction = Math.min(current, remaining);
      quantities.set(batch.batchId, current - reduction);
      remaining -= reduction;
      if (remaining === 0) break;
    }
  }
  return batches.map((batch) => ({
    batchId: batch.batchId,
    actualQuantity: quantities.get(batch.batchId) || 0,
  }));
}

function normalizeStockCheckNotesAndEvidence(source) {
  const details = {};
  if (Object.prototype.hasOwnProperty.call(source, "notes")) {
    if (typeof source.notes !== "string" || source.notes.length > 500) {
      return { error: "备注最多可输入 500 个字符" };
    }
    details.notes = source.notes;
  }
  if (Object.prototype.hasOwnProperty.call(source, "evidenceFileIds")) {
    if (
      !Array.isArray(source.evidenceFileIds) ||
      source.evidenceFileIds.length > 9 ||
      source.evidenceFileIds.some(
        (fileId) =>
          typeof fileId !== "string" ||
          !fileId.startsWith("cloud://") ||
          fileId.length > 512,
      )
    ) {
      return { error: "盘点照片信息无效，最多可上传 9 张照片" };
    }
    details.evidenceFileIds = source.evidenceFileIds.map((fileId) => fileId.trim());
  }
  return { details };
}

async function normalizeStockCheckCounts(check, rawCounts) {
  const snapshotsByProduct = new Map(
    (check.items || []).map((item) => [item.productId, item]),
  );
  const seenCounts = new Set();
  const normalizedCounts = [];
  for (const count of rawCounts) {
    if (!count || typeof count !== "object" || Array.isArray(count)) {
      return { error: "盘点明细格式无效" };
    }
    const productId = typeof count.productId === "string" ? count.productId.trim() : "";
    const skuId = typeof count.skuId === "string" ? count.skuId.trim() : "";
    const adjustBatchId =
      typeof count.adjustBatchId === "string" ? count.adjustBatchId.trim() : "";
    const actualQuantity = Number(count.actualQuantity);
    const snapshot = snapshotsByProduct.get(productId);
    const sku = (snapshot?.skus || []).find((item) => (item.skuId || "") === skuId);
    const skuBatches = (snapshot?.batches || []).filter(
      (item) => (item.skuId || "") === skuId,
    );
    if (
      !snapshot ||
      !sku ||
      !Number.isSafeInteger(actualQuantity) ||
      actualQuantity < 0 ||
      actualQuantity > 999999999
    ) {
      return { error: "盘点数量无效" };
    }

    if (
      adjustBatchId &&
      !skuBatches.some((batch) => batch.batchId === adjustBatchId)
    ) {
      return { error: "调整批次无效，请刷新盘点数据" };
    }

    const countKey = `sku:${productId}:${skuId}`;
    if (seenCounts.has(countKey)) {
      return { error: "盘点明细重复" };
    }
    seenCounts.add(countKey);

    const normalized = { productId, skuId, actualQuantity };
    const details = normalizeStockCheckNotesAndEvidence(count);
    if (details.error) return details;
    Object.assign(normalized, details.details);
    if (adjustBatchId) normalized.adjustBatchId = adjustBatchId;
    let batchQuantities;
    if (Array.isArray(count.batchQuantities)) {
      const seenBatches = new Set();
      batchQuantities = [];
      for (const batchCount of count.batchQuantities) {
        const batchId =
          batchCount && typeof batchCount.batchId === "string"
            ? batchCount.batchId.trim()
            : "";
        const batch = skuBatches.find((item) => item.batchId === batchId);
        const quantity = Number(batchCount?.actualQuantity);
        if (
          !batch ||
          seenBatches.has(batchId) ||
          !Number.isSafeInteger(quantity) ||
          quantity < 0 ||
          quantity > 999999999
        ) {
          return { error: "批次实盘数量无效" };
        }
        seenBatches.add(batchId);
        batchQuantities.push({ batchId, actualQuantity: quantity });
      }
      if (
        seenBatches.size !== skuBatches.length ||
        (skuBatches.length > 0 &&
          batchQuantities.reduce((total, entry) => total + entry.actualQuantity, 0) !==
            actualQuantity)
      ) {
        return { error: "批次数量合计必须等于实盘总数量" };
      }
    } else if (skuBatches.length) {
      batchQuantities = allocateStockCheckQuantity(
        skuBatches,
        actualQuantity,
        adjustBatchId,
      );
    } else {
      batchQuantities = [];
    }
    normalized.batchQuantities = batchQuantities;
    if (skuBatches.length === 0 && actualQuantity > 0) {
      const batchNo =
        typeof count.batchNo === "string" ? count.batchNo.trim() : "";
      const expiryDate =
        typeof count.expiryDate === "string" ? count.expiryDate.trim() : "";
      if (batchNo.length > 64) {
        return { error: "批次号最多可输入 64 个字符" };
      }
      if (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
        return { error: "到期日期格式无效" };
      }
      if (snapshot.requiresExpiry && !expiryDate) {
        return { error: `${snapshot.name}需要填写新增批次的到期日期` };
      }
      normalized.newBatch = true;
      normalized.batchNo = batchNo;
      normalized.expiryDate = expiryDate;
    }
    normalizedCounts.push(normalized);
  }
  return { counts: normalizedCounts };
}

async function getProductIdsForGroup(productCollection, tenantId, groupId) {
  const groupedProducts = await getAllQueryData(
    productCollection.where({ tenantId, groupId }).field({ _id: true }),
  );
  const categorizedProducts = await getAllQueryData(
    productCollection.where({ tenantId, categoryId: groupId }).field({ _id: true }),
  );
  return [
    ...new Set(
      [...groupedProducts, ...categorizedProducts].map((product) => product._id),
    ),
  ];
}

function addDaysToDate(dateString, days) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
  if (!match || !Number.isSafeInteger(days) || days <= 0) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return "";
  }
  date.setUTCDate(date.getUTCDate() + days);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

const success = (data, msg = "操作成功") => ({ code: 200, msg, data });
const failure = (code, msg) => ({ code, msg });

function getOpenId() {
  const context = cloud.getWXContext();
  return context.FROM_OPENID || context.OPENID || "";
}

async function getCreatedByName(openid) {
  const result = await db
    .collection(USER_COLLECTION)
    .where({ openid })
    .limit(1)
    .get();
  const profileName = result.data[0]?.profileName;
  return typeof profileName === "string" && profileName.trim()
    ? profileName.trim()
    : "微信用户";
}


function toStockRecord(record) {
  const type =
    record.type === "outbound" || record.type === "transfer"
      ? record.type
      : "inbound";
  return {
    recordId: record._id,
    documentCode: record.documentCode || "",
    miniCodeFileId:
      typeof record.miniCodeFileId === "string" &&
      record.miniCodeFileId.startsWith("cloud://")
        ? record.miniCodeFileId
        : "",
    date: record.date || "",
    title: record.title || "",
    supplier: record.supplier || "",
    warehouse: record.warehouse || "",
    sourceWarehouse: record.sourceWarehouse || "",
    destinationWarehouse: record.destinationWarehouse || "",
    recorder: record.recorder || "",
    recorderId: record.recorderId || "",
    ...(type === "outbound" && typeof record.trackingNumber === "string"
      ? { trackingNumber: record.trackingNumber }
      : {}),
    items: Array.isArray(record.items) ? record.items : [],
    ...(Array.isArray(record.packages) && record.packages.length > 0
      ? {
          packages: record.packages
            .filter(
              (item) =>
                item &&
                typeof item.packageId === "string" &&
                typeof item.packageName === "string" &&
                Number.isSafeInteger(Number(item.quantity)) &&
                Number(item.quantity) > 0,
            )
            .map((item) => ({
              packageId: item.packageId,
              packageCode:
                typeof item.packageCode === "string" ? item.packageCode : "",
              packageName: item.packageName,
              groupName:
                typeof item.groupName === "string" ? item.groupName : "",
              quantity: Number(item.quantity),
            })),
        }
      : {}),
    totalQuantity: Number(record.totalQuantity || 0),
    type,
    status: record.status || "completed",
    createdAt: Number(record.createdAt || 0),
    imageFileIds: Array.isArray(record.imageFileIds)
      ? record.imageFileIds.filter(
          (fileId) => typeof fileId === "string" && fileId.startsWith("cloud://"),
        )
      : [],
    notes: record.notes || "",
  };
}


module.exports = {
  cloud,
  db,
  _,
  crypto,
  USER_COLLECTION,
  LOGIN_COLLECTION,
  TENANT_COLLECTION,
  MEMBER_COLLECTION,
  INVITE_COLLECTION,
  TENANT_ROLE_COLLECTION,
  ITEM_COLLECTION,
  GROUP_COLLECTION,
  OPTION_COLLECTION,
  CONTACT_COLLECTION,
  WAREHOUSE_COLLECTION,
  WAREHOUSE_LOCATION_COLLECTION,
  RECORD_COLLECTION,
  BATCH_COLLECTION,
  CHECK_COLLECTION,
  MOVEMENT_COLLECTION,
  APPROVAL_COLLECTION,
  SETTING_COLLECTION,
  PACKAGE_COLLECTION,
  FIXED_STOCK_TYPES,
  getShanghaiDatePrefix,
  createSkuId,
  makeStockDocumentCode,
  isBarcodeTaken,
  isCodeTaken,
  generateUniqueBarcode,
  parseOptionalPrice,
  ensureCollection,
  makeStockMovement,
  addStockMovement,
  isWarehouseLocationManagementEnabled,
  getActiveWarehouseLocation,
  backfillProductStockMovements,
  getAllQueryData,
  buildStockCheckSnapshots,
  normalizeActiveStockCheck,
  getActiveStockChecks,
  getActiveStockCheck,
  findConflictingStockCheck,
  toActiveStockCheck,
  allocateStockCheckQuantity,
  normalizeStockCheckNotesAndEvidence,
  normalizeStockCheckCounts,
  getProductIdsForGroup,
  addDaysToDate,
  success,
  failure,
  getOpenId,
  getCreatedByName,
  toStockRecord,
};
