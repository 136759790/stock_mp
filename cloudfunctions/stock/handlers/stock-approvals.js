"use strict";

const {
  db,
  APPROVAL_COLLECTION,
  CHECK_COLLECTION,
  MEMBER_COLLECTION,
  RECORD_COLLECTION,
  TENANT_ROLE_COLLECTION,
  ensureCollection,
  getCreatedByName,
  success,
  failure,
} = require("../shared");

const TYPE_LABELS = {
  inbound: "入库",
  outbound: "出库",
  transfer: "调拨",
  stockCheck: "盘点",
};

const ACTIONS = {
  inbound: "createInboundRecord",
  outbound: "createOutboundRecord",
  transfer: "createTransferRecord",
  stockCheck: "completeStockCheck",
};

function validatePayload(type, payload) {
  if (!payload || typeof payload !== "object") return "审批单据内容无效";
  if (type === "stockCheck") {
    if (
      typeof payload.checkId !== "string" ||
      !payload.checkId.trim() ||
      !Array.isArray(payload.counts)
    ) {
      return "盘点审批内容无效";
    }
    return "";
  }

  if (
    typeof payload.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(payload.date)
  ) {
    return `${TYPE_LABELS[type]}日期无效`;
  }
  if (!Array.isArray(payload.items) || payload.items.length < 1 || payload.items.length > 100) {
    return `${TYPE_LABELS[type]}商品明细无效`;
  }
  if (
    payload.items.some(
      (item) =>
        !item ||
        typeof item.productId !== "string" ||
        !item.productId.trim() ||
        typeof item.name !== "string" ||
        !item.name.trim() ||
        !Number.isSafeInteger(Number(item.quantity)) ||
        Number(item.quantity) <= 0,
    )
  ) {
    return `${TYPE_LABELS[type]}商品或数量无效`;
  }
  if (type === "transfer") {
    if (
      typeof payload.sourceWarehouse !== "string" ||
      typeof payload.destinationWarehouse !== "string" ||
      !payload.sourceWarehouse.trim() ||
      !payload.destinationWarehouse.trim() ||
      payload.sourceWarehouse.trim() === payload.destinationWarehouse.trim()
    ) {
      return "调拨仓库无效";
    }
  } else if (
    typeof payload.title !== "string" ||
    !payload.title.trim() ||
    typeof payload.supplier !== "string" ||
    !payload.supplier.trim() ||
    typeof payload.warehouse !== "string" ||
    !payload.warehouse.trim() ||
    typeof payload.recorder !== "string" ||
    !payload.recorder.trim()
  ) {
    return `${TYPE_LABELS[type]}类型或仓库无效`;
  }
  return "";
}

async function buildStages(tenantId, flow, submitterOpenid) {
  if (!flow || flow.enabled !== true || !Array.isArray(flow.stages)) {
    return { error: "当前单据类型未启用审批流程" };
  }
  if (flow.stages.length < 1 || flow.stages.length > 5) {
    return { error: "审批流程级别无效，请联系管理员检查设置" };
  }

  const customRoleResult = await db
    .collection(TENANT_ROLE_COLLECTION)
    .where({ tenantId, status: "active" })
    .limit(100)
    .get();
  const roleLabels = new Map([
    ["admin", "管理员"],
    ["user", "普通用户"],
    ...(customRoleResult.data || []).map((role) => [role.value, role.label]),
  ]);
  const stages = [];
  let allStagesAreSubmitterOnly = true;

  for (const configuredStage of flow.stages) {
    const role =
      configuredStage && typeof configuredStage.role === "string"
        ? configuredStage.role.trim()
        : "";
    const signMode = configuredStage && configuredStage.signMode;
    if (!roleLabels.has(role) || (signMode !== "any" && signMode !== "all")) {
      return { error: "审批流程包含无效的角色或签署方式" };
    }
    const memberResult = await db
      .collection(MEMBER_COLLECTION)
      .where({ tenantId, status: "active", role })
      .limit(100)
      .get();
    const memberOpenids = [...new Set(
      (memberResult.data || [])
        .map((member) => member.openid)
        .filter(Boolean),
    )];
    if (!memberOpenids.length) {
      return { error: "审批角色没有成员" };
    }
    const approverIds = memberOpenids.filter(
      (approverOpenid) => approverOpenid !== submitterOpenid,
    );
    if (approverIds.length > 0) allStagesAreSubmitterOnly = false;
    stages.push({
      role,
      roleLabel: roleLabels.get(role),
      signMode,
      approverIds,
      approvedBy: [],
    });
  }
  if (allStagesAreSubmitterOnly) return { directSubmission: true };
  if (stages.some((stage) => stage.approverIds.length === 0)) {
    return { error: "提交人不能自审" };
  }
  return { stages };
}

