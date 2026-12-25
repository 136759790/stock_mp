"use strict";

const {
  db,
  OPTION_COLLECTION,
  CONTACT_COLLECTION,
  WAREHOUSE_COLLECTION,
  WAREHOUSE_LOCATION_COLLECTION,
  SETTING_COLLECTION,
  FIXED_STOCK_TYPES,
  ensureCollection,
  success,
  failure,
  getCreatedByName,
  isWarehouseLocationManagementEnabled,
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
          phone: warehouse.contact || "",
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
      const description =
        typeof data.description === "string" ? data.description.trim() : "";
      if (!name || name.length > 40) {
        return failure(400, "仓库名称长度须为 1 至 40 个字符");
      }
      if (contact.length > 40) {
        return failure(400, "联系人最多可输入 40 个字符");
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
        description,
        createdBy: openid,
        createdByName,
        createdAt: now,
        updatedAt: now,
      };
      const locationManagementEnabled =
        await isWarehouseLocationManagementEnabled(tenantId);
      if (locationManagementEnabled) {
        await ensureCollection(WAREHOUSE_LOCATION_COLLECTION);
      }
      const transaction = await db.startTransaction();
      let result;
      try {
        result = await transaction.collection(WAREHOUSE_COLLECTION).add({
          data: warehouse,
        });
        if (locationManagementEnabled) {
          await transaction.collection(WAREHOUSE_LOCATION_COLLECTION).add({
            data: {
              tenantId,
              warehouseId: result._id,
              name: "默认库位",
              code: "DEFAULT",
              isDefault: true,
              status: "active",
              description: "仓库默认库位",
              createdBy: openid,
              createdByName,
              createdAt: now,
              updatedAt: now,
            },
          });
        }
        await transaction.commit();
      } catch (error) {
        try {
          await transaction.rollback();
        } catch (rollbackError) {
          console.error("新增仓库事务回滚失败", rollbackError);
        }
        throw error;
      }
      return success(
        {
          warehouse: {
            warehouseId: result._id,
            name,
            contact,
            description,
          },
          option: {
            optionId: result._id,
            name,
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

  if (action === "updateStockOption") {
    if (member.role !== "admin") {
      return failure(403, "仅管理员可以编辑仓库资料");
    }
    if (data.type !== "warehouse") {
      return failure(400, "仅支持编辑仓库资料");
    }
    const warehouseId =
      typeof data.warehouseId === "string" ? data.warehouseId.trim() : "";
    const contact =
      typeof data.contact === "string" ? data.contact.trim() : "";
    const description =
      typeof data.description === "string" ? data.description.trim() : "";
    if (!warehouseId) {
      return failure(400, "仓库信息无效");
    }
    if (contact.length > 40) {
      return failure(400, "联系人最多可输入 40 个字符");
    }
    if (description.length > 200) {
      return failure(400, "描述最多可输入 200 个字符");
    }

    const warehouseResult = await db
      .collection(WAREHOUSE_COLLECTION)
      .where({ tenantId, _id: warehouseId })
      .limit(1)
      .get();
    const warehouse = warehouseResult.data[0];
    if (!warehouse) {
      return failure(404, "仓库不存在或不属于当前空间");
    }
    const requestedName =
      typeof data.name === "string" ? data.name.trim() : warehouse.name;
    if (requestedName !== warehouse.name) {
      return failure(400, "仓库名称暂不支持修改");
    }

    await db.collection(WAREHOUSE_COLLECTION).doc(warehouseId).update({
      data: { contact, description, updatedAt: Date.now() },
    });
    return success(
      {
        option: {
          optionId: warehouseId,
          name: warehouse.name,
          phone: contact,
          address: description,
          type: "warehouse",
        },
      },
      "仓库资料已更新",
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

  return null;
}

module.exports = handleStockSettingsAction;
