<template>
  <view class="tenant-page">
    <!-- 顶部搜索栏 -->
    <view class="top-bar">
      <van-search
        :value="searchQuery"
        shape="square"
        background="#ffffff"
        placeholder="搜索工作空间"
        @change="handleSearchChange"
        @clear="searchQuery = ''"
      />
    </view>

    <!-- 列表头部 -->
    <view class="list-header">
      <text class="list-title">工作空间</text>
      <text class="list-count">{{ filteredTenants.length }}</text>
    </view>

    <!-- 空间列表 -->
    <scroll-view scroll-y class="tenant-list">
      <view v-if="filteredTenants.length > 0" class="group-panel">
        <view
          v-for="(tenant, index) in filteredTenants"
          :key="tenant.tenantId"
          class="tenant-row"
          :class="{
            'is-selected': pendingTenantId === tenant.tenantId,
            'has-divider': index < filteredTenants.length - 1,
          }"
          hover-class="tenant-row--hover"
          @click="openTenant(tenant)"
        >
          <text class="tenant-name">{{ tenant.tenantName }}</text>
          <view
            v-if="pendingTenantId === tenant.tenantId"
            class="status-pill"
          >
            已选中
          </view>
          <view
            v-else
            class="switch-pill"
            hover-class="switch-pill--hover"
            @click.stop="switchTenant(tenant)"
          >
            切换
          </view>
        </view>
      </view>

      <!-- 空状态 -->
      <view v-else class="empty-state">
        <text class="empty-title">暂无匹配的工作空间</text>
        <text class="empty-sub">换个关键词搜索，或直接新建空间</text>
      </view>

    </scroll-view>

    <!-- 底部确认栏 -->
    <view class="footer-bar">
      <view
        class="confirm-btn"
        hover-class="confirm-btn--hover"
        @click="createTenant"
      >
        <text>新建空间</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import type { StockTenant } from '@/services/stock'

const authStore = useAuthStore()
const searchQuery = ref('')
const pendingTenantId = ref(authStore.currentTenant?.tenantId || '')

onShow(() => {
  pendingTenantId.value = authStore.currentTenant?.tenantId || ''
})

const filteredTenants = computed(() => {
  const keyword = searchQuery.value.trim().toLocaleLowerCase()
  if (!keyword) return authStore.tenants
  return authStore.tenants.filter(
    (tenant) =>
      tenant.tenantName.toLocaleLowerCase().includes(keyword) ||
      tenant.tenantId.toLocaleLowerCase().includes(keyword),
  )
})

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  searchQuery.value =
    typeof event.detail === 'string'
      ? event.detail
      : event.detail?.value ?? ''
}

function switchTenant(tenant: StockTenant) {
  authStore.switchTenant(tenant.tenantId)
  pendingTenantId.value = tenant.tenantId
  uni.showToast({ title: '空间已切换', icon: 'success' })
  uni.navigateBack()
}

function openTenant(tenant: StockTenant) {
  if (tenant.tenantId === authStore.currentTenant?.tenantId) {
    uni.navigateTo({ url: '/pages/tenant/detail/index' })
    return
  }
  switchTenant(tenant)
}

function createTenant() {
  uni.navigateTo({ url: '/pages/tenant/create/index' })
}
</script>

<style scoped>
.tenant-page {
  display: flex;
  height: 100vh;
  flex-direction: column;
  background: #f5f6f8;
  box-sizing: border-box;
}

/* 顶部搜索区 */
.top-bar {
  padding: 14rpx 24rpx 16rpx;
  background: #ffffff;
  border-bottom: 1rpx solid #eceef2;
  flex-shrink: 0;
}

.top-bar :deep(.van-search) {
  padding: 0;
}

.top-bar :deep(.van-search__content) {
  background: #f3f4f6;
}

/* 列表标题行 */
.list-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 26rpx 36rpx 12rpx;
  flex-shrink: 0;
}

.list-title {
  font-size: 24rpx;
  font-weight: 500;
  color: #6e7781;
}

.list-count {
  font-size: 23rpx;
  color: #8c959f;
}

/* 滚动列表区 */
.tenant-list {
  flex: 1;
  min-height: 0;
  padding: 0 28rpx 24rpx;
  box-sizing: border-box;
}

.group-panel {
  border-radius: 18rpx;
  background: #ffffff;
  border: 1rpx solid #ebedf0;
  overflow: hidden;
}

.tenant-row {
  display: flex;
  align-items: center;
  padding: 28rpx 26rpx;
  background: #ffffff;
}

.tenant-row.has-divider {
  border-bottom: 1rpx solid #f2f3f5;
}

.tenant-row--hover {
  background: #f8f9fa;
}

.tenant-row.is-selected {
  background: #f6f8fa;
}

.tenant-name {
  flex: 1;
  min-width: 0;
  margin-right: 20rpx;
  font-size: 29rpx;
  font-weight: 600;
  color: #1f2937;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.status-pill {
  padding: 8rpx 14rpx;
  border-radius: 10rpx;
  background: #e5e7eb;
  color: #374151;
  font-size: 20rpx;
  font-weight: 500;
  flex-shrink: 0;
}

.switch-pill {
  padding: 8rpx 18rpx;
  border: 1rpx solid #1684fc;
  border-radius: 10rpx;
  background: #ffffff;
  color: #1684fc;
  font-size: 22rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.switch-pill--hover {
  background: #edf5ff;
}

.tenant-role {
  font-size: 23rpx;
  color: #6b7280;
}

/* 空状态 */
.empty-state {
  padding: 72rpx 24rpx;
  border-radius: 18rpx;
  background: #ffffff;
  border: 1rpx solid #ebedf0;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.empty-title {
  font-size: 27rpx;
  font-weight: 500;
  color: #374151;
}

.empty-sub {
  margin-top: 8rpx;
  font-size: 23rpx;
  color: #8b929c;
}

/* 底部确认栏 */
.footer-bar {
  padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  background: #ffffff;
  border-top: 1rpx solid #eceef2;
  flex-shrink: 0;
}

.confirm-btn {
  height: 88rpx;
  border-radius: 12rpx;
  background: #1f2937;
  color: #ffffff;
  font-size: 28rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}

.confirm-btn--hover {
  opacity: 0.9;
}

.confirm-btn.is-disabled {
  background: #d1d5db;
  color: #ffffff;
}
</style>