<template>
  <view class="agreement-page">
    <view class="agreement-card">
      <text class="agreement-title">用户协议</text>
      <text class="agreement-updated">更新日期：2026年12月22日</text>

      <view class="agreement-section">
        <text class="section-title">一、协议适用</text>
        <text class="section-content">欢迎使用口袋库管大师（以下简称“本小程序”）。使用本小程序前，请您仔细阅读并充分理解本协议。您开始使用、登录或继续使用本小程序，即表示您已阅读并同意接受本协议的约束。</text>
      </view>

      <view class="agreement-section">
        <text class="section-title">二、服务说明</text>
        <text class="section-content">本小程序用于库存、商品、入库、出库、套餐、盘点、调拨、打印及相关工作空间管理。具体功能可能根据您的权限、设备兼容性和服务状态有所不同。本小程序不保证所有功能在任何设备、网络或系统环境下均可正常使用。</text>
      </view>

      <view class="agreement-section">
        <text class="section-title">三、账号与工作空间</text>
        <text class="section-content">您应妥善保管账号及工作空间权限，不得冒用、借用他人身份或进行未经授权的操作。您应确保录入、上传和共享的信息真实、合法、准确，并对您在工作空间内的操作和数据负责。</text>
      </view>

      <view class="agreement-section">
        <text class="section-title">四、使用规范</text>
        <text class="section-content">您不得利用本小程序从事违法违规活动，不得干扰系统正常运行，不得未经授权访问、篡改、删除、传播其他用户或工作空间的数据，也不得以任何方式规避安全、权限或使用限制。</text>
      </view>

      <view class="agreement-section">
        <text class="section-title">五、数据与设备</text>
        <text class="section-content">库存及业务数据以您所使用的云服务、工作空间和网络环境为准。您应自行做好重要数据备份。使用蓝牙打印、扫码、图片上传等功能时，需遵循设备权限和相关系统提示，并确认所连接设备及网络环境安全。</text>
      </view>

      <view class="agreement-section">
        <text class="section-title">六、责任与风险</text>
        <text class="section-content">您应根据实际库存业务核对数据、审批流程和打印结果。本小程序不替代您在采购、销售、盘点、调拨等业务中的管理责任。因网络故障、设备兼容、第三方服务、操作失误或不可抗力造成的损失，在法律允许范围内，本小程序运营方不承担超出相应责任限制的责任。</text>
      </view>

      <view class="agreement-section">
        <text class="section-title">七、服务变更与终止</text>
        <text class="section-content">运营方可根据业务和安全需要调整、暂停或终止部分或全部功能，并在合理范围内更新本协议。对于严重违反本协议、危害系统安全或侵犯他人合法权益的行为，运营方有权限制或终止相关账号或工作空间的使用。</text>
      </view>

      <view class="agreement-section">
        <text class="section-title">八、协议更新与联系我们</text>
        <text class="section-content">本协议可能因功能或运营需要适时更新。更新后的协议将在小程序内展示。若您对本协议或本小程序有疑问，可通过“我的—联系我们”中的微信客服与我们沟通。</text>
      </view>

      <text class="agreement-footer">口袋库管大师</text>
    </view>
  </view>
</template>

<style scoped>
.agreement-page {
  min-height: 100vh;
  padding: 24rpx;
  background: #f5f6f8;
  box-sizing: border-box;
}

.agreement-card {
  padding: 32rpx;
  border: 1rpx solid #edf0f5;
  border-radius: 20rpx;
  background: #fff;
}

.agreement-title,
.agreement-updated,
.section-title,
.section-content,
.agreement-footer {
  display: block;
}

.agreement-title {
  color: #1f2937;
  font-size: 38rpx;
  font-weight: 700;
  text-align: center;
}

.agreement-updated {
  margin-top: 12rpx;
  color: #9ca3af;
  font-size: 22rpx;
  text-align: center;
}

.agreement-section {
  margin-top: 30rpx;
}

.section-title {
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
}

.section-content {
  margin-top: 12rpx;
  color: #4b5563;
  font-size: 26rpx;
  line-height: 1.75;
  text-align: justify;
}

.agreement-footer {
  margin-top: 36rpx;
  color: #9ca3af;
  font-size: 22rpx;
  text-align: center;
}
</style>
