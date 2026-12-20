<template>
  <view class="check-list-page">
    <view class="top-bar">
      <van-search
        :value="keyword"
        shape="round"
        background="#ffffff"
        placeholder="搜索盘点人或备注"
        @change="handleSearchChange"
        @search="searchImmediately"
        @clear="clearSearch"
      />
    </view>

    <view class="section-heading">
      <view class="section-title-group">
        <view class="section-bar" />
        <text class="section-title">盘点记录</text>
      </view>
      <text class="section-count">{{ totalCount }} 条</text>
    </view>

    <view v-if="hasLoaded && activeCheck" class="active-card" hover-class="active-card--hover" @click="openActiveCheck">
      <view class="check-card-top">
        <view class="status-wrap">
          <view class="status-dot" />
          <view class="status-tag" :class="activeCheck.approvalStatus === 'pending' ? 'status-pending' : 'status-active'">
            {{ activeCheck.approvalStatus === 'pending' ? '待审批' : '盘点进行中' }}
          </view>
        </view>
        <text class="check-time">{{ formatTimestamp(activeCheck.createdAt) }}</text>
      </view>
      <view class="check-main">
        <view class="check-icon active-icon">盘</view>
        <view class="check-copy">
          <text class="check-title">{{ activeCheck.mode === 'all' ? '全部盘点' : '部分盘点' }}</text>
          <text class="check-subtitle">
            {{ activeCheck.approvalStatus === 'pending' ? '实盘已提交，等待最终审批' : `${activeCheck.warehouse} · ${activeCheck.itemCount} 种商品` }}
          </text>
        </view>
        <text class="check-arrow">›</text>
      </view>
      <view class="check-meta">
        <text>盘点人：{{ activeCheck.createdByName || '未知' }}</text>
        <text class="check-action" @click.stop="openCheckDetail(activeCheck.checkId)">查看详情</text>
      </view>
    </view>

    <view v-if="hasLoaded && totalCount === 0" class="state-card">
      <text class="empty-title">暂无盘点记录</text>
      <text class="empty-description">
        {{ keyword ? '没有找到匹配的盘点人或备注' : '点击右下角按钮开始新的盘点' }}
      </text>
    </view>

    <view v-if="hasLoaded && completedChecks.length > 0" class="check-list">
      <view
        v-for="check in completedChecks"
        :key="check.checkId"
        class="check-card"
        hover-class="check-card--hover"
        @click="openCheckDetail(check.checkId)"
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
          <text>{{ check.warehouse }} · {{ check.itemCount }} 种商品 · 盘点人：{{ check.createdByName || '未知' }}</text>
        </view>
      </view>
    </view>

    <view v-if="hasLoaded && totalCount > 0" class="load-more">
      <text v-if="loading">正在加载更多...</text>
      <text v-else-if="currentPage >= totalPages">没有更多记录了</text>
      <text v-else>继续滚动加载更多</text>
    </view>

    <view class="fab-btn" hover-class="fab-btn--hover" @click="openCreate">
      <text class="fab-plus">＋</text>
    </view>

    <view v-if="loading && !hasLoaded" class="loading-mask">
      <view class="loading-panel">
        <van-loading type="spinner" color="#1684fc" size="22px" />
        <text>正在加载盘点记录...</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onReachBottom, onShow, onUnload } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { listStockChecks, type StockCheckListItem } from '@/services/stock'

const authStore = useAuthStore()
const PAGE_SIZE = 50
const loading = ref(true)
const hasLoaded = ref(false)
const checks = ref<StockCheckListItem[]>([])
const keyword = ref('')
const currentPage = ref(1)
const totalCount = ref(0)
let searchTimer: ReturnType<typeof setTimeout> | undefined
let latestRequestId = 0

const activeCheck = computed(() => checks.value.find((check) => check.status === 'active') || null)
const completedChecks = computed(() =>
  checks.value.filter((check) => check.status === 'completed' || check.status === 'cancelled'),
)
const totalPages = computed(() => Math.max(1, Math.ceil(totalCount.value / PAGE_SIZE)))

onShow(() => {
  if (hasLoaded.value) {
    void refreshLoadedPages()
  } else {
    void loadChecks(1)
  }
})

onReachBottom(() => {
  void loadMore()
})

onUnload(() => {
  if (searchTimer !== undefined) clearTimeout(searchTimer)
})

