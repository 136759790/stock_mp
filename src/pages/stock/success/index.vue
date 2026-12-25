<template>
  <view class="success-page">
    <view class="success-card">
      <view class="success-icon">✓</view>
      <text class="success-title">{{ stockTypeLabel }}成功</text>
      <text class="success-desc">{{ title || stockTypeLabel + '单据已保存' }}</text>

      <view class="summary">
        <view class="summary-row">
          <text class="summary-label">单据日期</text>
          <text class="summary-value">{{ date }}</text>
        </view>
        <view class="summary-row">
          <text class="summary-label">{{ stockType === 'inbound' ? '存放仓库' : '出货仓库' }}</text>
          <text class="summary-value">{{ warehouse || '未设置' }}</text>
        </view>
        <view v-if="supplier" class="summary-row">
          <text class="summary-label">{{ stockType === 'inbound' ? '供应商' : '客户' }}</text>
          <text class="summary-value">{{ supplier }}</text>
        </view>
        <view class="summary-row">
          <text class="summary-label">{{ packageMode ? '套餐数量' : '商品数量' }}</text>
          <text class="summary-value">
            {{ count }} 种，共 {{ total }} {{ packageMode ? '套' : '件' }}
          </text>
        </view>
      </view>
    </view>

    <view class="menu-grid">
      <view class="menu-item" hover-class="menu-item--hover" @click="createAnother">
        <text class="menu-icon">＋</text>
        <text class="menu-title">再来一单</text>
      </view>
      <view class="menu-item" hover-class="menu-item--hover" @click="copyForPrint">
        <text class="menu-icon">▣</text>
        <text class="menu-title">打印单据</text>
      </view>
      <button class="menu-item menu-share" hover-class="menu-item--hover" open-type="share">
        <text class="menu-icon">↗</text>
        <text class="menu-title">分享给客户</text>
      </button>
      <view class="menu-item" hover-class="menu-item--hover" @click="viewRecords">
        <text class="menu-icon">≡</text>
        <text class="menu-title">查看单据</text>
      </view>
      <view class="menu-item" hover-class="menu-item--hover" @click="copySummary">
        <text class="menu-icon">▢</text>
        <text class="menu-title">复制摘要</text>
      </view>
      <view class="menu-item" hover-class="menu-item--hover" @click="goHome">
        <text class="menu-icon">⌂</text>
        <text class="menu-title">返回首页</text>
      </view>
    </view>

    <view class="back-button" hover-class="back-button--hover" @click="goBack">
      返回
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app'

type StockType = 'inbound' | 'outbound'

const stockType = ref<StockType>('inbound')
const recordId = ref('')
const title = ref('')
const date = ref('')
const warehouse = ref('')
const supplier = ref('')
const count = ref('0')
const total = ref('0')
const packageMode = ref(false)

const stockTypeLabel = computed(() =>
  stockType.value === 'outbound' ? '出库' : '入库',
)

onLoad((options) => {
  stockType.value = options?.type === 'outbound' ? 'outbound' : 'inbound'
  recordId.value = decode(options?.recordId)
  title.value = decode(options?.title)
  date.value = decode(options?.date)
  warehouse.value = decode(options?.warehouse)
  supplier.value = decode(options?.supplier)
  count.value = decode(options?.count) || '0'
  total.value = decode(options?.total) || '0'
  packageMode.value = options?.packageMode === '1'
})

