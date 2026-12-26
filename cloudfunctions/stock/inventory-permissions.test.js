"use strict";

const assert = require("node:assert/strict");
const Module = require("node:module");
const test = require("node:test");

function createHandler(role) {
  const shared = {
    db: {
      collection: () => ({
        doc: () => ({ get: async () => ({ data: {} }) }),
      }),
    },
    TENANT_COLLECTION: "st_tenants",
    failure: (code, message) => ({ code, msg: message }),
  };
  const handlers = {
    "./handlers/stock-check": async ({ action }) =>
      [
        "startStockCheck",
        "saveStockCheckDraft",
        "completeStockCheck",
        "cancelStockCheck",
      ].includes(action)
        ? { code: 200, action }
        : null,
    "./handlers/stock-history": async () => null,
    "./handlers/products": async ({ action }) =>
      [
        "createInventoryItem",
        "updateInventoryItem",
        "addProductSku",
        "updateInventoryItemImage",
      ].includes(action)
        ? { code: 200, action }
        : null,
    "./handlers/stock-settings": async ({ action }) =>
      [
        "createStockContact",
        "createStockOption",
        "updateStockContact",
        "updateStockWarehouse",
      ].includes(action)
        ? { code: 200 }
        : null,
    "./handlers/stock-records": async ({ action }) =>
      action === "adjustInventoryItem" ? { code: 200, action } : null,
    "./handlers/transfers": async () => null,
    "./handlers/stock-approvals": async () => null,
    "./handlers/stock-packages": {
      expandStockPackageSelections: async () => ({ packages: [], items: [] }),
      handleStockPackageAction: async () => null,
    },
  };
  const originalLoad = Module._load;
  try {
    Module._load = function (request, parent, isMain) {
      if (request === "./shared") return shared;
      if (request === "./tenant") {
        return { getTenantMember: async () => ({ role }) };
      }
      if (Object.prototype.hasOwnProperty.call(handlers, request)) {
        return handlers[request];
      }
      return originalLoad.call(this, request, parent, isMain);
    };
    const handlerPath = require.resolve("./inventory");
    delete require.cache[handlerPath];
    return require("./inventory");
  } finally {
    Module._load = originalLoad;
    delete require.cache[require.resolve("./inventory")];
  }
}

test("普通用户可以新增客户、供应商和仓库", async () => {
  const handle = createHandler("user");
  const results = await Promise.all([
    handle(
    "createStockContact",
    { tenantId: "tenant-a", data: { type: "customer" } },
    "user-openid",
    ),
    handle(
      "createStockContact",
      { tenantId: "tenant-a", data: { type: "supplier" } },
      "user-openid",
    ),
    handle(
      "createStockOption",
      { tenantId: "tenant-a", data: { type: "warehouse" } },
      "user-openid",
    ),
  ]);
  assert.deepEqual(results, [{ code: 200 }, { code: 200 }, { code: 200 }]);
});

test("普通用户可以编辑客户、供应商和仓库档案", async () => {
  const handle = createHandler("user");
  const results = await Promise.all([
    handle(
      "updateStockContact",
      { tenantId: "tenant-a", data: { type: "customer" } },
      "user-openid",
    ),
    handle(
      "updateStockContact",
      { tenantId: "tenant-a", data: { type: "supplier" } },
      "user-openid",
    ),
    handle(
      "updateStockWarehouse",
      { tenantId: "tenant-a", data: {} },
      "user-openid",
    ),
  ]);
  assert.deepEqual(results, [{ code: 200 }, { code: 200 }, { code: 200 }]);
});

test("普通用户可以新增和编辑商品", async () => {
  const handle = createHandler("user");
  const actions = [
    "createInventoryItem",
    "updateInventoryItem",
    "addProductSku",
    "updateInventoryItemImage",
  ];
  const results = await Promise.all(
    actions.map((action) =>
      handle(action, { tenantId: "tenant-a", data: {} }, "user-openid"),
    ),
  );
  assert.deepEqual(results, actions.map((action) => ({ code: 200, action })));
});

test("普通用户可以校正库存并完成盘点流程", async () => {
  const handle = createHandler("user");
  const actions = [
    "adjustInventoryItem",
    "startStockCheck",
    "saveStockCheckDraft",
    "completeStockCheck",
    "cancelStockCheck",
  ];
  const results = await Promise.all(
    actions.map((action) =>
      handle(action, { tenantId: "tenant-a", data: {} }, "user-openid"),
    ),
  );
  assert.deepEqual(results, actions.map((action) => ({ code: 200, action })));
});

test("普通用户仍不能下架商品或新增其他选项", async () => {
  const handle = createHandler("user");
  const optionResult = await handle(
    "createStockOption",
    { tenantId: "tenant-a", data: { type: "title" } },
    "user-openid",
  );
  const contactResult = await handle(
    "updateStockContact",
    { tenantId: "tenant-a", data: { type: "title" } },
    "user-openid",
  );
  const inventoryResult = await handle(
    "delistInventoryItem",
    { tenantId: "tenant-a", data: {} },
    "user-openid",
  );
  assert.equal(optionResult.code, 403);
  assert.equal(contactResult.code, 403);
  assert.equal(inventoryResult.code, 403);
});
