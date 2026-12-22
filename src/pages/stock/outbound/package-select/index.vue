<template>
  <view class="page">
    <view class="top-panel">
      <van-search :value="keyword" shape="round" background="transparent"
        placeholder="搜索套餐名称、包裹码或商品" @change="handleSearchChange" @clear="keyword = ''" />
      <text class="warehouse-note">按出货仓库 {{ warehouseName || '未选择' }} 校验套餐库存</text>
      <scroll-view scroll-x :show-scrollbar="false" class="category-scroll">
        <view class="category-inner">
          <view v-for="category in categories" :key="category.id" class="category-chip"
            :class="{ 'category-chip--active': selectedGroupId === category.id }"
            hover-class="category-chip--hover" @click="selectedGroupId = category.id">
            {{ category.name }}
          </view>
        </view>
      </scroll-view>
    </view>

    <view v-if="loading" class="loading-mask">
      <view class="loading-panel">
        <van-loading size="24px" color="#2563eb">正在加载套餐</van-loading>
      </view>
    </view>

    <view v-else-if="errorMessage" class="state-card">
      <text class="state-text">{{ errorMessage }}</text>
      <button class="retry-button" @click="loadData">重试</button>
    </view>

    <scroll-view v-else scroll-y class="package-list">
      <view v-for="item in filteredPackages" :key="item.packageId" class="package-card">
        <view class="package-header">
          <view class="package-title-wrap">
            <text class="package-name">{{ item.name }}</text>
            <text class="package-category">{{ getPackageCategoryName(item) }}</text>
          </view>
          <view class="package-tools">
            <view class="label-button" @click="printPackageCode(item)">条码</view>
            <view v-if="isAdmin" class="edit-button" @click="openEditPage(item.packageId)">编辑</view>
          </view>
        </view>
        <text class="package-code">包裹码：{{ item.packageCode }}</text>
        <text class="component-summary">{{ componentSummary(item) }}</text>
        <view class="package-footer">
          <view class="price-summary">
            <text v-if="item.retailPrice !== undefined" class="retail-price">零售价：¥{{ item.retailPrice }}</text>
            <text v-if="isAdmin && item.costPrice !== undefined" class="cost-price">成本：¥{{ item.costPrice }}</text>
            <text class="stock-count">
              可出 {{ getAvailablePackageCount(item) }} 套
            </text>
            <text v-if="getStockWarning(item)" class="stock-warning">
              库存不足：{{ getStockWarning(item) }}
            </text>
          </view>
          <view class="stepper">
            <view class="step-button" :class="{ 'step-button--disabled': getSelectedCount(item) === 0 }"
              @click="adjustPackage(item, -1)">−</view>
            <text class="step-value">{{ getSelectedCount(item) }}</text>
            <view class="step-button step-button--add"
              :class="{ 'step-button--disabled': getSelectedCount(item) >= getAvailablePackageCount(item) }"
              @click="adjustPackage(item, 1)">＋</view>
          </view>
        </view>
      </view>

      <view v-if="filteredPackages.length === 0" class="state-card empty-card">
        <text class="state-title">{{ packages.length ? '没有匹配的套餐' : '还没有套餐' }}</text>
        <text class="state-text">
          {{ packages.length ? '换个关键词或分类试试' : (isAdmin ? '先创建一个包含商品和数量的套餐' : '请联系管理员创建套餐') }}
        </text>
      </view>
      <view class="list-bottom-space" />
    </scroll-view>

    <view v-if="isAdmin" class="fab-button" hover-class="fab-button--hover" @click="openCreatePage">
      <text class="fab-plus">＋</text>
    </view>

    <view class="bottom-bar">
      <view class="summary">
        <text class="summary-title">已选 {{ selectedCount }} 种套餐</text>
        <text class="summary-sub">合计 {{ totalPackageQuantity }} 套</text>
      </view>
      <button class="complete-button" :disabled="selectedCount === 0" @click="completeSelection">
        完成
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { listInventory } from '@/services/inventory'
import {
  listStockPackages,
  listStockProductGroups,
  type StockPackageTemplate,
  type StockProductGroup,
} from '@/services/stock'
import type { InventoryItem } from '@/types/inventory'

const authStore = useAuthStore()
const loading = ref(true)
const errorMessage = ref('')
const keyword = ref('')
const warehouseName = ref('')
const packages = ref<StockPackageTemplate[]>([])
const inventory = ref<InventoryItem[]>([])
const groups = ref<StockProductGroup[]>([])
const selectedGroupId = ref('')
const selectedCounts = ref<Record<string, number>>({})
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')

