<template>
  <view class="records-page">
    <view v-if="loading && !hasLoaded" class="state-card">
      <text>正在加载{{ pageTitle }}...</text>
    </view>
    <view v-else-if="errorMessage" class="state-card">
      <text class="state-message">{{ errorMessage }}</text>
      <view class="retry-button" @click="loadRecords">重试</view>
    </view>
    <view v-else-if="filteredRecords.length === 0 && filteredPendingTasks.length === 0" class="state-card">
      <text class="empty-title">暂无{{ pageTitle }}记录</text>
      <text class="empty-description">新增后，相关单据会显示在这里</text>
    </view>
    <view v-else class="record-content">
      <view v-if="filteredPendingTasks.length" class="record-section">
        <text class="record-section-title">待审批</text>
        <view class="record-list">
          <view
            v-for="task in filteredPendingTasks"
            :key="task.taskId"
            class="record-card pending-record-card"
            :class="{ 'pending-record-card--expanded': expandedTaskId === task.taskId }"
            @click="togglePendingDetails(task)"
          >
            <view class="record-header">
              <view class="record-title-row">
                <text class="record-kind pending">待审批</text>
                <text class="record-title">{{ task.title }}</text>
              </view>
              <text class="record-date">{{ pendingDate(task) }}</text>
            </view>
            <view class="record-body">
              <text class="pending-status">{{ pendingStatusLabel(task.status) }}</text>
              <text v-if="task.lastError" class="pending-error">
                审批暂未完成：{{ task.lastError }}
              </text>
              <text class="record-line">仓库：{{ pendingValue(task, 'warehouse') || '未设置' }}</text>
              <template v-if="mode === 'package'">
                <text class="record-line">套餐：{{ pendingPackageNames(task) }}</text>
                <text class="record-line">
                  {{ pendingPackages(task).length }} 种套餐，共 {{ pendingPackageQuantity(task) }} 套
                </text>
              </template>
              <template v-else>
                <text class="record-line">
                  {{ mode === 'inbound' ? '供应商' : '客户' }}：{{ pendingValue(task, 'supplier') || '未设置' }}
                </text>
                <text class="record-line">
                  商品：{{ pendingItems(task).length }} 种，共 {{ pendingItemQuantity(task) }} 件
                </text>
              </template>
            </view>
            <view class="pending-detail-hint">
              {{ expandedTaskId === task.taskId ? '收起表单详情' : '点击查看表单详情' }}
            </view>
            <view
              v-if="expandedTaskId === task.taskId"
              class="pending-details"
              @click.stop
            >
              <view class="pending-detail-fields">
                <view v-if="pendingValue(task, 'date')" class="pending-detail-row">
                  <text class="pending-detail-label">单据日期</text>
                  <text class="pending-detail-value">{{ pendingValue(task, 'date') }}</text>
                </view>
                <view v-if="pendingValue(task, 'title')" class="pending-detail-row">
                  <text class="pending-detail-label">单据类型</text>
                  <text class="pending-detail-value">{{ pendingValue(task, 'title') }}</text>
                </view>
                <view
                  v-if="mode !== 'package'"
                  class="pending-detail-row"
                >
                  <text class="pending-detail-label">{{ mode === 'inbound' ? '供应商' : '客户' }}</text>
                  <text class="pending-detail-value">{{ pendingValue(task, 'supplier') || '未设置' }}</text>
                </view>
                <view class="pending-detail-row">
                  <text class="pending-detail-label">仓库</text>
                  <text class="pending-detail-value">{{ pendingValue(task, 'warehouse') || '未设置' }}</text>
                </view>
                <view v-if="pendingValue(task, 'recorder')" class="pending-detail-row">
                  <text class="pending-detail-label">记录人</text>
                  <text class="pending-detail-value">{{ pendingValue(task, 'recorder') }}</text>
                </view>
                <view v-if="pendingValue(task, 'trackingNumber')" class="pending-detail-row">
                  <text class="pending-detail-label">物流单号</text>
                  <text class="pending-detail-value">{{ pendingValue(task, 'trackingNumber') }}</text>
                </view>
                <view v-if="pendingEvidenceCount(task) > 0" class="pending-detail-row">
                  <text class="pending-detail-label">图片凭证</text>
                  <text class="pending-detail-value">{{ pendingEvidenceCount(task) }} 张</text>
                </view>
              </view>

              <view v-if="mode === 'package' && pendingPackages(task).length" class="pending-detail-section">
                <text class="pending-detail-title">套餐明细</text>
                <view
                  v-for="(packageItem, index) in pendingPackages(task)"
                  :key="`${task.taskId}-package-${index}`"
                  class="pending-detail-item"
                >
                  <text class="pending-detail-item-title">
                    {{ pendingItemValue(packageItem, 'packageName') || '套餐' }}
                    × {{ pendingItemValue(packageItem, 'quantity') || '0' }}
                  </text>
                  <text v-if="pendingItemValue(packageItem, 'packageCode')" class="pending-detail-item-meta">
                    套餐码：{{ pendingItemValue(packageItem, 'packageCode') }}
                  </text>
                </view>
              </view>

              <view v-if="mode !== 'package' && pendingItems(task).length" class="pending-detail-section">
                <text class="pending-detail-title">商品明细（{{ pendingItems(task).length }}）</text>
                <view
                  v-for="(item, index) in pendingItems(task)"
                  :key="`${task.taskId}-item-${index}`"
                  class="pending-detail-item"
                >
                  <text class="pending-detail-item-title">
                    {{ pendingItemValue(item, 'name') || '商品' }}
                    × {{ pendingItemValue(item, 'quantity') || '0' }}
                    {{ pendingItemValue(item, 'unit') }}
                  </text>
                  <text v-if="pendingItemValue(item, 'skuName')" class="pending-detail-item-meta">
                    规格：{{ pendingItemValue(item, 'skuName') }}
                  </text>
                  <text v-if="pendingItemValue(item, 'code')" class="pending-detail-item-meta">
                    编号：{{ pendingItemValue(item, 'code') }}
                  </text>
                  <text v-if="pendingItemValue(item, 'outboundStrategy')" class="pending-detail-item-meta">
                    出库策略：{{ pendingStrategyLabel(pendingItemValue(item, 'outboundStrategy')) }}
                  </text>
                  <text v-if="pendingItemValue(item, 'batchNo')" class="pending-detail-item-meta">
                    批次：{{ pendingItemValue(item, 'batchNo') }}
                  </text>
                  <text v-if="pendingItemValue(item, 'productionDate')" class="pending-detail-item-meta">
                    生产日期：{{ pendingItemValue(item, 'productionDate') }}
                  </text>
                  <text v-if="pendingItemValue(item, 'expiryDate')" class="pending-detail-item-meta">
                    到期日期：{{ pendingItemValue(item, 'expiryDate') }}
                  </text>
                  <view
                    v-for="(allocation, allocationIndex) in pendingAllocations(item)"
                    :key="`${task.taskId}-batch-${index}-${allocationIndex}`"
                    class="pending-detail-item-meta"
                  >
                    批次 {{ pendingItemValue(allocation, 'batchNo') || '未编号' }}：
                    {{ pendingItemValue(allocation, 'quantity') || '0' }} 件
                  </view>
                </view>
              </view>

              <view v-if="pendingValue(task, 'notes')" class="pending-detail-section">
                <text class="pending-detail-title">备注</text>
                <text class="pending-detail-value">{{ pendingValue(task, 'notes') }}</text>
              </view>
            </view>
          </view>
        </view>
      </view>

      <view v-if="filteredRecords.length" class="record-section">
        <text v-if="filteredPendingTasks.length" class="record-section-title">已入账</text>
        <view class="record-list">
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
import {
  listStockApprovalTasks,
  listStockRecords,
  type StockApprovalSubmittedTask,
  type StockRecord,
} from '@/services/stock'

