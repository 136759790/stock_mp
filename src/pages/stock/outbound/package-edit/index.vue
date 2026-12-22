<template>
  <view class="page">
    <view v-if="loading" class="loading-mask">
      <view class="loading-panel">
        <van-loading size="24px" color="#2563eb">正在加载商品</van-loading>
      </view>
    </view>

    <view v-else-if="errorMessage" class="state-card">
      <text class="state-text">{{ errorMessage }}</text>
      <button v-if="isAdmin" class="retry-button" @click="loadPage">重试</button>
    </view>

    <template v-else>
      <view class="panel-card">
        <view class="field-block">
          <text class="field-label">套餐名称</text>
          <input class="text-input" :value="packageName" maxlength="80"
            placeholder="请输入套餐名称" @input="packageName = readInput($event)" />
        </view>
        <view class="field-block">
          <text class="field-label">包裹码（扫码出库）</text>
          <view class="code-field">
            <input class="text-input" :value="packageCode" maxlength="64"
              placeholder="留空则自动生成" @input="packageCode = readInput($event)" />
            <view class="scan-code-button" @click="scanPackageCode">
              <van-icon name="scan" size="20px" color="#2563eb" />
            </view>
          </view>
        </view>
        <view class="field-block field-block--last">
          <text class="field-label">包裹分类</text>
          <view class="category-field" hover-class="field-hover" @click="openCategorySelect">
            <text :class="{ 'placeholder-text': !groupName }">
              {{ groupName || '请选择包裹分类' }}
            </text>
            <van-icon name="arrow" size="16px" color="#9ca3af" />
          </view>
        </view>
      </view>

      <view class="section-heading">
        <view>
          <text class="section-title">套餐商品</text>
          <text class="section-subtitle">设置每个套餐包含的商品和数量</text>
        </view>
        <text class="selection-count">已选 {{ selectedComponents.length }} 项</text>
      </view>

      <view class="component-select-card" hover-class="field-hover" @click="openComponentSelect">
        <view class="component-select-copy">
          <text class="component-select-title">选择套餐商品</text>
          <text class="component-select-hint">前往商品选择页，按分类选择商品和规格</text>
        </view>
        <van-icon name="arrow" size="16px" color="#9ca3af" />
      </view>

      <view v-if="selectedComponents.length" class="selected-component-list">
        <view v-for="component in selectedComponents"
          :key="getComponentKey(component.item, component.sku)" class="selected-component">
          <view class="selected-component-copy">
            <text class="selected-product-name">{{ component.item.name }}</text>
            <text class="selected-sku-name">
              {{ component.sku?.name || '默认规格' }} · {{ component.quantity }} 件/套
            </text>
          </view>
          <view class="remove-component" @click="removeComponent(component)">移除</view>
        </view>
      </view>
      <view v-else class="state-card component-empty">
        <text class="state-text">尚未选择套餐商品</text>
      </view>

      <view class="panel-card price-card">
        <text class="section-title">套餐价格</text>
        <text class="price-hint">默认按所选商品单价和数量汇总，保存前可调整</text>
        <view class="price-row">
          <text class="field-label">套餐成本价</text>
          <view class="price-input-wrap">
            <input class="price-input" type="digit" :value="costPrice"
              placeholder="0.00" @input="handleCostPriceChange" />
            <text class="currency">元</text>
          </view>
        </view>
        <view class="price-row price-row--last">
          <text class="field-label">套餐零售价</text>
          <view class="price-input-wrap">
            <input class="price-input" type="digit" :value="retailPrice"
              placeholder="0.00" @input="handleRetailPriceChange" />
            <text class="currency">元</text>
          </view>
        </view>
        <text class="privacy-hint">员工默认看不到成本价；零售价可见。</text>
      </view>

      <button class="save-button" :loading="saving" :disabled="saving" @click="savePackage">
        {{ saving ? '保存中...' : (packageId ? '保存套餐' : '创建套餐') }}
      </button>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  createStockPackage,
  getStockPackage,
  listStockProductGroups,
  updateStockPackage,
  type StockPackageComponentInput,
} from '@/services/stock'
import { listInventory } from '@/services/inventory'
import type { InventoryItem, ProductSku } from '@/types/inventory'

