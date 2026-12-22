<template>
  <view class="page">
    <!-- 登录状态提示 -->
    <view v-if="authLoading && !authStore.currentTenant" class="loading-mask">
      <view class="loading-panel">
        <van-loading type="spinner" color="#1684fc" size="22px" />
        <view class="status-copy">
          <text class="status-title">正在静默登录</text>
          <text class="status-desc">正在安全连接库存服务，请稍候…</text>
        </view>
      </view>
    </view>

    <view v-else-if="authError" class="error-banner">
      <view class="error-left">
        <van-icon name="warning-o" size="18px" color="#d93025" />
        <text class="error-text">{{ authError }}</text>
      </view>
      <view class="retry-btn" @click="enterHome">重试</view>
    </view>

    <!-- 主内容区域 -->
    <template v-if="authStore.currentTenant">
      <!-- 库存概况 -->
      <view class="section-heading">
        <view class="section-title-group">
          <view class="section-bar" />
          <text class="section-title">库存概况</text>
        </view>
        <view class="section-link-wrap" @click="openTenantSelector">
          <text class="section-link">{{ authStore.currentTenant?.tenantName || '当前租户' }}</text>
          <van-icon name="arrow" size="13px" color="#1684fc" />
        </view>
      </view>

      <view class="summary-card" hover-class="summary-card--hover" @click="openInventory">
        <view class="summary-metric">
          <text class="summary-label">商品种类</text>
          <text class="summary-value">
            {{ loading ? '--' : itemCount }}
          </text>
        </view>
        <view class="summary-divider" />
        <view class="summary-metric">
          <text class="summary-label">库存总数</text>
          <text class="summary-value">
            {{ loading ? '--' : totalQuantity }}
          </text>
        </view>
        <view class="summary-divider" />
        <view class="summary-metric">
          <text class="summary-label">低库存</text>
          <text class="summary-value" :class="{ warning: !loading && lowStockCount > 0 }">
            {{ loading ? '--' : lowStockCount }}
          </text>
        </view>
      </view>

      <view v-if="errorMessage" class="error-banner">
        <view class="error-left">
          <van-icon name="warning-o" size="18px" color="#d93025" />
          <text class="error-text">{{ errorMessage }}</text>
        </view>
        <view class="retry-btn" @click="loadSummary">重试</view>
      </view>

      <!-- 快捷操作：两列操作网格，扫码独占一行 -->
      <view class="section-heading">
        <view class="section-title-group">
          <view class="section-bar" />
          <text class="section-title">快捷操作</text>
        </view>
      </view>

      <view class="action-list">
        <view class="action-grid">
          <view class="action-card" hover-class="action-card--hover" @click="handleStockIn">
            <view class="action-icon in">
              <UniIcons type="download" size="22" color="#0d9488" />
            </view>
            <text class="action-title">入库</text>
          </view>

          <view class="action-card" hover-class="action-card--hover" @click="handleStockOut">
            <view class="action-icon out">
              <UniIcons type="upload" size="22" color="#1684fc" />
            </view>
            <text class="action-title">出库</text>
          </view>

          <view class="action-card" hover-class="action-card--hover" @click="handlePackageOut">
            <view class="action-icon package">
              <van-icon name="gift-o" size="22px" color="#7c3aed" />
            </view>
            <text class="action-title">套餐出库</text>
          </view>

          <view class="action-card" hover-class="action-card--hover" @click="handleCheck">
            <view class="action-icon check">
              <van-icon name="todo-list-o" size="22px" color="#e67e22" />
            </view>
            <text class="action-title">盘点</text>
          </view>

          <view class="action-card" hover-class="action-card--hover" @click="handleTransfer">
            <view class="action-icon transfer">
              <van-icon name="exchange" size="22px" color="#6366f1" />
            </view>
            <text class="action-title">调拨</text>
          </view>
        </view>

        <view class="action-card action-card--scan" hover-class="action-card--hover" @click="handleScan">
          <view class="action-icon scan">
            <van-icon name="scan" size="22px" color="#6366f1" />
          </view>
          <view class="action-copy">
            <text class="action-title">扫码</text>
            <text class="action-description">扫描商品条码或入库、出库单号</text>
          </view>
          <van-icon name="arrow" size="16px" color="#9aa2b1" />
        </view>
      </view>

      <!-- 提醒与待办（仅展示个数） -->
      <view class="section-heading">
        <view class="section-title-group">
          <view class="section-bar" />
          <text class="section-title">提醒与待办</text>
        </view>
      </view>

      <view class="todo-grid">
        <view class="todo-card" hover-class="todo-card--hover" @click="handleReminderClick">
          <view class="todo-left">
            <view class="todo-icon remind">
              <van-icon name="bell-o" size="20px" color="#e67e22" />
            </view>
            <text class="todo-title">提醒</text>
          </view>
          <text class="todo-count" :class="{ 'has-count': reminderCount > 0 }">
            {{ reminderCount }}
          </text>
        </view>

        <view class="todo-card" hover-class="todo-card--hover" @click="handleTodoClick">
          <view class="todo-left">
            <view class="todo-icon approve">
              <van-icon name="todo-list-o" size="20px" color="#1684fc" />
            </view>
            <text class="todo-title">待审批</text>
          </view>
          <text class="todo-count" :class="{ 'has-count': todoCount > 0 }">
            {{ todoCount }}
          </text>
        </view>
      </view>

      <view class="home-fab" hover-class="home-fab--hover" @click="openQuickCreate">
        <text class="home-fab-plus">＋</text>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import UniIcons from '@dcloudio/uni-ui/lib/uni-icons/uni-icons.vue'
