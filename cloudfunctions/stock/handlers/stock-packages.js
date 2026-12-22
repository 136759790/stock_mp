"use strict";

const {
  crypto,
  db,
  ITEM_COLLECTION,
  GROUP_COLLECTION,
  SETTING_COLLECTION,
  ensureCollection,
  getAllQueryData,
  getCreatedByName,
  success,
  failure,
} = require("../shared");
const { getHiddenProductFields } = require("../product-visibility");

const PACKAGE_SETTING_KEY = "stock-package-template";
const MAX_PACKAGE_COMPONENTS = 100;
const MAX_PACKAGE_TEMPLATES = 100;

async function getStockPackages(tenantId) {
  await ensureCollection(SETTING_COLLECTION);
  const result = await db
    .collection(SETTING_COLLECTION)
    .where({ tenantId, key: PACKAGE_SETTING_KEY })
    .limit(MAX_PACKAGE_TEMPLATES)
    .get();
  return (result.data || []).map((document) => ({
    packageId: document._id,
    ...(document.value && typeof document.value === "object"
      ? document.value
      : {}),
  }));
}

async function getStockPackagesByIds(tenantId, packageIds) {
  const packages = await getStockPackages(tenantId);
  const byId = new Map(packages.map((item) => [item.packageId, item]));
  return packageIds.map((packageId) => byId.get(packageId));
}

async function expandStockPackageSelections(tenantId, selections) {
  if (!Array.isArray(selections) || selections.length > MAX_PACKAGE_TEMPLATES) {
    return { error: "套餐出库明细无效", code: 400 };
  }
  const packageQuantities = new Map();
  for (const selection of selections) {
    const packageId =
      selection && typeof selection.packageId === "string"
        ? selection.packageId.trim()
        : "";
    const quantity = Number(selection && selection.quantity);
    if (!packageId || !Number.isSafeInteger(quantity) || quantity <= 0) {
      return { error: "套餐或出库数量无效", code: 400 };
    }
    const nextQuantity = (packageQuantities.get(packageId) || 0) + quantity;
    if (!Number.isSafeInteger(nextQuantity)) {
      return { error: "套餐出库数量超出允许范围", code: 400 };
    }
    packageQuantities.set(packageId, nextQuantity);
  }

  const templates = await getStockPackagesByIds(
    tenantId,
    [...packageQuantities.keys()],
  );
  const packages = [];
  const itemQuantities = new Map();
  for (const [index, [packageId, quantity]] of [...packageQuantities].entries()) {
    const template = templates[index];
    if (!template || !Array.isArray(template.components) ||
        template.components.length === 0) {
      return { error: "套餐不存在或没有有效商品", code: 404 };
    }
    packages.push({
      packageId,
      packageCode:
        typeof template.packageCode === "string" ? template.packageCode : "",
      packageName: typeof template.name === "string" ? template.name : "套餐",
      groupName: typeof template.groupName === "string" ? template.groupName : "",
      quantity,
    });
    for (const component of template.components) {
      const productId =
        component && typeof component.productId === "string"
          ? component.productId.trim()
          : "";
      const skuId =
        component && typeof component.skuId === "string"
          ? component.skuId.trim()
          : "";
      const productName =
        component && typeof component.productName === "string"
          ? component.productName
          : "";
      const componentQuantity = Number(component && component.quantity);
      const expandedQuantity = componentQuantity * quantity;
      if (
        !productId ||
        !productName ||
        !Number.isSafeInteger(componentQuantity) ||
        componentQuantity <= 0 ||
        !Number.isSafeInteger(expandedQuantity) ||
        expandedQuantity <= 0
      ) {
        return { error: "套餐包含无效商品或数量", code: 400 };
      }
      const itemKey = `${productId}::${skuId}`;
      const existing = itemQuantities.get(itemKey);
      const totalItemQuantity =
        (existing ? existing.quantity : 0) + expandedQuantity;
      if (!Number.isSafeInteger(totalItemQuantity)) {
        return { error: "套餐商品出库数量超出允许范围", code: 400 };
      }
      itemQuantities.set(itemKey, {
        productId,
        ...(skuId ? { skuId } : {}),
        ...(typeof component.skuName === "string" && component.skuName
          ? { skuName: component.skuName }
          : {}),
        name: productName,
        code: typeof component.code === "string" ? component.code : "",
        unit: typeof component.unit === "string" ? component.unit : "",
        quantity: totalItemQuantity,
        outboundStrategy: "fifo",
      });
    }
  }
  if (itemQuantities.size > 100) {
    return { error: "套餐组成商品种类不能超过 100 种", code: 400 };
  }
  return { packages, items: [...itemQuantities.values()] };
}