const CATEGORY_EVENT = 'stock:package-category-selected'
const COMPONENTS_EVENT = 'stock:package-components-selected'
const authStore = useAuthStore()
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')
const loading = ref(true)
const saving = ref(false)
const errorMessage = ref('')
const products = ref<InventoryItem[]>([])
const packageId = ref('')
const packageName = ref('')
const packageCode = ref('')
const groupId = ref('')
const groupName = ref('')
const componentQuantities = ref<Record<string, number>>({})
const costPrice = ref('0.00')
const retailPrice = ref('0.00')
let costPriceEdited = false
let retailPriceEdited = false

const selectedComponents = computed(() => {
  const components: Array<{
    item: InventoryItem
    sku?: ProductSku
    quantity: number
  }> = []
  for (const item of products.value) {
    for (const sku of skuRows(item)) {
      const quantity = componentQuantities.value[getComponentKey(item, sku)] || 0
      if (quantity > 0) components.push({ item, sku, quantity })
    }
  }
  return components
})

onLoad((options) => {
  if (!authStore.isAuthenticated || !authStore.currentTenant) {
    uni.switchTab({ url: '/pages/home/index' })
    return
  }
  if (!isAdmin.value) {
    uni.showToast({ title: '仅管理员可以创建或编辑套餐', icon: 'none' })
    setTimeout(() => {
      uni.navigateBack({ fail: () => uni.switchTab({ url: '/pages/home/index' }) })
    }, 350)
    return
  }
  packageId.value = typeof options?.id === 'string' ? options.id : ''
  uni.$on(CATEGORY_EVENT, handleCategorySelected)
  uni.$on(COMPONENTS_EVENT, handleComponentsSelected)
  uni.setNavigationBarTitle({ title: packageId.value ? '编辑套餐' : '新增套餐' })
  void loadPage()
})

onUnload(() => {
  uni.$off(CATEGORY_EVENT, handleCategorySelected)
  uni.$off(COMPONENTS_EVENT, handleComponentsSelected)
})

watch(selectedComponents, (components) => {
  if (costPriceEdited && retailPriceEdited) return
  const cost = components.reduce((total, component) => {
    const unitPrice = getComponentCost(component.item, component.sku)
    return total + (unitPrice === undefined ? 0 : unitPrice * component.quantity)
  }, 0)
  const retail = components.reduce((total, component) => {
    const unitPrice = getComponentRetail(component.item, component.sku)
    return total + (unitPrice === undefined ? 0 : unitPrice * component.quantity)
  }, 0)
  if (!costPriceEdited) costPrice.value = cost.toFixed(2)
  if (!retailPriceEdited) retailPrice.value = retail.toFixed(2)
}, { deep: true })

async function loadPage() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !isAdmin.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    const [inventory, savedPackage, categoryResult] = await Promise.all([
      listInventory(tenantId),
      packageId.value ? getStockPackage(tenantId, packageId.value) : Promise.resolve(null),
      listStockProductGroups(tenantId, 'package'),
    ])
    products.value = inventory
    groupId.value = ''
    groupName.value = ''
    if (savedPackage) {
      const item = savedPackage.item
      const savedCategory = categoryResult.groups.find(
        (group) => group.groupId === item.groupId,
      )
      packageName.value = item.name
      packageCode.value = item.packageCode
      groupId.value = savedCategory?.groupId || ''
      groupName.value = savedCategory?.name || ''
      componentQuantities.value = Object.fromEntries(
        item.components.map((component) => [
          `${component.productId}::${component.skuId || ''}`,
          component.quantity,
        ]),
      )
      costPriceEdited = true
      retailPriceEdited = true
      costPrice.value = Number(item.costPrice || 0).toFixed(2)
      retailPrice.value = Number(item.retailPrice || 0).toFixed(2)
    } else {
      if (!packageId.value) {
        componentQuantities.value = {}
        costPriceEdited = false
        retailPriceEdited = false
        costPrice.value = '0.00'
        retailPrice.value = '0.00'
      }
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '套餐资料加载失败'
  } finally {
    loading.value = false
  }
}

function skuRows(item: InventoryItem): Array<ProductSku | undefined> {
  return item.skus?.length ? item.skus : [undefined]
}

function getComponentKey(item: InventoryItem, sku?: ProductSku) {
  return `${item._id}::${sku?.skuId || ''}`
}

