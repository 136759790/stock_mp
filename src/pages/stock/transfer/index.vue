<template>
  <view class="transfer-page">
    <view class="page-heading">
      <view>
        <text class="page-title">仓库调拨</text>
        <text class="page-subtitle">查询仓库间的库存调拨记录</text>
      </view>
    </view>

    <picker
      v-if="warehouseOptions.length"
      mode="selector"
      :range="warehouseNames"
      :value="warehousePickerIndex"
      @change="handleWarehouseChange"
    >
      <view class="warehouse-filter">
        <text class="filter-label">涉及仓库</text>
        <text class="filter-value">{{ selectedWarehouse || '全部仓库' }}</text>
        <text class="filter-chevron">⌄</text>
      </view>
    </picker>

    <view v-if="errorMessage" class="state-card">
      <text>{{ errorMessage }}</text>
      <view class="retry-button" @click="loadTransfers(true)">重试</view>
    </view>
    <view v-else-if="hasLoaded && !records.length" class="state-card">
      <text class="empty-title">暂无调拨记录</text>
      <text class="empty-description">完成仓库调拨后，记录会显示在这里</text>
    </view>
    <view v-else class="record-list">
      <view
        v-for="record in records"
        :key="record.recordId"
        class="record-card"
        hover-class="record-card--hover"
        @click="openRecord(record.recordId)"
      >
        <view class="record-heading">
          <view class="record-title-wrap">
            <text class="record-kind">调拨</text>
            <text class="record-title">{{ record.title || '仓库调拨' }}</text>
          </view>
          <text class="record-date">{{ record.date }}</text>
        </view>
        <view class="warehouse-route">
          <text>{{ record.sourceWarehouse || record.warehouse || '未知仓库' }}</text>
          <text class="route-arrow">→</text>
          <text>{{ record.destinationWarehouse || '未知仓库' }}</text>
        </view>
        <view class="record-summary">
          <text>{{ record.items.length }} 种商品 · 共 {{ record.totalQuantity }} 件</text>
          <text v-if="record.recorder">{{ record.recorder }}</text>
        </view>
        <text v-if="record.notes" class="record-notes">{{ record.notes }}</text>
      </view>
    </view>

    <view v-if="loadingMore" class="list-footer">正在加载更多...</view>
    <view v-else-if="hasLoaded && hasMore" class="list-footer">滚动到底部加载更多</view>
    <view v-else-if="hasLoaded && records.length" class="list-footer">没有更多记录了</view>

    <view class="fab-btn" hover-class="fab-btn--hover" @click="createTransfer">
      <text class="fab-plus">＋</text>
    </view>

    <view v-if="loading && !hasLoaded" class="loading-mask">
      <view class="loading-card">
        <van-loading size="24px" />
        <text>正在加载调拨记录...</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onReachBottom, onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  listStockOptions,
  listStockTransferRecords,
  type StockOption,
  type TransferRecord,
} from '@/services/stock'

const authStore = useAuthStore()
const records = ref<TransferRecord[]>([])
const warehouseOptions = ref<StockOption[]>([])
const selectedWarehouse = ref('')
const warehouseNames = computed(() => [
  '全部仓库',
  ...warehouseOptions.value.map((warehouse) => warehouse.name),
])
const warehousePickerIndex = computed(() => {
  const index = warehouseOptions.value.findIndex(
    (warehouse) => warehouse.name === selectedWarehouse.value,
  )
  return index < 0 ? 0 : index + 1
})
const currentPage = ref(0)
const total = ref(0)
const loading = ref(false)
const loadingMore = ref(false)
const hasLoaded = ref(false)
const hasMore = ref(false)
const errorMessage = ref('')
let warehouseOptionsLoaded = false
let firstShow = true

onLoad(() => {
  uni.setNavigationBarTitle({ title: '仓库调拨' })
})

onShow(() => {
  if (firstShow) {
    firstShow = false
    void initializePage()
    return
  }
  void loadTransfers(true)
})

onReachBottom(() => {
  if (hasMore.value && !loading.value && !loadingMore.value) {
    void loadTransfers(false)
  }
})

async function initializePage() {
  await loadWarehouseOptions()
  await loadTransfers(true)
}

async function loadWarehouseOptions() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || warehouseOptionsLoaded) return
  try {
    const result = await listStockOptions(tenantId, 'warehouse')
    warehouseOptions.value = result.options
    warehouseOptionsLoaded = true
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载仓库列表失败',
      icon: 'none',
    })
  }
}

