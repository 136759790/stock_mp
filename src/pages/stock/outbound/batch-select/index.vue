<template>
  <view class="batch-select-page">
    <view class="product-summary">
      <text class="product-name">{{ productName || '商品批次' }}</text>
      <text class="summary-line">仓库：{{ warehouseName || '未选择' }}</text>
      <text class="summary-line">最多可选 {{ selectionLimit }} 件 · 当前已选 {{ selectedTotal }} 件</text>
      <text class="summary-line">
        确认后将按已选批次数量覆盖原{{ isTransferFlow ? '调拨' : '出库' }}数量
      </text>
      <text v-if="availableTotal < maxQuantity" class="summary-warning">
        当前仓库批次库存不足，最多可选 {{ selectionLimit }} 件
      </text>
    </view>

    <scroll-view v-if="!loading && !errorMessage && batches.length" scroll-y class="batch-list">
      <view v-for="batch in batches" :key="batch.batchId" class="batch-row">
        <view class="batch-info">
          <text class="batch-number">批次 {{ batch.batchNo || '未编号' }}</text>
          <text v-if="locationManagementEnabled" class="batch-date">
            库位 {{ batch.locationName || '未分配库位' }}
          </text>
          <text class="batch-date">入库 {{ batch.inboundDate || formatBatchDate(batch.createdAt) }}</text>
          <text v-if="batch.expiryDate" class="batch-date">到期 {{ batch.expiryDate }}</text>
          <text class="batch-stock">剩余 {{ batch.remainingQuantity }} 件</text>
        </view>
        <view class="batch-stepper">
          <view class="step-button" :class="{ disabled: !selectedQuantity(batch) }"
            @click="adjustBatchQuantity(batch, -1)">−</view>
          <input class="quantity-input" type="number" :value="selectedQuantity(batch)"
            @input="handleQuantityInput(batch, $event)" />
          <view class="step-button step-button--add"
            :class="{ disabled: selectedQuantity(batch) >= batch.remainingQuantity || selectedTotal >= selectionLimit }"
            @click="adjustBatchQuantity(batch, 1)">＋</view>
        </view>
      </view>
    </scroll-view>

    <view v-else class="state-message">
      {{ loading ? '正在加载批次...' : errorMessage || '该仓库没有可用批次' }}
    </view>

    <view class="footer-bar">
      <view class="footer-summary">
        <text class="footer-title">已选 {{ selectedTotal }} 件</text>
        <text class="footer-sub">最多可选 {{ selectionLimit }} 件</text>
      </view>
      <view class="confirm-button"
        :class="{ disabled: loading || Boolean(errorMessage) || !batches.length || selectionLimit === 0 || selectedTotal === 0 || selectedTotal > selectionLimit }"
        @click="confirmSelection">
        确认批次
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  getWarehouseLocationSettings,
  listStockBatches,
  type StockBatch,
  type StockBatchAllocation,
} from '@/services/stock'

const authStore = useAuthStore()
const productId = ref('')
const skuId = ref('')
const productName = ref('')
const warehouseName = ref('')
const locationId = ref('')
const maxQuantity = ref(0)
const applyToCart = ref(false)
const isTransferFlow = ref(false)
const locationManagementEnabled = ref(false)
const batches = ref<StockBatch[]>([])
const selectedQuantities = ref<Record<string, number>>({})
const loading = ref(false)
const errorMessage = ref('')

const selectedTotal = computed(() =>
  Object.values(selectedQuantities.value).reduce((total, quantity) => total + quantity, 0),
)
const availableTotal = computed(() =>
  batches.value.reduce((total, batch) => total + batch.remainingQuantity, 0),
)
const selectionLimit = computed(() => Math.min(maxQuantity.value, availableTotal.value))