function decode(value: unknown) {
  if (typeof value !== 'string') return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function summaryText() {
  return [
    `${stockTypeLabel.value}单据：${title.value}`,
    `日期：${date.value}`,
    `仓库：${warehouse.value || '未设置'}`,
    supplier.value ? `${stockType.value === 'inbound' ? '供应商' : '客户'}：${supplier.value}` : '',
    `${packageMode.value ? '套餐' : '商品'}：${count.value}种，共${total.value}${packageMode.value ? '套' : '件'}`,
  ].filter(Boolean).join('\n')
}

function copySummary() {
  uni.setClipboardData({
    data: summaryText(),
    success: () => uni.showToast({ title: '摘要已复制', icon: 'success' }),
  })
}

function copyForPrint() {
  uni.setClipboardData({
    data: summaryText(),
    success: () => uni.showModal({
      title: '打印单据',
      content: '单据文本已复制，可发送到已连接的打印设备或打印机。',
      showCancel: false,
      confirmText: '知道了',
    }),
  })
}

onShareAppMessage(() => ({
  title: `${stockTypeLabel.value}成功：${title.value}`,
  path: `/pages/stock/success/index?type=${stockType.value}&recordId=${encodeURIComponent(recordId.value)}&title=${encodeURIComponent(title.value)}&date=${encodeURIComponent(date.value)}&warehouse=${encodeURIComponent(warehouse.value)}&supplier=${encodeURIComponent(supplier.value)}&count=${encodeURIComponent(count.value)}&total=${encodeURIComponent(total.value)}${packageMode.value ? '&packageMode=1' : ''}`,
}))

function createAnother() {
  if (stockType.value === 'outbound') {
    uni.redirectTo({
      url: packageMode.value
        ? '/pages/stock/outbound/index?mode=package'
        : '/pages/stock/outbound/index',
    })
    return
  }

  uni.redirectTo({
    url: `/pages/stock/inbound/index${recordId.value ? `?copyFrom=${encodeURIComponent(recordId.value)}` : ''}`,
  })
}

function viewRecords() {
  uni.switchTab({ url: '/pages/operations/index' })
}

function goHome() {
  uni.reLaunch({ url: '/pages/home/index' })
}

function goBack() {
  uni.navigateBack({
    fail: () => uni.reLaunch({ url: '/pages/home/index' }),
  })
}
</script>

<style scoped>
.success-page {
  min-height: 100vh;
  padding: 48rpx 32rpx 40rpx;
  background: #f4f4f5;
  box-sizing: border-box;
}
.success-card {
  border-radius: 18rpx;
  background: #fff;
  padding: 48rpx 32rpx 24rpx;
  text-align: center;
  box-sizing: border-box;
}
.success-icon {
  width: 112rpx;
  height: 112rpx;
  margin: 0 auto 24rpx;
  border-radius: 50%;
  background: #dcfce7;
  color: #16a34a;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 64rpx;
  font-weight: 700;
}
.success-title,
.success-desc {
  display: block;
}
.success-title {
  color: #18181b;
  font-size: 38rpx;
  font-weight: 700;
}
.success-desc {
  margin-top: 10rpx;
  color: #71717a;
  font-size: 26rpx;
}
.summary {
  margin-top: 36rpx;
  border-top: 1rpx solid #e4e4e7;
  text-align: left;
}
.summary-row {
  min-height: 82rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  border-bottom: 1rpx solid #e4e4e7;
}
.summary-label {
  flex-shrink: 0;
  color: #71717a;
  font-size: 24rpx;
}
.summary-value {
  color: #18181b;
  font-size: 24rpx;
  text-align: right;
}
.menu-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16rpx;
  margin-top: 24rpx;
}
.menu-item {
  height: 150rpx;
  border: 0;
  border-radius: 18rpx;
  background: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  color: #18181b;
  box-sizing: border-box;
}
.menu-share {
  margin: 0;
  padding: 0;
  font-family: inherit;
  line-height: normal;
}
.menu-share::after {
  border: 0;
}
.menu-item--hover {
  background: #f8fafc;
}
.menu-icon {
  color: #71717a;
  font-size: 40rpx;
  font-weight: 700;
  line-height: 1;
}
.menu-title {
  font-size: 24rpx;
  font-weight: 600;
}
.back-button {
  height: 88rpx;
  margin-top: 24rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 14rpx;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #18181b;
  font-size: 28rpx;
  font-weight: 600;
}
.back-button--hover {
  background: #f8fafc;
}
</style>
