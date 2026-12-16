<template>
  <view class="select-page">
    <!-- 顶部搜索栏 -->
    <view class="top-bar">
      <van-search :value="keyword" shape="round" background="#ffffff" placeholder="搜索商品名称、编号或条码"
        @change="handleSearchChange" @clear="keyword = ''" />
    </view>

    <!-- 左右双栏选品区 -->
    <view class="select-body">
      <scroll-view scroll-y class="category-sidebar">
        <view class="category-item" :class="{ active: !selectedPrimaryId }" hover-class="category-item--hover"
          @click="selectPrimary('')">
          <text>全部分类</text>
        </view>
        <view v-for="primary in primaryGroups" :key="primary.groupId" class="category-item"
          :class="{ active: selectedPrimaryId === primary.groupId }" hover-class="category-item--hover"
          @click="selectPrimary(primary.groupId)">
          <text class="category-name">{{ primary.name }}</text>
        </view>
      </scroll-view>

      <scroll-view scroll-y class="product-list">
        <view v-if="secondaryGroups.length" class="secondary-list">
          <scroll-view scroll-x :show-scrollbar="false" class="secondary-scroll">
            <view class="secondary-inner">
              <view class="secondary-chip" :class="{ active: !selectedSecondaryId }" hover-class="secondary-chip--hover"
                @click="selectSecondary('')">
                <text>全部</text>
              </view>
              <view v-for="secondary in secondaryGroups" :key="secondary.groupId" class="secondary-chip"
                :class="{ active: selectedSecondaryId === secondary.groupId }" hover-class="secondary-chip--hover"
                @click="selectSecondary(secondary.groupId)">
                <text>{{ secondary.name }}</text>
              </view>
            </view>
          </scroll-view>
        </view>

        <view v-for="(item, index) in filteredItems" :key="item._id" class="product-row" :class="{
          'has-divider': index < filteredItems.length - 1,
          'is-selected': (cart[item._id]?.quantity || 0) > 0,
        }" hover-class="product-row--hover">
          <view class="product-main">
            <view class="product-title-row">
              <text class="product-name">{{ item.name }}</text>
              <text v-if="item.unit" class="product-unit">/{{ item.unit }}</text>
            </view>
            <text class="product-code">编号：{{ item.code || '未设置' }}</text>
          </view>

          <view class="stepper">
            <view class="step-btn" :class="{ 'is-disabled': (cart[item._id]?.quantity || 0) <= 0 }"
              hover-class="step-btn--hover" @click="decrease(item)">
              <text>−</text>
            </view>
            <text class="step-value" :class="{ 'is-active': (cart[item._id]?.quantity || 0) > 0 }">
              {{ cart[item._id]?.quantity || 0 }}
            </text>
            <view class="step-btn step-btn--add" hover-class="step-btn--add-hover" @click="increase(item)">
              <text>＋</text>
            </view>
          </view>
        </view>

        <view v-if="filteredItems.length === 0" class="empty-state">
          <text class="empty-mark">∅</text>
          <text class="empty-title">暂无匹配商品</text>
          <text class="empty-sub">换个关键词或切换分类试试</text>
        </view>
      </scroll-view>
    </view>

    <!-- 底部已选汇总与完成胶囊按钮 -->
    <view class="bottom-bar">
      <view class="summary">
        <text class="summary-title">已选 {{ selectedCount }} 种商品</text>
        <text class="summary-sub">合计数量 {{ totalQuantity }}</text>
      </view>
      <view class="complete-button" hover-class="complete-button--hover" @click="completeSelection">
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
  requiresExpiry?: boolean
  expiryDate?: string
  productionDate?: string
  shelfLifeDays?: number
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

onLoad((pageOptions) => {
  try {
    const selected = typeof pageOptions?.selected === 'string'
      ? JSON.parse(decodeURIComponent(pageOptions.selected))
      : []
    if (Array.isArray(selected)) {
      cart.value = {}
      for (const entry of selected) {
        if (
          entry &&
          typeof entry.productId === 'string' &&
          typeof entry.name === 'string' &&
          Number.isSafeInteger(entry.quantity) &&
          entry.quantity > 0
        ) {
          cart.value[entry.productId] = {
            productId: entry.productId,
            name: entry.name,
            code: typeof entry.code === 'string' ? entry.code : undefined,
            unit: typeof entry.unit === 'string' ? entry.unit : undefined,
            quantity: entry.quantity,
            requiresExpiry: entry.requiresExpiry === true,
            expiryDate: typeof entry.expiryDate === 'string' ? entry.expiryDate : undefined,
            productionDate: typeof entry.productionDate === 'string' ? entry.productionDate : undefined,
            shelfLifeDays: Number.isSafeInteger(entry.shelfLifeDays) ? entry.shelfLifeDays : undefined,
          }
        }
      }
    }
  } catch (error) {
    console.error('恢复已选商品失败', error)
  }
  void loadData()
})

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
    uni.showToast({
      title: error instanceof Error ? error.message : '加载失败',
      icon: 'none',
    })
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

