<template>
  <view class="page">
    <!-- 顶部租户切换栏 -->
    <view v-if="authStore.currentTenant" class="top-bar">
      <view class="tenant-badge">
        <van-icon name="shop-o" size="18px" color="#1684fc" />
        <text class="tenant-hint">当前仓库/租户</text>
      </view>
      <view class="dropdown-wrap">
        <van-dropdown-menu active-color="#1684fc" :overlay="true">
          <van-dropdown-item :value="authStore.currentTenant.tenantId" :options="tenantOptions"
            @change="handleTenantChange" />
        </van-dropdown-menu>
      </view>
    </view>

    <!-- 登录状态提示 -->
    <view v-if="authLoading && !authStore.currentTenant" class="status-card">
      <van-loading type="spinner" color="#1684fc" size="22px" />
      <view class="status-copy">
        <text class="status-title">正在静默登录</text>
        <text class="status-desc">正在安全连接库存服务，请稍候…</text>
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
        <view class="section-link-wrap" @click="openInventory">
          <text class="section-link">查看商品</text>
          <van-icon name="arrow" size="13px" color="#1684fc" />
        </view>
      </view>

      <view class="summary-grid">
        <view class="summary-card" @click="openInventory">
          <view class="summary-top">
            <text class="summary-label">商品种类</text>
            <view class="mini-icon blue">
              <van-icon name="apps-o" size="15px" color="#1684fc" />
            </view>
          </view>
          <text class="summary-value">
            {{ loading ? '--' : itemCount }}
          </text>
          <text class="summary-sub">SKU 统计</text>
        </view>

        <view class="summary-card" @click="openInventory">
          <view class="summary-top">
            <text class="summary-label">库存总数</text>
            <view class="mini-icon teal">
              <van-icon name="box-o" size="15px" color="#0d9488" />
            </view>
          </view>
          <text class="summary-value">
            {{ loading ? '--' : totalQuantity }}
          </text>
          <text class="summary-sub">在库件数</text>
        </view>

        <view class="summary-card" :class="{ 'summary-card--alert': !loading && lowStockCount > 0 }"
          @click="openInventory">
          <view class="summary-top">
            <text class="summary-label">低库存</text>
            <view class="mini-icon warn">
              <van-icon name="warn-o" size="15px" color="#e67e22" />
            </view>
          </view>
          <text class="summary-value" :class="{ warning: !loading && lowStockCount > 0 }">
            {{ loading ? '--' : lowStockCount }}
          </text>
          <text class="summary-sub">数量 &lt; 5</text>
        </view>
      </view>

      <view v-if="errorMessage" class="error-banner">
        <view class="error-left">
          <van-icon name="warning-o" size="18px" color="#d93025" />
          <text class="error-text">{{ errorMessage }}</text>
        </view>
        <view class="retry-btn" @click="loadSummary">重试</view>
      </view>

      <!-- 快捷操作：三个并列卡片（入库 / 出库 / 扫码） -->
      <view class="section-heading">
        <view class="section-title-group">
          <view class="section-bar" />
          <text class="section-title">快捷操作</text>
        </view>
        <van-tag plain type="primary" size="medium">高频</van-tag>
      </view>

      <view class="action-list">
        <view class="action-card" hover-class="action-card--hover" @click="handleStockIn">
          <view class="action-icon in">
            <van-icon name="down" size="22px" color="#0d9488" />
          </view>
          <view class="action-copy">
            <text class="action-title">入库</text>
            <text class="action-description">采购到货或退货入仓登记</text>
          </view>
          <van-icon name="arrow" size="16px" color="#9aa2b1" />
        </view>

        <view class="action-card" hover-class="action-card--hover" @click="handleStockOut">
          <view class="action-icon out">
            <van-icon name="arrow-up" size="22px" color="#1684fc" />
          </view>
          <view class="action-copy">
            <text class="action-title">出库</text>
            <text class="action-description">销售发货或领用出仓登记</text>
          </view>
          <van-icon name="arrow" size="16px" color="#9aa2b1" />
        </view>

        <view class="action-card" hover-class="action-card--hover" @click="handleScan">
          <view class="action-icon scan">
            <van-icon name="scan" size="22px" color="#6366f1" />
          </view>
          <view class="action-copy">
            <text class="action-title">扫码</text>
            <text class="action-description">扫描商品条码快速定位与操作</text>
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
            <text class="todo-title">待办</text>
          </view>
          <text class="todo-count" :class="{ 'has-count': todoCount > 0 }">
            {{ todoCount }}
          </text>
        </view>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { listInventory } from '@/services/inventory'
