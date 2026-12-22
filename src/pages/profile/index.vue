<template>
  <view class="page">
    <view class="profile-card" hover-class="profile-card--hover" @click="openProfileDetail">
      <image v-if="profileAvatarUrl" class="avatar avatar-image" :src="profileAvatarUrl" mode="aspectFill" />
      <view v-else class="avatar">我</view>
      <view class="profile-copy">
        <text class="profile-title">{{ profileName }}</text>
        <view class="profile-meta">
          <text class="role-tag">{{ profileRole }}</text>
        </view>
      </view>
      <van-icon name="arrow" size="18px" color="#a1a7b0" />
    </view>

    <view class="section-heading">
      <text class="section-title">空间与权限</text>
    </view>
    <view class="menu-card">
      <view class="menu-row" @click="showTenantPicker">
        <view class="menu-icon blue">
          <van-icon name="wap-home-o" size="21px" color="#1f2937" />
        </view>
        <text class="menu-title">当前空间</text>
        <view class="menu-trailing">
          <text class="menu-value">{{ authStore.currentTenant?.tenantName || '未选择' }}</text>
          <van-icon name="arrow" size="16px" color="#a1a7b0" />
        </view>
      </view>
      <view class="menu-row" @click="openStaffList">
        <view class="menu-icon blue">
          <van-icon name="friends-o" size="21px" color="#1f2937" />
        </view>
        <text class="menu-title">员工设置</text>
        <van-icon name="arrow" size="16px" color="#a1a7b0" />
      </view>
      <view class="menu-row" @click="openRoleSettings">
        <view class="menu-icon blue">
          <van-icon name="manager-o" size="21px" color="#1f2937" />
        </view>
        <text class="menu-title">角色设置</text>
        <van-icon name="arrow" size="16px" color="#a1a7b0" />
      </view>
    </view>

    <view class="section-heading">
      <text class="section-title">基础数据</text>
    </view>
    <view class="menu-card">
      <view class="menu-row" @click="openBasicData">
        <view class="menu-icon blue">
          <van-icon name="apps-o" size="21px" color="#1f2937" />
        </view>
        <text class="menu-title">基础数据设置</text>
        <view class="menu-trailing">
          <text class="menu-value">商品分组等</text>
          <van-icon name="arrow" size="16px" color="#a1a7b0" />
        </view>
      </view>
    </view>

    <view class="section-heading">
      <text class="section-title">外设与说明</text>
    </view>
    <view class="menu-card">
      <view class="menu-row" @click="openPrintSettings">
        <view class="menu-icon blue">
          <van-icon name="edit" size="21px" color="#1f2937" />
        </view>
        <text class="menu-title">打印设置</text>
        <view class="menu-trailing">
          <text class="menu-value">纸张、联次</text>
          <van-icon name="arrow" size="16px" color="#a1a7b0" />
        </view>
      </view>
      <view class="menu-row" @click="openPrinterSettings">
        <view class="menu-icon blue">
          <van-icon name="edit" size="21px" color="#1f2937" />
        </view>
        <text class="menu-title">打印机设置</text>
        <view class="menu-trailing">
          <text class="menu-value">{{ printerStatus }}</text>
          <van-icon name="arrow" size="16px" color="#a1a7b0" />
        </view>
      </view>
      <view class="menu-row" @click="openUserAgreement">
        <view class="menu-icon blue">
          <van-icon name="comment-o" size="21px" color="#1f2937" />
        </view>
        <text class="menu-title">用户协议</text>
        <view class="menu-trailing">
          <text class="menu-value">查看</text>
          <van-icon name="arrow" size="16px" color="#a1a7b0" />
        </view>
      </view>
      <button class="menu-row menu-row--contact" open-type="contact">
        <view class="menu-icon blue">
          <van-icon name="service-o" size="21px" color="#1f2937" />
        </view>
        <text class="menu-title">联系我们</text>
        <view class="menu-trailing">
          <text class="menu-value">微信客服</text>
          <van-icon name="arrow" size="16px" color="#a1a7b0" />
        </view>
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const printerStatus = ref('未设置')
onShow(() => {
  const stored = uni.getStorageSync('stock-printer-device') as unknown
  printerStatus.value =
    typeof stored === 'object'
    && stored !== null
    && typeof (stored as { deviceId?: unknown }).deviceId === 'string'
      ? '已设置'
      : '未设置'
})
const profileName = computed(() => authStore.profileName || '微信用户')
const profileAvatarUrl = computed(() => authStore.profileAvatarTempUrl)
const profileRole = computed(() =>
  authStore.currentTenant?.role === 'admin' ? '管理员' : '普通用户',
)
const profileTenantName = computed(
  () => authStore.currentTenant?.tenantName || '尚未选择租户',
)

