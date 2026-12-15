<template>
  <view class="select-page">
    <view class="top-bar">
      <van-search :value="keyword" shape="round" background="#ffffff" placeholder="搜索商品名称、编号或条码"
        @change="handleSearchChange" @clear="keyword = ''" />
    </view>

    <view class="select-body">
      <scroll-view scroll-y class="category-sidebar">
        <view class="category-item" :class="{ active: !selectedPrimaryId }" @click="selectPrimary('')">
          <text>全部分类</text>
        </view>
        <view v-for="primary in primaryGroups" :key="primary.groupId" class="category-item"
          :class="{ active: selectedPrimaryId === primary.groupId }" @click="selectPrimary(primary.groupId)">
          <text>{{ primary.name }}</text>
        </view>
      </scroll-view>

      <scroll-view scroll-y class="product-list">
        <view v-if="secondaryGroups.length" class="secondary-list">
          <view class="secondary-chip" :class="{ active: !selectedSecondaryId }" @click="selectSecondary('')">
            全部
          </view>
          <view v-for="secondary in secondaryGroups" :key="secondary.groupId" class="secondary-chip"
            :class="{ active: selectedSecondaryId === secondary.groupId }"
            @click="selectSecondary(secondary.groupId)">
            {{ secondary.name }}
          </view>
        </view>

        <view v-for="item in filteredItems" :key="item._id" class="product-row">
          <view class="product-main">
            <text class="product-name">{{ item.name }}</text>
            <text class="product-code">编号：{{ item.code || '未设置' }}</text>
          </view>
          <view class="stepper">
            <view class="step-btn" @click="decrease(item)">−</view>
            <text class="step-value">{{ cart[item._id]?.quantity || 0 }}</text>
            <view class="step-btn step-btn--add" @click="increase(item)">＋</view>
          </view>
        </view>
        <view v-if="filteredItems.length === 0" class="empty-state">
          <text>暂无匹配商品</text>
        </view>
      </scroll-view>
    </view>

    <view class="bottom-bar">
      <view class="summary">
        <text class="summary-title">已选商品 {{ selectedCount }}</text>
        <text class="summary-sub">合计数量 {{ totalQuantity }}</text>
      </view>
      <view class="complete-button" @click="completeSelection">
        <text>完成</text>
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

interface CartEntry {
  productId: string
  name: string
  code?: string
  unit?: string
  quantity: number
}

const authStore = useAuthStore()
const items = ref<InventoryItem[]>([])
const groups = ref<StockProductGroup[]>([])
const selectedPrimaryId = ref('')
const selectedSecondaryId = ref('')
const keyword = ref('')
const cart = ref<Record<string, CartEntry>>({})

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
      (item.barcode?.toLocaleLowerCase().includes(search) ?? false)
    return matchesCategory && matchesSearch
  })
})
const selectedCount = computed(() => Object.keys(cart.value).length)
const totalQuantity = computed(() =>
  Object.values(cart.value).reduce((total, entry) => total + entry.quantity, 0),
)

onLoad(() => void loadData())

async function loadData() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    const [inventory, groupResult] = await Promise.all([
      listInventory(tenantId),
      listStockProductGroups(tenantId),
    ])
    items.value = inventory
    groups.value = groupResult.groups
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '加载失败', icon: 'none' })
  }
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  keyword.value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function selectPrimary(groupId: string) {
  selectedPrimaryId.value = groupId
  selectedSecondaryId.value = ''
}

function selectSecondary(groupId: string) {
  selectedSecondaryId.value = groupId
}

function increase(item: InventoryItem) {
  const current = cart.value[item._id]?.quantity || 0
  cart.value[item._id] = {
    productId: item._id,
    name: item.name,
    code: item.code,
    unit: item.unit,
    quantity: current + 1,
  }
}

function decrease(item: InventoryItem) {
  const current = cart.value[item._id]?.quantity || 0
  if (current <= 1) {
    delete cart.value[item._id]
  } else {
    cart.value[item._id] = { ...cart.value[item._id], quantity: current - 1 }
  }
}

function completeSelection() {
  uni.$emit('stock:products-selected', Object.values(cart.value))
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
  background: #fff;
  border-bottom: 1rpx solid #eceef2;
  flex-shrink: 0;
}

.top-bar :deep(.van-search) {
  padding: 0;
}

.select-body {
  flex: 1;
  min-height: 0;
  display: flex;
  padding-bottom: calc(112rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

.category-sidebar {
  width: 210rpx;
  flex-shrink: 0;
  background: #eef0f3;
  border-right: 1rpx solid #e4e7eb;
}

.category-item {
  min-height: 104rpx;
  padding: 18rpx 16rpx;
  color: #5f6975;
  font-size: 24rpx;
  display: flex;
  align-items: center;
  box-sizing: border-box;
}

.category-item.active {
  border-left: 6rpx solid #1f2937;
  background: #fff;
  color: #1f2937;
  font-weight: 700;
}

.product-list {
  flex: 1;
  min-width: 0;
  background: #fff;
  box-sizing: border-box;
}

.secondary-list {
  padding: 16rpx 16rpx 8rpx;
  white-space: nowrap;
  border-bottom: 1rpx solid #f0f1f3;
}

.secondary-chip {
  height: 52rpx;
  margin-right: 10rpx;
  padding: 0 18rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 10rpx;
  color: #6b7280;
  display: inline-flex;
  align-items: center;
  font-size: 22rpx;
}

.secondary-chip.active {
  border-color: #1f2937;
  background: #1f2937;
  color: #fff;
}

.product-row {
  min-height: 128rpx;
  margin: 0 16rpx;
  border-bottom: 1rpx solid #f0f1f3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.product-main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.product-name,
.product-code {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.product-name {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}

.product-code {
  color: #8b929c;
  font-size: 21rpx;
}

.stepper {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.step-btn {
  width: 48rpx;
  height: 48rpx;
  border: 1rpx solid #dfe3e8;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #374151;
  font-size: 28rpx;
  box-sizing: border-box;
}

.step-value {
  min-width: 52rpx;
  height: 48rpx;
  border-top: 1rpx solid #dfe3e8;
  border-bottom: 1rpx solid #dfe3e8;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #1f2937;
  font-size: 23rpx;
  box-sizing: border-box;
}

.step-btn--add {
  border-radius: 0 8rpx 8rpx 0;
  background: #1f2937;
  color: #fff;
  border-color: #1f2937;
}

.empty-state {
  min-height: 280rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #9ca3af;
  font-size: 24rpx;
}

.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  height: calc(112rpx + env(safe-area-inset-bottom));
  padding: 16rpx 24rpx env(safe-area-inset-bottom);
  background: #fff;
  border-top: 1rpx solid #e9eaec;
  display: flex;
  align-items: center;
  gap: 20rpx;
  box-sizing: border-box;
}

.summary {
  flex: 1;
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
  color: #8b929c;
  font-size: 22rpx;
}

.complete-button {
  width: 220rpx;
  height: 78rpx;
  border-radius: 12rpx;
  background: #1f2937;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 26rpx;
  font-weight: 700;
}
</style>
