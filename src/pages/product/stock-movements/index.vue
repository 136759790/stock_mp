<template>
  <view class="movement-page">
    <view v-if="batchId" class="scope-label">
      当前批次：{{ batchNo || '指定批次' }}
    </view>
    <view v-else class="scope-label">{{ currentSkuLabel }}</view>

    <view
      v-if="warehouseOptions.length || (!batchId && skuOptions.length > 1)"
      class="filter-panel"
    >
      <picker
        v-if="warehouseOptions.length"
        mode="selector"
        :range="warehouseNames"
        :value="warehousePickerIndex"
        @change="handleWarehouseChange"
      >
        <view class="warehouse-filter">
          <text class="warehouse-filter-label">仓库</text>
          <text class="warehouse-filter-value">{{ selectedWarehouse || '全部仓库' }}</text>
          <text class="warehouse-filter-chevron">⌄</text>
        </view>
      </picker>

      <scroll-view
        v-if="!batchId && skuOptions.length > 1"
        class="sku-filter-bar"
        scroll-x
        show-scrollbar="false"
      >
        <view class="sku-filter-list">
          <view
            class="sku-filter-tab"
            :class="{ 'sku-filter-tab--active': selectedSkuId === null }"
            @click="selectSku(null)"
          >
            全部
          </view>
          <view
            v-for="sku in skuOptions"
            :key="sku.skuId || 'default'"
            class="sku-filter-tab"
            :class="{ 'sku-filter-tab--active': selectedSkuId === sku.skuId }"
            @click="selectSku(sku.skuId)"
          >
            {{ sku.name }}
          </view>
        </view>
      </scroll-view>
    </view>

    <view v-if="errorMessage" class="state-card">
      <text>{{ errorMessage }}</text>
      <view class="retry-button" @click="loadMovements(true)">重试</view>
    </view>

    <template v-else>
      <view v-if="movements.length" class="movement-list">
        <view
          v-for="movement in movements"
          :key="movement.movementId"
          class="movement-card"
        >
          <view class="movement-header">
            <text class="movement-kind" :class="`movement-kind--${movement.type}`">
              {{ movementTypeLabel(movement.type) }}
            </text>
            <text class="movement-date">{{ movement.date || formatTimestamp(movement.createdAt) }}</text>
          </view>
          <view class="movement-main">
            <view class="movement-copy">
              <text class="movement-title">{{ movement.title || movementTypeLabel(movement.type) }}</text>
              <text class="movement-sku">
                {{ movement.productName }} · {{ movement.skuName || '默认规格' }}
              </text>
            </view>
            <text
              class="movement-quantity"
              :class="movement.quantity > 0 ? 'is-inbound' : 'is-outbound'"
            >
              {{ formatMovementQuantity(movement.quantity, movement.unit) }}
            </text>
          </view>
          <view class="movement-meta">
            <text>仓库：{{ movement.warehouse || '未记录' }}</text>
            <text v-if="movement.recorder">记录人：{{ movement.recorder }}</text>
          </view>
          <view
            v-if="movement.beforeQuantity !== undefined && movement.afterQuantity !== undefined"
            class="movement-balance"
          >
            库存：{{ movement.beforeQuantity }} → {{ movement.afterQuantity }}{{ movement.unit ? ` ${movement.unit}` : '' }}
          </view>
          <view
            v-if="movement.batchId"
            class="movement-batches"
            :class="{ 'is-clickable': !batchId }"
            @click="openBatchMovements(movement)"
          >
            批次：{{ movement.batchNo || '未命名批次' }}
            <text v-if="!batchId"> · 查看该批次流水 ›</text>
          </view>
          <view v-if="movement.notes" class="movement-notes">
            备注：{{ movement.notes }}
          </view>
        </view>
      </view>
      <view v-else-if="hasLoaded" class="state-card empty-state">
        暂无该商品的库存流动记录
      </view>

      <view v-if="loadingMore" class="list-footer">正在加载更多...</view>
      <view v-else-if="hasLoaded && hasMore" class="list-footer">滚动到底部加载更多</view>
      <view v-else-if="hasLoaded && movements.length" class="list-footer">没有更多记录了</view>
    </template>

    <view v-if="loading" class="loading-mask">
      <view class="loading-card">
        <van-loading size="24px" />
        <text>正在加载库存记录...</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onLoad, onReachBottom } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import {
  listProductStockMovements,
  listStockOptions,
  type ProductStockMovement,
  type ProductStockMovementSku,
  type StockOption,
} from '@/services/stock'

