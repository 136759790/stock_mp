<template>
  <view class="page">
    <!-- 顶部搜索栏 + 扫码按钮 + 更多按钮 -->
    <view class="toolbar">
      <view class="search-box">
        <van-search :value="keyword" placeholder="搜索商品名称" shape="square" background="transparent"
          @change="handleSearchChange" @search="triggerSearch" @clear="handleClearSearch" />
      </view>
      <view class="scan-btn" hover-class="scan-btn--hover" @click="scanBarcode">
        <van-icon name="scan" size="20px" color="#374151" />
      </view>
      <view class="more-btn" hover-class="more-btn--hover" @click="showMoreSheet = true">
        <van-icon name="ellipsis" size="20px" color="#374151" />
      </view>
    </view>

    <!-- 固定“全部”，分组横向滚动 -->
    <view class="group-filter">
      <view
        class="group-chip group-chip--all"
        :class="{ 'group-chip--active': !selectedGroupId }"
        @click="selectGroup('')"
      >
        全部
      </view>
      <scroll-view class="group-scroll" scroll-x :show-scrollbar="false">
        <view class="group-scroll-inner">
          <view
            v-for="group in groups"
            :key="group.groupId"
            class="group-chip"
            :class="{ 'group-chip--active': selectedGroupId === group.groupId }"
            @click="selectGroup(group.groupId)"
          >
            {{ group.name }}
          </view>
        </view>
      </scroll-view>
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
        {{ appliedKeyword ? '没有匹配的商品' : selectedGroupId ? '该分组下暂无商品' : '还没有商品' }}
      </text>
      <text class="state-text">
        {{ appliedKeyword ? '换个关键词试试' : selectedGroupId ? '选择其他分组查看' : '点击右下角按钮添加商品' }}
      </text>
    </view>

    <view v-else class="item-list">
      <view v-for="item in filteredItems" :key="item._id" class="item-row">
        <text class="item-name">{{ item.name }}</text>
        <view class="item-stock">
          <text class="stock-label">库存</text>
          <text class="quantity" :class="{ 'quantity--low': item.quantity < 5 }">
            {{ item.quantity }}
          </text>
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
import { listInventory } from '@/services/inventory'
import { listStockProductGroups, type StockProductGroup } from '@/services/stock'
import type { InventoryItem } from '@/types/inventory'

interface MoreAction {
  name: string
  key: 'add' | 'refresh' | 'resetSearch'
}

const authStore = useAuthStore()
const items = ref<InventoryItem[]>([])
const groups = ref<StockProductGroup[]>([])
const selectedGroupId = ref('')
const keyword = ref('')
const appliedKeyword = ref('')
const loading = ref(false)
const errorMessage = ref('')
const showMoreSheet = ref(false)
let loadedTenantId = ''
let inventoryRequestId = 0

const moreActions: MoreAction[] = [
  { name: '新增商品', key: 'add' },
  { name: '刷新商品列表', key: 'refresh' },
  { name: '重置搜索条件', key: 'resetSearch' },
]

const filteredItems = computed(() => {
  const search = appliedKeyword.value.trim().toLocaleLowerCase()
  return items.value.filter((item) => {
    const matchesGroup = !selectedGroupId.value || item.groupId === selectedGroupId.value
    const matchesSearch =
      !search ||
      item.name.toLocaleLowerCase().includes(search) ||
      (item.barcode?.toLocaleLowerCase().includes(search) ?? false)
    return matchesGroup && matchesSearch
  })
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

  if (loadedTenantId && loadedTenantId !== tenantId) {
    selectedGroupId.value = ''
    items.value = []
    groups.value = []
  }
  loadedTenantId = tenantId
  const requestId = ++inventoryRequestId
  loading.value = true
  errorMessage.value = ''
  const [inventoryResult, groupsResult] = await Promise.allSettled([
    listInventory(tenantId),
    listStockProductGroups(tenantId),
  ])
  if (requestId !== inventoryRequestId) {
    return
  }
  const errors: string[] = []

  if (inventoryResult.status === 'fulfilled') {
    items.value = inventoryResult.value
  } else {
    errors.push(getErrorMessage(inventoryResult.reason))
  }

  if (groupsResult.status === 'fulfilled') {
    groups.value = groupsResult.value.groups
  } else {
    errors.push(getErrorMessage(groupsResult.reason))
  }
  errorMessage.value = errors.join('；')
  loading.value = false
}

function selectGroup(groupId: string) {
  selectedGroupId.value = groupId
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

function scanBarcode() {
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['barCode', 'qrCode'],
    success(result) {
      keyword.value = result.result.trim()
      appliedKeyword.value = keyword.value
    },
    fail(result) {
      if (!result.errMsg?.includes('cancel')) {
        uni.showToast({ title: '扫码失败，请重试', icon: 'none' })
      }
    },
  })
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

/* 商品分组筛选 */
.group-filter {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin: 16rpx 0;
}

.group-scroll {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
}

.group-scroll-inner {
  display: inline-flex;
  align-items: center;
}

.group-chip {
  display: inline-flex;
  min-height: 60rpx;
  align-items: center;
  justify-content: center;
  margin-right: 12rpx;
  padding: 0 24rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 12rpx;
  background: #ffffff;
  color: #4b5563;
  font-size: 23rpx;
  white-space: nowrap;
}

.group-chip--all {
  flex-shrink: 0;
  margin-right: 0;
}

.group-chip--active {
  border-color: #1684fc;
  background: #edf5ff;
  color: #1684fc;
  font-weight: 600;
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
  border-radius: 12rpx;
  background: #ffffff;
  border: 1rpx solid #e5e7eb;
  overflow: hidden;
}

.toolbar :deep(.van-button) {
  border-radius: 12rpx;
}

.search-box :deep(.van-search) {
  padding: 6rpx 10rpx;
}

.scan-btn,
.more-btn {
  width: 66rpx;
  height: 66rpx;
  border-radius: 12rpx;
  background: #ffffff;
  border: 1rpx solid #e5e7eb;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.scan-btn--hover,
.more-btn--hover {
  background: #f3f4f6;
}

/* 通栏列表项 */
.item-list {
  display: flex;
  flex-direction: column;
}

.item-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  padding: 26rpx 4rpx;
  border-bottom: 1rpx solid #e8ecf2;
}

.item-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 28rpx;
  font-weight: 600;
  color: #111827;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-stock {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
}

.stock-label {
  color: #6b7280;
  font-size: 23rpx;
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
  border-radius: 20rpx;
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
  border-radius: 12rpx;
  background: #dc2626;
  color: #ffffff;
  font-size: 22rpx;
  font-weight: 600;
  flex-shrink: 0;
}

</style>