function getComponentCost(item: InventoryItem, sku?: ProductSku) {
  const value = sku?.costPrice ?? sku?.purchasePrice ?? item.purchasePrice
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function getComponentRetail(item: InventoryItem, sku?: ProductSku) {
  const value = sku?.suggestedRetailPrice ?? sku?.salePrice ?? item.salePrice
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function readInput(event: Event) {
  const detail = (event as Event & { detail?: { value?: string } }).detail
  if (typeof detail?.value === 'string') return detail.value
  return (event.target as HTMLInputElement | null)?.value ?? ''
}

function handleCostPriceChange(event: Event) {
  costPrice.value = readInput(event)
  costPriceEdited = true
}

function handleRetailPriceChange(event: Event) {
  retailPrice.value = readInput(event)
  retailPriceEdited = true
}

function openCategorySelect() {
  uni.navigateTo({ url: '/pages/product/category/index?type=package' })
}

function handleCategorySelected(payload: {
  primaryCategoryId?: string
  primaryCategoryName?: string
  groupId?: string
  groupName?: string
}) {
  groupId.value = payload.groupId || payload.primaryCategoryId || ''
  groupName.value = payload.groupName || payload.primaryCategoryName || ''
}

function openComponentSelect() {
  const selected = selectedComponents.value.map((component) => ({
    productId: component.item._id,
    ...(component.sku ? { skuId: component.sku.skuId } : {}),
    quantity: component.quantity,
  }))
  uni.navigateTo({
    url: `/pages/stock/outbound/package-product-select/index?selected=${encodeURIComponent(JSON.stringify(selected))}`,
  })
}

function handleComponentsSelected(components: StockPackageComponentInput[]) {
  componentQuantities.value = Object.fromEntries(
    components
      .filter((component) =>
        component &&
        typeof component.productId === 'string' &&
        Number.isSafeInteger(component.quantity) &&
        component.quantity > 0,
      )
      .map((component) => [
        `${component.productId}::${component.skuId || ''}`,
        component.quantity,
      ]),
  )
  costPriceEdited = false
  retailPriceEdited = false
}

function removeComponent(component: {
  item: InventoryItem
  sku?: ProductSku
  quantity: number
}) {
  const quantities = { ...componentQuantities.value }
  delete quantities[getComponentKey(component.item, component.sku)]
  componentQuantities.value = quantities
  costPriceEdited = false
  retailPriceEdited = false
}

function scanPackageCode() {
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['barCode', 'qrCode'],
    success: (result) => {
      packageCode.value = result.result.trim()
    },
    fail: (error) => {
      if (!error.errMsg?.toLowerCase().includes('cancel')) {
        uni.showToast({ title: '扫码失败，请重试', icon: 'none' })
      }
    },
  })
}

function parsePrice(value: string, label: string) {
  const text = value.trim()
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) {
    uni.showToast({ title: `请输入有效的${label}，最多两位小数`, icon: 'none' })
    return null
  }
  const parsed = Number(text)
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 999999999.99) {
    uni.showToast({ title: `请输入有效的${label}`, icon: 'none' })
    return null
  }
  return parsed
}

async function savePackage() {
  if (!isAdmin.value || saving.value) return
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  const name = packageName.value.trim()
  if (!name || name.length > 80) {
    uni.showToast({ title: '请输入 1 至 80 个字符的套餐名称', icon: 'none' })
    return
  }
  if (selectedComponents.value.length === 0) {
    uni.showToast({ title: '请至少选择一项套餐商品', icon: 'none' })
    return
  }
  if (selectedComponents.value.length > 100) {
    uni.showToast({ title: '一个套餐最多选择 100 项商品', icon: 'none' })
    return
  }
  const parsedCost = parsePrice(costPrice.value, '套餐成本价')
  if (parsedCost === null) return
  const parsedRetail = parsePrice(retailPrice.value, '套餐零售价')
  if (parsedRetail === null) return

  const input = {
    name,
    ...(packageCode.value.trim() ? { packageCode: packageCode.value.trim() } : {}),
    groupId: groupId.value,
    groupName: groupName.value,
    components: selectedComponents.value.map((component): StockPackageComponentInput => ({
      productId: component.item._id,
      ...(component.sku ? { skuId: component.sku.skuId } : {}),
      quantity: component.quantity,
    })),
    costPrice: parsedCost,
    retailPrice: parsedRetail,
  }

  saving.value = true
  try {
    if (packageId.value) {
      await updateStockPackage(tenantId, packageId.value, input)
      uni.showToast({ title: '套餐已更新', icon: 'success' })
    } else {
      await createStockPackage(tenantId, input)
      uni.showToast({ title: '套餐已创建', icon: 'success' })
    }
    setTimeout(() => uni.navigateBack(), 350)
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '套餐保存失败',
      icon: 'none',
    })
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 28rpx calc(40rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f7fa;
}

