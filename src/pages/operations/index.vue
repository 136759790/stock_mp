<template>
  <view class="page">
    <text class="page-title">出入库</text>
    <text class="page-subtitle">库存变动记录入口</text>

    <view class="operation-card">
      <view class="operation-row">
        <view>
          <text class="operation-title">入库</text>
          <text class="operation-description">登记物品、批次和存放位置</text>
        </view>
        <text class="status">待接入</text>
      </view>
      <view class="divider" />
      <view class="operation-row">
        <view>
          <text class="operation-title">出库</text>
          <text class="operation-description">选择批次和库位，登记出库数量</text>
        </view>
        <text class="status">待接入</text>
      </view>
    </view>

    <view class="section-heading">
      <text class="section-title">单据记录</text>
    </view>
    <view class="empty-card">
      <text class="empty-title">出入库单据功能待接入</text>
      <text class="empty-description">功能上线后，可在此查看单据状态和操作记录。</text>
    </view>
  </view>
</template>

<style scoped>
.page {
  min-height: 100vh;
  padding: 36rpx 32rpx;
  box-sizing: border-box;
}

.page-title,
.page-subtitle,
.operation-title,
.operation-description,
.section-title,
.empty-title,
.empty-description {
  display: block;
}

.page-title {
  font-size: 40rpx;
  font-weight: 700;
}

.page-subtitle {
  margin-top: 10rpx;
  color: #8a9099;
  font-size: 24rpx;
}

.operation-card,
.empty-card {
  margin-top: 28rpx;
  padding: 24rpx;
  border-radius: 20rpx;
  background: #fff;
}

.operation-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 100rpx;
}

.operation-title {
  font-size: 28rpx;
  font-weight: 600;
}

.operation-description,
.empty-description {
  margin-top: 8rpx;
  color: #8a9099;
  font-size: 22rpx;
}

.status {
  color: #969ba3;
  font-size: 22rpx;
}

.divider {
  height: 1rpx;
  background: #f1f2f4;
}

.section-heading {
  margin: 36rpx 4rpx 0;
}

.section-title {
  font-size: 30rpx;
  font-weight: 650;
}

.empty-card {
  display: flex;
  min-height: 180rpx;
  flex-direction: column;
  justify-content: center;
}

.empty-title {
  font-size: 26rpx;
  font-weight: 600;
}
</style>
