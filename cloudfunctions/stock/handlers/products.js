"use strict";

const {
  cloud,
  db,
  _,
  ITEM_COLLECTION,
  GROUP_COLLECTION,
  PACKAGE_COLLECTION,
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
const { filterProductsForMember } = require("../product-visibility");

function getGroupCategoryType(group) {
  return group.categoryType === "package" ? "package" : "product";
}

function normalizeCustomFields(value) {
  if (!Array.isArray(value)) {
    return { error: "自定义字段格式无效" };
  }
  if (value.length > 3) {
    return { error: "最多可设置 3 个自定义字段" };
  }

  const fields = [];
  for (const field of value) {
    if (!field || typeof field !== "object") {
      return { error: "自定义字段信息无效" };
    }
    const key = typeof field.key === "string" ? field.key.trim() : "";
    const fieldValue = typeof field.value === "string" ? field.value.trim() : "";
    if (!key || !fieldValue) {
      return { error: "自定义字段名称和值均不能为空" };
    }
    if (key.length > 40 || fieldValue.length > 200) {
      return { error: "自定义字段名称最多 40 个字符，值最多 200 个字符" };
    }
    fields.push({ key, value: fieldValue });
  }
  return { fields };
}

async function handleProductAction({ action, event, openid, tenantId, member, data }) {
  if (action === "getInventorySummary") {
    const $ = _.aggregate;
    const skuCount = $.cond({
      if: $.isArray("$skus"),
      then: $.size("$skus"),
      else: 0,
    });
    const result = await db
      .collection(ITEM_COLLECTION)
      .aggregate()
      .match({ tenantId, isDelisted: _.neq(true) })
      .group({
        _id: null,
        itemCount: $.sum($.cond({
          if: $.gt([skuCount, 0]),
          then: skuCount,
          else: 1,
        })),
        totalQuantity: $.sum("$quantity"),
        lowStockCount: $.sum($.cond({
          if: $.lt(["$quantity", $.ifNull(["$lowStockThreshold", 5])]),
          then: 1,
          else: 0,
        })),
      })
      .end();
    const summary = result.list[0];
    return success({
      itemCount: summary ? summary.itemCount : 0,
      totalQuantity: summary ? summary.totalQuantity : 0,
      lowStockCount: summary ? summary.lowStockCount : 0,
    });
  }

  if (action === "listInventory") {
    const inventory = await getAllQueryData(
      db
        .collection(ITEM_COLLECTION)
        .where({ tenantId })
        .orderBy("updatedAt", "desc"),
    );
    const items = inventory
      .filter((item) => item.isDelisted !== true)
      .slice(0, 100);
    const warehouse =
      typeof data.warehouse === "string" ? data.warehouse.trim() : "";
    const locationId =
      typeof data.locationId === "string" ? data.locationId.trim() : "";
    if (locationId && !warehouse) {
      return failure(400, "选择库位时必须同时选择仓库");
    }
    if (!warehouse) {
      return success({
        items: await filterProductsForMember(items, tenantId, member),
      });
    }

    await ensureCollection(BATCH_COLLECTION);
    const batches = await getAllQueryData(
      db
        .collection(BATCH_COLLECTION)
        .where({
          tenantId,
          warehouse,
          ...(locationId ? { locationId } : {}),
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
      items: await filterProductsForMember(
        items.map((item) => ({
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
        tenantId,
        member,
      ),
    });
  }

  if (action === "listProductGroups") {
    const categoryType =
      data.categoryType === "package" ? "package" : "product";
    const result = await getAllQueryData(
      db
        .collection(GROUP_COLLECTION)
        .where({ tenantId })
        .orderBy("name", "asc"),
    );
    return success({
      groups: result
        .filter((group) => getGroupCategoryType(group) === categoryType)
        .slice(0, 100)
        .map((group) => ({
        groupId: group._id,
        name: group.name,
        parentId: group.parentId || "",
        categoryType: getGroupCategoryType(group),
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
    if (result.data[0].isDelisted === true) {
      return failure(404, "商品不存在或已下架");
    }
    const [item] = await filterProductsForMember(
      [result.data[0]],
      tenantId,
      member,
    );
    return success({ item });
  }

  if (action === "delistInventoryItem") {
    const productId =
      typeof data.productId === "string" ? data.productId.trim() : "";
    if (!productId) return failure(400, "商品 ID 无效");
    if (data.confirmed !== true) return failure(400, "请确认下架商品");

    const transaction = await db.startTransaction();
    try {
      const itemResult = await transaction
        .collection(ITEM_COLLECTION)
        .where({ _id: productId, tenantId })
        .limit(1)
        .get();
      const existing = itemResult.data[0];
      if (!existing) {
        await transaction.rollback();
        return failure(404, "商品不存在");
      }
      if (existing.isDelisted === true) {
        await transaction.rollback();
        return success({ item: existing }, "商品已下架");
      }

      const delistedAt = Date.now();
      await transaction.collection(ITEM_COLLECTION).doc(productId).update({
        data: { isDelisted: true, delistedAt, updatedAt: delistedAt },
      });
      await transaction.commit();
      return success(
        {
          item: {
            ...existing,
            isDelisted: true,
            delistedAt,
            updatedAt: delistedAt,
          },
        },
        "商品已下架",
      );
    } catch (error) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("商品下架事务回滚失败", rollbackError);
      }
      throw error;
    }
  }

  if (action === "createProductGroup") {
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const parentId =
      typeof data.parentId === "string" ? data.parentId.trim() : "";
    const categoryType =
      data.categoryType === "package" ? "package" : "product";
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
      if (
        !parent ||
        parent.parentId ||
        getGroupCategoryType(parent) !== categoryType
      ) {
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
        getGroupCategoryType(group) === categoryType &&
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
      categoryType,
      createdBy: openid,
      createdByName,
      createdAt: Date.now(),
    };
    const result = await db.collection(GROUP_COLLECTION).add({ data: group });
    return success(
      { group: { groupId: result._id, name, parentId, categoryType } },
      "分组创建成功",
    );
  }

  if (action === "updateProductGroup") {
    const groupId = typeof data.groupId === "string" ? data.groupId.trim() : "";
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const categoryType =
      data.categoryType === "package" ? "package" : "product";
    if (!groupId || !name || name.length > 40) {
      return failure(400, "分组 ID 或名称无效");
    }

    const groupResult = await db
      .collection(GROUP_COLLECTION)
      .where({ _id: groupId, tenantId })
      .limit(1)
      .get();
    const group = groupResult.data[0];
    if (!group || getGroupCategoryType(group) !== categoryType) {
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
        getGroupCategoryType(candidate) === categoryType &&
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
      if (categoryType === "product") {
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
      }
      await transaction.commit();
      return success(
        { group: { groupId, name, parentId, categoryType } },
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
    const categoryType =
      data.categoryType === "package" ? "package" : "product";
    if (!groupId) {
      return failure(400, "商品分组 ID 无效");
    }

    const groupResult = await db
      .collection(GROUP_COLLECTION)
      .where({ _id: groupId, tenantId })
      .limit(1)
      .get();
    const group = groupResult.data[0];
    if (!group || getGroupCategoryType(group) !== categoryType) {
      return failure(404, "商品分组不存在");
    }

    const childrenResult = await db
      .collection(GROUP_COLLECTION)
      .where({ tenantId, parentId: groupId })
      .count();
    const childCount = Number(childrenResult.total || 0);
    let productCount = 0;
    let packageCount = 0;
    if (categoryType === "product") {
      const productIds = await getProductIdsForGroup(
        db.collection(ITEM_COLLECTION),
        tenantId,
        groupId,
      );
      productCount = productIds.length;
    } else {
      const packages = await db
        .collection(PACKAGE_COLLECTION)
        .where({ tenantId })
        .limit(100)
        .get();
      packageCount = packages.data.filter(
        (item) => item.value && item.value.groupId === groupId,
      ).length;
    }
    if (childCount > 0 || productCount > 0 || packageCount > 0) {
      const blockers = [];
      if (productCount > 0) blockers.push(`${productCount} 个商品正在引用`);
      if (packageCount > 0) blockers.push(`${packageCount} 个套餐正在引用`);
      if (childCount > 0) blockers.push(`还有 ${childCount} 个子分组`);
      return failure(
        409,
        `无法删除：${blockers.join("，")}。请先调整分类引用并处理子分组`,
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
      ["brand", 80, "品牌"],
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
    const customFieldResult = normalizeCustomFields(
      data.customFields === undefined ? [] : data.customFields,
    );
    if (customFieldResult.error) return failure(400, customFieldResult.error);
    itemFields.customFields = customFieldResult.fields;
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

    const expiryWarningDaysInput = data.expiryWarningDays;
    const expiryWarningDaysMissing =
      expiryWarningDaysInput === undefined || expiryWarningDaysInput === "";
    if (requiresExpiry && expiryWarningDaysMissing) {
      return failure(400, "请填写临期提醒天数");
    }
    if (
      !expiryWarningDaysMissing &&
      typeof expiryWarningDaysInput !== "number" &&
      (typeof expiryWarningDaysInput !== "string" ||
        !/^\d+$/.test(expiryWarningDaysInput))
    ) {
      return failure(400, "临期提醒天数须为正整数");
    }
    const expiryWarningDays = expiryWarningDaysMissing
      ? 15
      : Number(expiryWarningDaysInput);
    if (
      !Number.isSafeInteger(expiryWarningDays) ||
      expiryWarningDays < 1 ||
      expiryWarningDays > 3650
    ) {
      return failure(400, "临期提醒天数须为 1 至 3650 天的正整数");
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
        const skuCost = parseOptionalPrice(rawSku.costPrice, `规格 ${skuName} 成本价`);
        if (skuCost.error) return failure(400, skuCost.error);
        const skuRetail = parseOptionalPrice(
          rawSku.suggestedRetailPrice,
          `规格 ${skuName} 建议零售价`,
        );
        if (skuRetail.error) return failure(400, skuRetail.error);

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
          ...(skuCost.provided ? { costPrice: skuCost.value } : {}),
          ...(skuRetail.provided
            ? { suggestedRetailPrice: skuRetail.value }
            : {}),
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
        name: itemFields.specification || "默认规格",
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
      expiryWarningDays,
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
    if (existing.isDelisted === true) {
      return failure(409, "商品已下架，无法编辑");
    }

    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (!name || name.length > 40) {
      return failure(400, "商品名称长度须为 1 至 40 个字符");
    }

    const itemFields = {};
    for (const [field, maxLength, label] of [
      ["brand", 80, "品牌"],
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
    const customFieldResult = normalizeCustomFields(
      data.customFields === undefined
        ? Array.isArray(existing.customFields) ? existing.customFields : []
        : data.customFields,
    );
    if (customFieldResult.error) return failure(400, customFieldResult.error);
    itemFields.customFields = customFieldResult.fields;
    if (!itemFields.unit) itemFields.unit = "件";
    if (!itemFields.code) itemFields.code = existing.code || "";

    const requiresExpiry =
      data.requiresExpiry === undefined ? !!existing.requiresExpiry : data.requiresExpiry;
    if (typeof requiresExpiry !== "boolean") {
      return failure(400, "到期日期管理开关格式无效");
    }

    const expiryWarningDaysProvided =
      Object.prototype.hasOwnProperty.call(data, "expiryWarningDays");
    const expiryWarningDaysInput = data.expiryWarningDays;
    if (
      requiresExpiry &&
      expiryWarningDaysProvided &&
      expiryWarningDaysInput === ""
    ) {
      return failure(400, "请填写临期提醒天数");
    }
    if (
      expiryWarningDaysProvided &&
      expiryWarningDaysInput !== "" &&
      typeof expiryWarningDaysInput !== "number" &&
      (typeof expiryWarningDaysInput !== "string" ||
        !/^\d+$/.test(expiryWarningDaysInput))
    ) {
      return failure(400, "临期提醒天数须为正整数");
    }
    const expiryWarningDays =
      !expiryWarningDaysProvided || expiryWarningDaysInput === ""
        ? Number(existing.expiryWarningDays ?? 15)
        : Number(expiryWarningDaysInput);
    if (
      !Number.isSafeInteger(expiryWarningDays) ||
      expiryWarningDays < 1 ||
      expiryWarningDays > 3650
    ) {
      return failure(400, "临期提醒天数须为 1 至 3650 天的正整数");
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
    const priceUpdates = {};
    for (const [field, label] of [
      ["purchasePrice", "入库参考价"],
      ["salePrice", "出库参考价"],
    ]) {
      if (!Object.prototype.hasOwnProperty.call(data, field)) continue;
      const parsed = parseOptionalPrice(data[field], label);
      if (parsed.error) return failure(400, parsed.error);
      if (parsed.provided) prices[field] = parsed.value;
      else priceUpdates[field] = _.remove();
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
        costPrice: _oldCostPrice,
        suggestedRetailPrice: _oldSuggestedRetailPrice,
        purchasePrice: _oldPurchasePrice,
        salePrice: _oldSalePrice,
        highStockThreshold: _oldHighStockThreshold,
        ...oldSkuFields
      } = oldSku || {};
      const skuCost = Object.prototype.hasOwnProperty.call(rawSku, "costPrice")
        ? parseOptionalPrice(rawSku.costPrice, `规格 ${skuName} 成本价`)
        : null;
      if (skuCost && skuCost.error) return failure(400, skuCost.error);
      const skuRetail = Object.prototype.hasOwnProperty.call(
        rawSku,
        "suggestedRetailPrice",
      )
        ? parseOptionalPrice(
            rawSku.suggestedRetailPrice,
            `规格 ${skuName} 建议零售价`,
          )
        : null;
      if (skuRetail && skuRetail.error) return failure(400, skuRetail.error);
      nextSkus.push({
        ...oldSkuFields,
        skuId: oldSku ? oldSku.skuId : createSkuId(),
        name: skuName,
        code: skuCode,
        barcode: skuBarcode,
        ...(skuCost
          ? skuCost.provided
            ? { costPrice: skuCost.value }
            : {}
          : oldSku?.costPrice !== undefined
            ? { costPrice: oldSku.costPrice }
            : {}),
        ...(skuRetail
          ? skuRetail.provided
            ? { suggestedRetailPrice: skuRetail.value }
            : {}
          : oldSku?.suggestedRetailPrice !== undefined
            ? { suggestedRetailPrice: oldSku.suggestedRetailPrice }
            : {}),
        ...(prices.purchasePrice !== undefined
          ? { purchasePrice: prices.purchasePrice }
          : !Object.prototype.hasOwnProperty.call(data, "purchasePrice") &&
              oldSku?.purchasePrice !== undefined
            ? { purchasePrice: oldSku.purchasePrice }
            : {}),
        ...(prices.salePrice !== undefined
          ? { salePrice: prices.salePrice }
          : !Object.prototype.hasOwnProperty.call(data, "salePrice") &&
              oldSku?.salePrice !== undefined
            ? { salePrice: oldSku.salePrice }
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
      expiryWarningDays,
      lowStockThreshold,
      ...(highStockThreshold !== undefined
        ? { highStockThreshold }
        : { highStockThreshold: _.remove() }),
      ...priceUpdates,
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
    if (existing.isDelisted === true) {
      return failure(409, "商品已下架，无法添加规格");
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
    const skuCost = parseOptionalPrice(rawSku.costPrice, "成本价");
    if (skuCost.error) return failure(400, skuCost.error);
    const skuRetail = parseOptionalPrice(
      rawSku.suggestedRetailPrice,
      "建议零售价",
    );
    if (skuRetail.error) return failure(400, skuRetail.error);

    const newSku = {
      skuId: createSkuId(),
      name: skuName,
      code: skuCode,
      barcode: skuBarcode,
      ...(skuCost.provided ? { costPrice: skuCost.value } : {}),
      ...(skuRetail.provided
        ? { suggestedRetailPrice: skuRetail.value }
        : {}),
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
    if (existing.isDelisted === true) {
      return failure(409, "商品已下架，无法修改图片");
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
