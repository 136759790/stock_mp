<template>
  <view class="page">
    <view class="filter-tabs">
      <view
        v-for="tab in tabs"
        :key="tab.key"
        class="filter-tab"
        :class="{ active: activeTab === tab.key }"
        @click="activeTab = tab.key"
      >
        {{ tab.label }}
      </view>
    </view>

    <view v-if="loading" class="state-card">
      <text>加载中...</text>
    </view>
    <view v-else-if="filteredRecords.length === 0" class="state-card">
      <text class="empty-title">暂无库存单据</text>
      <text class="empty-description">新建入库、出库或调拨后，单据会显示在这里</text>
    </view>
    <view v-else class="record-list">
      <view v-for="record in filteredRecords" :key="record.recordId" class="record-card"
        hover-class="record-card--hover" @click="openRecord(record.recordId)">
        <view class="record-header">
          <view class="record-title-row">
            <text class="record-kind" :class="record.type">
              {{ record.type === 'inbound' ? '入库' : record.type === 'outbound' ? '出库' : '调拨' }}
            </text>
            <text class="record-title">{{ record.title }}</text>
          </view>
          <text class="record-date">{{ record.date }}</text>
        </view>
        <view class="record-body">
          <text v-if="record.type === 'transfer'" class="record-line">
            仓库：{{ record.sourceWarehouse || record.warehouse || '未设置' }} → {{ record.destinationWarehouse || '未设置' }}
          </text>
          <text v-else class="record-line">仓库：{{ record.warehouse || '未设置' }}</text>
          <text v-if="record.type !== 'transfer' && record.supplier" class="record-line">
            {{ record.type === 'outbound' ? '客户' : '供应商' }}：{{ record.supplier }}
          </text>
          <text class="record-line">商品：{{ record.items.length }} 种，共 {{ record.totalQuantity }} 件</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { listStockRecords, type StockRecord } from '@/services/stock'

type RecordTab = 'all' | 'inbound' | 'outbound' | 'transfer'

const authStore = useAuthStore()
const loading = ref(false)
const activeTab = ref<RecordTab>('all')
const records = ref<StockRecord[]>([])
const tabs: { key: RecordTab; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'inbound', label: '入库' },
  { key: 'outbound', label: '出库' },
  { key: 'transfer', label: '调拨' },
]

const filteredRecords = computed(() =>
  activeTab.value === 'all'
    ? records.value
    : records.value.filter((record) => record.type === activeTab.value),
)

onShow(() => {
  void loadRecords()
})

async function loadRecords() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  loading.value = true
  try {
    const result = await listStockRecords(tenantId)
    records.value = result.records
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '加载单据失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}

function openRecord(recordId: string) {
  uni.navigateTo({
    url: `/pages/stock/record-detail/index?recordId=${encodeURIComponent(recordId)}`,
  })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx;
  background: #f5f6f8;
  box-sizing: border-box;
}
.filter-tabs {
  display: flex;
  margin-bottom: 20rpx;
  padding: 6rpx;
  border-radius: 14rpx;
  background: #e9ecf0;
}
.filter-tab {
  flex: 1;
  height: 68rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 10rpx;
  color: #6b7280;
  font-size: 26rpx;
  font-weight: 600;
}
.filter-tab.active {
  background: #fff;
  color: #1f2937;
  box-shadow: 0 2rpx 8rpx rgba(31,41,55,.08);
}
.state-card {
  min-height: 260rpx;
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #8b929c;
  font-size: 26rpx;
}
.empty-title,
.empty-description {
  display: block;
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
.record-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}
.record-card {
  padding: 24rpx;
  border: 1rpx solid #ebedf0;
  border-radius: 20rpx;
  background: #fff;
}
.record-card--hover {
  background: #f9fafb;
}
.record-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding-bottom: 18rpx;
  border-bottom: 1rpx solid #f0f1f3;
}
.record-title-row {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 12rpx;
}
.record-kind {
  flex-shrink: 0;
  padding: 6rpx 12rpx;
  border-radius: 8rpx;
  font-size: 26rpx;
  font-weight: 600;
}
.record-kind.inbound {
  background: #e7f7f4;
  color: #0d9488;
}
.record-kind.outbound {
  background: #edf5ff;
  color: #1684fc;
}
.record-kind.transfer {
  background: #dbeafe;
  color: #1d4ed8;
}
.record-title,
.record-date {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.record-title {
  color: #1f2937;
  font-size: 28rpx;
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
</style>