import { useAuthStore } from '@/stores/auth'
import type { InventoryItem } from '@/types/inventory'

const authStore = useAuthStore()
const items = ref<InventoryItem[]>([])
const loading = ref(false)
const errorMessage = ref('')
const authLoading = ref(false)
const authError = ref('')

// UI 占位数量（后续接入真实接口替换）
const reminderCount = ref(0)
const todoCount = ref(0)

const itemCount = computed(() => items.value.length)
const totalQuantity = computed(() =>
  items.value.reduce((sum, item) => sum + item.quantity, 0),
)
const lowStockCount = computed(
  () => items.value.filter((item) => item.quantity < 5).length,
)
const tenantOptions = computed(() =>
  authStore.tenants.map((tenant) => ({
    text: tenant.tenantName,
    value: tenant.tenantId,
  })),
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

function handleTenantChange(event: { detail: string }) {
  const tenantId = event.detail
  if (tenantId === authStore.currentTenant?.tenantId) {
    return
  }

  authStore.switchTenant(tenantId)
  items.value = []
  void loadSummary()
}

function openInventory() {
  uni.switchTab({ url: '/pages/index/index' })
}

function handleStockIn() {
  uni.switchTab({ url: '/pages/operations/index' })
}

function handleStockOut() {
  uni.switchTab({ url: '/pages/operations/index' })
}

function handleScan() {
  uni.scanCode({
    success: (res) => {
      console.log('扫码结果:', res.result)
    },
  })
}

function handleReminderClick() {
  // 后续接入提醒列表跳转
}

function handleTodoClick() {
  // 后续接入待办列表跳转
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 28rpx 48rpx;
  box-sizing: border-box;
  background: linear-gradient(180deg, #eef5ff 0%, #f5f7fa 280rpx, #f5f7fa 100%);
}

/* 顶部租户切换栏 */
.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6rpx 12rpx 6rpx 22rpx;
  border-radius: 20rpx;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 6rpx 20rpx rgba(22, 132, 252, 0.06);
  border: 1rpx solid rgba(22, 132, 252, 0.08);
}

.tenant-badge {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex-shrink: 0;
}

.tenant-hint {
  font-size: 24rpx;
  color: #5a6475;
  font-weight: 500;
}

.dropdown-wrap {
  flex: 1;
  max-width: 380rpx;
}

.dropdown-wrap :deep(.van-dropdown-menu) {
  height: 76rpx;
  background-color: transparent;
  box-shadow: none;
}

.dropdown-wrap :deep(.van-dropdown-menu__title) {
  font-size: 26rpx;
  font-weight: 600;
  color: #1f2937;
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
  color: #1684fc;
  font-size: 23rpx;
  font-weight: 600;
}

/* 库存概况三联卡片 */
.summary-grid {
  display: flex;
  gap: 18rpx;
}

.summary-card {
  flex: 1;
  padding: 22rpx 20rpx;
  border-radius: 20rpx;
  background: #ffffff;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
  border: 1rpx solid #edf0f5;
  display: flex;
  flex-direction: column;
}

.summary-card--alert {
  border-color: rgba(230, 126, 34, 0.28);
  background: linear-gradient(180deg, #fffdf9 0%, #ffffff 100%);
}

.summary-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.summary-label {
  color: #6b7280;
  font-size: 23rpx;
  font-weight: 500;
}

.mini-icon {
  width: 44rpx;
  height: 44rpx;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

.mini-icon.blue {
  background: #edf5ff;
}

.mini-icon.teal {
  background: #e6f7f5;
}

.mini-icon.warn {
  background: #fff4e6;
}

.summary-value {
  margin-top: 16rpx;
  font-size: 40rpx;
  font-weight: 700;
  color: #111827;
  line-height: 1.15;
}

.summary-value.warning {
  color: #e67e22;
}

.summary-sub {
  margin-top: 8rpx;
  font-size: 20rpx;
  color: #9ca3af;
}

/* 快捷操作：三个并列卡片（入库 / 出库 / 扫码） */
.action-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.action-card {
  display: flex;
  align-items: center;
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

/* 登录加载与错误提示 */
.status-card {
  margin-top: 28rpx;
  padding: 28rpx;
  border-radius: 20rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  gap: 20rpx;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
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
  border-radius: 999rpx;
  background: #dc2626;
  color: #ffffff;
  font-size: 22rpx;
  font-weight: 600;
  flex-shrink: 0;
}
</style>