function makeTaskTitle(type, payload) {
  if (type === "stockCheck") {
    return `盘点单（${payload.warehouse || "仓库"}）`;
  }
  if (type === "transfer") return "仓库调拨";
  return typeof payload.title === "string" ? payload.title : TYPE_LABELS[type];
}

async function createPendingTask({ tenantId, openid, data }) {
  const type = typeof data.type === "string" ? data.type : "";
  const payload = data.payload;
  if (!TYPE_LABELS[type]) return failure(400, "审批单据类型无效");
  const payloadError = validatePayload(type, payload);
  if (payloadError) return failure(400, payloadError);

  const serializedPayload = JSON.stringify(payload);
  if (Buffer.byteLength(serializedPayload, "utf8") > 256 * 1024) {
    return failure(400, "审批单据内容过大");
  }
  const stageResult = await buildStages(tenantId, data.flow, openid);
  if (stageResult.directSubmission) return null;
  if (stageResult.error) return failure(400, stageResult.error);

  await ensureCollection(APPROVAL_COLLECTION);
  if (type === "stockCheck") await ensureCollection(CHECK_COLLECTION);
  const createdByName = await getCreatedByName(openid);
  const now = Date.now();
  const task = {
    tenantId,
    type,
    typeLabel: TYPE_LABELS[type],
    title: makeTaskTitle(type, payload),
    status: "pending",
    payload,
    stages: stageResult.stages,
    currentStage: 0,
    history: [],
    createdBy: openid,
    createdByName,
    createdAt: now,
    updatedAt: now,
  };

  if (type === "stockCheck") {
    const checkResult = await db
      .collection(CHECK_COLLECTION)
      .where({ _id: payload.checkId, tenantId, status: "active" })
      .limit(1)
      .get();
    if (!checkResult.data[0] || checkResult.data[0].approvalStatus === "pending") {
      return failure(409, "盘点单状态已变化，无法提交审批");
    }
    const check = checkResult.data[0];
    const checkItems = Array.isArray(check.items) ? check.items : [];
    task.title = `盘点单（${check.warehouse || "仓库"}）`;
    task.payload = {
      ...payload,
      warehouse: check.warehouse || "",
      itemCount: checkItems.length,
      items: checkItems.slice(0, 20).map((item) => ({
        name: item.name || "商品",
        quantity: item.quantity || 0,
        unit: item.unit || "",
      })),
      notes: check.notes || "",
    };

    const transaction = await db.startTransaction();
    try {
      const currentCheckResult = await transaction
        .collection(CHECK_COLLECTION)
        .doc(payload.checkId)
        .get();
      const currentCheck = currentCheckResult.data;
      if (
        !currentCheck ||
        currentCheck.status !== "active" ||
        currentCheck.approvalStatus === "pending"
      ) {
        await transaction.rollback();
        return failure(409, "盘点单状态已变化，无法提交审批");
      }
      const taskResult = await transaction
        .collection(APPROVAL_COLLECTION)
        .add({ data: task });
      await transaction.collection(CHECK_COLLECTION).doc(payload.checkId).update({
        data: {
          counts: payload.counts,
          approvalStatus: "pending",
          approvalTaskId: taskResult._id,
          updatedAt: now,
        },
      });
      await transaction.commit();
      return success(
        { taskId: taskResult._id, status: "pending", pendingApproval: true },
        "盘点已提交审批，库存保持锁定",
      );
    } catch (error) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error("创建盘点审批任务回滚失败", rollbackError);
      }
      throw error;
    }
  }

  const result = await db.collection(APPROVAL_COLLECTION).add({ data: task });
  return success(
    { taskId: result._id, status: "pending", pendingApproval: true },
    `${TYPE_LABELS[type]}已提交审批，库存暂未更新`,
  );
}

