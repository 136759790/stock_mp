"use strict";

const {
  db,
  OPTION_COLLECTION,
  CONTACT_COLLECTION,
  WAREHOUSE_COLLECTION,
  SETTING_COLLECTION,
  FIXED_STOCK_TYPES,
  ensureCollection,
  getAllQueryData,
  success,
  failure,
  getCreatedByName
} = require("../shared");
const {
  handleProductVisibilityAction,
} = require("../product-visibility");

const PRODUCT_LIST_FIELD_KEYS = [
  "code",
  "barcode",
  "skuCount",
  "brand",
  "groupName",
  "unit",
  "location",
  "costPrice",
  "suggestedRetailPrice",
  "notes",
];
const DEFAULT_PRODUCT_LIST_FIELDS = ["code", "skuCount"];

function normalizeProductListFields(value) {
  if (!Array.isArray(value)) return null;
  const fields = value.filter(
    (field, index) =>
      typeof field === "string" &&
      PRODUCT_LIST_FIELD_KEYS.includes(field) &&
      value.indexOf(field) === index,
  );
  if (fields.length !== value.length) return null;
  return fields;
}

async function handleStockSettingsAction({ action, event, openid, tenantId, member, data }) {
  const visibilityResult = await handleProductVisibilityAction({
    action,
    tenantId,
    member,
    data,
  });
  if (visibilityResult !== null) return visibilityResult;

  if (action === "getStockProductListFields") {
    await ensureCollection(SETTING_COLLECTION);
    const result = await db
      .collection(SETTING_COLLECTION)
      .where({ tenantId, key: "stock-product-list-fields" })
      .limit(1)
      .get();
    return success({
      fields:
        normalizeProductListFields(result.data[0]?.value) ||
        DEFAULT_PRODUCT_LIST_FIELDS,
    });
  }

  if (action === "saveStockProductListFields") {
    if (member.role !== "admin") {
      return failure(403, "仅管理员可以设置商品列表字段");
    }
    const fields = normalizeProductListFields(data.fields);
    if (!fields) {
      return failure(400, "商品列表字段设置无效");
    }

    await ensureCollection(SETTING_COLLECTION);
    const collection = db.collection(SETTING_COLLECTION);
    const result = await collection
      .where({ tenantId, key: "stock-product-list-fields" })
      .limit(1)
      .get();
    const updatedAt = Date.now();
    if (result.data[0]) {
      await collection.doc(result.data[0]._id).update({
        data: { value: fields, updatedAt },
      });
    } else {
      await collection.add({
        data: {
          tenantId,
          key: "stock-product-list-fields",
          value: fields,
          createdAt: updatedAt,
          updatedAt,
        },
      });
    }
    return success({ fields }, "商品列表字段设置已保存");
  }

  if (action === "listStockOptions") {
    const type = typeof data.type === "string" ? data.type.trim() : "";
    if (type === "inboundType") {
      return success({
        options: FIXED_STOCK_TYPES.inbound.map((name, index) => ({
          optionId: `inbound-type-${index + 1}`,
          name,
          type,
        })),
      });
    }
    if (type === "outboundType") {
      return success({
        options: FIXED_STOCK_TYPES.outbound.map((name, index) => ({
          optionId: `outbound-type-${index + 1}`,
          name,
          type,
        })),
      });
    }
    if (type === "warehouse") {
      const result = await db
        .collection(WAREHOUSE_COLLECTION)
        .where({ tenantId })
        .orderBy("name", "asc")
        .limit(100)
        .get();
      return success({
        options: result.data.map((warehouse) => ({
          optionId: warehouse._id,
          name: warehouse.name,
          phone: warehouse.phone || "",
          contact: warehouse.contact || "",
          address: warehouse.description || "",
          type: "warehouse",
        })),
      });
    }
    if (!["title", "supplier"].includes(type)) {
      return failure(400, "选项类型无效");
    }
    if (type === "supplier") {
      const result = await db
        .collection(CONTACT_COLLECTION)
        .where({ tenantId, type: "supplier" })
        .orderBy("name", "asc")
        .limit(100)
        .get();
      return success({
        options: result.data.map((contact) => ({
          optionId: contact._id,
          name: contact.name,
          phone: contact.phone || "",
          address: contact.address || "",
          type: "supplier",
        })),
      });
    }
    const result = await db
      .collection(OPTION_COLLECTION)
      .where({ tenantId, type })
      .orderBy("name", "asc")
      .limit(100)
      .get();
    return success({
      options: result.data.map((option) => ({
        optionId: option._id,
        name: option.name,
        type: option.type,
      })),
    });
  }

  if (action === "createStockOption") {
    const type = typeof data.type === "string" ? data.type.trim() : "";
    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (type === "inboundType" || type === "outboundType") {
      return failure(400, "入出库类型为系统固定值，不允许新增或修改");
    }
    if (type === "warehouse") {
      const contact =
        typeof data.contact === "string" ? data.contact.trim() : "";
      const phone = typeof data.phone === "string" ? data.phone.trim() : "";
      const description =
        typeof data.description === "string" ? data.description.trim() : "";
      if (!name || name.length > 40) {
        return failure(400, "仓库名称长度须为 1 至 40 个字符");
      }
      if (contact.length > 40) {
        return failure(400, "联系人最多可输入 40 个字符");
      }
      if (phone.length > 20) {
        return failure(400, "联系电话最多可输入 20 个字符");
      }
      if (description.length > 200) {
        return failure(400, "描述最多可输入 200 个字符");
      }
      const existing = await db
        .collection(WAREHOUSE_COLLECTION)
        .where({ tenantId })
        .limit(100)
        .get();
      if (
        existing.data.some(
          (warehouse) =>
            typeof warehouse.name === "string" &&
            warehouse.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
        )
      ) {
        return failure(409, "该仓库名称已存在");
      }
      const now = Date.now();
      const createdByName = await getCreatedByName(openid);
      const warehouse = {
        tenantId,
        name,
        contact,
        phone,
        description,
        createdBy: openid,
        createdByName,
        createdAt: now,
        updatedAt: now,
      };
      const result = await db.collection(WAREHOUSE_COLLECTION).add({
        data: warehouse,
      });
      return success(
        {
          warehouse: {
            warehouseId: result._id,
            name,
            contact,
            phone,
            description,
          },
          option: {
            optionId: result._id,
            name,
            phone,
            contact,
            address: description,
            type: "warehouse",
          },
        },
        "仓库新增成功",
      );
    }
    if (!["title", "supplier"].includes(type)) {
      return failure(400, "选项类型无效");
    }
    if (!name || name.length > 40) {
      return failure(400, "名称长度须为 1 至 40 个字符");
    }
    if (type === "supplier") {
      const phone = typeof data.phone === "string" ? data.phone.trim() : "";
      const address =
        typeof data.address === "string" ? data.address.trim() : "";
      if (phone.length > 20) {
        return failure(400, "手机号最多可输入 20 个字符");
      }
      if (address.length > 200) {
        return failure(400, "地址最多可输入 200 个字符");
      }
      const existing = await db
        .collection(CONTACT_COLLECTION)
        .where({ tenantId, type: "supplier" })
        .limit(100)
        .get();
      if (
        existing.data.some(
          (contact) =>
            typeof contact.name === "string" &&
            contact.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
        )
      ) {
        return failure(409, "该供应商已存在");
      }
      const now = Date.now();
      const createdByName = await getCreatedByName(openid);
      const contact = {
        tenantId,
        type: "supplier",
        name,
        phone,
        address,
        createdBy: openid,
        createdByName,
        createdAt: now,
        updatedAt: now,
      };
      const result = await db.collection(CONTACT_COLLECTION).add({
        data: contact,
      });
      return success(
        {
          option: {
            optionId: result._id,
            name,
            phone,
            address,
            type: "supplier",
          },
        },
        "供应商新增成功",
      );
    }
    const existing = await db
      .collection(OPTION_COLLECTION)
      .where({ tenantId, type })
      .limit(100)
      .get();
    if (
      existing.data.some(
        (option) =>
          typeof option.name === "string" &&
          option.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      return failure(409, "该名称已存在");
    }
    const now = Date.now();
    const createdByName = await getCreatedByName(openid);
    const option = {
      tenantId,
      type,
      name,
      createdBy: openid,
      createdByName,
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection(OPTION_COLLECTION).add({ data: option });
    return success(
      { option: { optionId: result._id, name, type } },
      "新增成功",
    );
  }

  if (action === "listStockContacts") {
    const type = typeof data.type === "string" ? data.type.trim() : "";
    if (!["customer", "supplier"].includes(type)) {
      return failure(400, "联系人类型无效");
    }
    const result = await db
      .collection(CONTACT_COLLECTION)
      .where({ tenantId, type })
      .orderBy("name", "asc")
      .limit(100)
      .get();
    return success({
      contacts: result.data.map((contact) => ({
        contactId: contact._id,
        type: contact.type,
        name: contact.name,
        phone: contact.phone || "",
        address: contact.address || "",
      })),
    });
  }

  if (action === "createStockContact") {
    const type = typeof data.type === "string" ? data.type.trim() : "";
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const phone = typeof data.phone === "string" ? data.phone.trim() : "";
    const address =
      typeof data.address === "string" ? data.address.trim() : "";
    if (!["customer", "supplier"].includes(type)) {
      return failure(400, "联系人类型无效");
    }
    if (!name || name.length > 40) {
      return failure(400, "姓名长度须为 1 至 40 个字符");
    }
    if (phone.length > 20) {
      return failure(400, "手机号最多可输入 20 个字符");
    }
    if (address.length > 200) {
      return failure(400, "地址最多可输入 200 个字符");
    }
    const existing = await db
      .collection(CONTACT_COLLECTION)
      .where({ tenantId, type })
      .limit(100)
      .get();
    if (
      existing.data.some(
        (contact) =>
          typeof contact.name === "string" &&
          contact.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      return failure(409, type === "supplier" ? "该供应商已存在" : "该客户已存在");
    }
    const now = Date.now();
    const createdByName = await getCreatedByName(openid);
    const contact = {
      tenantId,
      type,
      name,
      phone,
      address,
      createdBy: openid,
      createdByName,
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection(CONTACT_COLLECTION).add({
      data: contact,
    });
    return success(
      {
        contact: {
          contactId: result._id,
          type,
          name,
          phone,
          address,
        },
      },
      type === "supplier" ? "供应商新增成功" : "客户新增成功",
    );
  }

  if (action === "updateStockContact") {
    const contactId =
      typeof data.contactId === "string" ? data.contactId.trim() : "";
    const type = typeof data.type === "string" ? data.type.trim() : "";
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const phone = typeof data.phone === "string" ? data.phone.trim() : "";
    const address =
      typeof data.address === "string" ? data.address.trim() : "";
    if (!contactId || !["customer", "supplier"].includes(type)) {
      return failure(400, "联系人参数无效");
    }
    if (!name || name.length > 40) {
      return failure(400, "姓名长度须为 1 至 40 个字符");
    }
    if (phone.length > 20) {
      return failure(400, "手机号最多可输入 20 个字符");
    }
    if (address.length > 200) {
      return failure(400, "地址最多可输入 200 个字符");
    }

    const contactResult = await db
      .collection(CONTACT_COLLECTION)
      .where({ _id: contactId, tenantId, type })
      .limit(1)
      .get();
    const contact = contactResult.data[0];
    if (!contact) return failure(404, "联系人不存在");
    const existing = await getAllQueryData(
      db.collection(CONTACT_COLLECTION).where({ tenantId, type }),
    );
    if (
      existing.some(
        (item) =>
          item._id !== contactId &&
          typeof item.name === "string" &&
          item.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      return failure(409, type === "supplier" ? "该供应商已存在" : "该客户已存在");
    }

    const now = Date.now();
    const updatedByName = await getCreatedByName(openid);
    await db.collection(CONTACT_COLLECTION).doc(contactId).update({
      data: {
        name,
        phone,
        address,
        updatedBy: openid,
        updatedByName,
        updatedAt: now,
      },
    });
    return success(
      {
        contact: {
          contactId,
          type,
          name,
          phone,
          address,
        },
      },
      type === "supplier" ? "供应商已更新" : "客户已更新",
    );
  }

  if (action === "updateStockWarehouse") {
    const warehouseId =
      typeof data.warehouseId === "string" ? data.warehouseId.trim() : "";
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const contact =
      typeof data.contact === "string" ? data.contact.trim() : "";
    const phone = typeof data.phone === "string" ? data.phone.trim() : "";
    const description =
      typeof data.description === "string" ? data.description.trim() : "";
    if (!warehouseId) return failure(400, "仓库参数无效");
    if (!name || name.length > 40) {
      return failure(400, "仓库名称长度须为 1 至 40 个字符");
    }
    if (contact.length > 40) {
      return failure(400, "联系人最多可输入 40 个字符");
    }
    if (phone.length > 20) {
      return failure(400, "联系电话最多可输入 20 个字符");
    }
    if (description.length > 200) {
      return failure(400, "描述最多可输入 200 个字符");
    }

    const warehouseResult = await db
      .collection(WAREHOUSE_COLLECTION)
      .where({ _id: warehouseId, tenantId })
      .limit(1)
      .get();
    if (!warehouseResult.data[0]) {
      return failure(404, "仓库不存在");
    }
    const existing = await getAllQueryData(
      db.collection(WAREHOUSE_COLLECTION).where({ tenantId }),
    );
    if (
      existing.some(
        (item) =>
          item._id !== warehouseId &&
          typeof item.name === "string" &&
          item.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      )
    ) {
      return failure(409, "该仓库名称已存在");
    }

    const now = Date.now();
    const updatedByName = await getCreatedByName(openid);
    await db.collection(WAREHOUSE_COLLECTION).doc(warehouseId).update({
      data: {
        name,
        contact,
        phone,
        description,
        updatedBy: openid,
        updatedByName,
        updatedAt: now,
      },
    });
    return success(
      {
        option: {
          optionId: warehouseId,
          name,
          type: "warehouse",
          phone,
          contact,
          address: description,
        },
      },
      "仓库已更新",
    );
  }

  return null;
}

module.exports = handleStockSettingsAction;
