"use strict";

const {
  db,
  RECORD_COLLECTION,
  TENANT_COLLECTION,
  ensureCollection,
  failure,
  success,
  toStockRecord,
  findConflictingStockCheck,
  getActiveStockChecks,
} = require("./shared");
const { getTenantMember } = require("./tenant");
const { expandStockPackageSelections } = require("./handlers/stock-packages");
const handleStockHistoryAction = require("./handlers/stock-history");
const handleTransferAction = require("./handlers/transfers");
const handleStockApprovalAction = require("./handlers/stock-approvals");
const { handleStockPackageAction } = require("./handlers/stock-packages");
const handlers = [
  require("./handlers/stock-check"),
  handleStockHistoryAction,
  require("./handlers/products"),
  require("./handlers/stock-settings"),
  require("./handlers/stock-records"),
  handleTransferAction,
  handleStockPackageAction,
];
const USER_PRODUCT_WRITE_ACTIONS = [
  "createInventoryItem",
  "updateInventoryItem",
  "addProductSku",
  "updateInventoryItemImage",
];
const USER_STOCK_CHECK_ACTIONS = [
  "startStockCheck",
  "saveStockCheckDraft",
  "completeStockCheck",
  "cancelStockCheck",
];

async function handleInventoryAction(action, event, openid, options = {}) {
  let data = event.data && typeof event.data === "object" ? event.data : {};
  const internalExecution = options.internalExecution === true;
  if (action === "getPublicStockDocument") {
    return handleStockHistoryAction({
      action,
      event,
      openid,
      tenantId: "",
      member: null,
      data,
    });
  }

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
  if (action === "createOutboundRecord" && data.packages !== undefined) {
    if (!Array.isArray(data.packages)) {
      return failure(400, "套餐出库明细无效");
    }
    if (data.packages.length > 0) {
      const expansion = await expandStockPackageSelections(
        tenantId,
        data.packages,
      );
      if (expansion.error) {
        return failure(expansion.code, expansion.error);
      }
      data = {
        ...data,
        packages: expansion.packages,
        items: expansion.items,
      };
    }
  }
  const adminOnlyProductActions = [
    "createInventoryItem",
    "updateInventoryItem",
    "delistInventoryItem",
    "addProductSku",
    "updateInventoryItemImage",
  ];
  const canManageProductsAsUser =
    member.role === "user" && USER_PRODUCT_WRITE_ACTIONS.includes(action);
  if (
    adminOnlyProductActions.includes(action) &&
    member.role !== "admin" &&
    !canManageProductsAsUser
  ) {
    return failure(403, "仅管理员可以创建或编辑商品");
  }
  if (
    !internalExecution &&
    (Object.prototype.hasOwnProperty.call(data, "approvalTaskId") ||
      Object.prototype.hasOwnProperty.call(data, "approvalSubmitterOpenid"))
  ) {
    return failure(400, "审批关联编号无效");
  }

  const approvalTypeByAction = {
    createInboundRecord: "inbound",
    createOutboundRecord: "outbound",
    createTransferRecord: "transfer",
    completeStockCheck: "stockCheck",
  };
  const approvalType = approvalTypeByAction[action];
  const approvalFlow =
    !internalExecution && approvalType
      ? (
          await db.collection(TENANT_COLLECTION).doc(tenantId).get()
        ).data?.approvalFlows?.[approvalType]
      : undefined;
  const canSubmitStockDocument =
    ["createInboundRecord", "createOutboundRecord", "createTransferRecord"].includes(
      action,
    ) &&
    (approvalFlow?.enabled === true || member.role === "user");
  const canManageContactsAndWarehousesAsUser =
    member.role === "user" &&
    (
      (["createStockContact", "updateStockContact"].includes(action) &&
        ["customer", "supplier"].includes(data.type)) ||
      (action === "createStockOption" && data.type === "warehouse") ||
      action === "updateStockWarehouse"
    );
  const canAdjustInventoryAsUser =
    member.role === "user" && action === "adjustInventoryItem";
  const canManageStockChecksAsUser =
    member.role === "user" && USER_STOCK_CHECK_ACTIONS.includes(action);
  const canPerformInventoryActionsAsUser =
    canManageProductsAsUser ||
    canManageContactsAndWarehousesAsUser ||
    canAdjustInventoryAsUser ||
    canManageStockChecksAsUser;

  const approvalActions = [
    "listStockApprovalTasks",
    "approveStockApprovalTask",
    "rejectStockApprovalTask",
  ];
  if (approvalActions.includes(action)) {
    return handleStockApprovalAction({
      action,
      event,
      openid,
      tenantId,
      member,
      data,
      executeStockAction: async (task) => {
        const stockAction = {
          inbound: "createInboundRecord",
          outbound: "createOutboundRecord",
          transfer: "createTransferRecord",
          stockCheck: "completeStockCheck",
        }[task.type];
        if (!stockAction) return failure(400, "审批单据类型无效");
        return handleInventoryAction(
          stockAction,
          {
            tenantId,
            data: {
              ...task.payload,
              approvalTaskId: task._id,
              approvalSubmitterOpenid: task.createdBy,
            },
          },
          openid,
          { internalExecution: true },
        );
      },
    });
  }

  if (
    action !== "listInventory" &&
    action !== "getInventorySummary" &&
    action !== "getInventoryItem" &&
    action !== "listProductGroups" &&
    action !== "listStockOptions" &&
    action !== "listStockContacts" &&
    action !== "getStockCheckStatus" &&
    action !== "createStockRecordShare" &&
    action !== "listStockRecords" &&
    action !== "listTransferRecords" &&
    action !== "getStockRecord" &&
    action !== "getStockMiniCode" &&
    action !== "getStockPrintSettings" &&
    action !== "saveStockPrintSettings" &&
    action !== "getStockProductListFields" &&
    action !== "getStockProductVisibilitySettings" &&
    action !== "listStockPackages" &&
    action !== "getStockPackage" &&
    action !== "listProductStockMovements" &&
    action !== "resolveStockScan" &&
    action !== "listStockBatches" &&
    !approvalActions.includes(action) &&
    !internalExecution &&
    !canSubmitStockDocument &&
    !canPerformInventoryActionsAsUser &&
    !["admin", "owner", "operator"].includes(member.role)
  ) {
    return failure(403, "当前成员没有库存操作权限");
  }

  const stockMutationActions = [
    "createInventoryItem",
    "updateInventoryItem",
    "delistInventoryItem",
    "addProductSku",
    "createInboundRecord",
    "createOutboundRecord",
    "createTransferRecord",
    "adjustInventoryItem",
  ];
  if (stockMutationActions.includes(action)) {
    const transferScoped = action === "createTransferRecord";
    const warehouseScoped =
      action === "createInboundRecord" ||
      action === "createOutboundRecord" ||
      transferScoped;
    const productIds = warehouseScoped
      ? (Array.isArray(data.items) ? data.items : [])
          .map((item) => typeof item?.productId === "string" ? item.productId.trim() : "")
          .filter(Boolean)
      : action === "addProductSku"
        ? [typeof data.productId === "string" ? data.productId.trim() : ""].filter(Boolean)
        : action === "updateInventoryItem"
          ? [typeof data.productId === "string" ? data.productId.trim() : ""].filter(Boolean)
        : action === "delistInventoryItem"
          ? [typeof data.productId === "string" ? data.productId.trim() : ""].filter(Boolean)
        : action === "adjustInventoryItem"
          ? [typeof data.id === "string" ? data.id.trim() : ""].filter(Boolean)
          : [];
    const warehouses = transferScoped
      ? [data.sourceWarehouse, data.destinationWarehouse]
          .filter((warehouse) => typeof warehouse === "string")
          .map((warehouse) => warehouse.trim())
      : [
          warehouseScoped && typeof data.warehouse === "string"
            ? data.warehouse.trim()
            : "",
        ];
    const activeChecks = productIds.length
      ? await getActiveStockChecks(tenantId)
      : [];
    const conflictingCheck = productIds.length
      ? warehouses
          .map((warehouse) =>
            findConflictingStockCheck(
              activeChecks,
              warehouse,
              productIds,
              !warehouseScoped,
            ),
          )
          .find(Boolean)
      : null;
    if (conflictingCheck) {
      return failure(
        409,
        `所选商品正在${conflictingCheck.warehouse || ""}盘点，完成或取消该范围盘点后再操作`,
      );
    }
  }

  const context = { action, event, openid, tenantId, member, data };
  if (!internalExecution && approvalType && approvalFlow?.enabled === true) {
    let payload = data;
    if (approvalType === "stockCheck") {
      const prepareResult = await handlers[0]({
        ...context,
        action: "prepareStockCheckApproval",
      });
      if (!prepareResult || prepareResult.code !== 200) return prepareResult;
      payload = { checkId: data.checkId, counts: prepareResult.data.counts };
    }
    const submissionResult = await handleStockApprovalAction({
      ...context,
      action: "submitStockApproval",
      data: { type: approvalType, payload, flow: approvalFlow },
    });
    if (submissionResult !== null) return submissionResult;
  }

  for (const handler of handlers) {
    const result = await handler(context);
    if (result !== null) return result;
  }
  return failure(400, `不支持的库存操作: ${action}`);
}

module.exports = handleInventoryAction;
