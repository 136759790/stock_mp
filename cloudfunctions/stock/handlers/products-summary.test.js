"use strict";

const assert = require("node:assert/strict");
const Module = require("node:module");
const test = require("node:test");

function createHandler(products) {
  const expression = (operator) => (value) => ({ operator, value });
  const aggregate = Object.fromEntries(
    ["cond", "isArray", "size", "gt", "lt", "ifNull", "sum"].map(
      (name) => [name, expression(name)],
    ),
  );
  const command = { aggregate, neq: expression("neq") };

  function evaluate(value, item) {
    if (typeof value === "string" && value.startsWith("$")) {
      return item[value.slice(1)];
    }
    if (!value || typeof value !== "object" || !value.operator) return value;
    const arg = value.value;
    switch (value.operator) {
      case "isArray": return Array.isArray(evaluate(arg, item));
      case "size": return evaluate(arg, item).length;
      case "gt": return evaluate(arg[0], item) > evaluate(arg[1], item);
      case "lt": return evaluate(arg[0], item) < evaluate(arg[1], item);
      case "ifNull": return evaluate(arg[0], item) ?? evaluate(arg[1], item);
      case "cond":
        return evaluate(arg.if, item)
          ? evaluate(arg.then, item)
          : evaluate(arg.else, item);
      default: throw new Error(`Unexpected operator: ${value.operator}`);
    }
  }

  const db = {
    collection(name) {
      assert.equal(name, "st_products");
      return {
        aggregate() {
          let selected = products;
          let group;
          return {
            match(condition) {
              assert.equal(condition.isDelisted.operator, "neq");
              selected = selected.filter((item) =>
                item.tenantId === condition.tenantId &&
                item.isDelisted !== condition.isDelisted.value,
              );
              return this;
            },
            group(specification) {
              group = specification;
              return this;
            },
            async end() {
              if (!selected.length) return { list: [] };
              const summary = {};
              for (const key of ["itemCount", "totalQuantity", "lowStockCount"]) {
                assert.equal(group[key].operator, "sum");
                summary[key] = selected.reduce(
                  (sum, item) => sum + evaluate(group[key].value, item),
                  0,
                );
              }
              return { list: [summary] };
            },
          };
        },
      };
    },
  };
  const shared = {
    db,
    _: command,
    ITEM_COLLECTION: "st_products",
    success: (data) => ({ code: 200, data }),
  };
  const originalLoad = Module._load;
  try {
    Module._load = function (request, parent, isMain) {
      if (request === "../shared") return shared;
      if (request === "../product-visibility") return {};
      return originalLoad.call(this, request, parent, isMain);
    };
    delete require.cache[require.resolve("./products")];
    return require("./products");
  } finally {
    Module._load = originalLoad;
    delete require.cache[require.resolve("./products")];
  }
}

test("库存概况统计全部当前租户未下架商品", async () => {
  const products = [
    ...Array.from({ length: 101 }, () => ({
      tenantId: "tenant-a", quantity: 1, skus: [],
    })),
    { tenantId: "tenant-a", quantity: 8, lowStockThreshold: 8, skus: [{}, {}] },
    { tenantId: "tenant-a", quantity: 0, lowStockThreshold: 0 },
    { tenantId: "tenant-a", quantity: 20, isDelisted: true },
    { tenantId: "tenant-b", quantity: 20 },
  ];
  const handle = createHandler(products);
  const result = await handle({
    action: "getInventorySummary", tenantId: "tenant-a", member: { role: "user" }, data: {},
  });
  assert.deepEqual(result.data, {
    itemCount: 104,
    totalQuantity: 109,
    lowStockCount: 101,
  });
});

test("没有匹配商品时返回零值", async () => {
  const handle = createHandler([{ tenantId: "other", quantity: 3 }]);
  const result = await handle({
    action: "getInventorySummary", tenantId: "tenant-a", member: { role: "admin" }, data: {},
  });
  assert.deepEqual(result.data, {
    itemCount: 0, totalQuantity: 0, lowStockCount: 0,
  });
});