import { computed, ref } from 'vue'
import { listInventory } from '@/services/inventory'
import { listStockApprovalTasks, resolveStockScan } from '@/services/stock'
import { useAuthStore } from '@/stores/auth'
import type { InventoryItem } from '@/types/inventory'

const authStore = useAuthStore()
const items = ref<InventoryItem[]>([])
const loading = ref(false)
const errorMessage = ref('')
const authLoading = ref(false)
const authError = ref('')

const reminderCount = ref(0)
const todoCount = ref(0)

const itemCount = computed(() =>
  items.value.reduce(
    (sum, item) => sum + (Array.isArray(item.skus) && item.skus.length > 0 ? item.skus.length : 1),
    0,
  ),
)
const totalQuantity = computed(() =>
  items.value.reduce((sum, item) => sum + item.quantity, 0),
)
const lowStockCount = computed(
  () =>
    items.value.filter(
      (item) =>
        item.quantity < (item.lowStockThreshold === undefined ? 5 : item.lowStockThreshold),
    ).length,
)
let summaryRequestId = 0

onShow(() => {
  void enterHome()
})

async function enterHome() {
  authError.value = ''
  if (!authStore.isAuthenticated) {
    authLoading.value = true
    try {
      await authStore.silentLogin()
    } catch (error) {
      authError.value =
        error instanceof Error ? error.message : '静默登录失败，请重试'
      return
    } finally {
      authLoading.value = false
    }
  }

  if (!authStore.currentTenant) {
    uni.redirectTo({ url: '/pages/tenant/create/index' })
    return
  }

  await loadSummary()
  void loadTodoCount()
}

async function loadTodoCount() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    const result = await listStockApprovalTasks(tenantId)
    todoCount.value = result.tasks.length
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '待审批数量加载失败',
      icon: 'none',
    })
  }
}

async function loadSummary() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    return
  }

  const requestId = ++summaryRequestId
  loading.value = true
  errorMessage.value = ''
  try {
    const inventory = await listInventory(tenantId)
    if (requestId === summaryRequestId) {
      items.value = inventory
    }
  } catch (error) {
    if (requestId === summaryRequestId) {
      errorMessage.value =
        error instanceof Error ? error.message : '库存概况加载失败，请稍后重试'
    }
  } finally {
    if (requestId === summaryRequestId) {
      loading.value = false
    }
  }
}

function openInventory() {
  uni.switchTab({ url: '/pages/product/index' })
}

function openTenantSelector() {
  uni.navigateTo({ url: '/pages/tenant/select/index' })
}

function handleStockIn() {
  uni.navigateTo({ url: '/pages/stock/records/index?type=inbound' })
}

function handleStockOut() {
  uni.navigateTo({ url: '/pages/stock/records/index?type=outbound' })
}

function handlePackageOut() {
  uni.navigateTo({ url: '/pages/stock/records/index?type=package' })
}

function handleCheck() {
  uni.navigateTo({ url: '/pages/stock/check/index' })
}

function handleTransfer() {
  uni.navigateTo({ url: '/pages/stock/transfer/index' })
}

