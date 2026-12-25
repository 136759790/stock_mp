"use strict";

exports.main = async (event = {}) => {
  const action = typeof event.action === "string" ? event.action : "";

  try {
    const { getOpenId, failure } = require("./shared");
    const tenantActions = require("./tenant");
    const handleInventoryAction = require("./inventory");
    const handleWarehouseLocationAction = require("./warehouse-locations");
    const openid = getOpenId();
    if (!openid && action !== "getPublicStockDocument") {
      return failure(401, "无法获取微信登录身份");
    }

    switch (action) {
      case "login":
        return await tenantActions.login(openid);
      case "syncProfile":
        return await tenantActions.syncProfile(openid, event.data || {});
      case "createTenant":
        return await tenantActions.createTenant(openid, event.data || {});
      case "updateTenant":
        return await tenantActions.updateTenant(openid, event);
      case "listTenantMembers":
        return await tenantActions.listTenantMembers(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
        );
      case "updateTenantMemberRole":
        return await tenantActions.updateTenantMemberRole(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
          event.data || {},
        );
      case "removeTenantMember":
        return await tenantActions.removeTenantMember(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
          event.data || {},
        );
      case "createTenantInvite":
        return await tenantActions.createTenantInvite(openid, event.tenantId);
      case "joinTenantByInvite":
        return await tenantActions.joinTenantByInvite(openid, event.data || {});
      case "getTenantRoles":
        return await tenantActions.getTenantRoles(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
        );
      case "saveTenantRoles":
        return await tenantActions.saveTenantRoles(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
          event.data || {},
        );
      case "getTenantApprovalFlows":
        return await tenantActions.getTenantApprovalFlows(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
        );
      case "saveTenantApprovalFlows":
        return await tenantActions.saveTenantApprovalFlows(
          openid,
          event.tenantId || (event.data && event.data.tenantId),
          event.data || {},
        );
      case "getWarehouseLocationSettings":
      case "enableWarehouseLocationManagement":
      case "listWarehouseLocations":
      case "createWarehouseLocation":
      case "updateWarehouseLocation":
        return await handleWarehouseLocationAction(action, event, openid);
      case "listInventory":
      case "getInventorySummary":
      case "listProductGroups":
      case "createProductGroup":
      case "updateProductGroup":
      case "deleteProductGroup":
      case "getInventoryItem":
      case "createInventoryItem":
      case "updateInventoryItem":
      case "delistInventoryItem":
      case "addProductSku":
      case "listStockOptions":
      case "createStockOption":
      case "updateStockOption":
      case "listStockContacts":
      case "createStockContact":
      case "getStockCheckStatus":
      case "listStockChecks":
      case "getStockCheck":
      case "startStockCheck":
      case "saveStockCheckDraft":
      case "completeStockCheck":
      case "cancelStockCheck":
      case "createInboundRecord":
      case "createOutboundRecord":
      case "createTransferRecord":
      case "listStockRecords":
      case "listTransferRecords":
      case "getStockRecord":
      case "getStockMiniCode":
      case "getStockPrintSettings":
      case "saveStockPrintSettings":
      case "getStockProductListFields":
      case "saveStockProductListFields":
      case "getStockProductVisibilitySettings":
      case "saveStockProductVisibilitySettings":
      case "listStockPackages":
      case "getStockPackage":
      case "createStockPackage":
      case "updateStockPackage":
      case "getPublicStockDocument":
      case "listStockApprovalTasks":
      case "approveStockApprovalTask":
      case "rejectStockApprovalTask":
      case "listProductStockMovements":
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
    return { code: 500, msg: message };
  }
};
