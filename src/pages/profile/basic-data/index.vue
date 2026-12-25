<template>
  <view class="page">
    <view class="intro-card">
      <text class="intro-title">基础数据</text>
      <text class="intro-description">统一维护商品资料中使用的分组与常用选项</text>
    </view>

    <view class="section-heading">
      <text class="section-title">商品资料</text>
    </view>
    <view class="menu-card">
      <view class="menu-row" hover-class="menu-row--hover" @click="openProductGroups">
        <view class="menu-icon">
          <van-icon name="apps-o" size="22px" color="#1f2937" />
        </view>
        <view class="menu-copy">
          <text class="menu-title">商品分组</text>
          <text class="menu-description">管理一级分组和子分组</text>
        </view>
        <van-icon name="arrow" size="16px" color="#a1a7b0" />
      </view>
      <view
        v-if="isAdmin"
        class="menu-row menu-row--divider"
        hover-class="menu-row--hover"
        @click="openProductVisibility"
      >
        <view class="menu-icon">
          <van-icon name="eye-o" size="22px" color="#1f2937" />
        </view>
        <view class="menu-copy">
          <text class="menu-title">员工商品信息可见范围</text>
          <text class="menu-description">设置员工可查看的商品资料字段</text>
        </view>
        <van-icon name="arrow" size="16px" color="#a1a7b0" />
      </view>
    </view>

    <view class="section-heading">
      <text class="section-title">仓库资料</text>
    </view>
    <view class="menu-card">
      <view class="menu-row" hover-class="menu-row--hover" @click="openWarehouses">
        <view class="menu-icon">
          <van-icon name="logistics" size="22px" color="#1f2937" />
        </view>
        <view class="menu-copy">
          <text class="menu-title">仓库管理</text>
          <text class="menu-description">管理仓库资料及仓库下的库位</text>
        </view>
        <van-icon name="arrow" size="16px" color="#a1a7b0" />
      </view>
    </view>

    <view class="section-heading">
      <text class="section-title">业务流程</text>
    </view>
    <view class="menu-card">
      <view class="menu-row" hover-class="menu-row--hover" @click="openApprovalSettings">
        <view class="menu-icon">
          <van-icon name="orders-o" size="22px" color="#1f2937" />
        </view>
        <view class="menu-copy">
          <text class="menu-title">流程设置</text>
          <text class="menu-description">配置入库、出库、调拨和盘点审批流程</text>
        </view>
        <van-icon name="arrow" size="16px" color="#a1a7b0" />
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')

function openProductGroups() {
  uni.navigateTo({ url: '/pages/product/category/index?mode=manage' })
}

function openProductVisibility() {
  if (!isAdmin.value) return
  uni.navigateTo({ url: '/pages/profile/product-visibility/index' })
}

function openWarehouses() {
  uni.navigateTo({ url: '/pages/profile/warehouses/index' })
}

function openApprovalSettings() {
  uni.navigateTo({ url: '/pages/profile/approval-settings/index' })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 32rpx 40rpx;
  box-sizing: border-box;
  background: #f5f7fa;
}

.intro-card,
.menu-card {
  border: 1rpx solid #edf0f5;
  border-radius: 20rpx;
  background: #ffffff;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
}

.intro-card {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 28rpx;
}

.intro-title {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.intro-description {
  color: #8a9099;
  font-size: 23rpx;
}

.section-heading {
  margin: 28rpx 4rpx 14rpx;
}

.section-title {
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 650;
}

.menu-card {
  padding: 0 20rpx;
}

.menu-row {
  display: flex;
  min-height: 112rpx;
  align-items: center;
  gap: 18rpx;
}

.menu-row--divider {
  border-top: 1rpx solid #f1f3f6;
}

.menu-row--hover {
  opacity: 0.75;
}

.menu-icon {
  display: flex;
  width: 68rpx;
  height: 68rpx;
  align-items: center;
  justify-content: center;
  border: 1rpx solid #e1e5eb;
  border-radius: 14rpx;
  background: #f8fafc;
  flex-shrink: 0;
}

.menu-copy {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 8rpx;
}

.menu-title {
  color: #20252b;
  font-size: 26rpx;
  font-weight: 700;
}

.menu-description {
  color: #969ba3;
  font-size: 22rpx;
}
</style>