function taskCanBeApproved(task, openid, member) {
  const stage = task.stages && task.stages[task.currentStage];
  const canRetryFinalization =
    stage &&
    task.currentStage === task.stages.length - 1 &&
    stageIsComplete(stage);
  return Boolean(
    task.status === "pending" &&
      task.createdBy !== openid &&
      stage &&
      stage.role === member.role &&
      Array.isArray(stage.approverIds) &&
      stage.approverIds.includes(openid) &&
      (!(stage.signMode === "all" && (stage.approvedBy || []).includes(openid)) ||
        canRetryFinalization),
  );
}

function stageIsComplete(stage) {
  if (!stage || !Array.isArray(stage.approvedBy)) return false;
  if (stage.signMode === "any") return stage.approvedBy.length > 0;
  return stage.approvedBy.length >= stage.approverIds.length;
}

async function recoverProcessingTask(task) {
  if (task.status !== "processing") return task;
  if (
    Number(task.processingAt || 0) > 0 &&
    Date.now() - Number(task.processingAt) < 120000
  ) {
    return task;
  }

  let applied = false;
  if (task.type === "stockCheck") {
    const result = await db
      .collection(CHECK_COLLECTION)
      .where({
        _id: task.payload.checkId,
        tenantId: task.tenantId,
        status: "completed",
        approvalTaskId: task._id,
      })
      .limit(1)
      .get();
    applied = Boolean(result.data[0]);
  } else {
    const result = await db
      .collection(RECORD_COLLECTION)
      .where({ tenantId: task.tenantId, approvalTaskId: task._id })
      .limit(1)
      .get();
    applied = Boolean(result.data[0]);
  }

  const now = Date.now();
  if (applied) {
    await db.collection(APPROVAL_COLLECTION).doc(task._id).update({
      data: { status: "approved", completedAt: now, updatedAt: now },
    });
    return { ...task, status: "approved", completedAt: now };
  }
  await db.collection(APPROVAL_COLLECTION).doc(task._id).update({
    data: { status: "pending", updatedAt: now },
  });
  return { ...task, status: "pending", updatedAt: now };
}

async function listPendingTasks({
  tenantId,
  openid,
  member,
  includeSubmittedPayload = false,
}) {
  await ensureCollection(APPROVAL_COLLECTION);
  const result = await db
    .collection(APPROVAL_COLLECTION)
    .where({ tenantId })
    .orderBy("createdAt", "desc")
    .limit(100)
    .get();
  const recoveredTasks = await Promise.all(
    (result.data || []).map((task) => recoverProcessingTask(task)),
  );
  const tasks = recoveredTasks
    .filter((task) => taskCanBeApproved(task, openid, member))
    .map((task) => {
      const stage = task.stages[task.currentStage];
      return {
        taskId: task._id,
        type: task.type,
        typeLabel: task.typeLabel || TYPE_LABELS[task.type],
        title: task.title || TYPE_LABELS[task.type],
        status: task.status,
        payload: task.payload,
        createdBy: task.createdBy,
        createdByName: task.createdByName || "",
        createdAt: task.createdAt || 0,
        currentStage: task.currentStage,
        stageCount: task.stages.length,
        roleLabel: stage.roleLabel || stage.role,
        signMode: stage.signMode,
        approvedCount: (stage.approvedBy || []).length,
        requiredCount: stage.signMode === "all" ? stage.approverIds.length : 1,
        lastError: task.lastError || "",
      };
    });
  const submittedTasks = recoveredTasks
    .filter((task) => task.createdBy === openid)
    .map((task) => ({
      taskId: task._id,
      typeLabel: task.typeLabel || TYPE_LABELS[task.type],
      title: task.title || TYPE_LABELS[task.type],
      status: task.status,
      createdAt: task.createdAt || 0,
      currentStage: task.currentStage || 0,
      stageCount: Array.isArray(task.stages) ? task.stages.length : 0,
      lastError: task.lastError || "",
      ...(includeSubmittedPayload
        ? { type: task.type, payload: task.payload }
        : {}),
    }));
  return success({ tasks, submittedTasks }, "待审批单据加载成功");
}

