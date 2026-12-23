<template>
  <view class="page">
    <view v-if="!loading && !errorMessage" class="summary-card">
      <view class="summary-copy">
        <text class="product-name">{{ productName || '商品' }}</text>
        <text class="sku-name">{{ skuName || '当前规格' }}</text>
      </view>
      <view class="summary-stock">
        <text class="summary-label">批次可用库存</text>
        <text class="summary-value">
          {{ totalQuantity }}<text v-if="unit" class="summary-unit"> {{ unit }}</text>
        </text>
        <text class="summary-batches">{{ batches.length }} 个有库存批次</text>
      </view>
    </view>

    <view v-if="errorMessage" class="state-card state-card--error">
      <text class="state-title">库存加载失败</text>
      <text class="state-message">{{ errorMessage }}</text>
      <view class="retry-button" hover-class="retry-button--hover" @click="loadBatches">
        重试
      </view>
    </view>

    <view v-else-if="!loading && batches.length" class="batch-list">
      <view v-for="batch in batches" :key="batch.batchId" class="batch-card">
        <view class="batch-header">
          <view class="batch-title-wrap">
            <text class="batch-title">{{ batch.batchNo || '未编号批次' }}</text>
            <text class="batch-warehouse">{{ batch.warehouse || '未记录仓库' }}</text>
          </view>
          <view class="batch-quantity">
            <text class="batch-quantity-value">{{ batch.remainingQuantity }}</text>
            <text v-if="unit" class="batch-unit">{{ unit }}</text>
          </view>
        </view>
        <view class="batch-meta">
          <text>入库日期：{{ batch.inboundDate || formatBatchDate(batch.createdAt) }}</text>
          <view v-if="batch.expiryDate" class="batch-expiry">
            <text>到期日期：{{ batch.expiryDate }}</text>
            <text v-if="isNearExpiry(batch)" class="near-expiry-badge">临期</text>
          </view>
        </view>
      </view>
    </view>

    <view v-else-if="!loading" class="state-card empty-state">
      <text class="empty-mark">∅</text>
      <text class="state-title">暂无可用批次</text>
      <text class="state-message">该 SKU 当前没有剩余库存</text>
    </view>

    <view v-if="loading" class="loading-mask">
      <view class="loading-card">
        <van-loading type="spinner" size="24px" color="#1684fc" />
        <text>正在加载 SKU 批次库存...</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { listStockBatches, type StockBatch } from '@/services/stock'

const authStore = useAuthStore()
const productId = ref('')
const skuId = ref('')
const productName = ref('')
const skuName = ref('')
const unit = ref('')
const requiresExpiry = ref(false)
const expiryWarningDays = ref(15)
const batches = ref<StockBatch[]>([])
const loading = ref(false)
const errorMessage = ref('')
const totalQuantity = computed(() =>
  batches.value.reduce((total, batch) => total + batch.remainingQuantity, 0),
)

onLoad((options) => {
  productId.value = decodeOption(options?.id)
  skuId.value = decodeOption(options?.skuId)
  skuName.value = decodeOption(options?.skuName)
  productName.value = decodeOption(options?.productName)
  unit.value = decodeOption(options?.unit)
  requiresExpiry.value = options?.requiresExpiry === 'true'
  const warningDays = Number(options?.expiryWarningDays)
  expiryWarningDays.value =
    Number.isSafeInteger(warningDays) && warningDays >= 1 && warningDays <= 3650
      ? warningDays
      : 15
  uni.setNavigationBarTitle({ title: `${skuName.value || 'SKU'}批次库存` })
  void loadBatches()
})