function showTenantPicker() {
  uni.navigateTo({ url: '/pages/tenant/detail/index' })
}

function openStaffList() {
  uni.navigateTo({ url: '/pages/tenant/staff/index' })
}

function openRoleSettings() {
  if (authStore.currentTenant?.role !== 'admin') {
    uni.showToast({ title: '仅管理员可以设置角色', icon: 'none' })
    return
  }
  uni.navigateTo({ url: '/pages/tenant/roles/index' })
}

function openBasicData() {
  uni.navigateTo({ url: '/pages/profile/basic-data/index' })
}

function openPrintSettings() {
  uni.navigateTo({ url: '/pages/stock/print-settings/index' })
}

function openPrinterSettings() {
  uni.navigateTo({ url: '/pages/stock/printer-settings/index' })
}

function openUserAgreement() {
  uni.navigateTo({ url: '/pages/profile/user-agreement/index' })
}

function showComingSoon(title: string) {
  uni.showToast({ title: `${title}正在接入`, icon: 'none' })
}

function openProfileDetail() {
  uni.navigateTo({ url: '/pages/profile/detail/index' })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 32rpx 40rpx;
  box-sizing: border-box;
  background: #f5f7fa;
}

.profile-card,
.menu-card {
  border-radius: 20rpx;
  background: #fff;
}

.profile-card {
  display: flex;
  align-items: center;
  padding: 28rpx;
  border: 1rpx solid #edf0f5;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
}

.profile-card--hover {
  background: #f9fbff;
}

.profile-copy {
  flex: 1;
  min-width: 0;
}

.avatar {
  display: flex;
  width: 84rpx;
  height: 84rpx;
  align-items: center;
  justify-content: center;
  margin-right: 20rpx;
  border-radius: 16rpx;
  background: #edf5ff;
  color: #1684fc;
  font-size: 32rpx;
  font-weight: 700;
}

.avatar-image {
  object-fit: cover;
  overflow: hidden;
}

.profile-title {
  display: block;
  color: #1f2937;
  font-size: 34rpx;
  font-weight: 700;
}

.profile-meta {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 10rpx;
}

.role-tag {
  flex-shrink: 0;
  padding: 6rpx 14rpx;
  border: 1rpx solid #b8d7ff;
  border-radius: 10rpx;
  background: #edf5ff;
  color: #4b5c70;
  font-size: 22rpx;
  line-height: 1;
}

.profile-description {
  display: block;
  overflow: hidden;
  color: #8a9099;
  font-size: 22rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.section-heading {
  margin: 28rpx 4rpx 14rpx;
}

.section-title {
  display: block;
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 650;
}

.menu-card {
  padding: 0 20rpx;
  border: 1rpx solid #edf0f5;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
}

.menu-row {
  display: flex;
  min-height: 112rpx;
  align-items: center;
  border-bottom: 1rpx solid #f1f2f4;
}

.menu-row--contact {
  width: 100%;
  padding: 0;
  border-top: 0;
  border-right: 0;
  border-left: 0;
  background: transparent;
  box-sizing: border-box;
  text-align: left;
}

.menu-row--contact::after {
  border: 0;
}

.menu-row:last-child {
  border-bottom: 0;
}

.menu-icon {
  display: flex;
  width: 68rpx;
  height: 68rpx;
  align-items: center;
  justify-content: center;
  margin-right: 18rpx;
  border: 1rpx solid #e1e5eb;
  border-radius: 14rpx;
  background: #f8fafc;
  flex-shrink: 0;
}

.menu-title {
  flex: 1;
  min-width: 0;
  color: #20252b;
  font-size: 26rpx;
  font-weight: 700;
}

.menu-trailing {
  display: flex;
  align-items: center;
  gap: 10rpx;
  max-width: 260rpx;
  flex-shrink: 0;
}

.menu-value {
  overflow: hidden;
  color: #969ba3;
  font-size: 23rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