const categories = computed(() => {
  return [
    { id: '', name: '全部分类' },
    ...groups.value.map((group) => ({ id: group.groupId, name: group.name })),
  ]
})

const filteredPackages = computed(() => {
  const search = keyword.value.trim().toLocaleLowerCase()
  return packages.value.filter((item) => {
    if (selectedGroupId.value && item.groupId !== selectedGroupId.value) return false
    if (!search) return true
    return item.name.toLocaleLowerCase().includes(search) ||
      item.packageCode.toLocaleLowerCase().includes(search) ||
      (item.groupName?.toLocaleLowerCase().includes(search) ?? false) ||
      item.components.some((component) =>
        component.productName.toLocaleLowerCase().includes(search) ||
        (component.skuName?.toLocaleLowerCase().includes(search) ?? false),
      )
  })
})

const selectedCount = computed(() =>
  Object.values(selectedCounts.value).filter((quantity) => quantity > 0).length,
)
const totalPackageQuantity = computed(() =>
  Object.values(selectedCounts.value).reduce((total, quantity) => total + quantity, 0),
)

onLoad((options) => {
  if (!authStore.isAuthenticated || !authStore.currentTenant) {
    uni.switchTab({ url: '/pages/home/index' })
    return
  }
  if (typeof options?.warehouse === 'string') {
    try {
      warehouseName.value = decodeURIComponent(options.warehouse)
    } catch {
      warehouseName.value = options.warehouse
    }
  }
  if (typeof options?.selected === 'string') {
    try {
      const selected: unknown = JSON.parse(decodeURIComponent(options.selected))
      if (Array.isArray(selected)) {
        const counts: Record<string, number> = {}
        for (const entry of selected) {
          if (
            entry &&
            typeof entry.packageId === 'string' &&
            Number.isSafeInteger(entry.quantity) &&
            entry.quantity > 0
          ) {
            counts[entry.packageId] = entry.quantity
          }
        }
        selectedCounts.value = counts
      }
    } catch (error) {
      console.error('恢复已选套餐失败', error)
    }
  }
})

onShow(() => {
  void loadData()
})

async function loadData() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !warehouseName.value) {
    loading.value = false
    errorMessage.value = !tenantId ? '请先选择工作空间' : '缺少出货仓库信息'
    return
  }
  loading.value = true
  errorMessage.value = ''
  try {
    const [packageResult, inventoryResult, groupResult] = await Promise.all([
      listStockPackages(tenantId),
      listInventory(tenantId, warehouseName.value),
      listStockProductGroups(tenantId, 'package'),
    ])
    packages.value = packageResult.packages
    inventory.value = inventoryResult
    groups.value = groupResult.groups
    selectedCounts.value = Object.fromEntries(
      Object.entries(selectedCounts.value).filter(([id]) =>
        packageResult.packages.some((item) => item.packageId === id),
      ),
    )
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '套餐加载失败'
  } finally {
    loading.value = false
  }
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  keyword.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function getSelectedCount(item: StockPackageTemplate) {
  return selectedCounts.value[item.packageId] || 0
}

function componentSummary(item: StockPackageTemplate) {
  return item.components
    .map((component) =>
      `${component.productName}${component.skuName ? `(${component.skuName})` : ''} × ${component.quantity}`,
    )
    .join('、')
}

function getPackageCategoryName(item: StockPackageTemplate) {
  return groups.value.find((group) => group.groupId === item.groupId)?.name || '未分类'
}

function getAvailablePackageCount(item: StockPackageTemplate) {
  if (!item.components.length) return 0
  let available = Number.MAX_SAFE_INTEGER
  for (const component of item.components) {
    const product = inventory.value.find((entry) => entry._id === component.productId)
    if (!product) return 0
    let stock = Number(product.quantity || 0)
    if (product.skus?.length) {
      const sku = component.skuId
        ? product.skus.find((entry) => entry.skuId === component.skuId)
        : product.skus.length === 1
          ? product.skus[0]
          : undefined
      if (!sku) return 0
      stock = Number(sku.quantity || 0)
    }
    available = Math.min(available, Math.floor(stock / component.quantity))
  }
  return Number.isFinite(available) ? available : 0
}

