<template>
  <view class="page">
    <!-- 顶部搜索栏 + 搜索按钮 + 更多按钮 -->
    <view class="toolbar">
      <view class="search-box">
        <van-search :value="keyword" placeholder="搜索商品名称" shape="round" background="transparent"
          @change="handleSearchChange" @search="triggerSearch" @clear="handleClearSearch" />
      </view>
      <van-button type="primary" size="small" round @click="triggerSearch">
        搜索
      </van-button>
      <view class="more-btn" hover-class="more-btn--hover" @click="showMoreSheet = true">
        <van-icon name="ellipsis" size="20px" color="#374151" />
      </view>
    </view>

    <!-- 错误提示条 -->
    <view v-if="errorMessage" class="error-banner">
      <view class="error-left">
        <van-icon name="warning-o" size="18px" color="#d93025" />
        <text class="error-text">{{ errorMessage }}</text>
      </view>
      <view class="retry-btn" @click="loadInventory">重试</view>
    </view>

    <!-- 加载 / 空状态 / 通栏商品列表 -->
    <view v-if="loading && items.length === 0" class="state-box">
      <van-loading type="spinner" color="#1684fc" size="24px" />
      <text class="state-text">正在加载商品...</text>
    </view>

    <view v-else-if="filteredItems.length === 0" class="state-box">
      <van-icon name="goods-collect-o" size="30px" color="#9aa2b1" />
      <text class="state-title">
        {{ appliedKeyword ? '没有匹配的商品' : '还没有商品' }}
      </text>
      <text class="state-text">
        {{ appliedKeyword ? '换个关键词试试' : '点击右下角按钮添加商品' }}
      </text>
    </view>

    <view v-else class="item-list">
      <view v-for="item in filteredItems" :key="item._id" class="item-row">
        <view class="item-top">
          <view class="item-badge" :class="{ 'item-badge--low': item.quantity < 5 }">
            {{ item.name.slice(0, 1) }}
          </view>
          <view class="item-info">
            <text class="item-name">{{ item.name }}</text>
            <text class="item-meta">{{ item.barcode || '未设置条码' }} · 更新于 {{ formatDate(item.updatedAt) }}</text>
            <text v-if="item.groupName || item.specification || item.location" class="item-meta">
              {{ [item.groupName, item.specification, item.location].filter(Boolean).join(' · ') }}
            </text>
          </view>
          <van-tag :type="item.quantity < 5 ? 'warning' : 'success'" plain round>
            {{ item.quantity < 5 ? '库存偏低' : '库存充足' }} </van-tag>
        </view>

        <view class="item-bottom">
          <text class="stock-label">当前库存</text>
          <view class="quantity-control">
            <van-button size="mini" round icon="minus" :disabled="item.quantity <= 0 || updatingId === item._id"
              @click="adjustQuantity(item, -1)" />
            <text class="quantity" :class="{ 'quantity--low': item.quantity < 5 }">
              {{ item.quantity }}
            </text>
            <van-button size="mini" round type="primary" plain icon="plus" :disabled="updatingId === item._id"
              @click="adjustQuantity(item, 1)" />
          </view>
        </view>
      </view>
    </view>

    <!-- 右下角新增 FAB 悬浮按钮 -->
    <view class="fab-btn" hover-class="fab-btn--hover" @click="openCreatePage">
      <van-icon name="plus" size="24px" color="#ffffff" />
    </view>

    <!-- 更多操作菜单 -->
    <van-action-sheet :show="showMoreSheet" :actions="moreActions" cancel-text="取消" close-on-click-action
      close-on-click-overlay @select="handleMoreSelect" @close="showMoreSheet = false"
      @cancel="showMoreSheet = false" />

  </view>
</template>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import {
  adjustInventoryItem as adjustInventoryItemRequest,
  listInventory,
} from '@/services/inventory'
import type { InventoryItem } from '@/types/inventory'

interface MoreAction {
  name: string
  key: 'add' | 'refresh' | 'resetSearch'
}

const authStore = useAuthStore()
const items = ref<InventoryItem[]>([])
const keyword = ref('')
const appliedKeyword = ref('')
const loading = ref(false)
const updatingId = ref('')
const errorMessage = ref('')
const showMoreSheet = ref(false)

const moreActions: MoreAction[] = [
  { name: '新增商品', key: 'add' },
  { name: '刷新商品列表', key: 'refresh' },
  { name: '重置搜索条件', key: 'resetSearch' },
]

const filteredItems = computed(() => {
  const search = appliedKeyword.value.trim().toLocaleLowerCase()
  return search
    ? items.value.filter((item) => item.name.toLocaleLowerCase().includes(search))
    : items.value
})

onShow(() => {
  void loadInventory()
})

async function loadInventory() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!authStore.isAuthenticated || !tenantId) {
    uni.switchTab({ url: '/pages/home/index' })
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    items.value = await listInventory(tenantId)
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    loading.value = false
  }
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  const val =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  keyword.value = val
  if (!val) {
    appliedKeyword.value = ''
  }
}

