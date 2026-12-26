"use strict";

const {
  cloud,
  db,
  _,
  crypto,
  ITEM_COLLECTION,
  RECORD_COLLECTION,
  CHECK_COLLECTION,
  BATCH_COLLECTION,
  MOVEMENT_COLLECTION,
  SETTING_COLLECTION,
  ensureCollection,
  getAllQueryData,
  success,
  failure,
  toStockRecord,
  makeStockDocumentCode
} = require("../shared");

const STOCK_MINIPROGRAM_APP_ID = "wx0237e111fe4b9779";

async function handleStockHistoryAction({ action, event, openid, tenantId, member, data }) {
  if (action === "getPublicStockDocument") {
    const code = typeof data.code === "string" ? data.code.trim() : "";
    if (!/^[RC][a-f0-9]{30}$/i.test(code)) {
      return failure(400, "单据码无效");
    }

    const isStockCheck = code.startsWith("C");
    const collectionName = isStockCheck ? CHECK_COLLECTION : RECORD_COLLECTION;
    await ensureCollection(collectionName);
    const result = await db
      .collection(collectionName)
      .where({ documentCode: code })
      .limit(1)
      .get();
    const document = result.data[0];
    if (!document || document.documentCodeVersion !== 2) {
      return failure(404, "单据不存在或已失效");
    }

    if (!isStockCheck) {
      return success({
        kind: "record",
        record: { ...toStockRecord(document), miniCodeFileId: "" },
      });
    }

    return success({
      kind: "stock-check",
      check: {
        checkId: document._id,
        mode: document.mode,
        status: document.status,
        warehouse: document.warehouse || "",
        selectedProductIds: [],
        items: (Array.isArray(document.items) ? document.items : []).map(
          (item) => ({
            productId: item.productId || "",
            name: item.name || "",
            unit: item.unit || "",
            quantity: Number(item.quantity || 0),
            skus: (Array.isArray(item.skus) ? item.skus : []).map((sku) => ({
              skuId: sku.skuId || "",
              name: sku.name || "",
              quantity: Number(sku.quantity || 0),
            })),
          }),
        ),
        counts: (Array.isArray(document.counts) ? document.counts : []).map(
          (count) => ({
            productId: count.productId || "",
            skuId: count.skuId || "",
            actualQuantity: Number(count.actualQuantity || 0),
            notes: count.notes || "",
            evidenceFileIds: (Array.isArray(count.evidenceFileIds)
              ? count.evidenceFileIds
              : []
            ).filter(
              (fileId) =>
                typeof fileId === "string" && fileId.startsWith("cloud://"),
            ),
          }),
        ),
        legacyCounts: (Array.isArray(document.legacyCounts)
          ? document.legacyCounts
          : []
        ).map((count) => ({
          productId: count.productId || "",
          skuId: count.skuId || "",
          actualQuantity: Number(count.actualQuantity || 0),
          notes: count.notes || "",
          evidenceFileIds: (Array.isArray(count.evidenceFileIds)
            ? count.evidenceFileIds
            : []
          ).filter(
            (fileId) =>
              typeof fileId === "string" && fileId.startsWith("cloud://"),
          ),
        })),
        notes: document.notes || "",
        evidenceFileIds: (Array.isArray(document.evidenceFileIds)
          ? document.evidenceFileIds
          : []
        ).filter(
          (fileId) =>
            typeof fileId === "string" && fileId.startsWith("cloud://"),
        ),
        createdByName: document.createdByName || "",
        createdAt: document.createdAt || 0,
        completedAt: document.completedAt || 0,
      },
    });
  }

  if (action === "getStockMiniCode") {
    if (data.kind !== "stock-check" && data.kind !== "stock-record") {
      return failure(400, "单据类型无效");
    }
    const kind = data.kind;
    const documentId =
      typeof data.documentId === "string" ? data.documentId.trim() : "";
    if (!documentId) return failure(400, "单据编号无效");

    const collectionName =
      kind === "stock-check" ? CHECK_COLLECTION : RECORD_COLLECTION;
    await ensureCollection(collectionName);
    const result = await db
      .collection(collectionName)
      .where({ _id: documentId, tenantId })
      .limit(1)
      .get();
    const document = result.data[0];
    if (!document) return failure(404, "单据不存在");

    const existingCode =
      typeof document.documentCode === "string" ? document.documentCode : "";
    const isCurrentCode =
      document.documentCodeVersion === 2 &&
      new RegExp(`^${kind === "stock-check" ? "C" : "R"}[a-f0-9]{30}$`, "i").test(existingCode);
    const scene =
      isCurrentCode
        ? existingCode
        : makeStockDocumentCode(kind);
    const hasCachedCode =
      isCurrentCode &&
      document.miniCodeAppId === STOCK_MINIPROGRAM_APP_ID &&
      typeof document.miniCodeFileId === "string" &&
      document.miniCodeFileId.startsWith("cloud://");

    let fileId = hasCachedCode ? document.miniCodeFileId : "";
    if (!hasCachedCode) {
      const page =
        kind === "stock-check"
          ? "pages/stock/check/detail/index"
          : "pages/stock/record-detail/index";
      const codeResult = await cloud.openapi({
        appid: STOCK_MINIPROGRAM_APP_ID,
      }).wxacode.getUnlimited({
        scene,
        page,
        width: 430,
        checkPath: false,
        envVersion: "trial",
      });
      const uploadResult = await cloud.uploadFile({
        cloudPath: `st/stock-document-codes/${scene}.png`,
        fileContent: codeResult.buffer,
      });
      fileId = uploadResult.fileID;
      if (typeof fileId !== "string" || !fileId.startsWith("cloud://")) {
        throw new Error("小程序码上传后未返回文件 ID");
      }
      await db.collection(collectionName).doc(documentId).update({
        data: {
          documentCode: scene,
          documentCodeVersion: 2,
          miniCodeFileId: fileId,
          miniCodeAppId: STOCK_MINIPROGRAM_APP_ID,
        },
      });
    }
    return success({ documentCode: scene, fileId });
  }

  if (action === "getStockPrintSettings") {
    await ensureCollection(SETTING_COLLECTION);
    const result = await db
      .collection(SETTING_COLLECTION)
      .where({ openid, key: "stock-print" })
      .limit(1)
      .get();
    return success({ settings: result.data[0]?.value || null });
  }

  if (action === "saveStockPrintSettings") {
    const settings = normalizeStockPrintSettings(data.settings);
    if (!settings) {
      return failure(400, "打印设置无效");
    }

    await ensureCollection(SETTING_COLLECTION);
    const collection = db.collection(SETTING_COLLECTION);
    const result = await collection
      .where({ openid, key: "stock-print" })
      .limit(1)
      .get();
    const updatedAt = Date.now();
    if (result.data[0]) {
      await collection.doc(result.data[0]._id).update({
        data: { value: settings, updatedAt },
      });
    } else {
      await collection.add({
        data: {
          openid,
          key: "stock-print",
          value: settings,
          createdAt: updatedAt,
          updatedAt,
        },
      });
    }
    return success({ settings }, "打印设置已保存");
  }

  if (action === "createStockRecordShare" || action === "revokeStockRecordShare") {
    const recordId = typeof data.recordId === "string" ? data.recordId.trim() : "";
    if (!recordId) {
      return failure(400, "单据编号无效");
    }
    await ensureCollection(RECORD_COLLECTION);
    const result = await db
      .collection(RECORD_COLLECTION)
      .where({ _id: recordId, tenantId })
      .limit(1)
      .get();
    const record = result.data[0];
    if (!record) {
      return failure(404, "单据不存在");
    }

    if (action === "revokeStockRecordShare") {
      await db.collection(RECORD_COLLECTION).doc(recordId).update({
        data: { shareToken: "" },
      });
      return success({ shareToken: "" }, "单据分享已关闭");
    }

    const shareToken =
      typeof record.shareToken === "string" &&
      /^[a-f0-9]{48}$/.test(record.shareToken)
        ? record.shareToken
        : crypto.randomBytes(24).toString("hex");
    if (shareToken !== record.shareToken) {
      await db.collection(RECORD_COLLECTION).doc(recordId).update({
        data: { shareToken },
      });
    }
    return success({ shareToken }, "单据分享链接已准备");
  }

  if (action === "resolveStockScan") {
    const scannedCode = typeof data.code === "string" ? data.code.trim() : "";
    if (!scannedCode) return failure(400, "扫码内容不能为空");
    const code = decodeStockDocumentBarcode(scannedCode) || scannedCode;

    await ensureCollection(RECORD_COLLECTION);
    const recordResult = await db
      .collection(RECORD_COLLECTION)
      .where({ tenantId, _id: code })
      .limit(1)
      .get();
    if (recordResult.data[0]) {
      return success({
        kind: "record",
        recordId: recordResult.data[0]._id,
      });
    }
    const codedRecordResult = await db
      .collection(RECORD_COLLECTION)
      .where({ tenantId, documentCode: code })
      .limit(1)
      .get();
    if (codedRecordResult.data[0]) {
      return success({
        kind: "record",
        recordId: codedRecordResult.data[0]._id,
      });
    }
    if (code.startsWith("C")) {
      await ensureCollection(CHECK_COLLECTION);
      const checkResult = await db
        .collection(CHECK_COLLECTION)
        .where({ tenantId, documentCode: code })
        .limit(1)
        .get();
      if (checkResult.data[0]) {
        return success({
          kind: "stock-check",
          checkId: checkResult.data[0]._id,
        });
      }
    }

    const productResult = await db
      .collection(ITEM_COLLECTION)
      .where(
        _.and([
          { tenantId },
          _.or([
            { code },
            { barcode: code },
            { "skus.code": code },
            { "skus.barcode": code },
          ]),
        ]),
      )
      .limit(2)
      .get();
    const activeProducts = (productResult.data || []).filter(
      (item) => item.isDelisted !== true,
    );
    if (activeProducts.length > 1) {
      return success({ kind: "ambiguous" });
    }
    if (activeProducts[0]) {
      return success({
        kind: "product",
        productId: activeProducts[0]._id,
      });
    }
    return success({ kind: "notFound" });
  }

  if (action === "listStockRecords") {
    await ensureCollection(RECORD_COLLECTION);
    const requestedPage = Number(data.page);
    if (Number.isSafeInteger(requestedPage) && requestedPage > 0) {
      const [countResult, result] = await Promise.all([
        db.collection(RECORD_COLLECTION).where({ tenantId }).count(),
        db.collection(RECORD_COLLECTION)
          .where({ tenantId })
          .orderBy("createdAt", "desc")
          .skip((requestedPage - 1) * 100)
          .limit(100)
          .get(),
      ]);
      return success({
        records: result.data.map(toStockRecord),
        total: countResult.total,
        page: requestedPage,
        pageSize: 100,
      });
    }
    const result = await db
      .collection(RECORD_COLLECTION)
      .where({ tenantId })
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();
    const records = result.data.map(toStockRecord);
    return success({ records });
  }

  if (action === "getStockRecord") {
    const recordId = typeof data.recordId === "string" ? data.recordId.trim() : "";
    if (!recordId) return failure(400, "单据编号无效");
    await ensureCollection(RECORD_COLLECTION);
    const result = await db
      .collection(RECORD_COLLECTION)
      .where({ _id: recordId, tenantId })
      .limit(1)
      .get();
    if (!result.data[0]) return failure(404, "单据不存在");
    return success({ record: toStockRecord(result.data[0]) });
  }

  if (action === "listProductStockMovements") {
    const productId = typeof data.productId === "string" ? data.productId.trim() : "";
    const batchId = typeof data.batchId === "string" ? data.batchId.trim() : "";
    const skuId = typeof data.skuId === "string" ? data.skuId.trim() : null;
    const warehouse = typeof data.warehouse === "string" ? data.warehouse.trim() : "";
    const requestedPage = Number(data.page);
    if (!productId) return failure(400, "商品 ID 无效");
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;
    const pageSize = 50;

    await ensureCollection(MOVEMENT_COLLECTION);
    const filter = { tenantId, productId };
    if (batchId) filter.batchId = batchId;
    if (skuId !== null) filter.skuId = skuId;
    if (warehouse) filter.warehouse = warehouse;
    const [countResult, result] = await Promise.all([
      db.collection(MOVEMENT_COLLECTION).where(filter).count(),
      db.collection(MOVEMENT_COLLECTION)
        .where(filter)
        .orderBy("createdAt", "desc")
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .get(),
    ]);
    const productResult = await db.collection(ITEM_COLLECTION)
      .where({ _id: productId, tenantId })
      .limit(1)
      .get();
    const productSkus = Array.isArray(productResult.data[0]?.skus)
      ? productResult.data[0].skus
      : [];
    const skus = productSkus.length
      ? productSkus.map((sku) => ({
          skuId: sku.skuId || "",
          name: sku.name || "默认规格",
        }))
      : [{ skuId: "", name: "默认规格" }];
    const movements = result.data.map((entry) => ({
      movementId: entry._id,
      recordId: entry.sourceId || "",
      productId: entry.productId,
      productName: entry.productName || "",
      skuId: entry.skuId || "",
      skuName: entry.skuName || "默认规格",
      type: entry.movementType,
      title: entry.title || "",
      warehouse: entry.warehouse || "",
      date: entry.date || "",
      createdAt: Number(entry.createdAt || 0),
      quantity: Number(entry.quantityDelta || 0),
      ...(Number.isFinite(Number(entry.beforeQuantity))
        ? { beforeQuantity: Number(entry.beforeQuantity) }
        : {}),
      ...(Number.isFinite(Number(entry.afterQuantity))
        ? { afterQuantity: Number(entry.afterQuantity) }
        : {}),
      unit: entry.unit || "",
      recorder: entry.recorder || entry.createdByName || "",
      batchId: entry.batchId || "",
      batchNo: entry.batchNo || "",
      batchDetails: entry.batchNo ? [entry.batchNo] : [],
      notes: entry.notes || "",
    }));
    return success({
      movements,
      skus,
      total: Number(countResult.total || 0),
      page,
      pageSize,
    });
  }

  if (action === "listStockBatches") {
    await ensureCollection(BATCH_COLLECTION);
    const productId =
      typeof data.productId === "string" ? data.productId.trim() : "";
    const skuId =
      typeof data.skuId === "string" ? data.skuId.trim() : "";
    const warehouse =
      typeof data.warehouse === "string" ? data.warehouse.trim() : "";
    const expiryDateFrom =
      typeof data.expiryDateFrom === "string" ? data.expiryDateFrom.trim() : "";
    const expiryDateTo =
      typeof data.expiryDateTo === "string" ? data.expiryDateTo.trim() : "";
    if (productId) {
      const productResult = await db
        .collection(ITEM_COLLECTION)
        .where({ _id: productId, tenantId })
        .limit(1)
        .get();
      if (!productResult.data[0] || productResult.data[0].isDelisted === true) {
        return failure(404, "商品不存在或已下架");
      }
    }
    const batchFilter = { tenantId };
    if (productId) batchFilter.productId = productId;
    if (skuId) batchFilter.skuId = skuId;
    if (warehouse) batchFilter.warehouse = warehouse;
    if (expiryDateFrom || expiryDateTo) {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(expiryDateFrom) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(expiryDateTo) ||
        expiryDateFrom > expiryDateTo
      ) {
        return failure(400, "批次有效期范围无效");
      }
      batchFilter.expiryDate = _.gte(expiryDateFrom).and(_.lte(expiryDateTo));
      batchFilter.remainingQuantity = _.gt(0);
    }
    const batchData = await getAllQueryData(
      db
        .collection(BATCH_COLLECTION)
        .where(batchFilter)
        .orderBy("createdAt", "desc"),
    );
    const batches = batchData.map((batch) => ({
      batchId: batch._id,
      productId: batch.productId,
      skuId: batch.skuId || "",
      skuName: batch.skuName || "",
      productName: batch.productName || "",
      productCode: batch.productCode || "",
      batchNo: batch.batchNo || "",
      warehouse: batch.warehouse || "",
      inboundDate: batch.inboundDate || "",
      productionDate: batch.productionDate || "",
      shelfLifeDays: Number(batch.shelfLifeDays || 0),
      expiryDate: batch.expiryDate || "",
      initialQuantity: Number(batch.initialQuantity || 0),
      remainingQuantity: Number(batch.remainingQuantity || 0),
      inboundRecordId: batch.inboundRecordId || "",
      status: batch.status || "active",
      createdAt: Number(batch.createdAt || 0),
      updatedAt: Number(batch.updatedAt || 0),
    }));
    return success({ batches });
  }

  return null;
}

