<template>
  <view class="select-page">
    <view class="top-bar">
      <van-search
        :value="keyword"
        shape="round"
        background="#ffffff"
        placeholder="搜索商品名称、编号或条码"
        @change="handleSearchChange"
        @clear="keyword = ''"
      />
    </view>

    <view class="select-body">
      <scroll-view scroll-y class="category-sidebar">
        <view
          class="category-item"
          :class="{ active: !selectedPrimaryId }"
          hover-class="category-item--hover"
          @click="selectPrimary('')"
        >
          <text>全部分类</text>
        </view>
        <view
          v-for="primary in primaryGroups"
          :key="primary.groupId"
          class="category-item"
          :class="{ active: selectedPrimaryId === primary.groupId }"
          hover-class="category-item--hover"
          @click="selectPrimary(primary.groupId)"
        >
          <text class="category-name">{{ primary.name }}</text>
        </view>
      </scroll-view>

      <view class="product-column">
        <view v-if="secondaryGroups.length" class="secondary-list">
          <scroll-view scroll-x :show-scrollbar="false" class="secondary-scroll">
            <view class="secondary-inner">
              <view
                class="secondary-chip"
                :class="{ active: !selectedSecondaryId }"
                hover-class="secondary-chip--hover"
                @click="selectSecondary('')"
              >
                全部
              </view>
              <view
                v-for="secondary in secondaryGroups"
                :key="secondary.groupId"
                class="secondary-chip"
                :class="{ active: selectedSecondaryId === secondary.groupId }"
                hover-class="secondary-chip--hover"
                @click="selectSecondary(secondary.groupId)"
              >
                {{ secondary.name }}
              </view>
            </view>
          </scroll-view>
        </view>

        <scroll-view scroll-y class="product-list">
          <view v-if="loading" class="state-message">正在加载商品...</view>
          <template v-else>
            <view
              v-for="item in filteredItems"
              :key="item._id"
              class="product-row"
              :class="{ 'is-selected': selectedIds.includes(item._id) }"
              hover-class="product-row--hover"
              @click="toggleSelected(item._id)"
            >
              <view class="product-main">
                <text class="product-name">{{ item.name }}</text>
                <text class="product-meta">
                  {{ item.code ? `编号：${item.code}` : '编号未设置' }}
                  <text v-if="item.skus?.length"> · {{ item.skus.length }} 个规格</text>
                </text>
              </view>
              <view class="product-stock">
                <text class="stock-quantity">{{ item.quantity }}</text>
                <text class="stock-unit">{{ item.unit || '件' }}</text>
              </view>
              <view class="select-check" :class="{ 'is-checked': selectedIds.includes(item._id) }">
                {{ selectedIds.includes(item._id) ? '✓' : '' }}
              </view>
            </view>

            <view v-if="filteredItems.length === 0" class="empty-state">
              <text class="empty-mark">∅</text>
              <text class="empty-title">{{ items.length ? '暂无匹配商品' : '当前仓库暂无商品' }}</text>
              <text class="empty-sub">换个关键词或切换分类试试</text>
            </view>
          </template>
        </scroll-view>
      </view>
    </view>

    <view class="bottom-bar">
      <view class="summary">
        <text class="summary-title">已选 {{ selectedIds.length }} 种商品</text>
        <text class="summary-sub">{{ warehouse }}</text>
      </view>
      <view class="complete-button" hover-class="complete-button--hover" @click="completeSelection">
        完成选择
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { listInventory } from '@/services/inventory'
import { listStockProductGroups, type StockProductGroup } from '@/services/stock'
import type { InventoryItem } from '@/types/inventory'

const CHECK_PRODUCTS_EVENT = 'stock:check-products-selected'
const authStore = useAuthStore()
const loading = ref(true)
const warehouse = ref('')
const items = ref<InventoryItem[]>([])
const groups = ref<StockProductGroup[]>([])
const selectedIds = ref<string[]>([])
const selectedPrimaryId = ref('')
const selectedSecondaryId = ref('')
const keyword = ref('')