function triggerSearch() {
  appliedKeyword.value = keyword.value.trim()
}

function handleClearSearch() {
  keyword.value = ''
  appliedKeyword.value = ''
}

function handleMoreSelect(event: { detail?: MoreAction }) {
  const key = event.detail?.key
  showMoreSheet.value = false
  if (key === 'add') {
    openCreatePage()
  } else if (key === 'refresh') {
    void loadInventory()
  } else if (key === 'resetSearch') {
    handleClearSearch()
  }
}

function openCreatePage() {
  uni.navigateTo({ url: '/pages/product/create/index' })
}

async function adjustQuantity(item: InventoryItem, delta: number) {
  updatingId.value = item._id
  errorMessage.value = ''
  try {
    const tenantId = authStore.currentTenant?.tenantId
    if (!tenantId) {
      throw new Error('请先登录并选择租户')
    }
    const updatedItem = await adjustInventoryItemRequest(
      tenantId,
      item._id,
      delta,
    )
    items.value = items.value.map((current) =>
      current._id === updatedItem._id ? updatedItem : current,
    )
  } catch (error) {
    errorMessage.value = getErrorMessage(error)
  } finally {
    updatingId.value = ''
  }
}

function formatDate(timestamp: number): string {
  const date = new Date(timestamp)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${month}-${day}`
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '云端请求失败，请检查云函数配置后重试'
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 20rpx 24rpx 150rpx;
  box-sizing: border-box;
  background: #f5f7fa;
}

/* 顶部搜索栏 + 搜索按钮 + 更多按钮 */
.toolbar {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding-bottom: 16rpx;
  border-bottom: 1rpx solid #e8ecf2;
}

.search-box {
  flex: 1;
  min-width: 0;
  border-radius: 999rpx;
  background: #ffffff;
  border: 1rpx solid #e5e7eb;
  overflow: hidden;
}

.search-box :deep(.van-search) {
  padding: 6rpx 10rpx;
}

.more-btn {
  width: 66rpx;
  height: 66rpx;
  border-radius: 999rpx;
  background: #ffffff;
  border: 1rpx solid #e5e7eb;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.more-btn--hover {
  background: #f3f4f6;
}

/* 通栏列表项 */
.item-list {
  display: flex;
  flex-direction: column;
}

.item-row {
  padding: 24rpx 4rpx;
  border-bottom: 1rpx solid #e8ecf2;
}

.item-top {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.item-badge {
  width: 72rpx;
  height: 72rpx;
  border-radius: 16rpx;
  background: #edf5ff;
  color: #1684fc;
  font-size: 30rpx;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.item-badge--low {
  background: #fff4e6;
  color: #e67e22;
}

.item-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.item-name {
  overflow: hidden;
  font-size: 28rpx;
  font-weight: 600;
  color: #111827;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-meta {
  margin-top: 6rpx;
  color: #8a92a0;
  font-size: 22rpx;
}

.item-bottom {
  margin-top: 16rpx;
  padding-left: 88rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.stock-label {
  color: #6b7280;
  font-size: 23rpx;
}

.quantity-control {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.quantity {
  min-width: 44rpx;
  text-align: center;
  font-size: 28rpx;
  font-weight: 700;
  color: #111827;
}

.quantity--low {
  color: #e67e22;
}

/* 右下角 FAB 悬浮按钮 */
.fab-btn {
  position: fixed;
  right: 36rpx;
  bottom: calc(48rpx + env(safe-area-inset-bottom));
  z-index: 15;
  width: 104rpx;
  height: 104rpx;
  border-radius: 999rpx;
  background: linear-gradient(135deg, #1684fc 0%, #3b9eff 100%);
  box-shadow: 0 12rpx 28rpx rgba(22, 132, 252, 0.36);
  display: flex;
  align-items: center;
  justify-content: center;
}

.fab-btn--hover {
  opacity: 0.9;
}

/* 加载 / 空状态 */
.state-box {
  display: flex;
  min-height: 360rpx;
  padding: 40rpx 24rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.state-title {
  margin-top: 14rpx;
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 600;
}

.state-text {
  margin-top: 8rpx;
  color: #6b7280;
  font-size: 23rpx;
}

/* 错误提示 */
.error-banner {
  margin-top: 16rpx;
  padding: 18rpx 20rpx;
  border-radius: 14rpx;
  background: #fef2f2;
  border: 1rpx solid #fecaca;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.error-left {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex: 1;
}

.error-text {
  color: #b91c1c;
  font-size: 23rpx;
  line-height: 1.4;
}

.retry-btn {
  padding: 8rpx 18rpx;
  border-radius: 999rpx;
  background: #dc2626;
  color: #ffffff;
  font-size: 22rpx;
  font-weight: 600;
  flex-shrink: 0;
}

</style>