<template>
  <view class="records-page">
    <view v-if="loading && !hasLoaded" class="state-card">
      <text>正在加载{{ pageTitle }}...</text>
    </view>
    <view v-else-if="errorMessage" class="state-card">
      <text class="state-message">{{ errorMessage }}</text>
      <view class="retry-button" @click="loadRecords">重试</view>
    </view>
    <view v-else-if="filteredRecords.length === 0" class="state-card">
      <text class="empty-title">暂无{{ pageTitle }}记录</text>
      <text class="empty-description">新增后，相关单据会显示在这里</text>
    </view>
    <view v-else class="record-list">
      <view
        v-for="record in filteredRecords"
        :key="record.recordId"
        class="record-card"
        hover-class="record-card--hover"
        @click="openRecord(record.recordId)"
      >
        <view class="record-header">
          <view class="record-title-row">
            <text class="record-kind" :class="record.type">
              {{ mode === 'package' ? '套餐出库' : mode === 'inbound' ? '入库' : '出库' }}
            </text>
            <text class="record-title">{{ record.title }}</text>
          </view>
          <text class="record-date">{{ record.date }}</text>
        </view>
        <view class="record-body">
          <text class="record-line">仓库：{{ record.warehouse || '未设置' }}</text>
          <template v-if="mode === 'package'">
            <text class="record-line">套餐：{{ packageNames(record) }}</text>
            <text class="record-line">
              {{ record.packages?.length || 0 }} 种套餐，共 {{ packageQuantity(record) }} 套
            </text>
          </template>
          <template v-else>
            <text class="record-line">
              {{ mode === 'inbound' ? '供应商' : '客户' }}：{{ record.supplier || '未设置' }}
            </text>
            <text class="record-line">商品：{{ record.items.length }} 种，共 {{ record.totalQuantity }} 件</text>
          </template>
        </view>
      </view>
    </view>

    <view class="records-fab" hover-class="records-fab--hover" @click="createRecord">
      <text class="records-fab-plus">＋</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { listStockRecords, type StockRecord } from '@/services/stock'

type RecordMode = 'inbound' | 'outbound' | 'package'

const authStore = useAuthStore()
const mode = ref<RecordMode>('inbound')
const records = ref<StockRecord[]>([])
const loading = ref(false)
const hasLoaded = ref(false)
const errorMessage = ref('')
const pageTitle = computed(() =>
  mode.value === 'package' ? '套餐出库' : mode.value === 'inbound' ? '入库' : '出库',
)
const filteredRecords = computed(() =>
  records.value.filter((record) => {
    if (mode.value === 'inbound') return record.type === 'inbound'
    if (record.type !== 'outbound') return false
    return mode.value === 'package'
      ? Boolean(record.packages?.length)
      : !record.packages?.length
  }),
)

onLoad((options) => {
  if (options?.type === 'outbound' || options?.type === 'package') {
    mode.value = options.type
  } else {
    mode.value = 'inbound'
  }
  uni.setNavigationBarTitle({ title: `${pageTitle.value}记录` })
})

onShow(() => {
  void loadRecords()
})

async function loadRecords() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    errorMessage.value = '当前工作空间不可用'
    hasLoaded.value = true
    return
  }
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await listStockRecords(tenantId)
    records.value = result.records
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载单据失败'
  } finally {
    loading.value = false
    hasLoaded.value = true
  }
}

function createRecord() {
  const url = mode.value === 'inbound'
    ? '/pages/stock/inbound/index'
    : mode.value === 'package'
      ? '/pages/stock/outbound/index?mode=package'
      : '/pages/stock/outbound/index'
  uni.navigateTo({ url })
}

function openRecord(recordId: string) {
  uni.navigateTo({
    url: `/pages/stock/record-detail/index?recordId=${encodeURIComponent(recordId)}`,
  })
}

function packageNames(record: StockRecord) {
  return record.packages?.map((item) => item.packageName).join('、') || '未设置'
}

function packageQuantity(record: StockRecord) {
  return record.packages?.reduce((total, item) => total + item.quantity, 0) || 0
}
</script>

<style scoped>
.records-page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(140rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.record-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.record-card,
.state-card {
  padding: 24rpx;
  border: 1rpx solid #e8ebef;
  border-radius: 16rpx;
  background: #ffffff;
}

.record-card--hover {
  background: #f9fafb;
}

.record-header,
.record-title-row {
  display: flex;
  align-items: center;
}

.record-header {
  justify-content: space-between;
  gap: 16rpx;
  padding-bottom: 18rpx;
  border-bottom: 1rpx solid #f0f1f3;
}

.record-title-row {
  min-width: 0;
  gap: 12rpx;
}

.record-kind {
  flex-shrink: 0;
  padding: 6rpx 12rpx;
  border-radius: 8rpx;
  color: #0d9488;
  background: #e7f7f4;
  font-size: 22rpx;
  font-weight: 600;
}

.record-kind.outbound {
  color: #1684fc;
  background: #edf5ff;
}

.record-title,
.record-date {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.record-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}

.record-date {
  flex-shrink: 0;
  color: #8b929c;
  font-size: 22rpx;
}

.record-body {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding-top: 16rpx;
}

.record-line {
  color: #6b7280;
  font-size: 24rpx;
}

.state-card {
  min-height: 260rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #8b929c;
  font-size: 25rpx;
}

.state-message,
.empty-title,
.empty-description {
  display: block;
  text-align: center;
}

.empty-title {
  color: #6b7280;
  font-size: 28rpx;
  font-weight: 600;
}

.empty-description {
  margin-top: 10rpx;
  color: #9ca3af;
  font-size: 24rpx;
}

.retry-button {
  margin-top: 18rpx;
  padding: 12rpx 28rpx;
  border-radius: 12rpx;
  color: #ffffff;
  background: #1f2937;
}

.records-fab {
  position: fixed;
  right: 28rpx;
  bottom: calc(28rpx + env(safe-area-inset-bottom));
  z-index: 20;
  width: 96rpx;
  height: 96rpx;
  border: 1rpx solid #1f2937;
  border-radius: 16rpx;
  color: #ffffff;
  background: #1f2937;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8rpx 20rpx rgba(31, 41, 55, 0.18);
}

.records-fab--hover {
  background: #374151;
}

.records-fab-plus {
  font-size: 52rpx;
  line-height: 1;
}
</style>
