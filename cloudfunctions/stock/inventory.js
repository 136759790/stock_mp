"use strict";

const {
  db,
  RECORD_COLLECTION,
  ensureCollection,
  failure,
  success,
  toStockRecord,
  findConflictingStockCheck,
  getActiveStockChecks,
} = require("./shared");
const { getTenantMember } = require("./tenant");
const handleStockHistoryAction = require("./handlers/stock-history");
const handleTransferAction = require("./handlers/transfers");
const handlers = [
  require("./handlers/stock-check"),
  handleStockHistoryAction,
  require("./handlers/products"),
  require("./handlers/stock-settings"),
  require("./handlers/stock-records"),
  handleTransferAction,
];

async function handleInventoryAction(action, event, openid) {
  const data = event.data && typeof event.data === "object" ? event.data : {};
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

  if (
    action !== "listInventory" &&
    action !== "getInventoryItem" &&
    action !== "listProductGroups" &&
    action !== "listStockOptions" &&
    action !== "listStockContacts" &&
    action !== "listStockRecords" &&
    action !== "listTransferRecords" &&
    action !== "getStockRecord" &&
    action !== "getStockMiniCode" &&
    action !== "listProductStockMovements" &&
    action !== "resolveStockScan" &&
    action !== "listStockBatches" &&
    !["admin", "owner", "operator"].includes(member.role)
  ) {
    return failure(403, "当前成员没有库存操作权限");
  }

  const stockMutationActions = [
    "createInventoryItem",
    "updateInventoryItem",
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
  for (const handler of handlers) {
    const result = await handler(context);
    if (result !== null) return result;
  }
  return failure(400, `不支持的库存操作: ${action}`);
}

module.exports = handleInventoryAction;
