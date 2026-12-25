"use strict";

const {
  db,
  TENANT_COLLECTION,
  WAREHOUSE_COLLECTION,
  BATCH_COLLECTION,
  ensureCollection,
  getAllQueryData,
  getCreatedByName,
  success,
  failure,
} = require("./shared");
const { getTenantMember } = require("./tenant");

const LOCATION_COLLECTION = "st_warehouse_locations";
const DEFAULT_LOCATION_NAME = "默认库位";
const DEFAULT_LOCATION_CODE = "DEFAULT";

function getTenantId(event, data) {
  return typeof event.tenantId === "string" && event.tenantId
    ? event.tenantId
    : typeof data.tenantId === "string"
      ? data.tenantId
      : "";
}

async function getActiveTenant(tenantId) {
  const result = await db.collection(TENANT_COLLECTION).doc(tenantId).get();
  const tenant = result.data;
  return tenant && tenant.status === "active" ? tenant : null;
}

async function getWarehouse(tenantId, warehouseId) {
  if (typeof warehouseId !== "string" || !warehouseId.trim()) return null;
  const result = await db.collection(WAREHOUSE_COLLECTION).doc(warehouseId).get();
  const warehouse = result.data;
  return warehouse && warehouse.tenantId === tenantId ? warehouse : null;
}

async function ensureDefaultLocation(tenantId, warehouse, creatorOpenid, creatorName) {
  const collection = db.collection(LOCATION_COLLECTION);
  const existing = await collection
    .where({ tenantId, warehouseId: warehouse._id, isDefault: true })
    .limit(1)
    .get();
  const now = Date.now();
  const locationData = {
    tenantId,
    warehouseId: warehouse._id,
    name: DEFAULT_LOCATION_NAME,
    code: DEFAULT_LOCATION_CODE,
    isDefault: true,
    status: "active",
    description: "仓库默认库位",
    updatedAt: now,
  };
  if (existing.data[0]) {
    const location = existing.data[0];
    await collection.doc(location._id).update({
      data: {
        ...locationData,
        createdBy: location.createdBy || creatorOpenid,
        createdByName: location.createdByName || creatorName,
        createdAt: location.createdAt || now,
      },
    });
    return { ...locationData, locationId: location._id };
  }

  const result = await collection.add({
    data: {
      ...locationData,
      createdBy: creatorOpenid,
      createdByName: creatorName,
      createdAt: now,
    },
  });
  return { ...locationData, locationId: result._id };
}

