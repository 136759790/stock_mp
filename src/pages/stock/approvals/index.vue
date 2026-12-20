<template>
  <view class="page">
    <view v-if="!loading && loadError" class="state-card">
      <text class="state-title">待审批单据加载失败</text>
      <text class="state-description">{{ loadError }}</text>
      <view class="retry-button" @click="loadTasks">重试</view>
    </view>

    <view v-else-if="!loading && tasks.length === 0 && submittedTasks.length === 0" class="state-card">
      <text class="state-title">暂无待审批单据</text>
      <text class="state-description">分配给你当前角色的审批单据会显示在这里</text>
    </view>

    <view v-else class="content">
      <view v-if="tasks.length" class="task-list">
        <view v-for="task in tasks" :key="task.taskId" class="task-card">
          <view class="task-header">
            <view class="task-kind">{{ task.typeLabel }}</view>
            <text class="task-date">{{ formatTimestamp(task.createdAt) }}</text>
          </view>
          <text class="task-title">{{ task.title }}</text>
          <view class="task-meta">
            <text>提交人：{{ task.createdByName || '微信用户' }}</text>
            <text>
              第 {{ task.currentStage + 1 }}/{{ task.stageCount }} 级 · {{ task.roleLabel }}
            </text>
          </view>
          <view class="sign-progress">
            {{ task.signMode === 'all' ? '会签' : '或签' }}
            <template v-if="task.signMode === 'all'">
              · 已通过 {{ task.approvedCount }}/{{ task.requiredCount }}
            </template>
            <template v-else> · 任一成员通过</template>
          </view>

          <view v-if="task.type === 'transfer'" class="task-detail-line">
            {{ value(task.payload, 'sourceWarehouse') || '未设置' }}
            → {{ value(task.payload, 'destinationWarehouse') || '未设置' }}
          </view>
          <view v-else-if="task.type !== 'stockCheck'" class="task-detail-line">
            仓库：{{ value(task.payload, 'warehouse') || '未设置' }}
          </view>
          <view v-else class="task-detail-line">
            仓库：{{ value(task.payload, 'warehouse') || '未设置' }}
            · 实盘 {{ stockCheckCountSummary(task) }}
          </view>

          <view v-if="taskItems(task).length" class="item-list">
            <text
              v-for="(item, index) in taskItems(task).slice(0, 8)"
              :key="`${task.taskId}-${index}`"
              class="item-line"
            >
              {{ itemName(item) }} × {{ itemQuantity(item) }}
            </text>
            <text v-if="moreItemsCount(task) > 0" class="more-items">
              还有 {{ moreItemsCount(task) }} 项
            </text>
          </view>
          <text v-if="value(task.payload, 'notes')" class="task-notes">
            备注：{{ value(task.payload, 'notes') }}
          </text>
          <text v-if="task.lastError" class="task-error">
            上次库存更新未完成：{{ task.lastError }}。确认库存条件满足后可重试，或驳回结束流程。
          </text>

          <view class="task-actions">
            <view
              class="action-button reject-button"
              :class="{ 'is-disabled': actingTaskId === task.taskId }"
              @click="rejectTask(task)"
            >
              驳回
            </view>
            <view
              class="action-button approve-button"
              :class="{ 'is-disabled': actingTaskId === task.taskId }"
              @click="approveTask(task)"
            >
              通过
            </view>
          </view>
        </view>
      </view>

      <view v-else-if="submittedTasks.length" class="state-card compact-state">
        <text class="state-description">当前没有分配给你处理的审批</text>
      </view>

      <view v-if="submittedTasks.length" class="submitted-section">
        <text class="submitted-title">我提交的</text>
        <view v-for="task in submittedTasks" :key="task.taskId" class="submitted-card">
          <view class="submitted-header">
            <text class="submitted-kind">{{ task.typeLabel }}</text>
            <text class="submitted-status" :class="`status-${task.status}`">
              {{ submittedStatusLabel(task.status) }}
            </text>
          </view>
          <text class="submitted-name">{{ task.title }}</text>
          <text class="submitted-meta">
            {{ formatTimestamp(task.createdAt) }}
            <template v-if="task.status === 'pending' || task.status === 'processing'">
              · 第 {{ task.currentStage + 1 }}/{{ task.stageCount }} 级
            </template>
          </text>
          <text v-if="task.lastError" class="task-error">{{ task.lastError }}</text>
        </view>
      </view>
    </view>

    <view v-if="loading" class="loading-mask">
      <view class="loading-panel">
        <van-loading size="24px" vertical>加载待审批单据...</van-loading>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  approveStockApprovalTask,
  listStockApprovalTasks,
  rejectStockApprovalTask,
  type StockApprovalTask,
  type StockApprovalSubmittedTask,
} from '@/services/stock'