function getStockShortages(item: StockPackageTemplate, packageQuantity: number) {
  return item.components.flatMap((component) => {
    const product = inventory.value.find((entry) => entry._id === component.productId)
    let stock = 0
    if (product) {
      if (product.skus?.length) {
        const sku = component.skuId
          ? product.skus.find((entry) => entry.skuId === component.skuId)
          : product.skus.length === 1
            ? product.skus[0]
            : undefined
        stock = Number(sku?.quantity || 0)
      } else {
        stock = Number(product.quantity || 0)
      }
    }

    const required = component.quantity * packageQuantity
    if (stock >= required) return []
    return [{
      name: component.productName +
        (component.skuName ? `（${component.skuName}）` : ''),
      stock,
      required,
      shortage: required - stock,
    }]
  })
}

function getStockWarning(item: StockPackageTemplate) {
  const packageQuantity = Math.max(1, getSelectedCount(item))
  const shortages = getStockShortages(item, packageQuantity)
  if (!shortages.length) return ''
  return shortages
    .map((shortage) =>
      `${shortage.name}（现有 ${shortage.stock}，需要 ${shortage.required}，缺 ${shortage.shortage}）`,
    )
    .join('、')
}

function showStockShortage(item: StockPackageTemplate, packageQuantity: number) {
  const shortages = getStockShortages(item, packageQuantity)
  const details = shortages.length
    ? shortages
        .map((shortage) =>
          `${shortage.name}：现有 ${shortage.stock}，需要 ${shortage.required}，缺 ${shortage.shortage}`,
        )
        .join('\n')
    : '库存数量可能已变化，请刷新后重试。'
  uni.showModal({
    title: `套餐库存不足：${item.name}`,
    content: `无法出库 ${packageQuantity} 套，缺货明细：\n${details}`,
    showCancel: false,
  })
}

function adjustPackage(item: StockPackageTemplate, delta: number) {
  const current = getSelectedCount(item)
  const requested = current + delta
  const available = getAvailablePackageCount(item)
  if (delta > 0 && requested > available) {
    showStockShortage(item, requested)
    return
  }
  const next = Math.max(
    0,
    Math.min(available, requested),
  )
  const counts = { ...selectedCounts.value }
  if (next === 0) delete counts[item.packageId]
  else counts[item.packageId] = next
  selectedCounts.value = counts
}

function openCreatePage() {
  if (!isAdmin.value) return
  uni.navigateTo({ url: '/pages/stock/outbound/package-edit/index' })
}

function openEditPage(packageId: string) {
  if (!isAdmin.value) return
  uni.navigateTo({
    url: `/pages/stock/outbound/package-edit/index?id=${encodeURIComponent(packageId)}`,
  })
}

function printPackageCode(item: StockPackageTemplate) {
  const key = `package-barcode-${Date.now()}`
  try {
    uni.setStorageSync(key, {
      barcode: item.packageCode,
      name: item.name,
    })
    uni.navigateTo({
      url: `/pages/product/barcode/index?key=${key}`,
      fail: (error) => {
        uni.removeStorageSync(key)
        uni.showToast({ title: error.errMsg || '无法打开条码打印页', icon: 'none' })
      },
    })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '无法打开条码打印页',
      icon: 'none',
    })
  }
}

function completeSelection() {
  const selected = packages.value
    .filter((item) => getSelectedCount(item) > 0)
    .map((item) => ({ ...item, quantity: getSelectedCount(item) }))
  if (!selected.length) {
    uni.showToast({ title: '请至少选择一个套餐', icon: 'none' })
    return
  }
  const insufficient = selected.find(
    (item) =>
      item.quantity > getAvailablePackageCount(item) ||
      getStockShortages(item, item.quantity).length > 0,
  )
  if (insufficient) {
    showStockShortage(insufficient, insufficient.quantity)
    return
  }
  uni.$emit('stock:outbound-packages-selected', selected)
  uni.navigateBack()
}
</script>

<style scoped>
.page {
  display: flex;
  height: 100vh;
  flex-direction: column;
  background: #f5f7fa;
}

.top-panel {
  padding: 14rpx 24rpx 18rpx;
  border-bottom: 1rpx solid #e9edf2;
  background: #ffffff;
}

.top-panel :deep(.van-search) {
  padding: 0;
}

.warehouse-note {
  display: block;
  margin: 10rpx 4rpx 14rpx;
  color: #858c97;
  font-size: 21rpx;
}

.category-scroll {
  width: 100%;
  margin-bottom: 12rpx;
}

.category-inner {
  display: flex;
  gap: 12rpx;
  white-space: nowrap;
}

.category-chip {
  display: inline-flex;
  min-height: 52rpx;
  align-items: center;
  padding: 0 20rpx;
  border: 1rpx solid #e6e9ef;
  border-radius: 10rpx;
  color: #5b6472;
  font-size: 22rpx;
}