async function enableLocationManagement(openid, tenantId, member) {
  if (member.role !== "admin") {
    return failure(403, "仅租户管理员可以启用库位管理");
  }
  const tenant = await getActiveTenant(tenantId);
  if (!tenant) return failure(404, "空间不存在或已停用");
  if (tenant.locationManagementEnabled === true) {
    return success({ locationManagementEnabled: true }, "库位管理已启用");
  }

  await Promise.all([
    ensureCollection(LOCATION_COLLECTION),
    ensureCollection(WAREHOUSE_COLLECTION),
    ensureCollection(BATCH_COLLECTION),
  ]);
  const warehouses = await getAllQueryData(
    db.collection(WAREHOUSE_COLLECTION).where({ tenantId }),
  );
  const warehouseById = new Map(warehouses.map((warehouse) => [warehouse._id, warehouse]));
  const warehousesByName = new Map();
  for (const warehouse of warehouses) {
    const normalizedName =
      typeof warehouse.name === "string" ? warehouse.name.trim().toLocaleLowerCase() : "";
    if (!normalizedName) continue;
    const matches = warehousesByName.get(normalizedName) || [];
    matches.push(warehouse);
    warehousesByName.set(normalizedName, matches);
  }

  const batches = await getAllQueryData(
    db.collection(BATCH_COLLECTION).where({ tenantId }),
  );
  const mappedBatches = [];
  for (const batch of batches) {
    const quantity = Number(batch.remainingQuantity || 0);
    let warehouse =
      typeof batch.warehouseId === "string"
        ? warehouseById.get(batch.warehouseId)
        : null;
    if (!warehouse) {
      const legacyName =
        typeof batch.warehouse === "string"
          ? batch.warehouse.trim().toLocaleLowerCase()
          : "";
      const matches = warehousesByName.get(legacyName) || [];
      if (matches.length === 1) warehouse = matches[0];
      if (quantity > 0 && matches.length > 1) {
        return failure(
          409,
          `批次“${batch.batchNo || batch._id}”对应多个同名仓库，无法安全迁移`,
        );
      }
    }
    if (!warehouse) {
      if (quantity > 0) {
        return failure(
          409,
          `批次“${batch.batchNo || batch._id}”的仓库“${batch.warehouse || "未填写"}”无法匹配当前空间的仓库`,
        );
      }
      continue;
    }
    mappedBatches.push({ batch, warehouse });
  }

  const creatorName = await getCreatedByName(openid);
  const defaultLocations = new Map();
  for (const warehouse of warehouses) {
    const location = await ensureDefaultLocation(
      tenantId,
      warehouse,
      openid,
      creatorName,
    );
    defaultLocations.set(warehouse._id, location);
  }

  for (const { batch, warehouse } of mappedBatches) {
    const location = defaultLocations.get(warehouse._id);
    if (
      batch.warehouseId === warehouse._id &&
      batch.locationId === location.locationId &&
      batch.locationName === location.name
    ) {
      continue;
    }
    await db.collection(BATCH_COLLECTION).doc(batch._id).update({
      data: {
        warehouseId: warehouse._id,
        locationId: location.locationId,
        locationName: location.name,
        updatedAt: Date.now(),
      },
    });
  }

  await db.collection(TENANT_COLLECTION).doc(tenantId).update({
    data: { locationManagementEnabled: true, updatedAt: Date.now() },
  });
  return success({ locationManagementEnabled: true }, "库位管理已启用");
}

