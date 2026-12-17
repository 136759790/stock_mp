<template>
  <view class="check-list-page">
    <view class="section-heading">
      <view class="section-title-group">
        <view class="section-bar" />
        <text class="section-title">盘点记录</text>
      </view>
      <text class="section-count">{{ checks.length }} 条</text>
    </view>

    <view v-if="!loading && activeCheck" class="active-card" hover-class="active-card--hover" @click="openCreate">
      <view class="check-card-top">
        <view class="status-wrap">
          <view class="status-dot" />
          <view class="status-tag status-active">盘点进行中</view>
        </view>
        <text class="check-time">{{ formatTimestamp(activeCheck.createdAt) }}</text>
      </view>
      <view class="check-main">
        <view class="check-icon active-icon">盘</view>
        <view class="check-copy">
          <text class="check-title">{{ activeCheck.mode === 'all' ? '全部盘点' : '部分盘点' }}</text>
          <text class="check-subtitle">{{ activeCheck.warehouse }} · {{ activeCheck.items.length }} 种商品</text>
        </view>
        <text class="check-arrow">›</text>
      </view>
      <view class="check-meta">
        <text>仅锁定当前仓库的库存操作</text>
        <text class="check-action">继续盘点　›</text>
      </view>
    </view>

    <view v-if="!loading && completedChecks.length === 0 && !activeCheck" class="state-card">
      <text class="empty-title">暂无盘点记录</text>
      <text class="empty-description">点击右下角按钮开始新的盘点</text>
    </view>

    <view v-if="!loading && completedChecks.length > 0" class="check-list">
      <view
        v-for="check in completedChecks"
        :key="check.checkId"
        class="check-card"
      >
        <view class="check-card-top">
          <view class="status-wrap">
            <view class="status-dot" :class="check.status === 'completed' ? 'status-dot--done' : 'status-dot--cancelled'" />
            <view class="status-tag" :class="check.status === 'completed' ? 'status-completed' : 'status-cancelled'">
              {{ check.status === 'completed' ? '已完成' : '已取消' }}
            </view>
          </view>
          <text class="check-time">{{ formatTimestamp(check.completedAt || check.createdAt) }}</text>
        </view>
        <view class="check-main">
          <view class="check-icon" :class="check.status === 'completed' ? 'done-icon' : 'cancelled-icon'">
            {{ check.status === 'completed' ? '✓' : '—' }}
          </view>
          <view class="check-copy">
            <text class="check-title">{{ check.mode === 'all' ? '全部盘点' : '部分盘点' }}</text>
            <text class="check-subtitle">{{ check.status === 'completed' ? '盘点已完成' : '盘点已取消' }}</text>
          </view>
          <text class="check-arrow">›</text>
        </view>
        <view class="check-meta">
          <text>{{ check.warehouse }} · {{ check.items.length }} 种商品</text>
          <text>开始于 {{ formatDate(check.createdAt) }}</text>
        </view>
      </view>
    </view>

    <view class="fab-btn" hover-class="fab-btn--hover" @click="openCreate">
      <text class="fab-plus">＋</text>
    </view>

    <view v-if="loading" class="loading-mask">
      <view class="loading-panel">
        <van-loading type="spinner" color="#1684fc" size="22px" />
        <text>正在加载盘点记录...</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { listStockChecks, type StockCheck } from '@/services/stock'

const authStore = useAuthStore()
const loading = ref(true)
const checks = ref<StockCheck[]>([])

const activeCheck = computed(() => checks.value.find((check) => check.status === 'active') || null)
const completedChecks = computed(() =>
  checks.value.filter((check) => check.status === 'completed' || check.status === 'cancelled'),
)

onShow(() => {
  void loadChecks()
})

async function loadChecks() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    loading.value = false
    return
  }
  loading.value = true
  try {
    const result = await listStockChecks(tenantId)
    checks.value = result.checks
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载盘点记录失败',
      icon: 'none',
    })
  } finally {
    loading.value = false
  }
}

function openCreate() {
  uni.navigateTo({ url: '/pages/stock/check/create/index' })
}

function formatTimestamp(timestamp: number) {
  if (!timestamp) return '未记录'
  const date = new Date(timestamp)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day} ${hour}:${minute}`
}

function formatDate(timestamp: number) {
  if (!timestamp) return '未记录'
  const date = new Date(timestamp)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
</script>

<style scoped>
.check-list-page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: 20rpx 28rpx calc(150rpx + env(safe-area-inset-bottom));
  background: #f5f6f8;
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 4rpx 8rpx 12rpx;
}

.section-title-group {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.section-title {
  color: #6e7781;
  font-size: 24rpx;
  font-weight: 500;
}

.section-count {
  color: #8c959f;
  font-size: 22rpx;
}

.state-card,
.active-card,
.check-card {
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #fff;
}

.state-card {
  min-height: 260rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #8b929c;
  font-size: 26rpx;
}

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
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 28rpx 32rpx;
  border-radius: 16rpx;
  background: #ffffff;
  box-shadow: 0 12rpx 36rpx rgba(15, 23, 42, 0.16);
  color: #374151;
  font-size: 24rpx;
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

.check-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.active-card,
.check-card {
  padding: 24rpx;
  box-sizing: border-box;
}

.active-card {
  margin-bottom: 16rpx;
  border-color: #dce8f6;
  background: #fff;
}

.active-card--hover {
  background: #f9fbff;
}

.check-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16rpx;
}

.status-wrap {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.status-dot {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background: #e67e22;
}

.status-dot--done {
  background: #0d9488;
}

.status-dot--cancelled {
  background: #98a2b3;
}

.status-tag {
  min-height: 36rpx;
  padding: 0 10rpx;
  border-radius: 8rpx;
  display: flex;
  align-items: center;
  font-size: 21rpx;
  font-weight: 600;
}

.status-active {
  background: #fff4e6;
  color: #e67e22;
}

.status-completed {
  background: #e7f7f4;
  color: #0d9488;
}

.status-cancelled {
  background: #f3f4f6;
  color: #6b7280;
}

.check-time,
.check-meta {
  color: #8b929c;
  font-size: 21rpx;
}

.check-main {
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.check-icon {
  width: 64rpx;
  height: 64rpx;
  border-radius: 14rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #e67e22;
  background: #fff4e6;
  font-size: 28rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.active-icon {
  color: #e67e22;
  background: #fff4e6;
}

.done-icon {
  color: #0d9488;
  background: #e7f7f4;
}

.cancelled-icon {
  color: #6b7280;
  background: #f3f4f6;
}

.check-copy {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 6rpx;
}

.check-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}

.check-subtitle {
  color: #8b929c;
  font-size: 22rpx;
}

.check-arrow {
  color: #9ca3af;
  font-size: 42rpx;
  line-height: 1;
}

.check-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 16rpx;
  padding-top: 14rpx;
  border-top: 1rpx solid #f0f1f3;
}

.check-action {
  color: #1f2937;
  font-size: 22rpx;
  font-weight: 600;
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
</style>
