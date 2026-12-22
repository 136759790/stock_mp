<template>
  <view class="select-page">
    <view class="top-bar">
      <van-search :value="keyword" shape="round" background="#ffffff"
        placeholder="搜索商品名称、编号或条码" @change="handleSearchChange" @clear="keyword = ''" />
    </view>

    <view class="select-body">
      <scroll-view scroll-y class="category-sidebar">
        <view class="category-item" :class="{ active: !selectedGroupId }"
          hover-class="category-item--hover" @click="selectedGroupId = ''">
          <text>全部分类</text>
        </view>
        <view v-for="group in primaryGroups" :key="group.groupId" class="category-item"
          :class="{ active: selectedGroupId === group.groupId }"
          hover-class="category-item--hover" @click="selectedGroupId = group.groupId">
          <text class="category-name">{{ group.name }}</text>
        </view>
      </scroll-view>

      <scroll-view scroll-y class="product-list">
        <view v-for="item in filteredProducts" :key="item._id" class="product-group">
          <view class="product-row" :class="{ 'is-selected': getProductSelectedQuantity(item) > 0 }"
            hover-class="product-row--hover"
            @click="isMultiSku(item) ? toggleExpand(item._id) : undefined">
            <view class="product-main">
              <view class="product-title-row">
                <text class="product-name">{{ item.name }}</text>
                <text v-if="item.unit" class="product-unit">/{{ item.unit }}</text>
              </view>
              <text class="product-code">
                {{ isMultiSku(item) ? `${item.skus?.length} 个规格` : `编号：${item.code || '未设置'}` }}
              </text>
            </view>

            <view v-if="isMultiSku(item)" class="multi-sku-trigger">
              <text v-if="getProductSelectedQuantity(item) > 0" class="multi-selected-badge">
                已选 {{ getProductSelectedQuantity(item) }}
              </text>
              <text v-else class="multi-sku-hint">选规格</text>
              <van-icon :name="expandedProductIds[item._id] ? 'arrow-down' : 'arrow'"
                size="14px" color="#6b7280" />
            </view>

            <view v-else class="stepper">
              <view class="step-btn" :class="{ 'is-disabled': getQuantity(item._id, item.skus?.[0]?.skuId) <= 0 }"
                hover-class="step-btn--hover" @click.stop="decrease(item, item.skus?.[0])">−</view>
              <text class="step-value" :class="{ 'is-active': getQuantity(item._id, item.skus?.[0]?.skuId) > 0 }">
                {{ getQuantity(item._id, item.skus?.[0]?.skuId) }}
              </text>
              <view class="step-btn step-btn--add" hover-class="step-btn--add-hover"
                @click.stop="increase(item, item.skus?.[0])">＋</view>
            </view>
          </view>

          <view v-if="isMultiSku(item) && expandedProductIds[item._id]" class="sku-sub-list">
            <view v-for="sku in item.skus" :key="sku.skuId" class="sku-sub-row">
              <view class="sku-sub-main">
                <text class="sku-sub-name">{{ sku.name }}</text>
                <text class="sku-sub-code">{{ sku.code || sku.barcode || '' }}</text>
              </view>
              <view class="stepper">
                <view class="step-btn" :class="{ 'is-disabled': getQuantity(item._id, sku.skuId) <= 0 }"
                  hover-class="step-btn--hover" @click.stop="decrease(item, sku)">−</view>
                <text class="step-value" :class="{ 'is-active': getQuantity(item._id, sku.skuId) > 0 }">
                  {{ getQuantity(item._id, sku.skuId) }}
                </text>
                <view class="step-btn step-btn--add" hover-class="step-btn--add-hover"
                  @click.stop="increase(item, sku)">＋</view>
              </view>
            </view>
          </view>
        </view>

        <view v-if="!loading && filteredProducts.length === 0" class="empty-state">
          <text class="empty-title">{{ products.length ? '暂无匹配商品' : '暂无可选商品' }}</text>
          <text class="empty-sub">换个关键词或分类试试</text>
        </view>
      </scroll-view>
    </view>

    <view class="bottom-bar">
      <view class="summary">
        <text class="summary-title">已选 {{ selectedCount }} 项商品/规格</text>
        <text class="summary-sub">合计数量 {{ totalQuantity }}</text>
      </view>
      <view class="complete-button" hover-class="complete-button--hover" @click="completeSelection">
        <text>完成</text>
      </view>
    </view>

    <view v-if="loading" class="loading-mask">
      <view class="loading-panel">
        <van-loading size="24px" color="#2563eb">正在加载商品</van-loading>
      </view>
    </view>
    <view v-if="errorMessage" class="error-toast">
      <text>{{ errorMessage }}</text>
      <text class="retry-action" @click="loadData">重试</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { listInventory } from '@/services/inventory'
import { listStockProductGroups, type StockProductGroup } from '@/services/stock'
import type { StockPackageComponentInput } from '@/services/stock'
import type { InventoryItem, ProductSku } from '@/types/inventory'