const authStore = useAuthStore()
const productId = ref('')
const batchId = ref('')
const batchNo = ref('')
const movements = ref<ProductStockMovement[]>([])
const skuOptions = ref<ProductStockMovementSku[]>([])
const warehouseOptions = ref<StockOption[]>([])
const selectedSkuId = ref<string | null>(null)
const selectedWarehouse = ref('')
const warehouseNames = computed(() => [
  '全部仓库',
  ...warehouseOptions.value.map((warehouse) => warehouse.name),
])
const warehousePickerIndex = computed(() => {
  const index = warehouseOptions.value.findIndex(
    (warehouse) => warehouse.name === selectedWarehouse.value,
  )
  return index < 0 ? 0 : index + 1
})
const currentSkuLabel = computed(() => {
  if (selectedSkuId.value === null) return '该商品所有 SKU'
  const selectedSku = skuOptions.value.find(
    (sku) => sku.skuId === selectedSkuId.value,
  )
  return `当前规格：${selectedSku?.name || '默认规格'}`
})
const currentPage = ref(0)
const total = ref(0)
const loading = ref(false)
const loadingMore = ref(false)
const hasLoaded = ref(false)
const errorMessage = ref('')
const hasMore = ref(false)

onLoad((options) => {
  productId.value = typeof options?.id === 'string' ? decodeURIComponent(options.id) : ''
  batchId.value = typeof options?.batchId === 'string' ? decodeURIComponent(options.batchId) : ''
  batchNo.value = typeof options?.batchNo === 'string' ? decodeURIComponent(options.batchNo) : ''
  selectedWarehouse.value =
    typeof options?.warehouse === 'string' ? decodeURIComponent(options.warehouse) : ''
  uni.setNavigationBarTitle({ title: batchId.value ? '批次流动记录' : '库存流动记录' })
  void initializePage()
})

onReachBottom(() => {
  if (hasMore.value && !loading.value && !loadingMore.value) {
    void loadMovements(false)
  }
})

async function initializePage() {
  await loadWarehouseOptions()
  if (
    selectedWarehouse.value &&
    !warehouseOptions.value.some(
      (warehouse) => warehouse.name === selectedWarehouse.value,
    )
  ) {
    selectedWarehouse.value = ''
  }
  await loadMovements(true)
}

async function loadWarehouseOptions() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    const result = await listStockOptions(tenantId, 'warehouse')
    warehouseOptions.value = result.options
  } catch (error) {
    const message = error instanceof Error ? error.message : '加载仓库列表失败'
    uni.showToast({ title: message, icon: 'none' })
  }
}

async function loadMovements(reset: boolean) {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !productId.value) {
    errorMessage.value = '商品信息无效'
    hasLoaded.value = true
    return
  }
  if (reset) {
    loading.value = true
    errorMessage.value = ''
    currentPage.value = 0
    total.value = 0
    movements.value = []
  } else {
    loadingMore.value = true
  }
  try {
    const result = await listProductStockMovements(
      tenantId,
      productId.value,
      currentPage.value + 1,
      batchId.value,
      selectedSkuId.value === null ? undefined : selectedSkuId.value,
      selectedWarehouse.value || undefined,
    )
    movements.value = reset
      ? result.movements
      : [...movements.value, ...result.movements]
    currentPage.value = result.page
    total.value = result.total
    hasMore.value = movements.value.length < total.value
    if (reset) skuOptions.value = result.skus
  } catch (error) {
    const message = error instanceof Error ? error.message : '加载库存记录失败'
    if (reset) errorMessage.value = message
    else uni.showToast({ title: message, icon: 'none' })
  } finally {
    loading.value = false
    loadingMore.value = false
    hasLoaded.value = true
  }
}

function selectSku(skuId: string | null) {
  if (selectedSkuId.value === skuId) return
  selectedSkuId.value = skuId
  void loadMovements(true)
}

function handleWarehouseChange(event: { detail: { value: string | number } }) {
  const index = Number(event.detail.value)
  const warehouse = index > 0 ? warehouseOptions.value[index - 1]?.name || '' : ''
  if (selectedWarehouse.value === warehouse) return
  selectedWarehouse.value = warehouse
  void loadMovements(true)
}

function movementTypeLabel(type: ProductStockMovement['type']) {
  if (type === 'inbound') return '入库'
  if (type === 'outbound') return '出库'
  if (type === 'stock-check') return '盘点调整'
  if (type === 'transfer-in') return '调拨入库'
  if (type === 'transfer-out') return '调拨出库'
  return '库存调整'
}

function openBatchMovements(movement: ProductStockMovement) {
  if (!movement.batchId || batchId.value) return
  const warehouseQuery = selectedWarehouse.value
    ? `&warehouse=${encodeURIComponent(selectedWarehouse.value)}`
    : ''
  uni.navigateTo({
    url: `/pages/product/stock-movements/index?id=${encodeURIComponent(productId.value)}&batchId=${encodeURIComponent(movement.batchId)}&batchNo=${encodeURIComponent(movement.batchNo || '')}${warehouseQuery}`,
  })
}