const authStore = useAuthStore()
const loading = ref(true)
const loadError = ref('')
const tasks = ref<StockApprovalTask[]>([])
const submittedTasks = ref<StockApprovalSubmittedTask[]>([])
const actingTaskId = ref('')

onShow(() => {
  void loadTasks()
})

async function loadTasks() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    loadError.value = '请先选择工作空间'
    loading.value = false
    return
  }
  loading.value = true
  loadError.value = ''
  try {
    const result = await listStockApprovalTasks(tenantId)
    tasks.value = result.tasks
    submittedTasks.value = result.submittedTasks
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '加载待审批单据失败'
  } finally {
    loading.value = false
  }
}

function value(payload: Record<string, unknown>, key: string) {
  const item = payload[key]
  return typeof item === 'string' || typeof item === 'number' ? String(item) : ''
}

function taskItems(task: StockApprovalTask) {
  const items = task.payload.items
  if (!Array.isArray(items)) return []
  return items.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === 'object' && !Array.isArray(item),
  )
}

function moreItemsCount(task: StockApprovalTask) {
  const total = Number(task.payload.itemCount)
  const count = Number.isSafeInteger(total) && total >= 0 ? total : taskItems(task).length
  return Math.max(0, count - Math.min(taskItems(task).length, 8))
}

function itemName(item: Record<string, unknown>) {
  return typeof item.name === 'string' ? item.name : '商品'
}

function itemQuantity(item: Record<string, unknown>) {
  return typeof item.quantity === 'number' || typeof item.quantity === 'string'
    ? String(item.quantity)
    : '0'
}

function stockCheckCountSummary(task: StockApprovalTask) {
  const counts = task.payload.counts
  if (!Array.isArray(counts)) return '0 个规格'
  const total = counts.reduce((sum, item) => {
    if (!item || typeof item !== 'object') return sum
    const quantity = Number((item as Record<string, unknown>).actualQuantity)
    return Number.isFinite(quantity) ? sum + quantity : sum
  }, 0)
  return `${counts.length} 个规格，共 ${total}`
}

function formatTimestamp(timestamp: number) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function submittedStatusLabel(status: string) {
  if (status === 'approved') return '已通过'
  if (status === 'rejected') return '已驳回'
  if (status === 'processing') return '审批处理中'
  return '审批中'
}

function approveTask(task: StockApprovalTask) {
  uni.showModal({
    title: '审批通过',
    content: `确认通过“${task.title}”吗？${task.currentStage + 1 === task.stageCount ? '最终通过后将更新库存。' : '通过后将流转到下一级。'}`,
    confirmText: '确认通过',
    success: async (result) => {
      if (result.confirm) await decideTask(task, 'approve')
    },
  })
}

function rejectTask(task: StockApprovalTask) {
  uni.showModal({
    title: '驳回单据',
    content: '驳回后审批流程终止，库存不变；如需修改请重新新建单据。',
    confirmText: '确认驳回',
    confirmColor: '#dc2626',
    success: async (result) => {
      if (result.confirm) await decideTask(task, 'reject')
    },
  })
}

async function decideTask(task: StockApprovalTask, decision: 'approve' | 'reject') {
  if (actingTaskId.value) return
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  actingTaskId.value = task.taskId
  try {
    const result = decision === 'approve'
      ? await approveStockApprovalTask(tenantId, task.taskId)
      : await rejectStockApprovalTask(tenantId, task.taskId)
    uni.showToast({
      title: decision === 'reject'
        ? '单据已驳回'
        : result.status === 'approved'
          ? '审批通过，库存已更新'
          : 'currentStage' in result && result.currentStage !== undefined
            ? '已通过，流转至下一级'
            : '审批已记录',
      icon: 'success',
    })
    await loadTasks()
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '审批操作失败',
      icon: 'none',
    })
    await loadTasks()
  } finally {
    actingTaskId.value = ''
  }
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 28rpx 40rpx;
  box-sizing: border-box;
  background: #f5f7fa;
}

