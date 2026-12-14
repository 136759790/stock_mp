<template>
  <view class="detail-page">
    <view class="header-card">
      <view class="top-actions">
        <text class="header-title">空间详情</text>
        <view
          class="edit-pill"
          @click="startEdit"
        >
          <text>编辑资料</text>
        </view>
      </view>
      <view class="header-main">
        <view class="tenant-avatar-wrap" @click="previewAvatar">
          <image
            v-if="previewTenantAvatarUrl"
            class="tenant-avatar tenant-avatar-image"
            :src="previewTenantAvatarUrl"
            mode="aspectFill"
          />
          <view v-else class="tenant-avatar tenant-avatar-fallback">
            <van-icon name="shop-o" size="44rpx" color="#71717a" />
          </view>
        </view>
        <view class="tenant-copy">
          <text class="tenant-label">当前工作空间</text>
          <text class="tenant-name">{{ tenantName || '未选择空间' }}</text>
        </view>
      </view>
    </view>

    <view class="section-title">空间信息</view>
    <view class="form-panel">
      <view class="form-row">
        <text class="form-label">空间名称</text>
        <text class="form-value">{{ tenantName || '未选择空间' }}</text>
      </view>
      <view class="form-row form-row-last">
        <text class="form-label">我的角色</text>
        <text class="form-value">{{ roleLabel }}</text>
      </view>
    </view>

    <view class="footer-bar">
      <view class="footer-button switch-button" @click="openSwitch">
        <text>切换空间</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
const authStore = useAuthStore()
const tenantName = ref(authStore.currentTenant?.tenantName || '')

const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')
const roleLabel = computed(() =>
  isAdmin.value ? '管理员' : '普通成员',
)
const previewTenantAvatarUrl = computed(
  () =>
    (authStore.currentTenant
      ? authStore.tenantAvatarTempUrls[authStore.currentTenant.tenantId]
      : '') ||
    '',
)

onShow(() => {
  tenantName.value = authStore.currentTenant?.tenantName || ''
  void authStore.resolveTenantAvatarTempUrls()
})

function startEdit() {
  if (!isAdmin.value) {
    uni.showToast({ title: '仅管理员可以编辑空间资料', icon: 'none' })
    return
  }
  uni.navigateTo({ url: '/pages/tenant/create/index?mode=edit' })
}
function previewAvatar() {
  const url = previewTenantAvatarUrl.value
  if (!url) {
    uni.showToast({ title: '当前没有可预览的头像', icon: 'none' })
    return
  }
  uni.previewImage({ current: url, urls: [url] })
}

function openSwitch() {
  uni.navigateTo({ url: '/pages/tenant/select/index' })
}
</script>

<style scoped>
.detail-page {
  display: flex;
  height: 100vh;
  box-sizing: border-box;
  flex-direction: column;
  background: #f5f6f8;
}

.header-card {
  margin: 24rpx 28rpx 16rpx;
  padding: 34rpx 28rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 18rpx;
  background: #18181b;
}

.top-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24rpx;
}

.header-title {
  color: #a1a1aa;
  font-size: 24rpx;
  font-weight: 600;
}

.edit-pill {
  height: 58rpx;
  min-width: 132rpx;
  padding: 0 24rpx;
  border: 2rpx solid rgba(255, 255, 255, 0.55);
  border-radius: 12rpx;
  background: #ffffff;
  color: #18181b;
  font-size: 24rpx;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.header-main {
  display: flex;
  align-items: center;
}

.tenant-avatar {
  width: 84rpx;
  height: 84rpx;
  border-radius: 16rpx;
  background: #ffffff;
  color: #18181b;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 34rpx;
  font-weight: 700;
}

.tenant-avatar-wrap {
  position: relative;
  width: 84rpx;
  height: 84rpx;
  margin-right: 22rpx;
  flex-shrink: 0;
}

.tenant-avatar-image {
  display: block;
  overflow: hidden;
}

.tenant-avatar-cam {
  position: absolute;
  right: -12rpx;
  bottom: -12rpx;
  width: 40rpx;
  height: 40rpx;
  margin: 0;
  padding: 0;
  border: 2rpx solid #ffffff;
  border-radius: 12rpx;
  background: #ffffff;
  color: #18181b;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28rpx;
  line-height: 1;
}

.tenant-copy {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 8rpx;
}

.tenant-label {
  color: #a1a1aa;
  font-size: 22rpx;
}

.tenant-name {
  overflow: hidden;
  color: #ffffff;
  font-size: 32rpx;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.section-title {
  padding: 12rpx 36rpx;
  color: #6e7781;
  font-size: 24rpx;
  font-weight: 500;
}

.form-panel {
  margin: 0 28rpx;
  overflow: hidden;
  border: 1rpx solid #e4e4e7;
  border-radius: 12rpx;
  background: #ffffff;
}

.form-row {
  min-height: 104rpx;
  display: flex;
  align-items: center;
  padding: 18rpx 20rpx;
  box-sizing: border-box;
  border-bottom: 1rpx solid #f0f1f3;
}

.form-row-last {
  border-bottom: 0;
}

.form-label {
  width: 180rpx;
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.form-value {
  flex: 1;
  min-width: 0;
  color: #1f2937;
  font-size: 27rpx;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.form-input {
  flex: 1;
  height: 68rpx;
  padding: 0 18rpx;
  border: 1rpx solid #d4d4d8;
  border-radius: 10rpx;
  background: #ffffff;
  color: #1f2937;
  font-size: 27rpx;
  text-align: right;
  box-sizing: border-box;
}

.form-error {
  margin: 18rpx 32rpx 0;
  padding: 18rpx 20rpx;
  border: 1rpx solid #fecaca;
  border-radius: 12rpx;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 23rpx;
}

.footer-bar {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  margin-top: auto;
  padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #ffffff;
  flex-shrink: 0;
}

.footer-button {
  height: 88rpx;
  border-radius: 12rpx;
  font-size: 28rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.save-button,
.switch-button {
  border: 1rpx solid #18181b;
  background: #18181b;
  color: #ffffff;
}

.edit-button,
.cancel-button {
  border: 1rpx solid #e4e4e7;
  background: #ffffff;
  color: #09090b;
}
</style>
