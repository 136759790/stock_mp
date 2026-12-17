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
const RECORD_COLLECTION = "st_stock_records";
const BATCH_COLLECTION = "st_stock_batches";
const CHECK_COLLECTION = "st_stock_checks";
const FIXED_STOCK_TYPES = {
  inbound: ["采购入库", "退货入库", "调拨入库", "盘点入库"],
  outbound: ["销售出库", "采购退货", "调拨出库", "盘点出库"],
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

async function getActiveStockCheck(tenantId) {
  await ensureCollection(CHECK_COLLECTION);
  const result = await db
    .collection(CHECK_COLLECTION)
    .where({ tenantId, status: "active" })
    .limit(1)
    .get();
  let check = result.data[0] || null;
  if (
    check &&
    (check.items || []).some(
      (item) => !Array.isArray(item.batches) || !Array.isArray(item.unbatched),
    )
  ) {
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
    check = {
      ...check,
      items: snapshots,
      counts: [],
      legacyCounts,
      updatedAt,
    };
  }
  return check;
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

async function login(openid) {
  const now = Date.now();
  const users = db.collection(USER_COLLECTION);
  const userResult = await users.where({ openid }).limit(1).get();
  const existingUser = userResult.data[0];
  const userId = existingUser ? existingUser._id : openid;
  const user = {
    userId,
    openid,
    firstLoginAt: existingUser ? existingUser.firstLoginAt : now,
    lastLoginAt: now,
    loginCount: existingUser ? Number(existingUser.loginCount || 0) + 1 : 1,
    profileName: existingUser?.profileName || "",
    profileAvatarFileId: existingUser?.profileAvatarFileId || "",
    profilePhone: existingUser?.profilePhone || "",
  };

  await users.doc(userId).set({
    data: {
      openid,
      firstLoginAt: user.firstLoginAt,
      lastLoginAt: user.lastLoginAt,
      loginCount: user.loginCount,
      profileName: user.profileName,
      profileAvatarFileId: user.profileAvatarFileId,
      profilePhone: user.profilePhone,
    },
  });
  await db.collection(LOGIN_COLLECTION).add({
    data: {
      openid,
      appId: cloud.getWXContext().FROM_APPID || "",
      loginAt: now,
    },
  });

  const memberResult = await db
    .collection(MEMBER_COLLECTION)
    .where({ userId, status: "active" })
    .limit(100)
    .get();
  const members = memberResult.data || [];
  const tenantIds = [...new Set(members.map((member) => member.tenantId).filter(Boolean))];
  let tenantMap = new Map();

  if (tenantIds.length > 0) {
    const tenantResult = await db
      .collection(TENANT_COLLECTION)
      .where({ _id: _.in(tenantIds) })
      .limit(100)
      .get();
    tenantMap = new Map(tenantResult.data.map((tenant) => [tenant._id, tenant]));
  }

  const tenants = members
    .map((member) => {
      const tenant = tenantMap.get(member.tenantId);
      if (!tenant) return null;
      return {
        tenantId: tenant._id,
        tenantName: tenant.name,
        role: member.role || "user",
        tenantAvatarFileId: tenant.tenantAvatarFileId || "",
      };
    })
    .filter(Boolean);

  return success({ user, tenants }, "登录成功");
}

async function syncProfile(openid, data) {
  const profileName =
    typeof data.profileName === "string" ? data.profileName.trim() : "";
  const profileAvatarFileId =
    typeof data.profileAvatarFileId === "string"
      ? data.profileAvatarFileId.trim()
      : "";
  const profilePhone =
    typeof data.profilePhone === "string" ? data.profilePhone.trim() : "";
  if (profilePhone && !/^1[3-9]\d{9}$/.test(profilePhone)) {
    return failure(400, "手机号格式不正确");
  }

  if (!profileName || profileName.length > 40) {
    return failure(400, "微信昵称长度须为 1 至 40 个字符");
  }
  if (
    profileAvatarFileId &&
    !profileAvatarFileId.startsWith("cloud://")
  ) {
    return failure(400, "头像文件 ID 无效");
  }

  const userResult = await db
    .collection(USER_COLLECTION)
    .where({ openid })
    .limit(1)
    .get();
  const existingUser = userResult.data[0];
  if (!existingUser) {
    return failure(401, "登录状态无效，请重新进入小程序");
  }

  await db.collection(USER_COLLECTION).doc(existingUser._id).update({
    data: {
      profileName,
      ...(profileAvatarFileId ? { profileAvatarFileId } : {}),
      ...(typeof data.profilePhone === "string" ? { profilePhone } : {}),
      updatedAt: Date.now(),
    },
  });

  return await login(openid);
}

async function createTenant(openid, data) {
  const name = typeof data.name === "string" ? data.name.trim() : "";
  if (!name || name.length > 40) {
    return failure(400, "租户名称长度须为 1 至 40 个字符");
  }

  const userResult = await db
    .collection(USER_COLLECTION)
    .where({ openid })
    .limit(1)
    .get();
  const user = userResult.data[0];
  if (!user) {
    return failure(401, "登录状态无效，请重新进入小程序");
  }

  const transaction = await db.startTransaction();
  try {
    const now = Date.now();
    const tenantData = {
      name,
      ownerId: user._id,
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    const tenantResult = await transaction
      .collection(TENANT_COLLECTION)
      .add({ data: tenantData });
    const tenantId = tenantResult._id;
    if (!tenantId) {
      throw new Error("创建租户后未返回租户 ID");
    }

    await transaction.collection(MEMBER_COLLECTION).add({
      data: {
        tenantId,
        userId: user._id,
        openid,
        role: "admin",
        status: "active",
        joinedAt: now,
      },
    });
    await transaction.commit();

    return success(
      {
        tenant: {
          tenantId,
          tenantName: name,
          role: "admin",
          tenantAvatarFileId: "",
        },
      },
      "租户创建成功",
    );
  } catch (error) {
    try {
      await transaction.rollback();
    } catch (rollbackError) {
      console.error("租户创建事务回滚失败", rollbackError);
    }
    throw error;
  }
}

async function getTenantMember(openid, tenantId) {
  if (typeof tenantId !== "string" || !tenantId) {
    return null;
  }

  const result = await db
    .collection(MEMBER_COLLECTION)
    .where({ openid, tenantId, status: "active" })
    .limit(1)
    .get();
  return result.data[0] || null;
}

async function updateTenant(openid, event) {
  const data = event.data && typeof event.data === "object" ? event.data : {};
  const tenantId = event.tenantId || data.tenantId;
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const tenantAvatarFileId =
    typeof data.tenantAvatarFileId === "string"
      ? data.tenantAvatarFileId.trim()
      : "";

  if (!tenantId) {
    return failure(400, "租户 ID 无效");
  }
  if (!name || name.length > 40) {
    return failure(400, "租户名称长度须为 1 至 40 个字符");
  }
  if (tenantAvatarFileId && !tenantAvatarFileId.startsWith("cloud://")) {
    return failure(400, "空间头像文件 ID 无效");
  }

  const member = await getTenantMember(openid, tenantId);
  if (!member) {
    return failure(403, "无权访问该租户");
  }
  if (member.role !== "admin") {
    return failure(403, "仅管理员可以修改空间名称");
  }

  const tenantResult = await db
    .collection(TENANT_COLLECTION)
    .where({ _id: tenantId, status: "active" })
    .limit(1)
    .get();
  const tenant = tenantResult.data[0];
  if (!tenant) {
    return failure(404, "租户不存在或已停用");
  }

  await db.collection(TENANT_COLLECTION).doc(tenantId).update({
    data: {
      name,
      ...(tenantAvatarFileId ? { tenantAvatarFileId } : {}),
      updatedAt: Date.now(),
    },
  });

  return success(
    {
      tenant: {
        tenantId,
        tenantName: name,
        role: member.role || "user",
        tenantAvatarFileId: tenantAvatarFileId || tenant.tenantAvatarFileId || "",
      },
    },
    "租户名称更新成功",
  );
}

function fixedTenantRoles() {
  return [
    { value: "admin", label: "管理员", fixed: true },
    { value: "user", label: "普通用户", fixed: true },
  ];
}

async function getTenantRoles(openid, tenantId) {
  const operator = await getTenantMember(openid, tenantId);
  if (!operator) return failure(403, "无权访问该租户");

  const result = await db
    .collection(TENANT_ROLE_COLLECTION)
    .where({ tenantId, status: "active" })
    .orderBy("createdAt", "asc")
    .limit(100)
    .get();
  const customs = (result.data || [])
    .filter((role) => role.value && role.label)
    .map((role) => ({
      value: role.value,
      label: role.label,
      fixed: false,
    }));
  return success({ roles: [...fixedTenantRoles(), ...customs] }, "角色列表加载成功");
}

async function saveTenantRoles(openid, tenantId, data) {
  const operator = await getTenantMember(openid, tenantId);
  if (!operator) return failure(403, "无权访问该租户");
  if (operator.role !== "admin") return failure(403, "仅管理员可以设置角色");

  const roles = Array.isArray(data.roles) ? data.roles : [];
  const customs = roles.filter(
    (role) =>
      role &&
      role.fixed !== true &&
      typeof role.value === "string" &&
      typeof role.label === "string" &&
      role.value.startsWith("custom_"),
  ).map((role) => ({
    value: role.value,
    label: role.label.trim().slice(0, 20),
  })).filter((role) => role.label);

  const result = await db
    .collection(TENANT_ROLE_COLLECTION)
    .where({ tenantId, status: "active" })
    .limit(100)
    .get();
  const existing = result.data || [];
  const submittedValues = new Set(customs.map((role) => role.value));
  const removedValues = existing
    .map((role) => role.value)
    .filter((value) => !submittedValues.has(value));

  for (const role of customs) {
    const existingRole = existing.find((item) => item.value === role.value);
    if (existingRole) {
      await db.collection(TENANT_ROLE_COLLECTION).doc(existingRole._id).update({
        data: { label: role.label, updatedAt: Date.now() },
      });
    } else {
      await db.collection(TENANT_ROLE_COLLECTION).add({
        data: {
          tenantId,
          value: role.value,
          label: role.label,
          status: "active",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      });
    }
  }

  if (removedValues.length > 0) {
    const removedMemberResult = await db
      .collection(MEMBER_COLLECTION)
      .where({
        tenantId,
        status: "active",
        role: _.in(removedValues),
      })
      .limit(100)
      .get();
    for (const member of removedMemberResult.data || []) {
      await db.collection(MEMBER_COLLECTION).doc(member._id).update({
        data: { role: "user", updatedAt: Date.now() },
      });
    }
    for (const role of existing.filter((item) =>
      removedValues.includes(item.value),
    )) {
      await db.collection(TENANT_ROLE_COLLECTION).doc(role._id).update({
        data: { status: "removed", updatedAt: Date.now() },
      });
    }
  }

  return await getTenantRoles(openid, tenantId);
}

async function listTenantMembers(openid, tenantId) {
  const operator = await getTenantMember(openid, tenantId);
  if (!operator) return failure(403, "无权访问该租户");

  const memberResult = await db
    .collection(MEMBER_COLLECTION)
    .where({ tenantId, status: "active" })
    .limit(100)
    .get();
  const memberRows = [...(memberResult.data || [])];
  if (
    !memberRows.some(
      (member) => member.userId === operator.userId,
    )
  ) {
    memberRows.unshift({
      _id: `operator_${operator._id || openid}`,
      tenantId,
      userId: operator.userId || openid,
      openid,
      role: operator.role,
      status: "active",
      joinedAt: operator.joinedAt || 0,
    });
  }

  const userIds = [
    ...new Set(memberRows.map((member) => member.userId).filter(Boolean)),
  ];
  if (operator.userId && !userIds.includes(operator.userId)) {
    userIds.push(operator.userId);
  }
  let userMap = new Map();
  if (userIds.length > 0) {
    const userResult = await db
      .collection(USER_COLLECTION)
      .where({ _id: _.in(userIds) })
      .limit(100)
      .get();
    userMap = new Map(userResult.data.map((user) => [user._id, user]));
  }

  const members = memberRows.map((member) => {
    const user = userMap.get(member.userId) || {};
    const isSelf =
      !!operator.userId && member.userId === operator.userId;
    return {
      memberId: member._id,
      userId: member.userId || user._id || member.openid,
      openid: member.openid || "",
      name: user.profileName || "微信用户",
      avatarFileId: user.profileAvatarFileId || "",
      phone: user.profilePhone || "",
      role: member.role || "user",
      joinedAt: member.joinedAt || 0,
      isSelf,
    };
  });
  members.sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    return b.joinedAt - a.joinedAt;
  });
  return success({ members }, "员工列表加载成功");
}

async function updateTenantMemberRole(openid, tenantId, data) {
  const operator = await getTenantMember(openid, tenantId);
  if (!operator) return failure(403, "无权访问该租户");
  if (operator.role !== "admin") return failure(403, "仅管理员可以修改员工角色");

  const memberUserId =
    typeof data.memberUserId === "string" ? data.memberUserId.trim() : "";
  const role =
    typeof data.role === "string" ? data.role.trim() : "user";
  if (!memberUserId) return failure(400, "员工参数无效");
  if (memberUserId === operator.userId) {
    return failure(400, "不能修改自己的角色");
  }
  if (role !== "admin" && role !== "user") {
    const roleResult = await db
      .collection(TENANT_ROLE_COLLECTION)
      .where({ tenantId, value: role, status: "active" })
      .limit(1)
      .get();
    if (!roleResult.data[0]) return failure(400, "角色不存在");
  }

  const memberResult = await db
    .collection(MEMBER_COLLECTION)
    .where({ tenantId, userId: memberUserId, status: "active" })
    .limit(1)
    .get();
  const member = memberResult.data[0];
  if (!member) return failure(404, "员工不存在或已移除");

  await db.collection(MEMBER_COLLECTION).doc(member._id).update({
    data: { role, updatedAt: Date.now() },
  });
  return success(
    {
      member: {
        memberId: member._id,
        userId: memberUserId,
        role,
      },
    },
    "员工角色更新成功",
  );
}

async function removeTenantMember(openid, tenantId, data) {
  const operator = await getTenantMember(openid, tenantId);
  if (!operator) return failure(403, "无权访问该租户");
  if (operator.role !== "admin") return failure(403, "仅管理员可以移除员工");

  const memberUserId =
    typeof data.memberUserId === "string" ? data.memberUserId.trim() : "";
  if (!memberUserId) return failure(400, "员工参数无效");
  if (memberUserId === operator.userId) {
    return failure(400, "不能移除自己");
  }

  const memberResult = await db
    .collection(MEMBER_COLLECTION)
    .where({ tenantId, userId: memberUserId, status: "active" })
    .limit(1)
    .get();
  const member = memberResult.data[0];
  if (!member) return failure(404, "员工不存在或已移除");

  await db.collection(MEMBER_COLLECTION).doc(member._id).update({
    data: { status: "removed", removedAt: Date.now(), removedBy: openid },
  });
  return success({ memberUserId }, "员工已移除");
}

async function createTenantInvite(openid, tenantId) {
  const operator = await getTenantMember(openid, tenantId);
  if (!operator) return failure(403, "无权访问该租户");
  if (operator.role !== "admin") return failure(403, "仅管理员可以邀请员工");

  const now = Date.now();
  const code = crypto.randomBytes(12).toString("hex");
  const expiresAt = now + 7 * 24 * 60 * 60 * 1000;
  await db.collection(INVITE_COLLECTION).add({
    data: {
      tenantId,
      code,
      status: "active",
      maxUses: 1,
      usedCount: 0,
      creatorOpenid: openid,
      createdAt: now,
      expiresAt,
    },
  });
  return success({ code, expiresAt }, "邀请码生成成功");
}

async function joinTenantByInvite(openid, data) {
  const code = typeof data.code === "string" ? data.code.trim() : "";
  if (!code) return failure(400, "邀请码无效");

  const inviteResult = await db
    .collection(INVITE_COLLECTION)
    .where({ code, status: "active" })
    .limit(1)
    .get();
  const invite = inviteResult.data[0];
  if (!invite) return failure(404, "邀请已失效或不存在");
  if (invite.expiresAt && invite.expiresAt < Date.now()) {
    await db.collection(INVITE_COLLECTION).doc(invite._id).update({
      data: { status: "expired", updatedAt: Date.now() },
    });
    return failure(410, "邀请已过期");
  }
  if (Number(invite.usedCount || 0) >= Number(invite.maxUses || 1)) {
    return failure(410, "邀请已使用");
  }

  const userResult = await db
    .collection(USER_COLLECTION)
    .where({ openid })
    .limit(1)
    .get();
  const user = userResult.data[0];
  if (!user) return failure(401, "请先登录后再加入空间");

  const existingResult = await db
    .collection(MEMBER_COLLECTION)
    .where({ tenantId: invite.tenantId, userId: user._id, status: "active" })
    .limit(1)
    .get();
  if (!existingResult.data[0]) {
    await db.collection(MEMBER_COLLECTION).add({
      data: {
        tenantId: invite.tenantId,
        userId: user._id,
        openid,
        role: "user",
        status: "active",
        joinedAt: Date.now(),
      },
    });
  }

  await db.collection(INVITE_COLLECTION).doc(invite._id).update({
    data: {
      usedCount: Number(invite.usedCount || 0) + 1,
      usedByOpenid: openid,
      ...(Number(invite.usedCount || 0) + 1 >= Number(invite.maxUses || 1)
        ? { status: "used" }
        : {}),
      updatedAt: Date.now(),
    },
  });

  const tenantResult = await db
    .collection(TENANT_COLLECTION)
    .doc(invite.tenantId)
    .get();
  const tenant = tenantResult.data;
  if (!tenant) return failure(404, "邀请的空间不存在");
  return success(
    {
      tenant: {
        tenantId: tenant._id,
        tenantName: tenant.name,
        role: "user",
        tenantAvatarFileId: tenant.tenantAvatarFileId || "",
      },
    },
    "加入空间成功",
  );
}

function toStockRecord(record) {
  return {
    recordId: record._id,
    date: record.date || "",
    title: record.title || "",
    supplier: record.supplier || "",
    warehouse: record.warehouse || "",
    recorder: record.recorder || "",
    recorderId: record.recorderId || "",
    items: Array.isArray(record.items) ? record.items : [],
    totalQuantity: Number(record.totalQuantity || 0),
    type: record.type === "outbound" ? "outbound" : "inbound",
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

async function handleInventoryAction(action, event, openid) {
  const data = event.data && typeof event.data === "object" ? event.data : {};
  if (action === "getSharedStockRecord") {
    const recordId = typeof data.recordId === "string" ? data.recordId.trim() : "";
    const shareToken =
      typeof data.shareToken === "string" ? data.shareToken.trim() : "";
    if (!recordId || !/^[a-f0-9]{48}$/.test(shareToken)) {
      return failure(404, "分享链接无效或已失效");
    }

    await ensureCollection(RECORD_COLLECTION);
    const result = await db.collection(RECORD_COLLECTION).doc(recordId).get();
    const record = result.data;
    if (!record || record.shareToken !== shareToken) {
      return failure(404, "分享链接无效或已失效");
    }
    return success({ record: toStockRecord(record) });
  }

  const tenantId = event.tenantId || data.tenantId;
  const member = await getTenantMember(openid, tenantId);
  if (!member) {
    return failure(403, "无权访问该租户");
  }

  if (
    action !== "listInventory" &&
    action !== "listProductGroups" &&
    action !== "listStockOptions" &&
    action !== "listStockContacts" &&
    action !== "listStockRecords" &&
    action !== "resolveStockScan" &&
    action !== "listStockBatches" &&
    !["admin", "owner", "operator"].includes(member.role)
  ) {
    return failure(403, "当前成员没有库存操作权限");
  }

  const stockMutationActions = [
    "createInventoryItem",
    "addProductSku",
    "createInboundRecord",
    "createOutboundRecord",
    "adjustInventoryItem",
  ];
  if (stockMutationActions.includes(action)) {
    const activeCheck = await getActiveStockCheck(tenantId);
    if (activeCheck) {
      return failure(409, "盘点进行中，盘点完成前不能出入库或修改库存");
    }
  }

  if (
    action === "getStockCheckStatus" ||
    action === "listStockChecks"
  ) {
    await ensureCollection(CHECK_COLLECTION);
    if (action === "getStockCheckStatus") {
      const activeCheck = await getActiveStockCheck(tenantId);
      return success({ check: activeCheck ? {
        checkId: activeCheck._id,
        mode: activeCheck.mode,
        status: activeCheck.status,
        warehouse: activeCheck.warehouse || "",
        selectedProductIds: activeCheck.selectedProductIds || [],
        items: activeCheck.items || [],
        counts: activeCheck.counts || [],
        legacyCounts: activeCheck.legacyCounts || [],
        createdAt: activeCheck.createdAt,
      } : null });
    }
    const checks = await getAllQueryData(
      db
        .collection(CHECK_COLLECTION)
        .where({ tenantId })
        .orderBy("createdAt", "desc"),
    );
    return success({
      checks: checks.map((check) => ({
        checkId: check._id,
        mode: check.mode,
        status: check.status,
        warehouse: check.warehouse || "",
        selectedProductIds: check.selectedProductIds || [],
        items: check.items || [],
        counts: check.counts || [],
        createdAt: check.createdAt,
        completedAt: check.completedAt || 0,
      })),
    });
  }

  if (action === "startStockCheck") {
    const activeCheck = await getActiveStockCheck(tenantId);
    if (activeCheck) {
      return failure(409, "已有盘点正在进行，请先完成或取消");
    }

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
    const selectedSet = new Set(requestedIds);
    const selectedItems = mode === "all"
      ? inventory
      : inventory.filter((item) => selectedSet.has(item._id));
    if (mode === "partial" && selectedItems.length === 0) {
      return failure(400, "请至少选择一个盘点商品");
    }

    const now = Date.now();
    const snapshots = await buildStockCheckSnapshots(
      tenantId,
      selectedItems,
      warehouseName,
    );
    const check = {
      tenantId,
      mode,
      status: "active",
      warehouse: warehouseName,
      selectedProductIds: snapshots.map((item) => item.productId),
      items: snapshots,
      counts: [],
      createdBy: openid,
      createdByName: await getCreatedByName(openid),
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection(CHECK_COLLECTION).add({ data: check });
    return success({
      check: {
        checkId: result._id,
        mode,
        status: "active",
        warehouse: warehouseName,
        selectedProductIds: check.selectedProductIds,
        items: snapshots,
        counts: [],
        createdAt: now,
      },
    }, "盘点已开始，库存已锁定");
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

    const activeCheck = await getActiveStockCheck(tenantId);
    if (!activeCheck || activeCheck._id !== checkId) {
      return failure(404, "没有可暂存的进行中盘点");
    }
    const normalized = await normalizeStockCheckCounts(activeCheck, counts);
    if (normalized.error) return failure(400, normalized.error);

    const savedAt = Date.now();
    await db.collection(CHECK_COLLECTION).doc(checkId).update({
      data: { counts: normalized.counts, updatedAt: savedAt },
    });
    return success({ counts: normalized.counts, savedAt }, "盘点数据已暂存");
  }

  if (action === "cancelStockCheck") {
    const checkId = typeof data.checkId === "string" ? data.checkId.trim() : "";
    if (!checkId) {
      return failure(400, "盘点编号无效");
    }
    const activeCheck = await getActiveStockCheck(tenantId);
    if (!activeCheck || activeCheck._id !== checkId) {
      return failure(404, "没有可取消的进行中盘点");
    }
    await db.collection(CHECK_COLLECTION).doc(checkId).update({
      data: { status: "cancelled", updatedAt: Date.now(), completedAt: Date.now() },
    });
    return success({ check: null }, "盘点已取消，库存已解锁");
  }

  if (action === "completeStockCheck") {
    const checkId = typeof data.checkId === "string" ? data.checkId.trim() : "";
    const rawCounts = Array.isArray(data.counts) ? data.counts : [];
    if (!checkId) {
      return failure(400, "盘点编号无效");
    }
    const activeCheck = await getActiveStockCheck(tenantId);
    if (!activeCheck || activeCheck._id !== checkId) {
      return failure(404, "没有可完成的进行中盘点");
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
    const createdByName = await getCreatedByName(openid);
    const datePrefix = new Date(Date.now() + 8 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const transaction = await db.startTransaction();
    try {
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
              await transaction.collection(BATCH_COLLECTION).doc(batch._id).update({
                data: {
                  remainingQuantity,
                  status: remainingQuantity === 0 ? "depleted" : "active",
                  updatedAt: Date.now(),
                },
              });
              remainingByBatch.set(batch._id, remainingQuantity);
            }
          } else if (delta > 0) {
            const now = Date.now();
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
      await transaction.collection(CHECK_COLLECTION).doc(checkId).update({
        data: {
          status: "completed",
          counts,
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
    const code = typeof data.code === "string" ? data.code.trim() : "";
    if (!code) return failure(400, "扫码内容不能为空");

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
    if (productResult.data.length > 1) {
      return success({ kind: "ambiguous" });
    }
    if (productResult.data[0]) {
      return success({
        kind: "product",
        productId: productResult.data[0]._id,
      });
    }
    return success({ kind: "notFound" });
  }

  if (action === "listStockRecords") {
    await ensureCollection(RECORD_COLLECTION);
    const result = await db
      .collection(RECORD_COLLECTION)
      .where({ tenantId })
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();
    const records = result.data.map(toStockRecord);
    return success({ records });
  }

  if (action === "listStockBatches") {
    await ensureCollection(BATCH_COLLECTION);
    const productId =
      typeof data.productId === "string" ? data.productId.trim() : "";
    const skuId =
      typeof data.skuId === "string" ? data.skuId.trim() : "";
    const warehouse =
      typeof data.warehouse === "string" ? data.warehouse.trim() : "";
    let query = db.collection(BATCH_COLLECTION).where({ tenantId });
    if (productId) query = query.where({ productId });
    if (skuId) query = query.where({ skuId });
    if (warehouse) query = query.where({ warehouse });
    const batchData = await getAllQueryData(
      query.orderBy("createdAt", "desc"),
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
    if (!imageFileId.startsWith("cloud://")) {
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
      const result = await db.collection(WAREHOUSE_COLLECTION).add({
        data: warehouse,
      });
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

  if (action === "createInboundRecord") {
    const date = typeof data.date === "string" ? data.date.trim() : "";
    const title = typeof data.title === "string" ? data.title.trim() : "";
    const supplier =
      typeof data.supplier === "string" ? data.supplier.trim() : "";
    const warehouse =
      typeof data.warehouse === "string" ? data.warehouse.trim() : "";
    const recorder =
      typeof data.recorder === "string" ? data.recorder.trim() : "";
    const recorderId =
      typeof data.recorderId === "string" ? data.recorderId.trim() : "";
    const notes = typeof data.notes === "string" ? data.notes.trim() : "";
    const imageFileIds = Array.isArray(data.imageFileIds)
      ? data.imageFileIds.filter(
          (fileId) =>
            typeof fileId === "string" && fileId.startsWith("cloud://"),
        )
      : [];
    const items = Array.isArray(data.items) ? data.items : [];

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return failure(400, "入库日期无效");
    }
    if (!title) {
      return failure(400, "请选择入库标题");
    }
    if (!supplier) {
      return failure(400, "请选择供应商");
    }
    if (!warehouse) {
      return failure(400, "请选择存储仓库");
    }
    if (!recorder) {
      return failure(400, "请选择记录人");
    }
    if (items.length === 0) {
      return failure(400, "请至少添加一个入库商品");
    }

    await ensureCollection(RECORD_COLLECTION);
    await ensureCollection(BATCH_COLLECTION);

    const normalizedItems = [];
    for (const item of items) {
      const productId =
        typeof item.productId === "string" ? item.productId.trim() : "";
      const skuId = typeof item.skuId === "string" ? item.skuId.trim() : "";
      const skuName =
        typeof item.skuName === "string" ? item.skuName.trim() : "";
      const quantity = Number(item.quantity);
      const name = typeof item.name === "string" ? item.name.trim() : "";
      const code = typeof item.code === "string" ? item.code.trim() : "";
      const unit = typeof item.unit === "string" ? item.unit.trim() : "";
      const batchNo =
        typeof item.batchNo === "string" ? item.batchNo.trim() : "";
      const expiryDate =
        typeof item.expiryDate === "string" ? item.expiryDate.trim() : "";
      const productionDate =
        typeof item.productionDate === "string"
          ? item.productionDate.trim()
          : "";
      const shelfLifeDays =
        item.shelfLifeDays === undefined ? undefined : Number(item.shelfLifeDays);
      if (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
        return failure(400, "商品到期日期无效");
      }
      if (productionDate && !/^\d{4}-\d{2}-\d{2}$/.test(productionDate)) {
        return failure(400, "商品生产日期无效");
      }
      if (
        shelfLifeDays !== undefined &&
        (!Number.isSafeInteger(shelfLifeDays) || shelfLifeDays <= 0)
      ) {
        return failure(400, "商品保质期天数无效");
      }
      if (!productId || !name || !Number.isSafeInteger(quantity) || quantity <= 0) {
        return failure(400, "入库商品或数量无效");
      }
      normalizedItems.push({
        productId,
        ...(skuId ? { skuId } : {}),
        ...(skuName ? { skuName } : {}),
        name,
        code,
        unit,
        quantity,
        batchNo,
        expiryDate,
        ...(productionDate ? { productionDate } : {}),
        ...(shelfLifeDays !== undefined ? { shelfLifeDays } : {}),
      });
    }

    const createdByName = await getCreatedByName(openid);
    const transaction = await db.startTransaction();
    try {
      for (const entry of normalizedItems) {
        const itemResult = await transaction
          .collection(ITEM_COLLECTION)
          .where({ _id: entry.productId, tenantId })
          .limit(1)
          .get();
        const existing = itemResult.data[0];
        if (!existing) {
          await transaction.rollback();
          return failure(404, `商品不存在：${entry.name}`);
        }
        if (existing.requiresExpiry === true && !entry.expiryDate) {
          await transaction.rollback();
          return failure(400, `请填写${entry.name}的到期日期`);
        }
        const hasProductionDate = Boolean(entry.productionDate);
        const hasShelfLifeDays = entry.shelfLifeDays !== undefined;
        if (hasProductionDate !== hasShelfLifeDays) {
          await transaction.rollback();
          return failure(400, `商品${entry.name}的生产日期和保质期需要同时填写`);
        }
        if (hasProductionDate && hasShelfLifeDays) {
          const calculatedExpiryDate = addDaysToDate(
            entry.productionDate,
            entry.shelfLifeDays,
          );
          if (!calculatedExpiryDate || calculatedExpiryDate !== entry.expiryDate) {
            await transaction.rollback();
            return failure(400, `商品${entry.name}的到期日期与生产日期和保质期不一致`);
          }
        }

        const updatePayload = {
          quantity: existing.quantity + entry.quantity,
          updatedAt: Date.now(),
        };
        if (Array.isArray(existing.skus) && existing.skus.length > 0) {
          let targetSkuIndex = -1;
          if (entry.skuId) {
            targetSkuIndex = existing.skus.findIndex(
              (sku) => sku.skuId === entry.skuId,
            );
            if (targetSkuIndex === -1) {
              await transaction.rollback();
              return failure(404, `商品规格不存在：${entry.name}`);
            }
          } else if (existing.skus.length === 1) {
            targetSkuIndex = 0;
          } else {
            await transaction.rollback();
            return failure(400, `请选择${entry.name}的规格`);
          }
          const targetSku = existing.skus[targetSkuIndex];
          entry.skuId = targetSku.skuId;
          entry.skuName = entry.skuName || targetSku.name;
          entry.code = entry.code || targetSku.code || existing.code || "";
          updatePayload.skus = existing.skus.map((sku, idx) =>
            idx === targetSkuIndex
              ? { ...sku, quantity: Number(sku.quantity || 0) + entry.quantity }
              : sku,
          );
        }

        await transaction.collection(ITEM_COLLECTION).doc(existing._id).update({
          data: updatePayload,
        });
      }

      const now = Date.now();
      for (let index = 0; index < normalizedItems.length; index += 1) {
        normalizedItems[index].batchNo =
          normalizedItems[index].batchNo ||
          `B${String(now).slice(-8)}${String(index + 1).padStart(2, "0")}`;
      }
      const record = {
        tenantId,
        date,
        title,
        supplier,
        warehouse,
        recorder,
        recorderId,
        items: normalizedItems,
        totalQuantity: normalizedItems.reduce(
          (total, entry) => total + entry.quantity,
          0,
        ),
        imageFileIds,
        notes,
        type: "inbound",
        status: "completed",
        createdBy: openid,
        createdByName,
        createdAt: now,
        updatedAt: now,
      };
      const result = await transaction.collection(RECORD_COLLECTION).add({
        data: record,
      });
      for (let index = 0; index < normalizedItems.length; index += 1) {
        const entry = normalizedItems[index];
        const batchNo =
          entry.batchNo ||
          `B${String(now).slice(-8)}${String(index + 1).padStart(2, "0")}`;
        entry.batchNo = batchNo;
        await transaction.collection(BATCH_COLLECTION).add({
          data: {
            tenantId,
            productId: entry.productId,
            skuId: entry.skuId || "",
            skuName: entry.skuName || "",
            productName: entry.name,
            productCode: entry.code,
            batchNo,
            warehouse,
            inboundDate: date,
            productionDate: entry.productionDate || "",
            shelfLifeDays: entry.shelfLifeDays || 0,
            expiryDate: entry.expiryDate,
            initialQuantity: entry.quantity,
            remainingQuantity: entry.quantity,
            inboundRecordId: result._id,
            status: "active",
            createdBy: openid,
            createdByName,
            createdAt: now,
            updatedAt: now,
          },
        });
      }
      await transaction.commit();
      return success(
        { record: { _id: result._id, ...record } },
        "入库保存成功",
      );
    } catch (error) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("入库事务回滚失败", rollbackError);
      }
      throw error;
    }
  }

  if (action === "createOutboundRecord") {
    const date = typeof data.date === "string" ? data.date.trim() : "";
    const title = typeof data.title === "string" ? data.title.trim() : "";
    const supplier =
      typeof data.supplier === "string" ? data.supplier.trim() : "";
    const warehouse =
      typeof data.warehouse === "string" ? data.warehouse.trim() : "";
    const recorder =
      typeof data.recorder === "string" ? data.recorder.trim() : "";
    const recorderId =
      typeof data.recorderId === "string" ? data.recorderId.trim() : "";
    const notes = typeof data.notes === "string" ? data.notes.trim() : "";
    const imageFileIds = Array.isArray(data.imageFileIds)
      ? data.imageFileIds.filter(
          (fileId) =>
            typeof fileId === "string" && fileId.startsWith("cloud://"),
        )
      : [];
    const items = Array.isArray(data.items) ? data.items : [];

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return failure(400, "出库日期无效");
    }
    if (!title) {
      return failure(400, "请选择出库类型");
    }
    if (!supplier) {
      return failure(400, "请选择供应商");
    }
    if (!warehouse) {
      return failure(400, "请选择出货仓库");
    }
    if (!recorder) {
      return failure(400, "请选择记录人");
    }
    if (items.length === 0) {
      return failure(400, "请至少添加一个出库商品");
    }

    await ensureCollection(RECORD_COLLECTION);
    await ensureCollection(BATCH_COLLECTION);

    const normalizedItems = [];
    for (const item of items) {
      const productId =
        typeof item.productId === "string" ? item.productId.trim() : "";
      const skuId = typeof item.skuId === "string" ? item.skuId.trim() : "";
      const skuName =
        typeof item.skuName === "string" ? item.skuName.trim() : "";
      const quantity = Number(item.quantity);
      const name = typeof item.name === "string" ? item.name.trim() : "";
      const code = typeof item.code === "string" ? item.code.trim() : "";
      const unit = typeof item.unit === "string" ? item.unit.trim() : "";
      if (
        item.outboundStrategy !== undefined &&
        !["fifo", "expiry", "manual"].includes(item.outboundStrategy)
      ) {
        return failure(400, `商品${name || "出库商品"}的批次分配方式无效`);
      }
      const outboundStrategy = item.outboundStrategy || "fifo";
      if (!productId || !name || !Number.isSafeInteger(quantity) || quantity <= 0) {
        return failure(400, "出库商品或数量无效");
      }
      const normalizedItem = {
        productId,
        ...(skuId ? { skuId } : {}),
        ...(skuName ? { skuName } : {}),
        name,
        code,
        unit,
        quantity,
        outboundStrategy,
      };
      if (outboundStrategy === "manual") {
        if (!Array.isArray(item.batchAllocations) || item.batchAllocations.length === 0) {
          return failure(400, `请为${name}选择出库批次`);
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
          return failure(400, `商品${name}的批次数量合计与出库数量不一致`);
        }
        normalizedItem.batchAllocations = batchAllocations;
      }
      normalizedItems.push(normalizedItem);
    }

    const createdByName = await getCreatedByName(openid);
    const transaction = await db.startTransaction();
    try {
      for (const entry of normalizedItems) {
        const itemResult = await transaction
          .collection(ITEM_COLLECTION)
          .where({ _id: entry.productId, tenantId })
          .limit(1)
          .get();
        const existing = itemResult.data[0];
        if (!existing) {
          await transaction.rollback();
          return failure(404, `商品不存在：${entry.name}`);
        }
        const quantity = existing.quantity - entry.quantity;
        if (quantity < 0) {
          await transaction.rollback();
          return failure(409, `库存不足：${entry.name}`);
        }

        let updatedSkus;
        if (Array.isArray(existing.skus) && existing.skus.length > 0) {
          let targetSkuIndex = -1;
          if (entry.skuId) {
            targetSkuIndex = existing.skus.findIndex(
              (sku) => sku.skuId === entry.skuId,
            );
            if (targetSkuIndex === -1) {
              await transaction.rollback();
              return failure(404, `商品规格不存在：${entry.name}`);
            }
          } else if (existing.skus.length === 1) {
            targetSkuIndex = 0;
          } else {
            await transaction.rollback();
            return failure(400, `请选择${entry.name}的规格`);
          }
          const targetSku = existing.skus[targetSkuIndex];
          entry.skuId = targetSku.skuId;
          entry.skuName = entry.skuName || targetSku.name;
          entry.code = entry.code || targetSku.code || existing.code || "";
          const skuRemaining = Number(targetSku.quantity || 0) - entry.quantity;
          if (skuRemaining < 0) {
            await transaction.rollback();
            return failure(
              409,
              `库存不足：${entry.name}${targetSku.name ? ` (${targetSku.name})` : ""}`,
            );
          }
          updatedSkus = existing.skus.map((sku, idx) =>
            idx === targetSkuIndex ? { ...sku, quantity: skuRemaining } : sku,
          );
        }

        const batchWhere = {
          tenantId,
          productId: entry.productId,
          warehouse,
          status: "active",
          remainingQuantity: _.gt(0),
        };
        if (entry.skuId) {
          batchWhere.skuId = entry.skuId;
        }
        const batchResult = await transaction
          .collection(BATCH_COLLECTION)
          .where(batchWhere)
          .limit(100)
          .get();
        const getInboundDate = (batch) => {
          if (typeof batch.inboundDate === "string" && batch.inboundDate) {
            return batch.inboundDate;
          }
          const createdAt = Number(batch.createdAt || 0);
          if (!Number.isFinite(createdAt) || createdAt <= 0) return "";
          const createdDate = new Date(createdAt);
          return Number.isNaN(createdDate.getTime())
            ? ""
            : createdDate.toISOString().slice(0, 10);
        };
        const batches = (batchResult.data || []).sort((a, b) => {
          if (entry.outboundStrategy === "expiry") {
            const expiryA = a.expiryDate || "9999-12-31";
            const expiryB = b.expiryDate || "9999-12-31";
            if (expiryA !== expiryB) return expiryA.localeCompare(expiryB);
          }
          const inboundA = getInboundDate(a);
          const inboundB = getInboundDate(b);
          if (inboundA !== inboundB) return inboundA.localeCompare(inboundB);
          return Number(a.createdAt || 0) - Number(b.createdAt || 0);
        });

        if (
          entry.outboundStrategy === "expiry" &&
          !batches.some((batch) => Boolean(batch.expiryDate))
        ) {
          await transaction.rollback();
          return failure(400, `商品${entry.name}没有有效期批次，无法按到期时间出库`);
        }

        let required = entry.quantity;
        const allocations = [];
        if (entry.outboundStrategy === "manual") {
          for (const selectedBatch of entry.batchAllocations) {
            const batch = batches.find(
              (candidate) => candidate._id === selectedBatch.batchId,
            );
            if (!batch) {
              await transaction.rollback();
              return failure(409, `商品${entry.name}选择的批次已不可用，请重新选择`);
            }
            const available = Number(batch.remainingQuantity || 0);
            if (selectedBatch.quantity > available) {
              await transaction.rollback();
              return failure(409, `商品${entry.name}的批次库存不足，请重新选择`);
            }
            const remainingQuantity = available - selectedBatch.quantity;
            await transaction.collection(BATCH_COLLECTION).doc(batch._id).update({
              data: {
                remainingQuantity,
                status: remainingQuantity === 0 ? "depleted" : "active",
                updatedAt: Date.now(),
              },
            });
            allocations.push({
              batchId: batch._id,
              batchNo: batch.batchNo || "",
              quantity: selectedBatch.quantity,
            });
          }
          required = 0;
        } else {
          for (const batch of batches) {
            if (required <= 0) break;
            const available = Number(batch.remainingQuantity || 0);
            const allocated = Math.min(required, available);
            if (allocated <= 0) continue;
            const remainingQuantity = available - allocated;
            await transaction.collection(BATCH_COLLECTION).doc(batch._id).update({
              data: {
                remainingQuantity,
                status: remainingQuantity === 0 ? "depleted" : "active",
                updatedAt: Date.now(),
              },
            });
            allocations.push({
              batchId: batch._id,
              batchNo: batch.batchNo || "",
              quantity: allocated,
            });
            required -= allocated;
          }
        }
        if (required > 0) {
          await transaction.rollback();
          return failure(409, `可扣减批次库存不足：${entry.name}`);
        }
        entry.batchAllocations = allocations;

        await transaction.collection(ITEM_COLLECTION).doc(existing._id).update({
          data: {
            quantity,
            ...(updatedSkus ? { skus: updatedSkus } : {}),
            updatedAt: Date.now(),
          },
        });
      }

      const now = Date.now();
      const record = {
        tenantId,
        date,
        title,
        supplier,
        warehouse,
        recorder,
        recorderId,
        items: normalizedItems,
        totalQuantity: normalizedItems.reduce(
          (total, entry) => total + entry.quantity,
          0,
        ),
        imageFileIds,
        notes,
        type: "outbound",
        status: "completed",
        createdBy: openid,
        createdByName,
        createdAt: now,
        updatedAt: now,
      };
      const result = await transaction.collection(RECORD_COLLECTION).add({
        data: record,
      });
      await transaction.commit();
      return success(
        { record: { _id: result._id, ...record } },
        "出库保存成功",
      );
    } catch (error) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("出库事务回滚失败", rollbackError);
      }
      throw error;
    }
  }

  if (action === "adjustInventoryItem") {
    const id = typeof data.id === "string" ? data.id : "";
    const delta = Number(data.delta);
    if (!id || !Number.isSafeInteger(delta) || Math.abs(delta) !== 1) {
      return failure(400, "商品 ID 及库存调整值无效");
    }

    const transaction = await db.startTransaction();
    try {
      const itemResult = await transaction
        .collection(ITEM_COLLECTION)
        .where({ _id: id, tenantId })
        .limit(1)
        .get();
      const existing = itemResult.data[0];
      if (!existing) {
        await transaction.rollback();
        return failure(404, "商品不存在");
      }

      const quantity = existing.quantity + delta;
      if (quantity < 0) {
        await transaction.rollback();
        return failure(409, "库存不能小于零");
      }

      const updatedAt = Date.now();
      await transaction.collection(ITEM_COLLECTION).doc(id).update({
        data: { quantity, updatedAt },
      });
      await transaction.commit();
      return success(
        { item: { ...existing, quantity, updatedAt } },
        "库存更新成功",
      );
    } catch (error) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("库存调整事务回滚失败", rollbackError);
      }
      throw error;
    }
  }

  return failure(400, `不支持的库存操作: ${action}`);
}

exports.main = async (event = {}) => {
  const action = typeof event.action === "string" ? event.action : "";

  try {
    const openid = getOpenId();
    if (!openid) {
      return failure(401, "无法获取微信登录身份");
    }

    switch (action) {
      case "login":
        return await login(openid);
      case "syncProfile":
        return await syncProfile(openid, event.data || {});
      case "createTenant":
        return await createTenant(openid, event.data || {});
      case "updateTenant":
        return await updateTenant(openid, event);
      case "listTenantMembers":
        return await listTenantMembers(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
        );
      case "updateTenantMemberRole":
        return await updateTenantMemberRole(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
          event.data || {},
        );
      case "removeTenantMember":
        return await removeTenantMember(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
          event.data || {},
        );
      case "createTenantInvite":
        return await createTenantInvite(openid, event.tenantId);
      case "joinTenantByInvite":
        return await joinTenantByInvite(openid, event.data || {});
      case "getTenantRoles":
        return await getTenantRoles(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
        );
      case "saveTenantRoles":
        return await saveTenantRoles(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
          event.data || {},
        );
      case "listInventory":
      case "listProductGroups":
      case "createProductGroup":
      case "updateProductGroup":
      case "deleteProductGroup":
      case "createInventoryItem":
      case "addProductSku":
      case "listStockOptions":
      case "createStockOption":
      case "listStockContacts":
      case "createStockContact":
      case "getStockCheckStatus":
      case "listStockChecks":
      case "startStockCheck":
      case "saveStockCheckDraft":
      case "completeStockCheck":
      case "cancelStockCheck":
      case "createInboundRecord":
      case "createOutboundRecord":
      case "listStockRecords":
      case "resolveStockScan":
      case "getSharedStockRecord":
      case "createStockRecordShare":
      case "revokeStockRecordShare":
      case "listStockBatches":
      case "updateInventoryItemImage":
      case "adjustInventoryItem":
        return await handleInventoryAction(action, event, openid);
      default:
        return failure(400, `未知的 action 操作指令: ${action}`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[stock 云函数异常][action:${action}]`, error);
    return failure(500, message);
  }
};