.task-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.content {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.task-card,
.state-card {
  border: 1rpx solid #edf0f5;
  border-radius: 18rpx;
  background: #ffffff;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
}

.task-card {
  padding: 22rpx 24rpx;
}

.submitted-section {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.submitted-title {
  margin: 0 4rpx;
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 700;
}

.submitted-card {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 20rpx 22rpx;
  border: 1rpx solid #edf0f5;
  border-radius: 16rpx;
  background: #ffffff;
}

.submitted-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.submitted-kind,
.submitted-status {
  font-size: 22rpx;
  font-weight: 650;
}

.submitted-kind {
  color: #6b7280;
}

.submitted-status {
  color: #2563eb;
}

.submitted-status.status-approved {
  color: #059669;
}

.submitted-status.status-rejected {
  color: #dc2626;
}

.submitted-status.status-processing {
  color: #b45309;
}

.submitted-name {
  color: #1f2937;
  font-size: 25rpx;
  font-weight: 650;
}

.submitted-meta {
  color: #8a9099;
  font-size: 21rpx;
}

.task-header,
.task-meta,
.task-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.task-kind {
  padding: 6rpx 12rpx;
  border-radius: 8rpx;
  background: #eaf2ff;
  color: #2563eb;
  font-size: 22rpx;
  font-weight: 650;
}

.task-date,
.task-meta,
.sign-progress,
.task-detail-line,
.item-line,
.more-items,
.task-notes {
  color: #7b8490;
  font-size: 22rpx;
  line-height: 1.5;
}

.task-title {
  display: block;
  margin-top: 16rpx;
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
}

.task-meta {
  justify-content: flex-start;
  gap: 22rpx;
  margin-top: 10rpx;
}

.sign-progress {
  margin-top: 8rpx;
  color: #2563eb;
}

.task-detail-line {
  margin-top: 12rpx;
  color: #4b5563;
}

.item-list {
  display: flex;
  flex-direction: column;
  gap: 5rpx;
  margin-top: 10rpx;
  padding: 12rpx 14rpx;
  border-radius: 10rpx;
  background: #f8fafc;
}

.item-line {
  color: #525c68;
}

.more-items {
  color: #2563eb;
}

.task-notes {
  display: block;
  margin-top: 10rpx;
}

.task-error {
  display: block;
  margin-top: 12rpx;
  color: #b45309;
  font-size: 22rpx;
  line-height: 1.5;
}

.task-actions {
  gap: 14rpx;
  margin-top: 20rpx;
}

.action-button {
  display: flex;
  height: 72rpx;
  flex: 1;
  align-items: center;
  justify-content: center;
  border-radius: 12rpx;
  font-size: 25rpx;
  font-weight: 650;
}

.reject-button {
  border: 1rpx solid #fecaca;
  color: #dc2626;
  background: #fff;
}

.approve-button {
  color: #fff;
  background: #2563eb;
}

.action-button.is-disabled {
  opacity: 0.5;
}

.state-card {
  display: flex;
  min-height: 300rpx;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 12rpx;
  padding: 24rpx;
}

.compact-state {
  min-height: 120rpx;
}

.state-title {
  color: #4b5563;
  font-size: 27rpx;
  font-weight: 650;
}

.state-description {
  color: #9ca3af;
  font-size: 23rpx;
  text-align: center;
}

.retry-button {
  margin-top: 8rpx;
  padding: 12rpx 22rpx;
  border-radius: 12rpx;
  background: #2563eb;
  color: #ffffff;
  font-size: 23rpx;
}

.loading-mask {
  position: fixed;
  z-index: 20;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.28);
}

.loading-panel {
  display: flex;
  min-width: 250rpx;
  min-height: 180rpx;
  align-items: center;
  justify-content: center;
  border-radius: 18rpx;
  background: #ffffff;
}
</style>