.panel-card,
.product-card,
.state-card {
  overflow: hidden;
  border: 1rpx solid #edf0f5;
  border-radius: 18rpx;
  background: #ffffff;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
}

.field-block {
  padding: 22rpx 24rpx;
  border-bottom: 1rpx solid #f1f3f6;
}

.field-block--last {
  border-bottom: 0;
}

.field-label {
  display: block;
  margin-bottom: 12rpx;
  color: #374151;
  font-size: 24rpx;
  font-weight: 600;
}

.text-input {
  width: 100%;
  height: 66rpx;
  color: #1f2937;
  font-size: 26rpx;
}

.code-field,
.category-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.scan-code-button {
  display: flex;
  width: 56rpx;
  height: 56rpx;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-radius: 12rpx;
  background: #eff6ff;
}

.category-field {
  min-height: 66rpx;
  color: #1f2937;
  font-size: 26rpx;
}

.placeholder-text {
  color: #9ca3af;
}

.field-hover {
  opacity: 0.75;
}

.section-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin: 28rpx 4rpx 10rpx;
}

.section-title {
  display: block;
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
}

.section-subtitle,
.selection-count {
  display: block;
  margin-top: 7rpx;
  color: #8a9099;
  font-size: 21rpx;
}

.selection-count {
  margin: 0 0 3rpx;
  color: #2563eb;
}

.component-select-card {
  display: flex;
  min-height: 108rpx;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
  margin-bottom: 12rpx;
  padding: 20rpx 24rpx;
  border: 1rpx solid #edf0f5;
  border-radius: 16rpx;
  background: #ffffff;
}

.component-select-copy,
.selected-component-copy {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 8rpx;
}

.component-select-title {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 650;
}

.component-select-hint,
.selected-sku-name {
  color: #8a9099;
  font-size: 21rpx;
}

.selected-component-list {
  overflow: hidden;
  margin-bottom: 18rpx;
  padding: 0 22rpx;
  border: 1rpx solid #edf0f5;
  border-radius: 16rpx;
  background: #ffffff;
}

.selected-component {
  display: flex;
  min-height: 82rpx;
  align-items: center;
  gap: 16rpx;
  border-bottom: 1rpx solid #f1f3f6;
}

.selected-component:last-child {
  border-bottom: 0;
}

.selected-product-name {
  overflow: hidden;
  color: #374151;
  font-size: 24rpx;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.remove-component {
  flex-shrink: 0;
  padding: 10rpx 14rpx;
  border-radius: 10rpx;
  background: #fef2f2;
  color: #dc2626;
  font-size: 21rpx;
}

.component-empty {
  min-height: 120rpx;
}

.price-card {
  display: flex;
  flex-direction: column;
  margin-top: 22rpx;
  padding: 24rpx;
}

.price-hint,
.privacy-hint {
  margin-top: 8rpx;
  color: #8a9099;
  font-size: 21rpx;
}

.price-row {
  display: flex;
  min-height: 88rpx;
  align-items: center;
  justify-content: space-between;
  margin-top: 10rpx;
  border-bottom: 1rpx solid #f1f3f6;
}

.price-row--last {
  border-bottom: 0;
}

.price-row .field-label {
  margin: 0;
}

.price-input-wrap {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.price-input {
  width: 200rpx;
  height: 60rpx;
  color: #1f2937;
  font-size: 27rpx;
  text-align: right;
}

.currency {
  color: #6b7280;
  font-size: 23rpx;
}

.privacy-hint {
  color: #64748b;
}

.save-button,
.retry-button {
  height: 86rpx;
  margin-top: 24rpx;
  border: 0;
  border-radius: 14rpx;
  background: #2563eb;
  color: #ffffff;
  font-size: 27rpx;
  line-height: 86rpx;
}

.save-button[disabled] {
  opacity: 0.65;
}

.state-card {
  display: flex;
  min-height: 200rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18rpx;
  padding: 28rpx;
}

.state-text {
  color: #687385;
  font-size: 25rpx;
  text-align: center;
}

.retry-button {
  width: 220rpx;
  height: 70rpx;
  margin-top: 0;
  font-size: 24rpx;
  line-height: 70rpx;
}

.loading-mask {
  position: fixed;
  z-index: 10;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.24);
}

.loading-panel {
  padding: 32rpx;
  border-radius: 16rpx;
  background: #ffffff;
}
</style>
