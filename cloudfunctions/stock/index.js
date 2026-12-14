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
    !["admin", "owner", "operator"].includes(member.role)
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

    const group = {
      tenantId,
      name,
      parentId,
      createdBy: openid,
      createdAt: Date.now(),
    };
    const result = await db.collection(GROUP_COLLECTION).add({ data: group });
    return success(
      { group: { groupId: result._id, name, parentId } },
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

    let code = typeof itemFields.code === "string" ? itemFields.code.trim() : "";
    if (code) {
      const duplicateCode = await db
        .collection(ITEM_COLLECTION)
        .where({ tenantId, code })
        .limit(1)
        .get();
      if (duplicateCode.data.length > 0) {
        return failure(409, "该商品编码已存在");
      }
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
        const duplicateCode = await db
          .collection(ITEM_COLLECTION)
          .where({ tenantId, code: candidate })
          .limit(1)
          .get();
        if (duplicateCode.data.length === 0) {
          code = candidate;
          break;
        }
      }
      if (!code) {
        throw new Error("生成商品编码失败，请重试");
      }
    }
    itemFields.code = code;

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
      case "createInventoryItem":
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