const primaryGroups = computed(() => groups.value.filter((group) => !group.parentId))
const secondaryGroups = computed(() =>
  selectedPrimaryId.value
    ? groups.value.filter((group) => group.parentId === selectedPrimaryId.value)
    : [],
)
const filteredItems = computed(() => {
  const search = keyword.value.trim().toLocaleLowerCase()
  return items.value.filter((item) => {
    const matchesCategory =
      !selectedPrimaryId.value ||
      (selectedSecondaryId.value
        ? item.groupId === selectedSecondaryId.value
        : item.groupId === selectedPrimaryId.value ||
          groups.value.some(
            (group) =>
              group.groupId === item.groupId &&
              group.parentId === selectedPrimaryId.value,
          ))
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

onLoad((options) => {
  warehouse.value = decodeOption(options?.warehouse)
  selectedIds.value = parseSelectedIds(options?.selected)
  void loadProducts()
})

function decodeOption(value?: string) {
  if (!value) return ''
  try {
    return decodeURIComponent(value)
  } catch (error) {
    console.error('解析盘点选择参数失败', error)
    return value
  }
}

function parseSelectedIds(value?: string) {
  if (!value) return []
  try {
    const selected: unknown = JSON.parse(decodeURIComponent(value))
    return Array.isArray(selected)
      ? [...new Set(selected.filter((id): id is string => typeof id === 'string'))]
      : []
  } catch (error) {
    console.error('恢复盘点已选商品失败', error)
    return []
  }
}

async function loadProducts() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !warehouse.value) {
    uni.showToast({ title: '盘点仓库信息无效', icon: 'none' })
    loading.value = false
    return
  }
  try {
    const [inventory, groupResult] = await Promise.all([
      listInventory(tenantId, warehouse.value),
      listStockProductGroups(tenantId),
    ])
    items.value = inventory
    groups.value = groupResult.groups
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载商品失败',
      icon: 'none',
    })
  } finally {
    loading.value = false
  }
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  keyword.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function selectPrimary(groupId: string) {
  selectedPrimaryId.value = groupId
  selectedSecondaryId.value = ''
}

function selectSecondary(groupId: string) {
  selectedSecondaryId.value = groupId
}

function toggleSelected(productId: string) {
  selectedIds.value = selectedIds.value.includes(productId)
    ? selectedIds.value.filter((id) => id !== productId)
    : [...selectedIds.value, productId]
}

function completeSelection() {
  if (selectedIds.value.length === 0) {
    uni.showToast({ title: '请至少选择一个商品', icon: 'none' })
    return
  }
  uni.$emit(CHECK_PRODUCTS_EVENT, selectedIds.value)
  uni.navigateBack()
}
</script>

<style scoped>
.select-page {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: #f5f6f8;
  box-sizing: border-box;
}

.top-bar {
  padding: 14rpx 24rpx;
  border-bottom: 1rpx solid #eceef2;
  background: #ffffff;
  flex-shrink: 0;
}

.top-bar :deep(.van-search) {
  padding: 0;
}

.top-bar :deep(.van-search__content) {
  background: #f3f4f6;
}

.select-body {
  flex: 1;
  min-height: 0;
  display: flex;
}

.category-sidebar {
  width: 204rpx;
  flex-shrink: 0;
  border-right: 1rpx solid #e5e7eb;
  background: #eef0f4;
}

.category-item {
  min-height: 104rpx;
  padding: 20rpx 18rpx;
  color: #6b7280;
  font-size: 25rpx;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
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
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  line-height: 1.35;
}

.product-column {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #ffffff;
}

.secondary-list {
  padding: 16rpx 16rpx 14rpx;
  border-bottom: 1rpx solid #f2f3f5;
  background: #ffffff;
  flex-shrink: 0;
}

.secondary-scroll {
  white-space: nowrap;
}

.secondary-inner {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
}

.secondary-chip {
  height: 54rpx;
  padding: 0 20rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 999rpx;
  background: #f9fafb;
  color: #4b5563;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 22rpx;
  box-sizing: border-box;
}

.secondary-chip--hover {
  background: #f3f4f6;
}

.secondary-chip.active {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
  font-weight: 600;
}

.product-list {
  flex: 1;
  min-height: 0;
}

.product-row {
  min-height: 124rpx;
  padding: 18rpx 20rpx;
  border-bottom: 1rpx solid #f2f3f5;
  display: flex;
  align-items: center;
  gap: 14rpx;
  box-sizing: border-box;
}

.product-row.is-selected {
  background: #fafafa;
}

.product-row--hover {
  background: #f9fafb;
}

.product-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7rpx;
}

.product-name {
  overflow: hidden;
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.product-meta {
  overflow: hidden;
  color: #8b929c;
  font-size: 21rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.product-stock {
  display: flex;
  align-items: baseline;
  gap: 5rpx;
  flex-shrink: 0;
}

.stock-quantity {
  color: #374151;
  font-size: 24rpx;
  font-weight: 600;
}

.stock-unit {
  color: #8b929c;
  font-size: 20rpx;
}

.select-check {
  width: 36rpx;
  height: 36rpx;
  border: 2rpx solid #d1d5db;
  border-radius: 8rpx;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  font-size: 24rpx;
  font-weight: 700;
  flex-shrink: 0;
}

.select-check.is-checked {
  border-color: #1f2937;
  background: #1f2937;
}

.state-message,
.empty-state {
  min-height: 280rpx;
  padding: 36rpx 20rpx;
  color: #8b929c;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  font-size: 24rpx;
}

.empty-mark {
  font-size: 40rpx;
  line-height: 1.2;
}

.empty-title {
  margin-top: 10rpx;
  color: #374151;
  font-size: 25rpx;
}

.empty-sub {
  margin-top: 8rpx;
  font-size: 21rpx;
}

.bottom-bar {
  min-height: calc(112rpx + env(safe-area-inset-bottom));
  padding: 14rpx 24rpx calc(18rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
  box-sizing: border-box;
  flex-shrink: 0;
}

.summary {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.summary-title {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 700;
}

.summary-sub {
  overflow: hidden;
  color: #8b929c;
  font-size: 21rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.complete-button {
  min-width: 180rpx;
  height: 78rpx;
  padding: 0 24rpx;
  border-radius: 12rpx;
  background: #1f2937;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 25rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.complete-button--hover {
  opacity: 0.9;
}
</style>