function openQuickCreate() {
  const actions = [
    { label: '出库', url: '/pages/stock/outbound/index' },
    { label: '入库', url: '/pages/stock/inbound/index' },
    { label: '套餐出库', url: '/pages/stock/outbound/index?mode=package' },
    { label: '盘点', url: '/pages/stock/check/create/index' },
    { label: '调拨', url: '/pages/stock/transfer/create/index' },
  ]
  uni.showActionSheet({
    itemList: actions.map((action) => action.label),
    success: ({ tapIndex }) => {
      const action = actions[tapIndex]
      if (action) uni.navigateTo({ url: action.url })
    },
  })
}

function handleScan() {
  if (!authStore.currentTenant?.tenantId) {
    uni.showToast({ title: '请先选择工作空间', icon: 'none' })
    return
  }
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['barCode', 'qrCode'],
    success: (result) => {
      void resolveScanResult(result.result.trim())
    },
    fail: (error) => {
      if (!error.errMsg?.toLowerCase().includes('cancel')) {
        uni.showToast({ title: '扫码失败，请重试', icon: 'none' })
      }
    },
  })
}

async function resolveScanResult(content: string) {
  if (!content) {
    uni.showToast({ title: '未识别到条码内容', icon: 'none' })
    return
  }

  const recordId = scanQueryValue(content, 'recordId')
  if (recordId) {
    const shareToken = scanQueryValue(content, 'shareToken')
    openRecordDetail(recordId, shareToken)
    return
  }

  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    uni.showToast({ title: '请先选择工作空间', icon: 'none' })
    return
  }

  let destination = ''
  let message = ''
  uni.showLoading({ title: '正在识别', mask: true })
  try {
    const target = await resolveStockScan(tenantId, content)
    if (target.kind === 'record') {
      destination = `/pages/stock/record-detail/index?recordId=${encodeURIComponent(target.recordId)}`
    } else if (target.kind === 'stock-check') {
      destination = `/pages/stock/check/detail/index?checkId=${encodeURIComponent(target.checkId)}`
    } else if (target.kind === 'product') {
      destination = `/pages/product/detail/index?id=${encodeURIComponent(target.productId)}`
    } else if (target.kind === 'ambiguous') {
      message = '该条码对应多个商品，请检查条码'
    } else {
      message = '未找到对应的单据或商品'
    }
  } catch (error) {
    message = error instanceof Error ? error.message : '扫码识别失败，请重试'
  } finally {
    uni.hideLoading()
  }

  if (destination) {
    uni.navigateTo({ url: destination })
  } else {
    uni.showToast({ title: message, icon: 'none' })
  }
}

function scanQueryValue(content: string, key: string) {
  const match = new RegExp(`(?:[?&]|^)${key}=([^&#]*)`).exec(content)
  if (!match) return ''
  try {
    return decodeURIComponent(match[1].replace(/\+/g, ' '))
  } catch {
    return ''
  }
}

function openRecordDetail(recordId: string, shareToken: string) {
  const query = `recordId=${encodeURIComponent(recordId)}`
  const shareQuery = shareToken ? `&shareToken=${encodeURIComponent(shareToken)}` : ''
  uni.navigateTo({ url: `/pages/stock/record-detail/index?${query}${shareQuery}` })
}

function handleReminderClick() {
  // 后续接入提醒列表跳转
}

function handleTodoClick() {
  uni.navigateTo({ url: '/pages/stock/approvals/index' })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 28rpx 48rpx;
  box-sizing: border-box;
  background: linear-gradient(180deg, #eef5ff 0%, #f5f7fa 280rpx, #f5f7fa 100%);
}

/* 区块标题 */
.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 32rpx 4rpx 16rpx;
}

