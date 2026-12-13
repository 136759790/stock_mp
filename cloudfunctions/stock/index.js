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
const ITEM_COLLECTION = "st_items";
const GROUP_COLLECTION = "st_groups";

const success = (data, msg = "操作成功") => ({ code: 200, msg, data });
const failure = (code, msg) => ({ code, msg });

function getOpenId() {
  const context = cloud.getWXContext();
  return context.FROM_OPENID || context.OPENID || "";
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
  };

  await users.doc(userId).set({
    data: {
      openid,
      firstLoginAt: user.firstLoginAt,
      lastLoginAt: user.lastLoginAt,
      loginCount: user.loginCount,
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
        role: member.role,
      };
    })
    .filter(Boolean);

  return success({ user, tenants }, "登录成功");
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
        role: "owner",
        status: "active",
        joinedAt: now,
      },
    });
    await transaction.commit();

    return success(
      { tenant: { tenantId, tenantName: name, role: "owner" } },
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

async function handleInventoryAction(action, event, openid) {
  const data = event.data && typeof event.data === "object" ? event.data : {};
  const tenantId = event.tenantId || data.tenantId;
  const member = await getTenantMember(openid, tenantId);
  if (!member) {
    return failure(403, "无权访问该租户");
  }

  if (
    action !== "listInventory" &&
    action !== "listProductGroups" &&
    !["owner", "admin", "operator"].includes(member.role)
  ) {
    return failure(403, "当前成员没有库存操作权限");
  }

  if (action === "listInventory") {
    const result = await db
      .collection(ITEM_COLLECTION)
      .where({ tenantId })
      .orderBy("updatedAt", "desc")
      .limit(100)
      .get();
    return success({ items: result.data });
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
      })),
    });
  }

  if (action === "createProductGroup") {
    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (!name || name.length > 40) {
      return failure(400, "分组名称长度须为 1 至 40 个字符");
    }

    const groups = await db
      .collection(GROUP_COLLECTION)
      .where({ tenantId })
      .limit(100)
      .get();
    const duplicate = groups.data.some(
      (group) => group.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    );
    if (duplicate) {
      return failure(409, "该分组名称已存在");
    }

    const group = { tenantId, name, createdBy: openid, createdAt: Date.now() };
    const result = await db.collection(GROUP_COLLECTION).add({ data: group });
    return success(
      { group: { groupId: result._id, name } },
      "分组创建成功",
    );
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
    ];
    const itemFields = {};
    for (const [field, maxLength, label] of stringFields) {
      const value = data[field] === undefined ? "" : data[field];
      if (typeof value !== "string" || value.length > maxLength) {
        return failure(400, `${label}最多可输入 ${maxLength} 个字符`);
      }
      itemFields[field] = value.trim();
    }

    const requiresExpiry =
      data.requiresExpiry === undefined ? false : data.requiresExpiry;
    if (typeof requiresExpiry !== "boolean") {
      return failure(400, "到期日期管理开关格式无效");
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

    if (!barcode) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = `ST${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
        const duplicate = await db
          .collection(ITEM_COLLECTION)
          .where({ tenantId, barcode: candidate })
          .limit(1)
          .get();
        if (duplicate.data.length === 0) {
          barcode = candidate;
          break;
        }
      }
      if (!barcode) {
        throw new Error("生成商品条码失败，请重试");
      }
    } else {
      const duplicate = await db
        .collection(ITEM_COLLECTION)
        .where({ tenantId, barcode })
        .limit(1)
        .get();
      if (duplicate.data.length > 0) {
        return failure(409, "该商品条码已存在");
      }
    }

    const now = Date.now();
    const item = {
      tenantId,
      createdBy: openid,
      name,
      barcode,
      groupId,
      groupName,
      ...itemFields,
      requiresExpiry,
      quantity: 0,
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.collection(ITEM_COLLECTION).add({ data: item });
    return success({ item: { _id: result._id, ...item } }, "商品创建成功");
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
      case "createTenant":
        return await createTenant(openid, event.data || {});
      case "listInventory":
      case "listProductGroups":
      case "createProductGroup":
      case "createInventoryItem":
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