async function updatePendingTaskIfCurrent(task, updates, checkUpdate) {
  const transaction = await db.startTransaction();
  try {
    const currentResult = await transaction
      .collection(APPROVAL_COLLECTION)
      .doc(task._id)
      .get();
    const current = currentResult.data;
    if (
      !current ||
      current.status !== "pending" ||
      current.currentStage !== task.currentStage ||
      current.updatedAt !== task.updatedAt
    ) {
      await transaction.rollback();
      return false;
    }
    await transaction.collection(APPROVAL_COLLECTION).doc(task._id).update({
      data: updates,
    });
    if (checkUpdate) {
      await transaction
        .collection(CHECK_COLLECTION)
        .doc(checkUpdate.checkId)
        .update({ data: checkUpdate.data });
    }
    await transaction.commit();
    return true;
  } catch (error) {
    try {
      await transaction.rollback();
    } catch (rollbackError) {
      console.error("审批状态更新回滚失败", rollbackError);
    }
    throw error;
  }
}

async function applyDecision({
  tenantId,
  taskId,
  openid,
  member,
  decision,
  comment,
  executeStockAction,
}) {
  if (!taskId) return failure(400, "审批任务编号无效");
  if (decision !== "approve" && decision !== "reject") {
    return failure(400, "审批操作无效");
  }
  if (comment.length > 500) return failure(400, "审批意见最多 500 个字符");

  await ensureCollection(APPROVAL_COLLECTION);
  const initialResult = await db
    .collection(APPROVAL_COLLECTION)
    .where({ _id: taskId, tenantId })
    .limit(1)
    .get();
  let task = initialResult.data[0];
  if (!task) return failure(404, "审批任务不存在");
  task = await recoverProcessingTask(task);
  if (task.status !== "pending") {
    return failure(409, "审批任务已处理或正在处理中");
  }
  if (!taskCanBeApproved(task, openid, member)) {
    return failure(403, "当前成员不能审批该单据");
  }

  const actorName = await getCreatedByName(openid);
  const stageIndex = task.currentStage;
  const stage = task.stages[stageIndex];
  const existingVote = stage.approvedBy.includes(openid);
  const isFinalStage = stageIndex === task.stages.length - 1;
  const canRetryFinalization =
    isFinalStage &&
    existingVote &&
    stageIsComplete(stage);
  if (existingVote && !canRetryFinalization) {
    return failure(409, "你已完成当前级别审批");
  }

  const nextStages = task.stages.map((currentStage, index) => {
    if (index !== stageIndex || decision === "reject" || existingVote) {
      return { ...currentStage, approvedBy: [...(currentStage.approvedBy || [])] };
    }
    return {
      ...currentStage,
      approvedBy: [...(currentStage.approvedBy || []), openid],
    };
  });
  const nextHistory = existingVote && decision === "approve"
    ? [...(task.history || [])]
    : [
        ...(task.history || []),
        {
          stage: stageIndex,
          role: stage.role,
          action: decision,
          actorOpenid: openid,
          actorName,
          comment,
          createdAt: Date.now(),
        },
      ];
  const resultingStage = nextStages[stageIndex];
  const stageComplete = decision === "approve" && stageIsComplete(resultingStage);

  if (decision === "approve" && !stageComplete) {
    const updated = await updatePendingTaskIfCurrent(task, {
      stages: nextStages,
      history: nextHistory,
      updatedAt: Date.now(),
    });
    if (!updated) return failure(409, "审批状态已更新，请刷新后重试");
    return success(
      { taskId, status: "pending", currentStage: stageIndex },
      "审批已记录，等待该角色其他成员会签",
    );
  }

  if (decision === "approve" && !isFinalStage) {
    const updated = await updatePendingTaskIfCurrent(task, {
      stages: nextStages,
      history: nextHistory,
      currentStage: stageIndex + 1,
      updatedAt: Date.now(),
    });
    if (!updated) return failure(409, "审批状态已更新，请刷新后重试");
    return success(
      { taskId, status: "pending", currentStage: stageIndex + 1 },
      "审批通过，已流转至下一级",
    );
  }

  if (decision === "reject") {
    const now = Date.now();
    const updated = await updatePendingTaskIfCurrent(
      task,
      {
        status: "rejected",
        stages: nextStages,
        history: nextHistory,
        rejectedAt: now,
        updatedAt: now,
      },
      task.type === "stockCheck"
        ? {
            checkId: task.payload.checkId,
            data: {
              status: "cancelled",
              approvalStatus: "rejected",
              completedAt: now,
              updatedAt: now,
            },
          }
        : null,
    );
    if (!updated) return failure(409, "审批状态已更新，请刷新后重试");
    return success({ taskId, status: "rejected" }, "已驳回，库存未更新");
  }

  const now = Date.now();
  const claimed = await updatePendingTaskIfCurrent(task, {
    status: "processing",
    stages: nextStages,
    history: nextHistory,
    currentStage: stageIndex,
    processingAt: now,
    updatedAt: now,
  });
  if (!claimed) return failure(409, "审批状态已更新，请刷新后重试");

  let result;
  try {
    result = await executeStockAction({
      ...task,
      stages: nextStages,
      history: nextHistory,
    });
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : String(error);
    console.error("审批通过后应用库存变更失败", error);
    await db.collection(APPROVAL_COLLECTION).doc(taskId).update({
      data: {
        status: "pending",
        lastError: errorMessage,
        updatedAt: Date.now(),
      },
    });
    return failure(500, errorMessage || "审批通过后的库存更新失败");
  }
  if (!result || result.code !== 200) {
    const errorMessage = result && result.msg ? result.msg : "审批通过后的库存更新失败";
    await db.collection(APPROVAL_COLLECTION).doc(taskId).update({
      data: {
        status: "pending",
        lastError: errorMessage,
        updatedAt: Date.now(),
      },
    });
    return failure(result && result.code ? result.code : 500, errorMessage);
  }

  const completedAt = Date.now();
  const resultId =
    result.data?.record?._id ||
    result.data?.check?.checkId ||
    task.payload.checkId ||
    "";
  await db.collection(APPROVAL_COLLECTION).doc(taskId).update({
    data: {
      status: "approved",
      completedAt,
      resultId,
      lastError: "",
      updatedAt: completedAt,
    },
  });
  return success({ taskId, status: "approved", resultId }, "审批通过，库存已更新");
}

async function handleStockApprovalAction(context) {
  const { action, data, tenantId, openid, member } = context;
  if (action === "submitStockApproval") {
    return createPendingTask({ tenantId, openid, data });
  }
  if (action === "listStockApprovalTasks") {
    return listPendingTasks({
      tenantId,
      openid,
      member,
      includeSubmittedPayload: data.includeSubmittedPayload === true,
    });
  }
  if (action === "approveStockApprovalTask" || action === "rejectStockApprovalTask") {
    const taskId = typeof data.taskId === "string" ? data.taskId.trim() : "";
    const comment = typeof data.comment === "string" ? data.comment.trim() : "";
    return applyDecision({
      tenantId,
      taskId,
      openid,
      member,
      decision: action === "approveStockApprovalTask" ? "approve" : "reject",
      comment,
      executeStockAction: context.executeStockAction,
    });
  }
  return null;
}

module.exports = handleStockApprovalAction;