function decodeOption(value: unknown): string {
  if (typeof value !== 'string') return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

async function loadBatches() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !productId.value || !skuId.value) {
    errorMessage.value = '商品或规格信息无效'
    return
  }
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await listStockBatches(tenantId, {
      productId: productId.value,
      skuId: skuId.value,
    })
    batches.value = result.batches
      .filter((batch) =>
        batch.productId === productId.value &&
        batch.skuId === skuId.value &&
        batch.status === 'active' &&
        batch.remainingQuantity > 0,
      )
      .sort((first, second) => second.createdAt - first.createdAt)
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'SKU 批次库存加载失败'
  } finally {
    loading.value = false
  }
}

function formatBatchDate(timestamp: number): string {
  if (!timestamp) return '未知'
  const value = new Date(timestamp)
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
}

function isNearExpiry(batch: StockBatch): boolean {
  if (!requiresExpiry.value || !batch.expiryDate) return false
  const today = getLocalDateString()
  return batch.expiryDate >= today &&
    batch.expiryDate <= getLocalDateString(expiryWarningDays.value)
}

function getLocalDateString(daysFromToday = 0): string {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + daysFromToday)
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(32rpx + env(safe-area-inset-bottom));
  background: #f5f6f8;
  box-sizing: border-box;
}

.summary-card,
.batch-card,
.state-card {
  border: 1rpx solid #e8ebef;
  border-radius: 16rpx;
  background: #ffffff;
}

.summary-card {
  padding: 24rpx;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
}

.summary-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.product-name {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
  word-break: break-word;
}

.sku-name {
  color: #6b7280;
  font-size: 23rpx;
}

.summary-stock {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4rpx;
  flex-shrink: 0;
}

.summary-label,
.summary-batches {
  color: #8b929c;
  font-size: 20rpx;
}

.summary-value {
  color: #0f766e;
  font-size: 34rpx;
  font-weight: 700;
}

.summary-unit {
  font-size: 22rpx;
  font-weight: 500;
}

.batch-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin-top: 18rpx;
}

.batch-card {
  padding: 20rpx;
}

.batch-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.batch-title-wrap {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.batch-title {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
  word-break: break-word;
}

.batch-warehouse {
  color: #8b929c;
  font-size: 21rpx;
}

.batch-quantity {
  display: flex;
  align-items: baseline;
  gap: 6rpx;
  flex-shrink: 0;
}

.batch-quantity-value {
  color: #0f766e;
  font-size: 30rpx;
  font-weight: 700;
}

.batch-unit {
  color: #6b7280;
  font-size: 21rpx;
}

.batch-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx 20rpx;
  margin-top: 16rpx;
  padding-top: 14rpx;
  border-top: 1rpx solid #f0f1f3;
  color: #8b929c;
  font-size: 21rpx;
}

.batch-expiry {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.near-expiry-badge {
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  background: #fff7ed;
  color: #c2410c;
  font-size: 20rpx;
  font-weight: 600;
}

.state-card {
  margin-top: 18rpx;
  padding: 36rpx 24rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12rpx;
  text-align: center;
}

.state-card--error {
  color: #dc2626;
}

.state-title {
  color: #374151;
  font-size: 25rpx;
  font-weight: 600;
}

.state-message {
  color: #8b929c;
  font-size: 22rpx;
  word-break: break-word;
}

.retry-button {
  min-width: 160rpx;
  min-height: 68rpx;
  margin-top: 8rpx;
  padding: 0 24rpx;
  border-radius: 12rpx;
  background: #1f2937;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 23rpx;
  font-weight: 600;
}

.retry-button--hover {
  opacity: 0.88;
}

.empty-state {
  margin-top: 18rpx;
  padding: 72rpx 24rpx;
}

.empty-mark {
  color: #9ca3af;
  font-size: 40rpx;
}

.loading-mask {
  position: fixed;
  inset: 0;
  z-index: 20;
  background: rgba(15, 23, 42, 0.18);
  display: flex;
  align-items: center;
  justify-content: center;
}

.loading-card {
  min-width: 300rpx;
  padding: 32rpx;
  border-radius: 16rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16rpx;
  color: #4b5563;
  font-size: 23rpx;
}
</style>
