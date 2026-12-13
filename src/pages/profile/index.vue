<template>
  <view class="page">
    <view class="profile-card">
      <view class="avatar">我</view>
      <view>
        <text class="profile-title">我的</text>
        <text class="profile-description">
          {{ authStore.currentTenant?.tenantName || '尚未选择租户' }}
        </text>
      </view>
    </view>

    <view class="section-heading">
      <text class="section-title">租户与设置</text>
    </view>
    <view class="settings-card">
      <view v-for="item in settings" :key="item.title" class="setting-row">
        <view>
          <text class="setting-title">{{ item.title }}</text>
          <text class="setting-description">{{ item.description }}</text>
        </view>
        <text class="status">待接入</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()

const settings = [
  { title: '切换租户', description: '管理多个组织的库存空间' },
  { title: '成员与权限', description: '邀请成员并配置操作权限' },
  { title: '审批设置', description: '按需开启入库或出库审批' },
  { title: '提醒设置', description: '管理临期和库存不足提醒' },
]
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 36rpx 32rpx;
  box-sizing: border-box;
}

.profile-card,
.settings-card {
  border-radius: 20rpx;
  background: #fff;
}

.profile-card {
  display: flex;
  align-items: center;
  padding: 28rpx;
}

.avatar {
  display: flex;
  width: 84rpx;
  height: 84rpx;
  align-items: center;
  justify-content: center;
  margin-right: 20rpx;
  border-radius: 50%;
  background: #edf5ff;
  color: #1684fc;
  font-size: 32rpx;
  font-weight: 700;
}

.profile-title,
.profile-description,
.section-title,
.setting-title,
.setting-description {
  display: block;
}

.profile-title {
  font-size: 30rpx;
  font-weight: 650;
}

.profile-description,
.setting-description {
  margin-top: 8rpx;
  color: #8a9099;
  font-size: 22rpx;
}

.section-heading {
  margin: 36rpx 4rpx 18rpx;
}

.section-title {
  font-size: 30rpx;
  font-weight: 650;
}

.settings-card {
  padding: 0 24rpx;
}

.setting-row {
  display: flex;
  min-height: 112rpx;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1rpx solid #f1f2f4;
}

.setting-row:last-child {
  border-bottom: 0;
}

.setting-title {
  font-size: 26rpx;
  font-weight: 600;
}

.status {
  margin-left: 16rpx;
  color: #969ba3;
  font-size: 22rpx;
}
</style>