type RecordMode = 'inbound' | 'outbound' | 'package'

const authStore = useAuthStore()
const mode = ref<RecordMode>('inbound')
const records = ref<StockRecord[]>([])
const submittedTasks = ref<StockApprovalSubmittedTask[]>([])
const expandedTaskId = ref('')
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
const filteredPendingTasks = computed(() =>
  submittedTasks.value.filter((task) => {
    if (
      !task.payload ||
      (task.status !== 'pending' && task.status !== 'processing')
    ) {
      return false
    }
    if (mode.value === 'inbound') return task.type === 'inbound'
    if (task.type !== 'outbound') return false
    return mode.value === 'package'
      ? pendingPackages(task).length > 0
      : pendingPackages(task).length === 0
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
    const [result, approvals] = await Promise.all([
      listStockRecords(tenantId),
      listStockApprovalTasks(tenantId, true),
    ])
    records.value = result.records
    submittedTasks.value = approvals.submittedTasks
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

function pendingValue(task: StockApprovalSubmittedTask, key: string) {
  const value = task.payload?.[key]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

function pendingDate(task: StockApprovalSubmittedTask) {
  return pendingValue(task, 'date') || formatTimestamp(task.createdAt)
}

function pendingItems(task: StockApprovalSubmittedTask) {
  const items = task.payload?.items
  if (!Array.isArray(items)) return []
  return items.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === 'object' && !Array.isArray(item),
  )
}

function pendingPackages(task: StockApprovalSubmittedTask) {
  const packages = task.payload?.packages
  if (!Array.isArray(packages)) return []
  return packages.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === 'object' && !Array.isArray(item),
  )
}

function pendingItemQuantity(task: StockApprovalSubmittedTask) {
  return pendingItems(task).reduce((total, item) => {
    const quantity = Number(item.quantity)
    return Number.isFinite(quantity) ? total + quantity : total
  }, 0)
}

function pendingPackageNames(task: StockApprovalSubmittedTask) {
  return pendingPackages(task)
    .map((item) => item.packageName)
    .filter((name): name is string => typeof name === 'string' && name.length > 0)
    .join('、') || '未设置'
}

function pendingPackageQuantity(task: StockApprovalSubmittedTask) {
  return pendingPackages(task).reduce((total, item) => {
    const quantity = Number(item.quantity)
    return Number.isFinite(quantity) ? total + quantity : total
  }, 0)
}

function pendingItemValue(item: Record<string, unknown>, key: string) {
  const value = item[key]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

function pendingAllocations(item: Record<string, unknown>) {
  const allocations = item.batchAllocations
  if (!Array.isArray(allocations)) return []
  return allocations.filter(
    (allocation): allocation is Record<string, unknown> =>
      Boolean(allocation) && typeof allocation === 'object' && !Array.isArray(allocation),
  )
}

function pendingEvidenceCount(task: StockApprovalSubmittedTask) {
  const fileIds = task.payload?.imageFileIds
  return Array.isArray(fileIds) ? fileIds.length : 0
}

function pendingStrategyLabel(strategy: string) {
  if (strategy === 'expiry') return '临期优先'
  if (strategy === 'manual') return '手动选择批次'
  return '先进先出'
}

function pendingStatusLabel(status: string) {
  return status === 'processing' ? '审批处理中' : '等待审批'
}

function togglePendingDetails(task: StockApprovalSubmittedTask) {
  expandedTaskId.value = expandedTaskId.value === task.taskId ? '' : task.taskId
}

function formatTimestamp(timestamp: number) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
</script>

<style scoped>
.records-page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(140rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.record-content,
.record-section {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.record-section-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 650;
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

.record-kind.pending {
  color: #b45309;
  background: #fff7ed;
}

.pending-record-card--expanded {
  border-color: #fed7aa;
}

.pending-status {
  color: #b45309;
  font-size: 22rpx;
  font-weight: 600;
}

.pending-error {
  color: #b45309;
  font-size: 22rpx;
  line-height: 1.5;
}

.pending-detail-hint {
  margin-top: 12rpx;
  color: #b45309;
  font-size: 22rpx;
  text-align: right;
}

.pending-details {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  margin-top: 14rpx;
  padding: 18rpx;
  border-radius: 12rpx;
  background: #fffaf5;
}

.pending-detail-fields,
.pending-detail-section {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.pending-detail-row {
  display: flex;
  justify-content: space-between;
  gap: 20rpx;
}

.pending-detail-label,
.pending-detail-value,
.pending-detail-item-meta {
  color: #6b7280;
  font-size: 22rpx;
  line-height: 1.5;
}

.pending-detail-value {
  color: #374151;
  text-align: right;
  word-break: break-all;
}

.pending-detail-title {
  color: #374151;
  font-size: 23rpx;
  font-weight: 650;
}

.pending-detail-item {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 12rpx 14rpx;
  border-radius: 10rpx;
  background: #ffffff;
}

.pending-detail-item-title {
  color: #1f2937;
  font-size: 23rpx;
  font-weight: 600;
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
