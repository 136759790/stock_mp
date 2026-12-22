"use strict";

const {
  db,
  SETTING_COLLECTION,
  ensureCollection,
  success,
  failure,
} = require("./shared");

const SETTING_KEY = "stock-product-visibility";
const FIELD_KEYS = [
  "costPrice",
  "suggestedRetailPrice",
  "brand",
  "location",
  "notes",
  "customFields",
];
const DEFAULT_HIDDEN_FIELDS = ["costPrice"];

function normalizeHiddenFields(value) {
  if (!Array.isArray(value)) return null;
  const fields = value.filter(
    (field, index) =>
      typeof field === "string" &&
      FIELD_KEYS.includes(field) &&
      value.indexOf(field) === index,
  );
  return fields.length === value.length ? fields : null;
}

async function getHiddenProductFields(tenantId) {
  await ensureCollection(SETTING_COLLECTION);
  const result = await db
    .collection(SETTING_COLLECTION)
    .where({ tenantId, key: SETTING_KEY })
    .limit(1)
    .get();
  return (
    normalizeHiddenFields(result.data[0]?.value) || DEFAULT_HIDDEN_FIELDS
  );
}

async function handleProductVisibilityAction({
  action,
  tenantId,
  member,
  data,
}) {
  if (action === "getStockProductVisibilitySettings") {
    return success({ hiddenFields: await getHiddenProductFields(tenantId) });
  }

  if (action === "saveStockProductVisibilitySettings") {
    if (member.role !== "admin") {
      return failure(403, "仅管理员可以设置员工可见信息");
    }
    const hiddenFields = normalizeHiddenFields(data.hiddenFields);
    if (!hiddenFields) {
      return failure(400, "商品信息可见设置无效");
    }

    await ensureCollection(SETTING_COLLECTION);
    const collection = db.collection(SETTING_COLLECTION);
    const result = await collection
      .where({ tenantId, key: SETTING_KEY })
      .limit(1)
      .get();
    const now = Date.now();
    if (result.data[0]) {
      await collection.doc(result.data[0]._id).update({
        data: { value: hiddenFields, updatedAt: now },
      });
    } else {
      await collection.add({
        data: {
          tenantId,
          key: SETTING_KEY,
          value: hiddenFields,
          createdAt: now,
          updatedAt: now,
        },
      });
    }
    return success({ hiddenFields }, "员工可见信息设置已保存");
  }

  return null;
}

function hideProductFields(item, fields) {
  const hidden = new Set(fields);
  const result = { ...item };
  if (hidden.has("costPrice")) {
    delete result.purchasePrice;
  }
  if (hidden.has("suggestedRetailPrice")) delete result.salePrice;
  if (hidden.has("brand")) {
    delete result.brand;
    delete result.specification;
  }
  if (hidden.has("location")) delete result.location;
  if (hidden.has("notes")) delete result.notes;
  if (hidden.has("customFields")) delete result.customFields;
  if (Array.isArray(item.skus)) {
    result.skus = item.skus.map((sku) => {
      const visibleSku = { ...sku };
      if (hidden.has("costPrice")) {
        delete visibleSku.costPrice;
        delete visibleSku.purchasePrice;
      }
      if (hidden.has("suggestedRetailPrice")) {
        delete visibleSku.suggestedRetailPrice;
        delete visibleSku.salePrice;
      }
      return visibleSku;
    });
  }
  return result;
}

async function filterProductsForMember(items, tenantId, member) {
  if (member.role === "admin") return items;
  const hiddenFields = await getHiddenProductFields(tenantId);
  return items.map((item) => hideProductFields(item, hiddenFields));
}

module.exports = {
  getHiddenProductFields,
  handleProductVisibilityAction,
  filterProductsForMember,
};