function decodeStockDocumentBarcode(value) {
  const match = /^([89])(\d{37})$/.exec(value);
  if (!match) return "";

  const decimalDigits = Array.from(match[2], Number);
  let hex = "";
  while (decimalDigits.some((digit) => digit !== 0)) {
    let remainder = 0;
    for (let index = 0; index < decimalDigits.length; index += 1) {
      const current = remainder * 10 + decimalDigits[index];
      decimalDigits[index] = Math.floor(current / 16);
      remainder = current % 16;
    }
    hex = remainder.toString(16) + hex;
    while (decimalDigits.length > 1 && decimalDigits[0] === 0) {
      decimalDigits.shift();
    }
  }
  if (hex.length > 30) return "";

  return `${match[1] === "8" ? "R" : "C"}${hex.padStart(30, "0")}`;
}

function normalizeStockPrintSettings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const copyTypes = ["inbound", "outbound", "transfer", "stockCheck"];
  const allowedPaperFormats = ["form-241x140", "receipt-58", "receipt-88"];
  const incomingPaperFormats =
    value.paperFormatByType &&
    typeof value.paperFormatByType === "object" &&
    !Array.isArray(value.paperFormatByType)
      ? value.paperFormatByType
      : {};
  const legacyPaperFormat = allowedPaperFormats.includes(value.paperFormat)
    ? value.paperFormat
    : undefined;
  const paperFormatByType = {};
  for (const type of copyTypes) {
    const paperFormat =
      incomingPaperFormats[type] !== undefined
        ? incomingPaperFormats[type]
        : legacyPaperFormat;
    if (!allowedPaperFormats.includes(paperFormat)) return null;
    paperFormatByType[type] = paperFormat;
  }

  return { paperFormatByType };
}

module.exports = handleStockHistoryAction;