async function loadTransfers(reset: boolean) {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    errorMessage.value = '当前工作空间不可用'
    hasLoaded.value = true
    return
  }
  if (reset) {
    loading.value = true
    errorMessage.value = ''
    currentPage.value = 0
    total.value = 0
    records.value = []
  } else {
    loadingMore.value = true
  }
  try {
    const result = await listStockTransferRecords(
      tenantId,
      currentPage.value + 1,
      selectedWarehouse.value || undefined,
    )
    records.value = reset ? result.records : [...records.value, ...result.records]
    currentPage.value = result.page
    total.value = result.total
    hasMore.value = records.value.length < total.value
  } catch (error) {
    const message = error instanceof Error ? error.message : '加载调拨记录失败'
    if (reset) errorMessage.value = message
    else uni.showToast({ title: message, icon: 'none' })
  } finally {
    loading.value = false
    loadingMore.value = false
    hasLoaded.value = true
  }
}

function handleWarehouseChange(event: { detail: { value: string | number } }) {
  const index = Number(event.detail.value)
  const warehouse = index > 0 ? warehouseOptions.value[index - 1]?.name || '' : ''
  if (warehouse === selectedWarehouse.value) return
  selectedWarehouse.value = warehouse
  void loadTransfers(true)
}

function createTransfer() {
  uni.navigateTo({ url: '/pages/stock/transfer/create/index' })
}

function openRecord(recordId: string) {
  uni.navigateTo({
    url: `/pages/stock/record-detail/index?recordId=${encodeURIComponent(recordId)}`,
  })
}
</script>

<style scoped>
.transfer-page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(140rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.page-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  margin-bottom: 20rpx;
}

.page-title,
.page-subtitle {
  display: block;
}

.page-title {
  color: #1f2937;
  font-size: 32rpx;
  font-weight: 700;
}

.page-subtitle {
  margin-top: 6rpx;
  color: #8b929c;
  font-size: 21rpx;
}

.fab-btn {
  position: fixed;
  right: 28rpx;
  bottom: calc(28rpx + env(safe-area-inset-bottom));
  z-index: 20;
  width: 96rpx;
  height: 96rpx;
  border: 1rpx solid #1f2937;
  border-radius: 16rpx;
  background: #1f2937;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8rpx 20rpx rgba(31, 41, 55, 0.18);
}

.fab-btn--hover {
  background: #374151;
}

.fab-plus {
  font-size: 52rpx;
  line-height: 1;
}

.warehouse-filter {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-height: 76rpx;
  margin-bottom: 18rpx;
  padding: 0 20rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 14rpx;
  background: #ffffff;
}

.filter-label,
.filter-chevron {
  color: #8b929c;
  font-size: 22rpx;
}

.filter-value {
  flex: 1;
  color: #1f2937;
  font-size: 24rpx;
}

.record-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.record-card,
.state-card {
  padding: 22rpx;
  border: 1rpx solid #e8ebef;
  border-radius: 16rpx;
  background: #ffffff;
}

.record-card--hover {
  background: #f9fafb;
}

.record-heading,
.record-title-wrap,
.record-summary,
.warehouse-route {
  display: flex;
  align-items: center;
}

.record-heading,
.record-summary {
  justify-content: space-between;
  gap: 12rpx;
}

.record-title-wrap {
  min-width: 0;
  gap: 10rpx;
}

.record-kind {
  flex-shrink: 0;
  padding: 5rpx 11rpx;
  border-radius: 8rpx;
  color: #4f46e5;
  background: #eef2ff;
  font-size: 20rpx;
}

.record-title {
  overflow: hidden;
  color: #1f2937;
  font-size: 25rpx;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.record-date,
.record-summary,
.record-notes {
  color: #8b929c;
  font-size: 21rpx;
}

.warehouse-route {
  gap: 14rpx;
  margin-top: 20rpx;
  color: #374151;
  font-size: 24rpx;
  font-weight: 600;
}

.route-arrow {
  color: #6366f1;
  font-size: 27rpx;
}

.record-summary {
  margin-top: 16rpx;
}

.record-notes {
  display: block;
  margin-top: 12rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.state-card {
  min-height: 220rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #8b929c;
  font-size: 24rpx;
}

.empty-title {
  color: #6b7280;
  font-size: 27rpx;
  font-weight: 600;
}

.empty-description {
  margin-top: 10rpx;
  color: #9ca3af;
  font-size: 22rpx;
}

.retry-button {
  margin-top: 18rpx;
  padding: 12rpx 28rpx;
  border-radius: 12rpx;
  color: #ffffff;
  background: #4f46e5;
}

.list-footer {
  padding: 22rpx 0;
  color: #9ca3af;
  font-size: 21rpx;
  text-align: center;
}

.loading-mask {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.18);
}

.loading-card {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 26rpx 32rpx;
  border-radius: 16rpx;
  color: #374151;
  background: #ffffff;
  font-size: 23rpx;
}
</style>