.category-chip--active {
  border-color: #bfdbfe;
  background: #eff6ff;
  color: #2563eb;
}

.category-chip--hover {
  opacity: 0.75;
}

.retry-button {
  width: 100%;
  height: 68rpx;
  border: 0;
  border-radius: 12rpx;
  background: #eff6ff;
  color: #2563eb;
  font-size: 24rpx;
  line-height: 68rpx;
}

.package-list {
  flex: 1;
  min-height: 0;
  padding: 18rpx 24rpx;
  box-sizing: border-box;
}

.package-card,
.state-card {
  margin-bottom: 14rpx;
  padding: 20rpx 22rpx;
  border: 1rpx solid #edf0f5;
  border-radius: 16rpx;
  background: #ffffff;
  box-shadow: 0 6rpx 18rpx rgba(15, 23, 42, 0.04);
}

.package-header,
.package-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.package-title-wrap {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 12rpx;
}

.package-name {
  overflow: hidden;
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.package-category {
  flex-shrink: 0;
  padding: 5rpx 10rpx;
  border-radius: 8rpx;
  background: #f3f4f6;
  color: #687385;
  font-size: 19rpx;
}

.package-tools {
  display: flex;
  flex-shrink: 0;
  gap: 8rpx;
}

.label-button {
  flex-shrink: 0;
  padding: 10rpx 14rpx;
  border-radius: 10rpx;
  background: #f3f4f6;
  color: #4b5563;
  font-size: 21rpx;
}

.edit-button {
  flex-shrink: 0;
  padding: 10rpx 16rpx;
  border-radius: 10rpx;
  background: #eff6ff;
  color: #2563eb;
  font-size: 21rpx;
}

.package-code,
.component-summary {
  display: block;
  margin-top: 10rpx;
  color: #8a9099;
  font-size: 21rpx;
  line-height: 1.5;
}

.component-summary {
  color: #525d6d;
}

.package-footer {
  margin-top: 16rpx;
}

.price-summary {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6rpx;
}

.retail-price {
  color: #1f2937;
  font-size: 20rpx;
  font-weight: 650;
}

.cost-price,
.stock-count {
  color: #8a9099;
  font-size: 18rpx;
}

.stock-warning {
  color: #dc2626;
  font-size: 20rpx;
  line-height: 1.5;
}

.stepper {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
}

.step-button {
  display: flex;
  width: 40rpx;
  height: 40rpx;
  align-items: center;
  justify-content: center;
  border-radius: 12rpx;
  background: #f3f4f6;
  color: #4b5563;
  font-size: 22rpx;
}

.step-button--add {
  background: #eff6ff;
  color: #2563eb;
}

.step-button--disabled {
  opacity: 0.4;
}

.step-value {
  min-width: 24rpx;
  color: #1f2937;
  font-size: 20rpx;
  text-align: center;
}

.list-bottom-space {
  height: 20rpx;
}

.bottom-bar {
  display: flex;
  min-height: 108rpx;
  align-items: center;
  gap: 18rpx;
  padding: 14rpx 24rpx calc(14rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #e9edf2;
  background: #ffffff;
  box-sizing: border-box;
}

.summary {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 5rpx;
}

.summary-title {
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 700;
}

.summary-sub {
  color: #8a9099;
  font-size: 20rpx;
}

.complete-button {
  width: 200rpx;
  height: 76rpx;
  margin: 0;
  border: 0;
  border-radius: 12rpx;
  background: #2563eb;
  color: #ffffff;
  font-size: 26rpx;
  line-height: 76rpx;
}

.complete-button[disabled] {
  opacity: 0.5;
}

.state-card {
  display: flex;
  min-height: 220rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  margin: 24rpx;
  padding: 28rpx;
}

.empty-card {
  margin-top: 80rpx;
}

.state-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 650;
}

.state-text {
  color: #7d8794;
  font-size: 23rpx;
  text-align: center;
}

.retry-button {
  width: 220rpx;
  margin-top: 6rpx;
}

.fab-button {
  position: fixed;
  right: 32rpx;
  bottom: calc(132rpx + env(safe-area-inset-bottom));
  z-index: 15;
  display: flex;
  width: 104rpx;
  height: 104rpx;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  background: #2563eb;
  box-shadow: 0 8rpx 24rpx rgba(37, 99, 235, 0.3);
  color: #ffffff;
}

.fab-button--hover {
  opacity: 0.88;
}

.fab-plus {
  font-size: 56rpx;
  font-weight: 400;
  line-height: 1;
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