onLoad((options) => {
  isTransferFlow.value = options?.workflow === 'transfer'
  if (isTransferFlow.value) uni.setNavigationBarTitle({ title: '选择调拨批次' })
  productId.value = typeof options?.productId === 'string' ? options.productId : ''
  skuId.value = typeof options?.skuId === 'string' ? decodeOption(options.skuId) : ''
  productName.value = decodeOption(options?.productName)
  warehouseName.value = decodeOption(options?.warehouse)
  locationId.value = decodeOption(options?.locationId)
  const maxQuantityValue = Number(options?.maxQuantity)
  maxQuantity.value =
    Number.isSafeInteger(maxQuantityValue) && maxQuantityValue > 0 ? maxQuantityValue : 0
  applyToCart.value = options?.applyToCart === '1'

  let selected: StockBatchAllocation[] = []
  if (typeof options?.selected === 'string') {
    try {
      const parsed: unknown = JSON.parse(decodeURIComponent(options.selected))
      if (Array.isArray(parsed)) selected = parsed.filter(isBatchAllocation)
    } catch (error) {
      console.error('恢复手动批次选择失败', error)
    }
  }

  if (!productId.value || !warehouseName.value || maxQuantity.value === 0) {
    errorMessage.value = `商品、仓库或${isTransferFlow.value ? '调拨' : '出库'}数量无效`
    return
  }
  void loadBatches(selected)
})

function decodeOption(value: unknown) {
  if (typeof value !== 'string') return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function isBatchAllocation(value: unknown): value is StockBatchAllocation {
  return (
    typeof value === 'object' &&
    value !== null &&
    'batchId' in value &&
    typeof value.batchId === 'string' &&
    'batchNo' in value &&
    typeof value.batchNo === 'string' &&
    'quantity' in value &&
    typeof value.quantity === 'number' &&
    Number.isSafeInteger(value.quantity) &&
    value.quantity > 0
  )
}

async function loadBatches(previousAllocations: StockBatchAllocation[]) {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    errorMessage.value = '当前工作空间不可用'
    return
  }

  loading.value = true
  try {
    const [result, locationSettings] = await Promise.all([
      listStockBatches(tenantId, {
        productId: productId.value,
        ...(skuId.value ? { skuId: skuId.value } : {}),
        warehouse: warehouseName.value,
        ...(locationId.value ? { locationId: locationId.value } : {}),
      }),
      getWarehouseLocationSettings(tenantId),
    ])
    locationManagementEnabled.value = locationSettings.locationManagementEnabled
    batches.value = result.batches
      .filter((batch) =>
        (!skuId.value || batch.skuId === skuId.value) &&
        batch.status === 'active' &&
        batch.remainingQuantity > 0,
      )
      .sort((first, second) =>
        (first.inboundDate || formatBatchDate(first.createdAt))
          .localeCompare(second.inboundDate || formatBatchDate(second.createdAt)),
      )

    let remainingCapacity = selectionLimit.value
    const refreshed: Record<string, number> = {}
    let changed = false
    for (const allocation of previousAllocations) {
      const batch = batches.value.find((candidate) => candidate.batchId === allocation.batchId)
      const quantity = batch
        ? Math.min(allocation.quantity, batch.remainingQuantity, remainingCapacity)
        : 0
      if (!batch || quantity !== allocation.quantity) changed = true
      if (batch && quantity > 0) {
        refreshed[batch.batchId] = quantity
        remainingCapacity -= quantity
      }
    }
    selectedQuantities.value = refreshed
    if (changed) {
      uni.showToast({ title: '批次库存有变化，已更新选择数量', icon: 'none' })
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '批次库存加载失败'
  } finally {
    loading.value = false
  }
}

function selectedQuantity(batch: StockBatch) {
  return selectedQuantities.value[batch.batchId] || 0
}

function adjustBatchQuantity(batch: StockBatch, delta: number) {
  const current = selectedQuantity(batch)
  const next = Math.max(0, Math.min(batch.remainingQuantity, current + delta))
  if (delta > 0 && selectedTotal.value >= selectionLimit.value) return
  selectedQuantities.value = { ...selectedQuantities.value, [batch.batchId]: next }
}

function handleQuantityInput(batch: StockBatch, event: Event) {
  const detail = (event as Event & { detail?: { value?: string } }).detail
  const targetValue = (event.target as HTMLInputElement | null)?.value
  const rawValue = detail?.value ?? targetValue ?? ''
  const quantity = Number(rawValue)
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    uni.showToast({ title: '批次数量请输入非负整数', icon: 'none' })
    return
  }
  if (quantity > batch.remainingQuantity) {
    uni.showToast({ title: '数量超过该批次可用库存', icon: 'none' })
    return
  }
  if (selectedTotal.value - selectedQuantity(batch) + quantity > selectionLimit.value) {
    uni.showToast({ title: '批次数量不能超过可选上限', icon: 'none' })
    return
  }
  selectedQuantities.value = { ...selectedQuantities.value, [batch.batchId]: quantity }
}