const authStore = useAuthStore()
const loading = ref(true)
const errorMessage = ref('')
const products = ref<InventoryItem[]>([])
const groups = ref<StockProductGroup[]>([])
const keyword = ref('')
const selectedGroupId = ref('')
const quantities = ref<Record<string, number>>({})
const expandedProductIds = ref<Record<string, boolean>>({})

const primaryGroups = computed(() => groups.value.filter((group) => !group.parentId))
const filteredProducts = computed(() => {
  const search = keyword.value.trim().toLocaleLowerCase()
  return products.value.filter((item) => {
    const matchesCategory =
      !selectedGroupId.value ||
      item.groupId === selectedGroupId.value ||
      groups.value.some(
        (group) =>
          group.groupId === item.groupId &&
          group.parentId === selectedGroupId.value,
      )
    const matchesSearch =
      !search ||
      item.name.toLocaleLowerCase().includes(search) ||
      (item.code?.toLocaleLowerCase().includes(search) ?? false) ||
      (item.barcode?.toLocaleLowerCase().includes(search) ?? false) ||
      (item.skus?.some(
        (sku) =>
          sku.name.toLocaleLowerCase().includes(search) ||
          (sku.code?.toLocaleLowerCase().includes(search) ?? false) ||
          (sku.barcode?.toLocaleLowerCase().includes(search) ?? false),
      ) ?? false)
    return matchesCategory && matchesSearch
  })
})
const selectedCount = computed(() => Object.keys(quantities.value).length)
const totalQuantity = computed(() =>
  Object.values(quantities.value).reduce((total, quantity) => total + quantity, 0),
)

onLoad((options) => {
  if (!authStore.isAuthenticated || !authStore.currentTenant) {
    uni.switchTab({ url: '/pages/home/index' })
    return
  }
  if (typeof options?.selected === 'string') {
    try {
      const selected: unknown = JSON.parse(decodeURIComponent(options.selected))
      if (Array.isArray(selected)) {
        const restored: Record<string, number> = {}
        for (const entry of selected) {
          if (
            entry &&
            typeof entry.productId === 'string' &&
            Number.isSafeInteger(entry.quantity) &&
            entry.quantity > 0
          ) {
            restored[getKey(entry.productId, typeof entry.skuId === 'string' ? entry.skuId : '')] =
              entry.quantity
          }
        }
        quantities.value = restored
      }
    } catch (error) {
      console.error('恢复套餐商品选择失败', error)
      uni.showToast({ title: '恢复已选商品失败', icon: 'none' })
    }
  }
  void loadData()
})

async function loadData() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  loading.value = true
  errorMessage.value = ''
  try {
    const [inventory, groupResult] = await Promise.all([
      listInventory(tenantId),
      listStockProductGroups(tenantId),
    ])
    products.value = inventory
    groups.value = groupResult.groups
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载商品失败'
  } finally {
    loading.value = false
  }
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  keyword.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function getKey(productId: string, skuId = '') {
  return `${productId}::${skuId}`
}

function getQuantity(productId: string, skuId = '') {
  return quantities.value[getKey(productId, skuId)] || 0
}

function isMultiSku(item: InventoryItem) {
  return Array.isArray(item.skus) && item.skus.length > 1
}

function toggleExpand(productId: string) {
  expandedProductIds.value[productId] = !expandedProductIds.value[productId]
}

function getProductSelectedQuantity(item: InventoryItem) {
  return Object.entries(quantities.value)
    .filter(([key]) => key.startsWith(`${item._id}::`))
    .reduce((total, [, quantity]) => total + quantity, 0)
}

function updateQuantity(item: InventoryItem, sku: ProductSku | undefined, delta: number) {
  const key = getKey(item._id, sku?.skuId || '')
  const next = Math.max(0, Math.min(999, getQuantity(item._id, sku?.skuId || '') + delta))
  const nextQuantities = { ...quantities.value }
  if (next === 0) delete nextQuantities[key]
  else nextQuantities[key] = next
  quantities.value = nextQuantities
}

function increase(item: InventoryItem, sku?: ProductSku) {
  updateQuantity(item, sku, 1)
}

function decrease(item: InventoryItem, sku?: ProductSku) {
  updateQuantity(item, sku, -1)
}

function completeSelection() {
  if (selectedCount.value > 100) {
    uni.showToast({ title: '一个套餐最多选择 100 项商品', icon: 'none' })
    return
  }
  const components: StockPackageComponentInput[] = Object.entries(quantities.value).map(
    ([key, quantity]) => {
      const separator = key.indexOf('::')
      const productId = key.slice(0, separator)
      const skuId = key.slice(separator + 2)
      return {
        productId,
        ...(skuId ? { skuId } : {}),
        quantity,
      }
    },
  )
  uni.$emit('stock:package-components-selected', components)
  uni.navigateBack()
}
</script>

<style scoped>
.select-page {
  display: flex;
  height: 100vh;
  flex-direction: column;
  background: #f5f6f8;
}