function increase(item: InventoryItem) {
  const current = cart.value[item._id]?.quantity || 0
  const existing = cart.value[item._id]
  cart.value[item._id] = {
    ...existing,
    productId: item._id,
    name: item.name,
    code: item.code,
    unit: item.unit,
    quantity: current + 1,
    requiresExpiry: item.requiresExpiry === true,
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

/* 顶部搜索栏 */
.top-bar {
  padding: 14rpx 24rpx;
  background: #ffffff;
  border-bottom: 1rpx solid #eceef2;
  flex-shrink: 0;
}

.top-bar :deep(.van-search) {
  padding: 0;
}

.top-bar :deep(.van-search__content) {
  background: #f3f4f6;
}

/* 双栏容器 */
.select-body {
  flex: 1;
  min-height: 0;
  display: flex;
  padding-bottom: calc(120rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

/* 左侧一级分类栏 */
.category-sidebar {
  width: 204rpx;
  flex-shrink: 0;
  background: #eef0f4;
  border-right: 1rpx solid #e5e7eb;
}

.category-item {
  min-height: 104rpx;
  padding: 20rpx 18rpx;
  color: #6b7280;
  font-size: 25rpx;
  font-weight: 500;
  display: flex;
  align-items: center;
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
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  line-height: 1.35;
}

/* 右侧商品列表区 */
.product-list {
  flex: 1;
  min-width: 0;
  background: #ffffff;
  box-sizing: border-box;
}

.secondary-list {
  padding: 16rpx 16rpx 14rpx;
  background: #ffffff;
  border-bottom: 1rpx solid #f2f3f5;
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
  font-weight: 500;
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

/* 商品行 */
.product-row {
  min-height: 132rpx;
  padding: 20rpx 20rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  box-sizing: border-box;
}

.product-row.has-divider {
  border-bottom: 1rpx solid #f2f3f5;
}

.product-row.is-selected {
  background: #fafafa;
}

.product-row--hover {
  background: #f9fafb;
}

.product-main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.product-title-row {
  display: flex;
  align-items: baseline;
  gap: 6rpx;
  min-width: 0;
}

.product-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}

.product-unit {
  color: #8b929c;
  font-size: 21rpx;
  flex-shrink: 0;
}

.product-code {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #8b929c;
  font-size: 21rpx;
}

/* 步进器 */
.stepper {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.step-btn {
  width: 52rpx;
  height: 52rpx;
  border-radius: 50%;
  border: 1rpx solid #d1d5db;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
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
  text-align: center;
  color: #6b7280;
  font-size: 25rpx;
  font-weight: 500;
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

.step-btn--add-hover {
  opacity: 0.88;
}

/* 空状态 */
.empty-state {
  min-height: 320rpx;
  padding: 48rpx 24rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.empty-mark {
  color: #9ca3af;
  font-size: 40rpx;
  line-height: 1.2;
}

.empty-title {
  margin-top: 10rpx;
  color: #374151;
  font-size: 26rpx;
  font-weight: 500;
}

.empty-sub {
  margin-top: 6rpx;
  color: #8b929c;
  font-size: 22rpx;
}

/* 底部汇总与完成栏 */
.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  min-height: calc(116rpx + env(safe-area-inset-bottom));
  padding: 16rpx 24rpx calc(18rpx + env(safe-area-inset-bottom));
  background: #ffffff;
  border-top: 1rpx solid #eceef2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  box-sizing: border-box;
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
  font-size: 27rpx;
  font-weight: 700;
}

.summary-sub {
  color: #8b929c;
  font-size: 22rpx;
}

.complete-button {
  min-width: 210rpx;
  height: 82rpx;
  padding: 0 36rpx;
  border-radius: 999rpx;
  background: #1f2937;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 27rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.complete-button--hover {
  opacity: 0.9;
}
</style>