async function loadChecks(page: number, append = false) {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    checks.value = []
    totalCount.value = 0
    loading.value = false
    hasLoaded.value = true
    return
  }
  const requestId = ++latestRequestId
  loading.value = true
  try {
    const result = await listStockChecks(tenantId, page, keyword.value.trim())
    if (requestId !== latestRequestId) return
    checks.value = append
      ? mergeChecks(checks.value, result.checks)
      : result.checks
    totalCount.value = result.total
    currentPage.value = result.page
  } catch (error) {
    if (requestId === latestRequestId) {
      uni.showToast({
        title: error instanceof Error ? error.message : '加载盘点记录失败',
        icon: 'none',
      })
    }
  } finally {
    if (requestId === latestRequestId) {
      loading.value = false
      hasLoaded.value = true
    }
  }
}

async function refreshLoadedPages() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  const requestId = ++latestRequestId
  const pagesToRefresh = currentPage.value
  loading.value = true
  try {
    const results = await Promise.all(
      Array.from({ length: pagesToRefresh }, (_, index) =>
        listStockChecks(tenantId, index + 1, keyword.value.trim()),
      ),
    )
    if (requestId !== latestRequestId) return
    checks.value = mergeChecks([], results.flatMap((result) => result.checks))
    totalCount.value = results[0]?.total || 0
    currentPage.value = Math.min(
      pagesToRefresh,
      Math.max(1, Math.ceil(totalCount.value / PAGE_SIZE)),
    )
  } catch (error) {
    if (requestId === latestRequestId) {
      uni.showToast({
        title: error instanceof Error ? error.message : '刷新盘点记录失败',
        icon: 'none',
      })
    }
  } finally {
    if (requestId === latestRequestId) loading.value = false
  }
}

function mergeChecks(existing: StockCheckListItem[], incoming: StockCheckListItem[]) {
  const checksById = new Map(existing.map((check) => [check.checkId, check]))
  incoming.forEach((check) => checksById.set(check.checkId, check))
  return [...checksById.values()]
}

function loadMore() {
  if (loading.value || currentPage.value >= totalPages.value) return
  void loadChecks(currentPage.value + 1, true)
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  keyword.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  if (searchTimer !== undefined) clearTimeout(searchTimer)
  searchTimer = setTimeout(searchImmediately, 350)
}

function searchImmediately() {
  if (searchTimer !== undefined) clearTimeout(searchTimer)
  currentPage.value = 1
  void loadChecks(1)
}

function clearSearch() {
  keyword.value = ''
  searchImmediately()
}

function openCreate() {
  uni.navigateTo({ url: '/pages/stock/check/create/index' })
}

function openActiveCheck() {
  const check = activeCheck.value
  if (!check) return
  if (check.approvalStatus === 'pending') {
    openCheckDetail(check.checkId)
    return
  }
  openCreate()
}

function openCheckDetail(checkId: string) {
  uni.navigateTo({
    url: `/pages/stock/check/detail/index?checkId=${encodeURIComponent(checkId)}`,
  })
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

</script>

<style scoped>
.check-list-page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: calc(20rpx + 104rpx) 28rpx calc(150rpx + env(safe-area-inset-bottom));
  background: #f5f6f8;
}

.top-bar {
  position: fixed;
  z-index: 30;
  top: 0;
  right: 0;
  left: 0;
  height: 104rpx;
  padding: 12rpx 28rpx;
  border-bottom: 1rpx solid #ebedf0;
  background: #ffffff;
  box-sizing: border-box;
}

.top-bar :deep(.van-search) {
  height: 100%;
  padding: 0;
}

.top-bar :deep(.van-search__content) {
  background: #f3f4f6;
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

.check-card--hover {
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

.status-pending {
  background: #edf5ff;
  color: #2563eb;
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
  flex-direction: column;
  gap: 7rpx;
  margin-top: 16rpx;
  padding-top: 14rpx;
  border-top: 1rpx solid #f0f1f3;
}

.check-action {
  align-self: flex-end;
  color: #1f2937;
  font-size: 22rpx;
  font-weight: 600;
}

.load-more {
  display: flex;
  justify-content: center;
  margin-top: 18rpx;
  padding: 18rpx 0;
  color: #6b7280;
  font-size: 22rpx;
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