.top-bar {
  flex-shrink: 0;
  padding: 14rpx 24rpx;
  border-bottom: 1rpx solid #eceef2;
  background: #ffffff;
}

.top-bar :deep(.van-search) {
  padding: 0;
}

.top-bar :deep(.van-search__content) {
  background: #f3f4f6;
}

.select-body {
  display: flex;
  flex: 1;
  min-height: 0;
  padding-bottom: calc(120rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

.category-sidebar {
  width: 204rpx;
  flex-shrink: 0;
  border-right: 1rpx solid #e5e7eb;
  background: #eef0f4;
}

.category-item {
  display: flex;
  min-height: 104rpx;
  align-items: center;
  justify-content: center;
  padding: 20rpx 18rpx;
  color: #6b7280;
  font-size: 25rpx;
  text-align: center;
  box-sizing: border-box;
}

.category-item--hover {
  background: #e5e7eb;
}

.category-item.active {
  background: #ffffff;
  color: #1f2937;
  font-weight: 700;
  box-shadow: inset 6rpx 0 0 #1f2937;
}

.category-name {
  overflow: hidden;
  width: 100%;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.product-list {
  flex: 1;
  min-width: 0;
  background: #ffffff;
}

.product-group + .product-group {
  border-top: 1rpx solid #f0f1f3;
}

.product-row {
  display: flex;
  min-height: 132rpx;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 20rpx;
  box-sizing: border-box;
}

.product-row.is-selected {
  background: #fafafa;
}

.product-row--hover {
  background: #f9fafb;
}

.product-main {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 8rpx;
}

.product-title-row {
  display: flex;
  min-width: 0;
  align-items: baseline;
  gap: 6rpx;
}

.product-name {
  overflow: hidden;
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.product-unit,
.product-code,
.sku-sub-code {
  color: #8b929c;
  font-size: 21rpx;
}

.product-code {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.multi-sku-trigger,
.stepper {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 8rpx;
}

.multi-sku-trigger {
  gap: 10rpx;
}

.multi-sku-hint {
  color: #6b7280;
  font-size: 24rpx;
}

.multi-selected-badge {
  padding: 4rpx 12rpx;
  border-radius: 10rpx;
  background: #eff6ff;
  color: #1684fc;
  font-size: 22rpx;
}

.sku-sub-list {
  padding: 4rpx 24rpx 12rpx 36rpx;
  border-top: 1rpx solid #f0f1f3;
  background: #f9fafb;
}

.sku-sub-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 14rpx 0;
}

.sku-sub-row + .sku-sub-row {
  border-top: 1rpx solid #eef0f3;
}

.sku-sub-main {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 4rpx;
}

.sku-sub-name {
  color: #1f2937;
  font-size: 25rpx;
  font-weight: 600;
}

.step-btn {
  display: flex;
  width: 52rpx;
  height: 52rpx;
  align-items: center;
  justify-content: center;
  border: 1rpx solid #d1d5db;
  border-radius: 12rpx;
  background: #ffffff;
  color: #1f2937;
  font-size: 28rpx;
  line-height: 1;
  box-sizing: border-box;
}

.step-btn--hover {
  background: #f3f4f6;
}

.step-btn.is-disabled {
  opacity: 0.35;
}

.step-value {
  min-width: 44rpx;
  color: #6b7280;
  font-size: 25rpx;
  text-align: center;
}

.step-value.is-active {
  color: #1f2937;
  font-weight: 700;
}

.step-btn--add {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
}

.step-btn--add-hover,
.complete-button--hover {
  opacity: 0.88;
}

.empty-state {
  display: flex;
  min-height: 320rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48rpx 24rpx;
  text-align: center;
}

.empty-title {
  color: #374151;
  font-size: 26rpx;
}

.empty-sub {
  margin-top: 8rpx;
  color: #8b929c;
  font-size: 22rpx;
}

.bottom-bar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 20;
  display: flex;
  min-height: calc(116rpx + env(safe-area-inset-bottom));
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  padding: 16rpx 24rpx calc(18rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #ffffff;
  box-sizing: border-box;
}

.summary {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 4rpx;
}

.summary-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 700;
}

.summary-sub {
  color: #8b929c;
  font-size: 22rpx;
}

.complete-button {
  display: flex;
  min-width: 210rpx;
  height: 82rpx;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  padding: 0 36rpx;
  border-radius: 12rpx;
  background: #1f2937;
  color: #ffffff;
  font-size: 27rpx;
  font-weight: 600;
}

.loading-mask {
  position: fixed;
  z-index: 30;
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

.error-toast {
  position: fixed;
  top: 120rpx;
  left: 24rpx;
  right: 24rpx;
  z-index: 40;
  display: flex;
  justify-content: space-between;
  padding: 18rpx 20rpx;
  border-radius: 12rpx;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 22rpx;
}

.retry-action {
  margin-left: 16rpx;
  font-weight: 700;
}
</style>