async function filterStockPackagesForMember(packages, tenantId, member) {
  if (member.role === "admin") return packages;
  const hiddenFields = await getHiddenProductFields(tenantId);
  return packages.map((item) => {
    const visible = { ...item };
    if (hiddenFields.includes("costPrice")) delete visible.costPrice;
    if (hiddenFields.includes("suggestedRetailPrice")) {
      delete visible.retailPrice;
    }
    return visible;
  });
}

function normalizePrice(value, fallback, label) {
  const price = value === undefined || value === null || value === ""
    ? fallback
    : Number(value);
  if (!Number.isFinite(price) || price < 0 || price > 999999999.99) {
    return { error: `${label}无效` };
  }
  return { value: Math.round(price * 100) / 100 };
}

async function normalizePackageInput(data, tenantId) {
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const packageCode =
    typeof data.packageCode === "string" ? data.packageCode.trim() : "";
  const groupId = typeof data.groupId === "string" ? data.groupId.trim() : "";
  if (!name || name.length > 80) {
    return { error: "套餐名称长度须为 1 至 80 个字符" };
  }
  if (packageCode.length > 64) {
    return { error: "包裹码最多 64 个字符" };
  }
  if (!Array.isArray(data.components) || data.components.length < 1 ||
      data.components.length > MAX_PACKAGE_COMPONENTS) {
    return { error: "套餐至少需要一个商品，最多包含 100 项" };
  }

  let groupName = "";
  if (groupId) {
    const groupResult = await db
      .collection(GROUP_COLLECTION)
      .where({ _id: groupId, tenantId })
      .limit(1)
      .get();
    const group = groupResult.data[0];
    if (!group || group.categoryType !== "package") {
      return { error: "所选包裹分类不存在" };
    }
    groupName = group.name;
  }

  await ensureCollection(ITEM_COLLECTION);
  const inventoryItems = await getAllQueryData(
    db
    .collection(ITEM_COLLECTION)
      .where({ tenantId }),
  );
  const inventoryById = new Map(
    inventoryItems.map((item) => [item._id, item]),
  );
  const componentMap = new Map();
  let calculatedCost = 0;
  let calculatedRetail = 0;
  let hasCost = false;
  let hasRetail = false;

  for (const component of data.components) {
    const productId =
      component && typeof component.productId === "string"
        ? component.productId.trim()
        : "";
    const skuId =
      component && typeof component.skuId === "string"
        ? component.skuId.trim()
        : "";
    const quantity = Number(component && component.quantity);
    if (!productId || !Number.isSafeInteger(quantity) || quantity <= 0) {
      return { error: "套餐商品或数量无效" };
    }
    const product = inventoryById.get(productId);
    if (!product || product.isDelisted === true) {
      return { error: "套餐包含不存在或已下架的商品" };
    }
    let sku;
    if (Array.isArray(product.skus) && product.skus.length > 0) {
      sku = skuId
        ? product.skus.find((entry) => entry.skuId === skuId)
        : product.skus.length === 1
          ? product.skus[0]
          : undefined;
      if (!sku) return { error: `请选择${product.name}的商品规格` };
    } else if (skuId) {
      return { error: `商品${product.name}不包含所选规格` };
    }

    const key = `${productId}::${sku ? sku.skuId : ""}`;
    const existing = componentMap.get(key);
    if (existing) {
      existing.quantity += quantity;
      if (!Number.isSafeInteger(existing.quantity)) {
        return { error: "套餐商品数量超出允许范围" };
      }
    } else {
      componentMap.set(key, {
        productId,
        ...(sku ? { skuId: sku.skuId } : {}),
        productName: product.name,
        ...(sku ? { skuName: sku.name } : {}),
        code: (sku && sku.code) || product.code || "",
        unit: product.unit || "",
        quantity,
      });
    }

    const cost = Number(
      sku?.costPrice ?? sku?.purchasePrice ?? product.purchasePrice,
    );
    if (Number.isFinite(cost) && cost >= 0) {
      calculatedCost += cost * quantity;
      hasCost = true;
    }
    const retail = Number(
      sku?.suggestedRetailPrice ?? sku?.salePrice ?? product.salePrice,
    );
    if (Number.isFinite(retail) && retail >= 0) {
      calculatedRetail += retail * quantity;
      hasRetail = true;
    }
  }

  const costResult = normalizePrice(
    data.costPrice,
    hasCost ? calculatedCost : 0,
    "套餐成本价",
  );
  if (costResult.error) return costResult;
  const retailResult = normalizePrice(
    data.retailPrice,
    hasRetail ? calculatedRetail : 0,
    "套餐零售价",
  );
  if (retailResult.error) return retailResult;

  return {
    value: {
      name,
      packageCode: packageCode ||
        `PKG${Date.now()}${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
      groupId,
      groupName,
      components: [...componentMap.values()],
      costPrice: costResult.value,
      retailPrice: retailResult.value,
    },
  };
}

async function handleStockPackageAction({
  action,
  openid,
  tenantId,
  member,
  data,
}) {
  if (action === "listStockPackages") {
    const packages = await getStockPackages(tenantId);
    return success({
      packages: await filterStockPackagesForMember(packages, tenantId, member),
    });
  }

  if (action === "getStockPackage") {
    const packageId =
      typeof data.packageId === "string" ? data.packageId.trim() : "";
    if (!packageId) return failure(400, "套餐 ID 无效");
    const packages = await getStockPackagesByIds(tenantId, [packageId]);
    if (!packages[0]) return failure(404, "套餐不存在");
    const [item] = await filterStockPackagesForMember(
      packages,
      tenantId,
      member,
    );
    return success({ item });
  }

  if (action !== "createStockPackage" && action !== "updateStockPackage") {
    return null;
  }
  if (member.role !== "admin") {
    return failure(403, "仅管理员可以创建或编辑套餐");
  }

  const normalized = await normalizePackageInput(data, tenantId);
  if (normalized.error) return failure(400, normalized.error);
  const collection = db.collection(SETTING_COLLECTION);
  const existingResult = await collection
    .where({ tenantId, key: PACKAGE_SETTING_KEY })
    .limit(MAX_PACKAGE_TEMPLATES)
    .get();
  const packageId =
    typeof data.packageId === "string" ? data.packageId.trim() : "";
  if (
    existingResult.data.some(
      (document) =>
        document._id !== packageId &&
        document.value?.packageCode === normalized.value.packageCode,
    )
  ) {
    return failure(409, "包裹码已存在，请更换后重试");
  }

  const now = Date.now();
  const updatedByName = await getCreatedByName(openid);
  if (action === "updateStockPackage") {
    if (!packageId) return failure(400, "套餐 ID 无效");
    const existing = existingResult.data.find(
      (document) => document._id === packageId,
    );
    if (!existing) return failure(404, "套餐不存在");
    await collection.doc(packageId).update({
      data: {
        value: normalized.value,
        updatedBy: openid,
        updatedByName,
        updatedAt: now,
      },
    });
    return success(
      { item: { packageId, ...normalized.value } },
      "套餐已更新",
    );
  }

  if (existingResult.data.length >= MAX_PACKAGE_TEMPLATES) {
    return failure(409, "套餐数量已达上限");
  }
  const result = await collection.add({
    data: {
      tenantId,
      key: PACKAGE_SETTING_KEY,
      value: normalized.value,
      createdBy: openid,
      createdByName: updatedByName,
      createdAt: now,
      updatedAt: now,
    },
  });
  return success(
    { item: { packageId: result._id, ...normalized.value } },
    "套餐已创建",
  );
}

module.exports = {
  PACKAGE_SETTING_KEY,
  getStockPackages,
  getStockPackagesByIds,
  expandStockPackageSelections,
  handleStockPackageAction,
};
