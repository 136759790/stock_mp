"use strict";

const {
  cloud,
  db,
  _,
  ITEM_COLLECTION,
  GROUP_COLLECTION,
  BATCH_COLLECTION,
  createSkuId,
  isBarcodeTaken,
  isCodeTaken,
  generateUniqueBarcode,
  parseOptionalPrice,
  ensureCollection,
  getAllQueryData,
  getProductIdsForGroup,
  success,
  failure,
  getCreatedByName
} = require("../shared");

async function handleProductAction({ action, event, openid, tenantId, member, data }) {
  if (action === "listInventory") {
    const result = await db
      .collection(ITEM_COLLECTION)
      .where({ tenantId })
      .orderBy("updatedAt", "desc")
      .limit(100)
      .get();
    const warehouse =
      typeof data.warehouse === "string" ? data.warehouse.trim() : "";
    if (!warehouse) {
      return success({ items: result.data });
    }

    await ensureCollection(BATCH_COLLECTION);
    const batches = await getAllQueryData(
      db
        .collection(BATCH_COLLECTION)
        .where({
          tenantId,
          warehouse,
          remainingQuantity: _.gt(0),
        })
        .orderBy("createdAt", "desc"),
    );
    const quantitiesByProduct = new Map();
    const quantitiesBySku = new Map();
    for (const batch of batches) {
      if (batch.status && batch.status !== "active") continue;
      const qty = Number(batch.remainingQuantity || 0);
      quantitiesByProduct.set(
        batch.productId,
        (quantitiesByProduct.get(batch.productId) || 0) + qty,
      );
      if (batch.skuId) {
        const skuKey = `${batch.productId}::${batch.skuId}`;
        quantitiesBySku.set(skuKey, (quantitiesBySku.get(skuKey) || 0) + qty);
      }
    }
    return success({
      items: result.data.map((item) => ({
        ...item,
        quantity: quantitiesByProduct.get(item._id) || 0,
        ...(Array.isArray(item.skus)
          ? {
              skus: item.skus.map((sku) => ({
                ...sku,
                quantity: quantitiesBySku.get(`${item._id}::${sku.skuId}`) || 0,
              })),
            }
          : {}),
      })),
    });
  }

  if (action === "listProductGroups") {
    const result = await db
      .collection(GROUP_COLLECTION)
      .where({ tenantId })
      .orderBy("name", "asc")
      .limit(100)
      .get();
    return success({
      groups: result.data.map((group) => ({
        groupId: group._id,
        name: group.name,
        parentId: group.parentId || "",
      })),
    });
  }

  if (action === "getInventoryItem") {
    const productId =
      typeof data.productId === "string" ? data.productId.trim() : "";
    if (!productId) {
      return failure(400, "商品 ID 无效");
    }
    const result = await db
      .collection(ITEM_COLLECTION)
      .where({ _id: productId, tenantId })
      .limit(1)
      .get();
    if (!result.data[0]) {
      return failure(404, "商品不存在");
    }
    return success({ item: result.data[0] });
  }

  if (action === "createProductGroup") {
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const parentId =
      typeof data.parentId === "string" ? data.parentId.trim() : "";
    if (!name || name.length > 40) {
      return failure(400, "分组名称长度须为 1 至 40 个字符");
    }

    if (parentId) {
      const parentResult = await db
        .collection(GROUP_COLLECTION)
        .where({ _id: parentId, tenantId })
        .limit(1)
        .get();
      const parent = parentResult.data[0];
      if (!parent || parent.parentId) {
        return failure(400, "一级类别不存在");
      }
    }

    const groups = await db
      .collection(GROUP_COLLECTION)
      .where({ tenantId })
      .limit(100)
      .get();
    const duplicate = groups.data.some(
      (group) =>
        (group.parentId || "") === parentId &&
        group.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    );
    if (duplicate) {
      return failure(409, "该分组名称已存在");
    }

    const createdByName = await getCreatedByName(openid);
    const group = {
      tenantId,
      name,
      parentId,
      createdBy: openid,
      createdByName,
      createdAt: Date.now(),
    };
    const result = await db.collection(GROUP_COLLECTION).add({ data: group });
    return success(
      { group: { groupId: result._id, name, parentId } },
      "分组创建成功",
    );
  }

  if (action === "updateProductGroup") {
    const groupId = typeof data.groupId === "string" ? data.groupId.trim() : "";
    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (!groupId || !name || name.length > 40) {
      return failure(400, "分组 ID 或名称无效");
    }

    const groupResult = await db
      .collection(GROUP_COLLECTION)
      .where({ _id: groupId, tenantId })
      .limit(1)
      .get();
    const group = groupResult.data[0];
    if (!group) {
      return failure(404, "商品分组不存在");
    }

    const groups = await db
      .collection(GROUP_COLLECTION)
      .where({ tenantId })
      .limit(100)
      .get();
    const parentId = group.parentId || "";
    const duplicate = groups.data.some(
      (candidate) =>
        candidate._id !== groupId &&
        (candidate.parentId || "") === parentId &&
        candidate.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    );
    if (duplicate) {
      return failure(409, "同级商品分组名称已存在");
    }

    const transaction = await db.startTransaction();
    try {
      const now = Date.now();
      await transaction.collection(GROUP_COLLECTION).doc(groupId).update({
        data: { name, updatedAt: now },
      });
      const productIds = await getProductIdsForGroup(
        transaction.collection(ITEM_COLLECTION),
        tenantId,
        groupId,
      );
      for (const productId of productIds) {
        await transaction.collection(ITEM_COLLECTION).doc(productId).update({
          data: { groupName: name, updatedAt: now },
        });
      }
      await transaction.commit();
      return success(
        { group: { groupId, name, parentId } },
        "商品分组已更新",
      );
    } catch (error) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("商品分组更新事务回滚失败", rollbackError);
      }
      throw error;
    }
  }

  if (action === "deleteProductGroup") {
    const groupId = typeof data.groupId === "string" ? data.groupId.trim() : "";
    if (!groupId) {
      return failure(400, "商品分组 ID 无效");
    }

    const groupResult = await db
      .collection(GROUP_COLLECTION)
      .where({ _id: groupId, tenantId })
      .limit(1)
      .get();
    if (!groupResult.data[0]) {
      return failure(404, "商品分组不存在");
    }

    const [childrenResult, productIds] = await Promise.all([
      db
        .collection(GROUP_COLLECTION)
        .where({ tenantId, parentId: groupId })
        .count(),
      getProductIdsForGroup(db.collection(ITEM_COLLECTION), tenantId, groupId),
    ]);
    const childCount = Number(childrenResult.total || 0);
    const productCount = productIds.length;
    if (childCount > 0 || productCount > 0) {
      const blockers = [];
      if (productCount > 0) blockers.push(`${productCount} 个商品正在引用`);
      if (childCount > 0) blockers.push(`还有 ${childCount} 个子分组`);
      return failure(
        409,
        `无法删除：${blockers.join("，")}。请先调整商品分组并处理子分组`,
      );
    }

    await db.collection(GROUP_COLLECTION).doc(groupId).remove();
    return success({ deleted: true }, "商品分组已删除");
  }

  if (action === "createInventoryItem") {
    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (!name || name.length > 40) {
      return failure(400, "商品名称长度须为 1 至 40 个字符");
    }

    const stringFields = [
      ["specification", 80, "规格"],
      ["location", 100, "存放位置"],
      ["notes", 500, "备注"],
      ["unit", 20, "计量单位"],
      ["code", 64, "商品编码"],
      ["parentUnit", 20, "父级单位"],
    ];
    const itemFields = {};
    for (const [field, maxLength, label] of stringFields) {
      const value = data[field] === undefined ? "" : data[field];
      if (typeof value !== "string" || value.length > maxLength) {
        return failure(400, `${label}最多可输入 ${maxLength} 个字符`);
      }
      itemFields[field] = value.trim();
    }
    if (!itemFields.unit) {
      itemFields.unit = "件";
    }

    let price;
    if (data.price !== undefined && data.price !== null && data.price !== "") {
      price = typeof data.price === "number" ? data.price : Number(data.price);
      if (
        !Number.isFinite(price) ||
        price < 0 ||
        price > 999999999.99 ||
        Math.abs(price * 100 - Math.round(price * 100)) > 1e-8
      ) {
        return failure(400, "商品价格格式无效或最多保留两位小数");
      }
      itemFields.price = Math.round(price * 100) / 100;
    }

    for (const [field, label] of [
      ["purchasePrice", "入库参考价"],
      ["salePrice", "出库参考价"],
    ]) {
      if (data[field] !== undefined && data[field] !== null && data[field] !== "") {
        const value =
          typeof data[field] === "number" ? data[field] : Number(data[field]);
        if (
          !Number.isFinite(value) ||
          value < 0 ||
          value > 999999999.99 ||
          Math.abs(value * 100 - Math.round(value * 100)) > 1e-8
        ) {
          return failure(400, `${label}格式无效或最多保留两位小数`);
        }
        itemFields[field] = Math.round(value * 100) / 100;
      }
    }

    const requiresExpiry =
      data.requiresExpiry === undefined ? false : data.requiresExpiry;
    if (typeof requiresExpiry !== "boolean") {
      return failure(400, "到期日期管理开关格式无效");
    }

    const lowStockThreshold =
      data.lowStockThreshold === undefined || data.lowStockThreshold === ""
        ? 1
        : Number(data.lowStockThreshold);
    if (
      !Number.isSafeInteger(lowStockThreshold) ||
      lowStockThreshold < 0 ||
      lowStockThreshold > 999999999
    ) {
      return failure(400, "最低库存预警数量格式无效");
    }

    let highStockThreshold =
      data.highStockThreshold === undefined ||
      data.highStockThreshold === null ||
      data.highStockThreshold === ""
        ? 9999
        : Number(data.highStockThreshold);
    if (data.highStockThreshold !== undefined &&
        data.highStockThreshold !== null &&
        data.highStockThreshold !== "") {
      if (
        !Number.isSafeInteger(highStockThreshold) ||
        highStockThreshold < 0 ||
        highStockThreshold > 999999999
      ) {
        return failure(400, "最高库存预警数量格式无效");
      }
      if (highStockThreshold < lowStockThreshold) {
        return failure(400, "最高预警不能小于最低预警");
      }
    }

    let unitConversionRate;
    if (itemFields.parentUnit) {
      unitConversionRate =
        data.unitConversionRate === undefined
          ? NaN
          : Number(data.unitConversionRate);
      if (
        !Number.isFinite(unitConversionRate) ||
        unitConversionRate <= 0
      ) {
        return failure(400, "换算比率格式无效");
      }
    }

    if (
      data.imageFileId !== undefined &&
      (typeof data.imageFileId !== "string" ||
        (data.imageFileId && !data.imageFileId.startsWith("cloud://")))
    ) {
      return failure(400, "商品图片文件 ID 无效");
    }
    if (data.imageFileId) {
      itemFields.imageFileId = data.imageFileId;
    }

    if (data.barcode !== undefined && typeof data.barcode !== "string") {
      return failure(400, "商品条码格式无效");
    }
    let barcode = typeof data.barcode === "string" ? data.barcode.trim() : "";
    if (barcode.length > 64) {
      return failure(400, "商品条码最多可输入 64 个字符");
    }

    const groupId = typeof data.groupId === "string" ? data.groupId : "";
    let groupName = "";
    if (groupId) {
      const groupResult = await db
        .collection(GROUP_COLLECTION)
        .where({ _id: groupId, tenantId })
        .limit(1)
        .get();
      const group = groupResult.data[0];
      if (!group) {
        return failure(400, "所选分组不存在");
      }
      groupName = group.name;
    }

    const reservedBarcodes = new Set();
    const reservedCodes = new Set();

    if (!barcode) {
      barcode = await generateUniqueBarcode(tenantId, reservedBarcodes);
    } else {
      if (await isBarcodeTaken(tenantId, barcode, reservedBarcodes)) {
        return failure(409, "该商品条码已存在");
      }
      reservedBarcodes.add(barcode);
    }

    let code = typeof itemFields.code === "string" ? itemFields.code.trim() : "";
    if (code) {
      if (await isCodeTaken(tenantId, code, reservedCodes)) {
        return failure(409, "该商品编码已存在");
      }
      reservedCodes.add(code);
    } else {
      const existingItems = await db
        .collection(ITEM_COLLECTION)
        .where({ tenantId })
        .field({ code: true })
        .limit(1000)
        .get();
      let maxSequence = 0;
      for (const item of existingItems.data || []) {
        const match =
          typeof item.code === "string"
            ? item.code.trim().match(/^SP(\d+)$/i)
            : null;
        if (match) {
          maxSequence = Math.max(maxSequence, Number(match[1]));
        }
      }

      for (let sequence = maxSequence + 1; sequence < maxSequence + 1001; sequence += 1) {
        const candidate = `SP${String(sequence).padStart(3, "0")}`;
        if (!(await isCodeTaken(tenantId, candidate, reservedCodes))) {
          code = candidate;
          reservedCodes.add(code);
          break;
        }
      }
      if (!code) {
        throw new Error("生成商品编码失败，请重试");
      }
    }
    itemFields.code = code;

    const skus = [];
    if (data.skus !== undefined) {
      if (!Array.isArray(data.skus)) {
        return failure(400, "商品规格格式无效");
      }
      if (data.skus.length > 50) {
        return failure(400, "单个商品最多可添加 50 个规格");
      }
      const skuNames = new Set();
      for (let index = 0; index < data.skus.length; index += 1) {
        const rawSku = data.skus[index];
        if (!rawSku || typeof rawSku !== "object") {
          return failure(400, "商品规格信息无效");
        }
        const skuName = typeof rawSku.name === "string" ? rawSku.name.trim() : "";
        if (!skuName || skuName.length > 40) {
          return failure(400, "规格名称长度须为 1 至 40 个字符");
        }
        const normalizedSkuName = skuName.toLocaleLowerCase();
        if (skuNames.has(normalizedSkuName)) {
          return failure(409, `规格名称重复：${skuName}`);
        }
        skuNames.add(normalizedSkuName);

        let skuCode = typeof rawSku.code === "string" ? rawSku.code.trim() : "";
        if (skuCode.length > 64) {
          return failure(400, `规格 ${skuName} 的编码最多可输入 64 个字符`);
        }
        if (skuCode) {
          if (await isCodeTaken(tenantId, skuCode, reservedCodes)) {
            return failure(409, `规格编码已存在：${skuCode}`);
          }
          reservedCodes.add(skuCode);
        } else if (data.skus.length === 1) {
          skuCode = code;
        } else {
          let seq = index + 1;
          while (true) {
            const candidate = `${code}-${String(seq).padStart(2, "0")}`;
            if (!(await isCodeTaken(tenantId, candidate, reservedCodes))) {
              skuCode = candidate;
              reservedCodes.add(skuCode);
              break;
            }
            seq += 1;
          }
        }

        let skuBarcode =
          typeof rawSku.barcode === "string" ? rawSku.barcode.trim() : "";
        if (skuBarcode.length > 64) {
          return failure(400, `规格 ${skuName} 的条码最多可输入 64 个字符`);
        }
        if (skuBarcode) {
          if (await isBarcodeTaken(tenantId, skuBarcode, reservedBarcodes)) {
            return failure(409, `规格条码已存在：${skuBarcode}`);
          }
          reservedBarcodes.add(skuBarcode);
        } else if (data.skus.length === 1) {
          skuBarcode = barcode;
        } else {
          skuBarcode = await generateUniqueBarcode(tenantId, reservedBarcodes);
        }

        const skuPurchase = parseOptionalPrice(rawSku.purchasePrice, `规格 ${skuName} 入库参考价`);
        if (skuPurchase.error) return failure(400, skuPurchase.error);
        const skuSale = parseOptionalPrice(rawSku.salePrice, `规格 ${skuName} 出库参考价`);
        if (skuSale.error) return failure(400, skuSale.error);

        const resolvedPurchase = skuPurchase.provided
          ? skuPurchase.value
          : itemFields.purchasePrice;
        const resolvedSale = skuSale.provided
          ? skuSale.value
          : itemFields.salePrice;

        skus.push({
          skuId: createSkuId(),
          name: skuName,
          code: skuCode,
          barcode: skuBarcode,
          ...(resolvedPurchase !== undefined ? { purchasePrice: resolvedPurchase } : {}),
          ...(resolvedSale !== undefined ? { salePrice: resolvedSale } : {}),
          lowStockThreshold,
          ...(highStockThreshold !== undefined ? { highStockThreshold } : {}),
          quantity: 0,
        });
      }
    }

    if (skus.length === 0) {
      skus.push({
        skuId: createSkuId(),
        name: itemFields.specification || "默认",
        code,
        barcode,
        ...(itemFields.purchasePrice !== undefined
          ? { purchasePrice: itemFields.purchasePrice }
          : {}),
        ...(itemFields.salePrice !== undefined
          ? { salePrice: itemFields.salePrice }
          : {}),
        lowStockThreshold,
        ...(highStockThreshold !== undefined ? { highStockThreshold } : {}),
        quantity: 0,
      });
    }

    const createdByName = await getCreatedByName(openid);
    const now = Date.now();
    const item = {
      tenantId,
      createdBy: openid,
      createdByName,
      name,
      barcode,
      groupId,
      groupName,
      ...itemFields,
      skus,
      requiresExpiry,
      lowStockThreshold,
      ...(highStockThreshold !== undefined ? { highStockThreshold } : {}),
      ...(unitConversionRate !== undefined ? { unitConversionRate } : {}),
      quantity: 0,
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection(ITEM_COLLECTION).add({ data: item });
    return success({ item: { _id: result._id, ...item } }, "商品创建成功");
  }

  if (action === "updateInventoryItem") {
    const productId =
      typeof data.productId === "string" ? data.productId.trim() : "";
    if (!productId) {
      return failure(400, "商品 ID 无效");
    }

    const itemResult = await db
      .collection(ITEM_COLLECTION)
      .where({ _id: productId, tenantId })
      .limit(1)
      .get();
    const existing = itemResult.data[0];
    if (!existing) {
      return failure(404, "商品不存在");
    }

    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (!name || name.length > 40) {
      return failure(400, "商品名称长度须为 1 至 40 个字符");
    }

    const itemFields = {};
    for (const [field, maxLength, label] of [
      ["specification", 80, "规格"],
      ["location", 100, "存放位置"],
      ["notes", 500, "备注"],
      ["unit", 20, "计量单位"],
      ["code", 64, "商品编码"],
      ["parentUnit", 20, "父级单位"],
    ]) {
      const value = data[field] === undefined ? existing[field] || "" : data[field];
      if (typeof value !== "string" || value.length > maxLength) {
        return failure(400, `${label}最多可输入 ${maxLength} 个字符`);
      }
      itemFields[field] = value.trim();
    }
    if (!itemFields.unit) itemFields.unit = "件";
    if (!itemFields.code) itemFields.code = existing.code || "";

    const requiresExpiry =
      data.requiresExpiry === undefined ? !!existing.requiresExpiry : data.requiresExpiry;
    if (typeof requiresExpiry !== "boolean") {
      return failure(400, "到期日期管理开关格式无效");
    }

    const lowStockThreshold =
      data.lowStockThreshold === undefined || data.lowStockThreshold === ""
        ? Number(existing.lowStockThreshold ?? 1)
        : Number(data.lowStockThreshold);
    if (
      !Number.isSafeInteger(lowStockThreshold) ||
      lowStockThreshold < 0 ||
      lowStockThreshold > 999999999
    ) {
      return failure(400, "最低库存预警数量格式无效");
    }

    let highStockThreshold;
    if (
      data.highStockThreshold === undefined
        ? existing.highStockThreshold !== undefined
        : data.highStockThreshold !== "" && data.highStockThreshold !== null
    ) {
      highStockThreshold =
        data.highStockThreshold === undefined
          ? Number(existing.highStockThreshold)
          : Number(data.highStockThreshold);
      if (
        !Number.isSafeInteger(highStockThreshold) ||
        highStockThreshold < 0 ||
        highStockThreshold > 999999999
      ) {
        return failure(400, "最高库存预警数量格式无效");
      }
      if (highStockThreshold < lowStockThreshold) {
        return failure(400, "最高预警不能小于最低预警");
      }
    }

    let unitConversionRate;
    if (itemFields.parentUnit) {
      unitConversionRate =
        data.unitConversionRate === undefined
          ? Number(existing.unitConversionRate)
          : Number(data.unitConversionRate);
      if (!Number.isFinite(unitConversionRate) || unitConversionRate <= 0) {
        return failure(400, "换算比率格式无效");
      }
    }

    const prices = {};
    for (const [field, label] of [
      ["purchasePrice", "入库参考价"],
      ["salePrice", "出库参考价"],
    ]) {
      const parsed = parseOptionalPrice(data[field], label);
      if (parsed.error) return failure(400, parsed.error);
      if (parsed.provided) prices[field] = parsed.value;
    }

    let barcode =
      typeof data.barcode === "string"
        ? data.barcode.trim()
        : existing.barcode || "";
    if (typeof data.barcode !== "string" && data.barcode !== undefined) {
      return failure(400, "商品条码格式无效");
    }
    if (!barcode) barcode = existing.barcode || "";
    if (barcode.length > 64) {
      return failure(400, "商品条码最多可输入 64 个字符");
    }

    const groupId = typeof data.groupId === "string" ? data.groupId.trim() : "";
    let groupName = "";
    if (groupId) {
      const groupResult = await db
        .collection(GROUP_COLLECTION)
        .where({ _id: groupId, tenantId })
        .limit(1)
        .get();
      const group = groupResult.data[0];
      if (!group) return failure(400, "所选分组不存在");
      groupName = group.name;
    }

    const existingSkus = Array.isArray(existing.skus) ? existing.skus : [];
    const rawSkus = data.skus === undefined ? existingSkus : data.skus;
    if (!Array.isArray(rawSkus) || rawSkus.length > 50) {
      return failure(400, "商品规格格式无效");
    }
    if (existingSkus.length && rawSkus.length < existingSkus.length) {
      return failure(400, "已有规格不可删除，以免影响历史库存记录");
    }

    const allItems = await getAllQueryData(
      db.collection(ITEM_COLLECTION).where({ tenantId }),
    );
    const otherItems = allItems.filter((item) => item._id !== productId);
    const otherCodes = new Set();
    const otherBarcodes = new Set();
    for (const item of otherItems) {
      if (item.code) otherCodes.add(item.code);
      if (item.barcode) otherBarcodes.add(item.barcode);
      for (const sku of Array.isArray(item.skus) ? item.skus : []) {
        if (sku.code) otherCodes.add(sku.code);
        if (sku.barcode) otherBarcodes.add(sku.barcode);
      }
    }
    if (otherCodes.has(itemFields.code)) {
      return failure(409, "该商品编码已存在");
    }
    if (otherBarcodes.has(barcode)) {
      return failure(409, "该商品条码已存在");
    }

    const skuNames = new Set();
    const skuCodes = new Set();
    const skuBarcodes = new Set();
    const usedSkuIds = new Set();
    const nextSkus = [];
    for (let index = 0; index < rawSkus.length; index += 1) {
      const rawSku = rawSkus[index];
      if (!rawSku || typeof rawSku !== "object") {
        return failure(400, "商品规格信息无效");
      }
      const oldSku = rawSku.skuId
        ? existingSkus.find((sku) => sku.skuId === rawSku.skuId)
        : null;
      if (rawSku.skuId && (!oldSku || usedSkuIds.has(rawSku.skuId))) {
        return failure(400, "商品规格 ID 无效");
      }
      if (oldSku) usedSkuIds.add(rawSku.skuId);

      const skuName = typeof rawSku.name === "string" ? rawSku.name.trim() : "";
      if (!skuName || skuName.length > 40) {
        return failure(400, "规格名称长度须为 1 至 40 个字符");
      }
      const normalizedSkuName = skuName.toLocaleLowerCase();
      if (skuNames.has(normalizedSkuName)) {
        return failure(409, `规格名称重复：${skuName}`);
      }
      skuNames.add(normalizedSkuName);

      let skuCode =
        typeof rawSku.code === "string" ? rawSku.code.trim() : oldSku?.code || "";
      let skuBarcode =
        typeof rawSku.barcode === "string"
          ? rawSku.barcode.trim()
          : oldSku?.barcode || "";
      if (skuCode.length > 64 || skuBarcode.length > 64) {
        return failure(400, `规格 ${skuName} 的编码或条码最多可输入 64 个字符`);
      }
      if (!skuCode) {
        if (rawSkus.length === 1) {
          skuCode = itemFields.code;
        } else {
          let sequence = index + 1;
          do {
            skuCode = `${itemFields.code}-${String(sequence).padStart(2, "0")}`;
            sequence += 1;
          } while (
            otherCodes.has(skuCode) ||
            skuCodes.has(skuCode) ||
            (skuCode === itemFields.code && rawSkus.length > 1)
          );
        }
      }
      if (!skuBarcode) {
        skuBarcode =
          rawSkus.length === 1
            ? barcode
            : await generateUniqueBarcode(tenantId, skuBarcodes);
      }

      const mayMatchParent = rawSkus.length === 1;
      if (
        otherCodes.has(skuCode) ||
        skuCodes.has(skuCode) ||
        (!mayMatchParent && skuCode === itemFields.code)
      ) {
        return failure(409, `规格编码已存在：${skuCode}`);
      }
      if (
        otherBarcodes.has(skuBarcode) ||
        skuBarcodes.has(skuBarcode) ||
        (!mayMatchParent && skuBarcode === barcode)
      ) {
        return failure(409, `规格条码已存在：${skuBarcode}`);
      }
      skuCodes.add(skuCode);
      skuBarcodes.add(skuBarcode);

      const {
        purchasePrice: _oldPurchasePrice,
        salePrice: _oldSalePrice,
        highStockThreshold: _oldHighStockThreshold,
        ...oldSkuFields
      } = oldSku || {};
      nextSkus.push({
        ...oldSkuFields,
        skuId: oldSku ? oldSku.skuId : createSkuId(),
        name: skuName,
        code: skuCode,
        barcode: skuBarcode,
        ...(prices.purchasePrice !== undefined
          ? { purchasePrice: prices.purchasePrice }
          : {}),
        ...(prices.salePrice !== undefined
          ? { salePrice: prices.salePrice }
          : {}),
        lowStockThreshold,
        ...(highStockThreshold !== undefined
          ? { highStockThreshold }
          : {}),
        quantity: oldSku ? Number(oldSku.quantity || 0) : 0,
      });
    }
    if (
      existingSkus.some(
        (sku) => sku.skuId && !usedSkuIds.has(sku.skuId),
      )
    ) {
      return failure(400, "已有规格不可删除，以免影响历史库存记录");
    }

    const updateData = {
      name,
      barcode,
      groupId,
      groupName,
      ...itemFields,
      requiresExpiry,
      lowStockThreshold,
      ...(highStockThreshold !== undefined
        ? { highStockThreshold }
        : { highStockThreshold: _.remove() }),
      ...(prices.purchasePrice !== undefined
        ? { purchasePrice: prices.purchasePrice }
        : { purchasePrice: _.remove() }),
      ...(prices.salePrice !== undefined
        ? { salePrice: prices.salePrice }
        : { salePrice: _.remove() }),
      ...(itemFields.parentUnit
        ? { unitConversionRate }
        : { unitConversionRate: _.remove() }),
      skus: nextSkus,
      updatedAt: Date.now(),
    };
    await db.collection(ITEM_COLLECTION).doc(productId).update({
      data: updateData,
    });
    const updatedResult = await db
      .collection(ITEM_COLLECTION)
      .where({ _id: productId, tenantId })
      .limit(1)
      .get();
    return success(
      { item: updatedResult.data[0] },
      "商品更新成功",
    );
  }

  if (action === "addProductSku") {
    const productId =
      typeof data.productId === "string" ? data.productId.trim() : "";
    const rawSku = data.sku && typeof data.sku === "object" ? data.sku : {};
    if (!productId) {
      return failure(400, "商品 ID 无效");
    }
    const skuName = typeof rawSku.name === "string" ? rawSku.name.trim() : "";
    if (!skuName || skuName.length > 40) {
      return failure(400, "规格名称长度须为 1 至 40 个字符");
    }

    const itemResult = await db
      .collection(ITEM_COLLECTION)
      .where({ _id: productId, tenantId })
      .limit(1)
      .get();
    const existing = itemResult.data[0];
    if (!existing) {
      return failure(404, "商品不存在");
    }

    const existingSkus = Array.isArray(existing.skus) ? existing.skus : [];
    if (existingSkus.length >= 50) {
      return failure(400, "单个商品最多可添加 50 个规格");
    }
    if (
      existingSkus.some(
        (sku) =>
          typeof sku.name === "string" &&
          sku.name.toLocaleLowerCase() === skuName.toLocaleLowerCase(),
      )
    ) {
      return failure(409, `规格名称已存在：${skuName}`);
    }

    let skuCode = typeof rawSku.code === "string" ? rawSku.code.trim() : "";
    if (skuCode.length > 64) {
      return failure(400, "规格编码最多可输入 64 个字符");
    }
    if (skuCode) {
      if (await isCodeTaken(tenantId, skuCode)) {
        return failure(409, `规格编码已存在：${skuCode}`);
      }
    } else {
      const prefix = existing.code || "SKU";
      let seq = existingSkus.length + 1;
      while (true) {
        const candidate = `${prefix}-${String(seq).padStart(2, "0")}`;
        if (!(await isCodeTaken(tenantId, candidate))) {
          skuCode = candidate;
          break;
        }
        seq += 1;
      }
    }

    let skuBarcode =
      typeof rawSku.barcode === "string" ? rawSku.barcode.trim() : "";
    if (skuBarcode.length > 64) {
      return failure(400, "规格条码最多可输入 64 个字符");
    }
    if (skuBarcode) {
      if (await isBarcodeTaken(tenantId, skuBarcode)) {
        return failure(409, `规格条码已存在：${skuBarcode}`);
      }
    } else {
      skuBarcode = await generateUniqueBarcode(tenantId);
    }

    const skuPurchase = parseOptionalPrice(rawSku.purchasePrice, "入库参考价");
    if (skuPurchase.error) return failure(400, skuPurchase.error);
    const skuSale = parseOptionalPrice(rawSku.salePrice, "出库参考价");
    if (skuSale.error) return failure(400, skuSale.error);

    const newSku = {
      skuId: createSkuId(),
      name: skuName,
      code: skuCode,
      barcode: skuBarcode,
      ...(skuPurchase.provided
        ? { purchasePrice: skuPurchase.value }
        : existing.purchasePrice !== undefined
          ? { purchasePrice: existing.purchasePrice }
          : {}),
      ...(skuSale.provided
        ? { salePrice: skuSale.value }
        : existing.salePrice !== undefined
          ? { salePrice: existing.salePrice }
          : {}),
      lowStockThreshold: existing.lowStockThreshold ?? 1,
      ...(existing.highStockThreshold !== undefined
        ? { highStockThreshold: existing.highStockThreshold }
        : {}),
      quantity: 0,
    };

    const nextSkus = [...existingSkus, newSku];
    const updatedAt = Date.now();
    await db.collection(ITEM_COLLECTION).doc(existing._id).update({
      data: { skus: nextSkus, updatedAt },
    });
    return success(
      { item: { ...existing, skus: nextSkus, updatedAt }, sku: newSku },
      "规格添加成功",
    );
  }

  if (action === "updateInventoryItemImage") {
    const productId =
      typeof data.productId === "string" ? data.productId.trim() : "";
    const imageFileId =
      typeof data.imageFileId === "string" ? data.imageFileId.trim() : "";
    if (!productId) {
      return failure(400, "商品 ID 无效");
    }
    if (imageFileId && !imageFileId.startsWith("cloud://")) {
      return failure(400, "商品图片文件 ID 无效");
    }

    const itemResult = await db
      .collection(ITEM_COLLECTION)
      .where({ _id: productId, tenantId })
      .limit(1)
      .get();
    const existing = itemResult.data[0];
    if (!existing) {
      return failure(404, "商品不存在");
    }

    const updatedAt = Date.now();
    await db.collection(ITEM_COLLECTION).doc(existing._id).update({
      data: { imageFileId, updatedAt },
    });
    return success(
      { item: { ...existing, imageFileId, updatedAt } },
      "商品图片更新成功",
    );
  }

  return null;
}

module.exports = handleProductAction;