async function handleWarehouseLocationAction(action, event, openid) {
  const data = event.data && typeof event.data === "object" ? event.data : {};
  const tenantId = getTenantId(event, data);
  const member = await getTenantMember(openid, tenantId);
  if (!member) return failure(403, "无权访问该租户");

  if (action === "getWarehouseLocationSettings") {
    const tenant = await getActiveTenant(tenantId);
    if (!tenant) return failure(404, "空间不存在或已停用");
    return success({
      locationManagementEnabled: tenant.locationManagementEnabled === true,
    });
  }

  if (action === "enableWarehouseLocationManagement") {
    return enableLocationManagement(openid, tenantId, member);
  }

  if (
    action === "listWarehouseLocations" ||
    action === "createWarehouseLocation" ||
    action === "updateWarehouseLocation"
  ) {
    const tenant = await getActiveTenant(tenantId);
    if (!tenant) return failure(404, "空间不存在或已停用");
    if (tenant.locationManagementEnabled !== true) {
      return failure(409, "请先启用库位管理");
    }
    const warehouseId =
      typeof data.warehouseId === "string" ? data.warehouseId.trim() : "";
    const warehouse = await getWarehouse(tenantId, warehouseId);
    if (!warehouse) return failure(404, "仓库不存在或不属于当前空间");
    await ensureCollection(LOCATION_COLLECTION);

    if (action === "listWarehouseLocations") {
      const locations = await getAllQueryData(
        db.collection(LOCATION_COLLECTION).where({ tenantId, warehouseId }),
      );
      return success({
        locations: locations.map((location) => ({
          locationId: location._id,
          warehouseId: location.warehouseId,
          name: location.name,
          code: location.code,
          isDefault: location.isDefault === true,
          status: location.status,
          description: location.description || "",
        })),
      });
    }

    if (member.role !== "admin") {
      return failure(403, "仅租户管理员可以管理库位");
    }
    const existing = await getAllQueryData(
      db.collection(LOCATION_COLLECTION).where({ tenantId, warehouseId }),
    );
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const code = typeof data.code === "string" ? data.code.trim() : "";
    const description =
      typeof data.description === "string" ? data.description.trim() : "";
    if (action === "updateWarehouseLocation") {
      const locationId =
        typeof data.locationId === "string" ? data.locationId.trim() : "";
      const location = existing.find((item) => item._id === locationId);
      if (!location) return failure(404, "库位不存在或不属于该仓库");

      const nextName = name || location.name;
      const nextCode = code || location.code;
      const nextDescription =
        typeof data.description === "string"
          ? description
          : location.description || "";
      const nextStatus =
        typeof data.status === "string" ? data.status : location.status;
      if (!nextName || nextName.length > 40) {
        return failure(400, "库位名称长度须为 1 至 40 个字符");
      }
      if (!nextCode || nextCode.length > 40) {
        return failure(400, "库位编码长度须为 1 至 40 个字符");
      }
      if (nextDescription.length > 200) {
        return failure(400, "描述最多可输入 200 个字符");
      }
      if (nextStatus !== "active" && nextStatus !== "inactive") {
        return failure(400, "库位状态无效");
      }
      if (
        existing.some(
          (item) =>
            item._id !== locationId &&
            ((typeof item.name === "string" &&
              item.name.toLocaleLowerCase() === nextName.toLocaleLowerCase()) ||
              (typeof item.code === "string" &&
                item.code.toLocaleLowerCase() === nextCode.toLocaleLowerCase())),
        )
      ) {
        return failure(409, "该仓库中库位名称或编码已存在");
      }

      const promotedLocation =
        location.isDefault === true && nextStatus === "inactive"
          ? existing.find(
              (item) =>
                item._id !== locationId &&
                item.status === "active" &&
                item.isDefault !== true,
            )
          : null;
      if (
        location.isDefault === true &&
        nextStatus === "inactive" &&
        !promotedLocation
      ) {
        return failure(409, "默认库位不能单独停用，请先新增并启用其他库位");
      }

      const now = Date.now();
      const updatedLocation = {
        tenantId,
        warehouseId,
        name: nextName,
        code: nextCode,
        isDefault: location.isDefault === true && nextStatus === "active",
        status: nextStatus,
        description: nextDescription,
        updatedAt: now,
      };
      const transaction = await db.startTransaction();
      try {
        await transaction.collection(LOCATION_COLLECTION).doc(locationId).update({
          data: updatedLocation,
        });
        if (promotedLocation) {
          await transaction
            .collection(LOCATION_COLLECTION)
            .doc(promotedLocation._id)
            .update({ data: { isDefault: true, updatedAt: now } });
        }
        await transaction.commit();
      } catch (error) {
        await transaction.rollback();
        throw error;
      }

      if (nextName !== location.name) {
        await db
          .collection(BATCH_COLLECTION)
          .where({ tenantId, locationId })
          .update({ data: { locationName: nextName, updatedAt: now } });
      }
      return success({
        location: {
          locationId,
          warehouseId,
          name: nextName,
          code: nextCode,
          isDefault: updatedLocation.isDefault,
          status: nextStatus,
          description: nextDescription,
        },
      }, "库位资料已更新");
    }

    if (!name || name.length > 40) {
      return failure(400, "库位名称长度须为 1 至 40 个字符");
    }
    if (!code || code.length > 40) {
      return failure(400, "库位编码长度须为 1 至 40 个字符");
    }
    if (description.length > 200) {
      return failure(400, "描述最多可输入 200 个字符");
    }
    if (
      existing.some(
        (location) =>
          (typeof location.name === "string" &&
            location.name.toLocaleLowerCase() === name.toLocaleLowerCase()) ||
          (typeof location.code === "string" &&
            location.code.toLocaleLowerCase() === code.toLocaleLowerCase()),
      )
    ) {
      return failure(409, "该仓库中库位名称或编码已存在");
    }

    const now = Date.now();
    const result = await db.collection(LOCATION_COLLECTION).add({
      data: {
        tenantId,
        warehouseId,
        name,
        code,
        isDefault: false,
        status: "active",
        description,
        createdBy: openid,
        createdByName: await getCreatedByName(openid),
        createdAt: now,
        updatedAt: now,
      },
    });
    return success({
      location: {
        locationId: result._id,
        warehouseId,
        name,
        code,
        isDefault: false,
        status: "active",
        description,
      },
    }, "库位新增成功");
  }

  return failure(400, "未知的库位操作指令");
}

module.exports = handleWarehouseLocationAction;