.section-title-group {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.section-bar {
  width: 8rpx;
  height: 30rpx;
  border-radius: 999rpx;
  background: linear-gradient(180deg, #1684fc 0%, #4da3ff 100%);
}

.section-title {
  font-size: 30rpx;
  font-weight: 700;
  color: #1a2233;
  letter-spacing: 0.4rpx;
}

.section-link-wrap {
  display: flex;
  align-items: center;
  gap: 4rpx;
  padding: 6rpx 10rpx;
  border-radius: 999rpx;
  background: rgba(22, 132, 252, 0.08);
}

.section-link {
  max-width: 240rpx;
  overflow: hidden;
  color: #1684fc;
  font-size: 23rpx;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.summary-card {
  display: flex;
  align-items: center;
  padding: 28rpx 12rpx;
  border-radius: 20rpx;
  background: #ffffff;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
  border: 1rpx solid #edf0f5;
}

.summary-card--hover {
  background: #f9fbff;
}

.summary-metric {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  align-items: center;
  gap: 12rpx;
}

.summary-divider {
  width: 1rpx;
  height: 68rpx;
  background: #edf0f5;
}

.summary-label {
  color: #6b7280;
  font-size: 22rpx;
  font-weight: 500;
  white-space: nowrap;
}

.summary-value {
  font-size: 36rpx;
  font-weight: 700;
  color: #111827;
  line-height: 1.15;
}

.summary-value.warning {
  color: #e67e22;
}

/* 快捷操作：两列网格，扫码独占一行 */
.action-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.action-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
}

.action-card {
  display: flex;
  align-items: center;
  gap: 16rpx;
  min-width: 0;
  padding: 22rpx 24rpx;
  border-radius: 20rpx;
  background: #ffffff;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
  border: 1rpx solid #edf0f5;
}

.action-card--hover {
  background: #f9fbff;
}

.action-icon {
  width: 78rpx;
  height: 78rpx;
  border-radius: 20rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.action-icon.in {
  background: #e6f7f5;
}

.action-icon.out {
  background: #edf5ff;
}

.action-icon.scan {
  background: #eef2ff;
}

.action-icon.check {
  background: #fff4e6;
}

.action-icon.transfer {
  background: #f0efff;
}

.action-icon.package {
  background: #f4edff;
}

.action-card--scan {
  width: 100%;
  box-sizing: border-box;
}

.action-copy {
  flex: 1;
  margin: 0 18rpx;
  display: flex;
  flex-direction: column;
}

.action-title {
  font-size: 28rpx;
  font-weight: 650;
  color: #111827;
}

.action-description {
  margin-top: 6rpx;
  color: #6b7280;
  font-size: 22rpx;
  line-height: 1.4;
}

/* 提醒与待办（仅展示个数） */
.todo-grid {
  display: flex;
  gap: 18rpx;
}

.todo-card {
  flex: 1;
  padding: 22rpx 24rpx;
  border-radius: 20rpx;
  background: #ffffff;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
  border: 1rpx solid #edf0f5;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.todo-card--hover {
  background: #f9fbff;
}

.todo-left {
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.todo-icon {
  width: 64rpx;
  height: 64rpx;
  border-radius: 16rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

.todo-icon.remind {
  background: #fff4e6;
}

.todo-icon.approve {
  background: #edf5ff;
}

.todo-title {
  font-size: 27rpx;
  font-weight: 600;
  color: #1f2937;
}

.todo-count {
  font-size: 38rpx;
  font-weight: 700;
  color: #9ca3af;
  line-height: 1;
}

.todo-count.has-count {
  color: #1684fc;
}

.home-fab {
  position: fixed;
  right: 28rpx;
  bottom: calc(132rpx + env(safe-area-inset-bottom));
  z-index: 20;
  width: 96rpx;
  height: 96rpx;
  border: 1rpx solid #1f2937;
  border-radius: 16rpx;
  background: #1f2937;
  color: #ffffff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8rpx 20rpx rgba(31, 41, 55, 0.18);
}

.home-fab--hover {
  background: #374151;
}

.home-fab-plus {
  font-size: 42rpx;
  line-height: 1;
}

/* 页面级加载遮罩 */
.loading-mask {
  position: fixed;
  z-index: 100;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40rpx;
  background: rgba(15, 23, 42, 0.35);
  box-sizing: border-box;
}

.loading-panel {
  padding: 28rpx;
  border-radius: 16rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  gap: 20rpx;
  box-shadow: 0 12rpx 36rpx rgba(15, 23, 42, 0.16);
}

.status-copy {
  display: flex;
  flex-direction: column;
}

.status-title {
  font-size: 27rpx;
  font-weight: 600;
  color: #111827;
}

.status-desc {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: #6b7280;
}

.error-banner {
  margin-top: 18rpx;
  padding: 20rpx 22rpx;
  border-radius: 18rpx;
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
  gap: 12rpx;
  flex: 1;
}

.error-text {
  color: #b91c1c;
  font-size: 23rpx;
  line-height: 1.4;
}

.retry-btn {
  padding: 8rpx 20rpx;
  border-radius: 12rpx;
  background: #dc2626;
  color: #ffffff;
  font-size: 22rpx;
  font-weight: 600;
  flex-shrink: 0;
}
</style>