function formatBatchDate(timestamp: number) {
  if (!timestamp) return '未知'
  const value = new Date(timestamp)
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
}

function confirmSelection() {
  if (loading.value || errorMessage.value || !batches.value.length || selectionLimit.value === 0) {
    return
  }
  if (selectedTotal.value === 0 || selectedTotal.value > selectionLimit.value) {
    uni.showToast({ title: '请选择可用批次及数量', icon: 'none' })
    return
  }
  const allocations = batches.value
    .filter((batch) => selectedQuantity(batch) > 0)
    .map((batch) => ({
      batchId: batch.batchId,
      batchNo: batch.batchNo,
      quantity: selectedQuantity(batch),
    }))
  uni.$emit(isTransferFlow.value ? 'stock:transfer-batches-selected' : 'stock:outbound-batches-selected', {
    productId: productId.value,
    ...(skuId.value ? { skuId: skuId.value } : {}),
    quantity: selectedTotal.value,
    allocations,
    applyToCart: applyToCart.value,
  })
  uni.navigateBack()
}
</script>

<style scoped>
.batch-select-page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(148rpx + env(safe-area-inset-bottom));
  background: #f5f6f8;
  box-sizing: border-box;
}

.product-summary {
  padding: 24rpx;
  border: 1rpx solid #eceef2;
  border-radius: 16rpx;
  background: #ffffff;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.product-name {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.summary-line,
.batch-date,
.batch-stock,
.footer-sub {
  color: #8b929c;
  font-size: 22rpx;
}

.summary-warning {
  color: #dc2626;
  font-size: 22rpx;
}

.batch-list {
  max-height: calc(100vh - 360rpx);
  margin-top: 16rpx;
  padding: 0 24rpx;
  border: 1rpx solid #eceef2;
  border-radius: 16rpx;
  background: #ffffff;
  box-sizing: border-box;
}

.batch-row {
  min-height: 132rpx;
  padding: 18rpx 0;
  border-bottom: 1rpx solid #f0f1f3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  box-sizing: border-box;
}

.batch-info {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.batch-number {
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 600;
}

.batch-stepper {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.step-button {
  width: 48rpx;
  height: 48rpx;
  border: 1rpx solid #d1d5db;
  border-radius: 8rpx 0 0 8rpx;
  color: #1f2937;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 25rpx;
  box-sizing: border-box;
}

.step-button--add {
  border-color: #1f2937;
  border-radius: 0 8rpx 8rpx 0;
  background: #1f2937;
  color: #ffffff;
}

.step-button.disabled {
  opacity: 0.4;
}

.quantity-input {
  width: 76rpx;
  height: 48rpx;
  border-top: 1rpx solid #d1d5db;
  border-bottom: 1rpx solid #d1d5db;
  background: #ffffff;
  color: #1f2937;
  text-align: center;
  font-size: 22rpx;
  box-sizing: border-box;
}

.state-message {
  min-height: 300rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #8b929c;
  font-size: 24rpx;
  text-align: center;
}

.footer-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  min-height: calc(116rpx + env(safe-area-inset-bottom));
  padding: 16rpx 24rpx calc(18rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #ffffff;
  display: flex;
  align-items: center;
  gap: 20rpx;
  box-sizing: border-box;
}

.footer-summary {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 5rpx;
}

.footer-title {
  color: #1f2937;
  font-size: 25rpx;
  font-weight: 700;
}

.confirm-button {
  min-width: 210rpx;
  height: 78rpx;
  border-radius: 12rpx;
  background: #1f2937;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 25rpx;
  font-weight: 600;
}

.confirm-button.disabled {
  opacity: 0.5;
}
</style>