function formatMovementQuantity(quantity: number, unit: string) {
  const sign = quantity > 0 ? '+' : ''
  return `${sign}${quantity}${unit ? ` ${unit}` : ''}`
}

function formatTimestamp(timestamp: number) {
  if (!timestamp) return '日期未记录'
  const date = new Date(timestamp)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
</script>

<style scoped>
.movement-page {
  min-height: 100vh;
  padding: 20rpx 26rpx calc(40rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.movement-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.scope-label {
  margin: 0 2rpx 14rpx;
  color: #6b7280;
  font-size: 21rpx;
}

.filter-panel {
  position: sticky;
  top: 0;
  z-index: 10;
  margin: 0 -26rpx 14rpx;
  padding: 8rpx 26rpx 16rpx;
  background: #f5f6f8;
}

.warehouse-filter {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-height: 72rpx;
  padding: 0 18rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 12rpx;
  background: #ffffff;
}

.warehouse-filter-label,
.warehouse-filter-chevron {
  color: #8b929c;
  font-size: 21rpx;
}

.warehouse-filter-value {
  flex: 1;
  overflow: hidden;
  color: #1f2937;
  font-size: 22rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sku-filter-bar {
  width: auto;
  margin: 0;
  padding: 14rpx 0 0;
}

.sku-filter-list {
  display: flex;
  width: max-content;
  gap: 12rpx;
}

.sku-filter-tab {
  flex-shrink: 0;
  padding: 12rpx 22rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 12rpx;
  color: #6b7280;
  background: #ffffff;
  font-size: 21rpx;
}

.sku-filter-tab--active {
  border-color: #0f766e;
  color: #0f766e;
  background: #f0fdfa;
  font-weight: 600;
}

.movement-card {
  padding: 20rpx;
  border: 1rpx solid #e8ebef;
  border-radius: 16rpx;
  background: #ffffff;
}

.movement-header,
.movement-main,
.movement-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.movement-header {
  margin-bottom: 14rpx;
}

.movement-kind {
  padding: 5rpx 12rpx;
  border-radius: 8rpx;
  font-size: 19rpx;
}

.movement-kind--inbound,
.movement-kind--transfer-in {
  color: #0f766e;
  background: #f0fdfa;
}

.movement-kind--outbound,
.movement-kind--transfer-out {
  color: #b45309;
  background: #fff7ed;
}

.movement-kind--stock-check,
.movement-kind--manual-adjustment {
  color: #6d28d9;
  background: #f5f3ff;
}

.movement-date,
.movement-sku,
.movement-meta,
.movement-batches,
.movement-notes {
  color: #8b929c;
  font-size: 20rpx;
}

.movement-batches.is-clickable {
  color: #0f766e;
}

.movement-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.movement-title {
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 600;
}

.movement-sku {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.movement-quantity {
  flex-shrink: 0;
  font-size: 27rpx;
  font-weight: 700;
}

.movement-quantity.is-inbound {
  color: #0f766e;
}

.movement-quantity.is-outbound {
  color: #c2410c;
}

.movement-meta {
  justify-content: flex-start;
  flex-wrap: wrap;
  margin-top: 12rpx;
}

.movement-batches,
.movement-notes,
.movement-balance {
  display: block;
  margin-top: 8rpx;
  line-height: 1.5;
}

.movement-balance {
  color: #6b7280;
  font-size: 20rpx;
}

.state-card {
  margin-top: 16rpx;
  padding: 48rpx 24rpx;
  border: 1rpx solid #e8ebef;
  border-radius: 16rpx;
  color: #8b929c;
  background: #ffffff;
  text-align: center;
  font-size: 23rpx;
}

.empty-state {
  margin-top: 24rpx;
}

.retry-button {
  width: 180rpx;
  min-height: 64rpx;
  margin: 20rpx auto 0;
  border-radius: 12rpx;
  color: #ffffff;
  background: #1f2937;
  display: flex;
  align-items: center;
  justify-content: center;
}

.list-footer {
  padding: 24rpx 0;
  color: #9ca3af;
  text-align: center;
  font-size: 20rpx;
}

.loading-mask {
  position: fixed;
  z-index: 30;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  background: rgba(17, 24, 39, 0.28);
  display: flex;
  align-items: center;
  justify-content: center;
}

.loading-card {
  min-width: 280rpx;
  padding: 28rpx;
  border-radius: 16rpx;
  color: #374151;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  font-size: 22rpx;
}
</style>
