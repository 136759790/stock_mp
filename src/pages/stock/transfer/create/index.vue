<template>
  <view class="transfer-create-page">
    <view class="section-title">调拨仓库</view>
    <view class="panel-card warehouse-card">
      <view class="warehouse-field">
        <text class="field-label">调出仓库</text>
        <picker
          mode="selector"
          :range="warehouseNames"
          :value="sourceWarehouseIndex"
          @change="handleSourceWarehouseChange"
        >
          <view class="warehouse-picker">
            {{ sourceWarehouse || '请选择调出仓库' }}
            <text>›</text>
          </view>
        </picker>
      </view>
      <view class="warehouse-divider" />
      <view class="warehouse-field">
        <text class="field-label">调入仓库</text>
        <picker
          mode="selector"
          :range="warehouseNames"
          :value="destinationWarehouseIndex"
          @change="handleDestinationWarehouseChange"
        >
          <view class="warehouse-picker">
            {{ destinationWarehouse || '请选择调入仓库' }}
            <text>›</text>
          </view>
        </picker>
      </view>
      <view v-if="!warehouses.length && !loadingWarehouses" class="warehouse-hint">
        请先在仓库管理中创建至少两个仓库
      </view>
    </view>

    <view class="section-heading">
      <text class="section-title">货物明细</text>
      <text class="section-count">{{ goods.length }} 种商品</text>
    </view>
    <view class="panel-card goods-card">
      <view class="detail-actions">
        <view
          class="detail-action"
          :class="{ 'is-disabled': !canSelectGoods }"
          hover-class="detail-action--hover"
          @click="scanAdd"
        >
          <van-icon name="scan" size="18px" color="#1f2937" />
          <text>扫码添加</text>
        </view>
        <view
          class="detail-action"
          :class="{ 'is-disabled': !canSelectGoods }"
          hover-class="detail-action--hover"
          @click="openProductSelect()"
        >
          <van-icon name="plus" size="18px" color="#1f2937" />
          <text>手动添加</text>
        </view>
      </view>
      <view v-if="!goods.length" class="goods-empty">
        <text class="goods-empty-title">尚未选择货物</text>
        <text class="goods-empty-desc">
          {{ canSelectGoods ? '可扫码添加，或手动选择商品' : '请先选择调出与调入仓库' }}
        </text>
      </view>
      <view v-else class="goods-list">
        <view
          v-for="(item, index) in goods"
          :key="item.skuId ? `${item.productId}::${item.skuId}` : item.productId"
          class="goods-row"
          :class="{ 'has-divider': index < goods.length - 1 }"
        >
          <view class="goods-main">
            <text class="goods-name">{{ item.name }}</text>
            <text v-if="item.skuName && item.skuName !== '默认'" class="goods-sku">
              {{ item.skuName }}
            </text>
            <text v-if="locationManagementEnabled" class="goods-batch">
              调出库位：{{ item.sourceLocationName || '未选择' }}
            </text>
            <picker
              v-if="locationManagementEnabled"
              :range="destinationLocationNames"
              :value="destinationLocationIndex(item.destinationLocationId)"
              @change="handleDestinationLocationChange(index, $event)"
            >
              <view class="location-picker">
                {{ destinationLocationName(item.destinationLocationId) || '请选择调入库位' }}　›
              </view>
            </picker>
            <text class="goods-batch">
              {{ item.batchAllocations?.length
                ? `已分配 ${item.batchAllocations.length} 个批次`
                : item.outboundStrategy === 'expiry' ? '先到期批次优先' : '先进先出' }}
            </text>
          </view>
          <text class="goods-quantity">{{ item.quantity }}{{ item.unit ? ` ${item.unit}` : ' 件' }}</text>
        </view>
      </view>
    </view>

    <view class="section-title">日期、备注与照片</view>
    <view class="panel-card evidence-card">
      <picker mode="date" :value="date" @change="handleDateChange">
        <view class="date-picker">
          <text class="field-label">调拨日期</text>
          <text class="date-value">{{ date }}</text>
          <text class="date-chevron">›</text>
        </view>
      </picker>
      <textarea
        class="notes-input"
        :value="notes"
        maxlength="500"
        placeholder="填写调拨备注（选填）"
        @input="handleNotesInput"
      />
      <view class="image-heading">
        <text class="field-label">图片凭证</text>
        <text class="image-count">{{ evidenceUrls.length }}/9</text>
      </view>
      <view class="image-grid">
        <view v-for="(url, index) in evidenceUrls" :key="`${index}-${url}`" class="evidence-item">
          <image
            class="evidence-image"
            :src="url"
            mode="aspectFill"
            @click="previewEvidence(index)"
          />
          <view class="evidence-remove" @click="removeEvidence(index)">×</view>
        </view>
        <view v-if="evidenceUrls.length < 9" class="evidence-add" @click="chooseEvidence">
          <text class="add-plus">＋</text>
          <text>添加照片</text>
        </view>
      </view>
    </view>

    <view class="footer-bar">
      <view class="footer-summary">
        <text class="footer-title">{{ goods.length }} 种商品 · {{ totalQuantity }} 件</text>
        <text class="footer-sub">{{ sourceWarehouse || '未选择调出仓库' }} → {{ destinationWarehouse || '未选择调入仓库' }}</text>
      </view>
      <view
        class="save-button"
        :class="{ 'is-disabled': saving }"
        hover-class="save-button--hover"
        @click="saveTransfer"
      >
        {{ saving ? '保存中...' : '确认调拨' }}
      </view>
    </view>

    <view v-if="loadingWarehouses" class="loading-mask">
      <view class="loading-card">
        <van-loading size="24px" />
        <text>正在加载仓库...</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { cloudService } from '@/services/CloudService'
import { listInventory } from '@/services/inventory'
import {
  createStockTransferRecord,
  getWarehouseLocationSettings,
  getStockCheckStatus,
  listStockOptions,
  listWarehouseLocations,
  type OutboundRecordItem,
  type StockOption,
  type StockWarehouseLocation,
} from '@/services/stock'

const PRODUCTS_EVENT = 'stock:transfer-products-selected'
type TransferItem = OutboundRecordItem & {
  sourceLocationId?: string
  sourceLocationName?: string
  destinationLocationId?: string
  destinationLocationName?: string
}
const authStore = useAuthStore()
const date = ref(formatToday())
const warehouses = ref<StockOption[]>([])
const sourceWarehouse = ref('')
const destinationWarehouse = ref('')
const goods = ref<TransferItem[]>([])
const locationManagementEnabled = ref(false)
const sourceLocations = ref<StockWarehouseLocation[]>([])
const destinationLocations = ref<StockWarehouseLocation[]>([])
const locationsLoading = ref(false)
const sourceLocationsLoading = ref(false)
const notes = ref('')
const evidenceUrls = ref<string[]>([])
const evidenceFileIds = ref<string[]>([])
const loadingWarehouses = ref(false)
const saving = ref(false)
const warehouseNames = computed(() => warehouses.value.map((warehouse) => warehouse.name))
const sourceWarehouseIndex = computed(() =>
  Math.max(0, warehouses.value.findIndex((warehouse) => warehouse.name === sourceWarehouse.value)),
)
const destinationWarehouseIndex = computed(() =>
  Math.max(0, warehouses.value.findIndex((warehouse) => warehouse.name === destinationWarehouse.value)),
)
const destinationLocationNames = computed(() =>
  destinationLocations.value
    .filter((location) => location.status === 'active')
    .map((location) => location.name),
)
const canSelectGoods = computed(
  () =>
    Boolean(
      sourceWarehouse.value &&
        destinationWarehouse.value &&
        sourceWarehouse.value !== destinationWarehouse.value &&
        (!locationManagementEnabled.value ||
          (!locationsLoading.value && !sourceLocationsLoading.value)),
    ),
)
const totalQuantity = computed(() =>
  goods.value.reduce((total, item) => total + item.quantity, 0),
)

onLoad(() => {
  uni.setNavigationBarTitle({ title: '新增调拨' })
  uni.$on(PRODUCTS_EVENT, handleProductsSelected)
  void loadWarehouses()
})

onUnload(() => {
  uni.$off(PRODUCTS_EVENT, handleProductsSelected)
})

function formatToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

async function loadWarehouses() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  loadingWarehouses.value = true
  try {
    const [result, locationSettings] = await Promise.all([
      listStockOptions(tenantId, 'warehouse'),
      getWarehouseLocationSettings(tenantId),
    ])
    warehouses.value = result.options
    locationManagementEnabled.value = locationSettings.locationManagementEnabled
    if (locationManagementEnabled.value) {
      await Promise.all([
        sourceWarehouse.value ? loadSourceLocations() : Promise.resolve(),
        destinationWarehouse.value ? loadDestinationLocations() : Promise.resolve(),
      ])
    }
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载仓库列表失败',
      icon: 'none',
    })
  } finally {
    loadingWarehouses.value = false
  }
}

function handleSourceWarehouseChange(event: { detail: { value: string | number } }) {
  const warehouse = warehouses.value[Number(event.detail.value)]?.name || ''
  if (!warehouse || warehouse === sourceWarehouse.value) return
  if (warehouse === destinationWarehouse.value) {
    uni.showToast({ title: '调出仓库和调入仓库不能相同', icon: 'none' })
    return
  }
  if (goods.value.length) {
    uni.showModal({
      title: '更换调出仓库',
      content: '更换调出仓库会清空已选货物和批次分配，是否继续？',
      confirmText: '清空并更换',
      success: (result) => {
        if (result.confirm) {
          goods.value = []
          sourceWarehouse.value = warehouse
          if (locationManagementEnabled.value) {
            void loadSourceLocations(true)
          }
        }
      },
    })
    return
  }
  sourceWarehouse.value = warehouse
  if (locationManagementEnabled.value) {
    void loadSourceLocations(true)
  }
}

async function handleDestinationWarehouseChange(event: { detail: { value: string | number } }) {
  const warehouse = warehouses.value[Number(event.detail.value)]?.name || ''
  if (!warehouse || warehouse === destinationWarehouse.value) return
  if (warehouse === sourceWarehouse.value) {
    uni.showToast({ title: '调出仓库和调入仓库不能相同', icon: 'none' })
    return
  }
  destinationWarehouse.value = warehouse
  if (locationManagementEnabled.value) {
    try {
      await loadDestinationLocations(true)
    } catch (error) {
      uni.showToast({
        title: error instanceof Error ? error.message : '加载调入库位失败',
        icon: 'none',
      })
    }
  }
}

async function loadDestinationLocations(reset = false) {
  const tenantId = authStore.currentTenant?.tenantId
  const selectedWarehouse = warehouses.value.find(
    (warehouse) => warehouse.name === destinationWarehouse.value,
  )
  if (!tenantId || !selectedWarehouse) {
    destinationLocations.value = []
    return
  }
  if (reset) {
    destinationLocations.value = []
    goods.value = goods.value.map((item) => ({
      ...item,
      destinationLocationId: undefined,
      destinationLocationName: undefined,
    }))
  }
  locationsLoading.value = true
  try {
    const result = await listWarehouseLocations(tenantId, selectedWarehouse.optionId)
    destinationLocations.value = result.locations
    const defaultLocation =
      result.locations.find((location) => location.isDefault && location.status === 'active') ||
      result.locations.find((location) => location.status === 'active')
    if (reset) {
      goods.value = goods.value.map((item) => ({
        ...item,
        destinationLocationId: defaultLocation?.locationId,
        destinationLocationName: defaultLocation?.name,
      }))
    } else {
      goods.value = goods.value.map((item) => ({
        ...item,
        destinationLocationId:
          item.destinationLocationId ||
          defaultLocation?.locationId,
        destinationLocationName:
          item.destinationLocationName ||
          defaultLocation?.name,
      }))
    }
  } finally {
    locationsLoading.value = false
  }
}

async function loadSourceLocations(reset = false) {
  const tenantId = authStore.currentTenant?.tenantId
  const selectedWarehouse = warehouses.value.find(
    (warehouse) => warehouse.name === sourceWarehouse.value,
  )
  if (!tenantId || !selectedWarehouse) {
    sourceLocations.value = []
    return
  }
  if (reset) {
    sourceLocations.value = []
    goods.value = goods.value.map((item) => ({
      ...item,
      sourceLocationId: undefined,
      sourceLocationName: undefined,
    }))
  }
  sourceLocationsLoading.value = true
  try {
    const result = await listWarehouseLocations(tenantId, selectedWarehouse.optionId)
    sourceLocations.value = result.locations
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载调出库位失败',
      icon: 'none',
    })
  } finally {
    sourceLocationsLoading.value = false
  }
}

function destinationLocationIndex(locationId?: string) {
  const activeLocations = destinationLocations.value.filter(
    (location) => location.status === 'active',
  )
  return Math.max(
    0,
    activeLocations.findIndex((location) => location.locationId === locationId),
  )
}

function destinationLocationName(locationId?: string) {
  return destinationLocations.value.find(
    (location) => location.locationId === locationId && location.status === 'active',
  )?.name || ''
}

function handleDestinationLocationChange(
  itemIndex: number,
  event: { detail: { value: string | number } },
) {
  const activeLocations = destinationLocations.value.filter(
    (location) => location.status === 'active',
  )
  const location = activeLocations[Number(event.detail.value)]
  const item = goods.value[itemIndex]
  if (!location || !item) return
  item.destinationLocationId = location.locationId
  item.destinationLocationName = location.name
}

function openProductSelect(productId = '', addOne = false, skuId = '') {
  if (!canSelectGoods.value) {
    uni.showToast({ title: '请先选择调出与调入仓库', icon: 'none' })
    return
  }
  const sourceWarehouseOption = warehouses.value.find(
    (warehouse) => warehouse.name === sourceWarehouse.value,
  )
  uni.navigateTo({
    url: `/pages/stock/outbound/product-select/index?workflow=transfer&selected=${encodeURIComponent(JSON.stringify(goods.value))}&warehouse=${encodeURIComponent(sourceWarehouse.value)}&warehouseId=${encodeURIComponent(sourceWarehouseOption?.optionId || '')}${productId ? `&productId=${encodeURIComponent(productId)}&addOne=${addOne ? '1' : '0'}${skuId ? `&skuId=${encodeURIComponent(skuId)}` : ''}` : ''}`,
  })
}

async function scanAdd() {
  if (!canSelectGoods.value) {
    uni.showToast({ title: '请先选择调出与调入仓库', icon: 'none' })
    return
  }
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['barCode', 'qrCode'],
    success: async (result) => {
      const barcode = result.result.trim()
      const tenantId = authStore.currentTenant?.tenantId
      if (!tenantId) return
      try {
        const items = await listInventory(tenantId)
        let matchedProduct: (typeof items)[number] | undefined
        let matchedSku: NonNullable<(typeof items)[number]['skus']>[number] | undefined
        for (const item of items) {
          const skuMatch = item.skus?.find(
            (sku) => sku.barcode === barcode || sku.code === barcode,
          )
          if (skuMatch) {
            matchedProduct = item
            matchedSku = skuMatch
            break
          }
          if (item.barcode === barcode || item.code === barcode) {
            matchedProduct = item
            matchedSku = item.skus?.length === 1 ? item.skus[0] : undefined
            break
          }
        }
        if (!matchedProduct) {
          uni.showToast({ title: '未找到该商品条码', icon: 'none' })
          return
        }
        openProductSelect(matchedProduct._id, true, matchedSku?.skuId || '')
      } catch (error) {
        uni.showToast({ title: error instanceof Error ? error.message : '扫码添加失败', icon: 'none' })
      }
    },
  })
}

function handleProductsSelected(items: OutboundRecordItem[]) {
  const defaultLocation =
    destinationLocations.value.find((location) => location.isDefault && location.status === 'active') ||
    destinationLocations.value.find((location) => location.status === 'active')
  goods.value = items.map((item) => ({
    ...item,
    ...(locationManagementEnabled.value && defaultLocation
      ? {
          destinationLocationId:
            item.destinationLocationId || defaultLocation.locationId,
          destinationLocationName:
            item.destinationLocationName || defaultLocation.name,
        }
      : {}),
  }))
}

function handleDateChange(event: { detail?: { value?: string } }) {
  date.value = event.detail?.value || date.value
}

function handleNotesInput(event: Event) {
  const detail = (event as Event & { detail?: { value?: string } }).detail
  const targetValue = (event.target as HTMLTextAreaElement | null)?.value
  notes.value = detail?.value ?? targetValue ?? ''
}

function chooseEvidence() {
  uni.chooseImage({
    count: 9 - evidenceUrls.value.length,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: (result) => evidenceUrls.value.push(...result.tempFilePaths),
  })
}

function previewEvidence(index: number) {
  uni.previewImage({ urls: evidenceUrls.value, current: evidenceUrls.value[index] })
}

function removeEvidence(index: number) {
  evidenceUrls.value.splice(index, 1)
  evidenceFileIds.value.splice(index, 1)
}

async function uploadEvidence(tenantId: string) {
  const fileIds: string[] = []
  for (let index = 0; index < evidenceUrls.value.length; index += 1) {
    const image = evidenceUrls.value[index]
    if (image.startsWith('cloud://')) {
      fileIds.push(image)
      continue
    }
    fileIds.push(
      await cloudService.uploadFile(
        `st/transfer/${tenantId}/${Date.now()}_${index}.png`,
        image,
      ),
    )
  }
  return fileIds
}

async function saveTransfer() {
  if (saving.value) return
  if (
    locationManagementEnabled.value &&
    (locationsLoading.value || sourceLocationsLoading.value)
  ) {
    uni.showToast({ title: '库位列表正在加载，请稍后提交', icon: 'none' })
    return
  }
  if (!canSelectGoods.value) {
    uni.showToast({ title: '请选择不同的调出仓库和调入仓库', icon: 'none' })
    return
  }
  if (!goods.value.length) {
    uni.showToast({ title: '请至少选择一种货物', icon: 'none' })
    return
  }
  if (
    locationManagementEnabled.value &&
    goods.value.some((item) =>
      !sourceLocations.value.some(
        (location) =>
          location.locationId === item.sourceLocationId &&
          location.status === 'active',
      ) ||
      !destinationLocations.value.some(
        (location) =>
          location.locationId === item.destinationLocationId &&
          location.status === 'active',
      ),
    )
  ) {
    uni.showToast({ title: '请为每种商品选择有效的调出和调入库位', icon: 'none' })
    return
  }
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    uni.showToast({ title: '当前工作空间不可用', icon: 'none' })
    return
  }

  const productIds = [...new Set(goods.value.map((item) => item.productId))]
  try {
    const checks = await Promise.all([
      getStockCheckStatus(tenantId, { warehouse: sourceWarehouse.value, productIds }),
      getStockCheckStatus(tenantId, { warehouse: destinationWarehouse.value, productIds }),
    ])
    const conflictingCheck = checks.find((result) => result.check)
    if (conflictingCheck?.check) {
      uni.showToast({
        title: `商品正在${conflictingCheck.check.warehouse}盘点，暂不能调拨`,
        icon: 'none',
      })
      return
    }
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '检查盘点状态失败',
      icon: 'none',
    })
    return
  }

  saving.value = true
  try {
    evidenceFileIds.value = await uploadEvidence(tenantId)
    const result = await createStockTransferRecord(tenantId, {
      date: date.value,
      sourceWarehouse: sourceWarehouse.value,
      destinationWarehouse: destinationWarehouse.value,
      items: goods.value.map((item) => ({ ...item })),
      imageFileIds: evidenceFileIds.value,
      notes: notes.value,
    })
    if ('pendingApproval' in result && result.pendingApproval) {
      uni.showToast({ title: '已提交审批，库存暂未更新', icon: 'success' })
      setTimeout(() => {
        uni.reLaunch({ url: '/pages/stock/approvals/index' })
      }, 350)
      return
    }
    if (!('record' in result)) {
      uni.showToast({ title: '单据提交结果无效', icon: 'none' })
      return
    }
    const record = result.record
    const recordId =
      typeof record.recordId === 'string'
        ? record.recordId
        : typeof record._id === 'string'
          ? record._id
          : ''
    uni.showToast({ title: '调拨成功', icon: 'success' })
    if (recordId) {
      setTimeout(() => {
        uni.redirectTo({
          url: `/pages/stock/record-detail/index?recordId=${encodeURIComponent(recordId)}`,
        })
      }, 350)
    } else {
      setTimeout(() => uni.navigateBack(), 350)
    }
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '调拨失败', icon: 'none' })
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.transfer-create-page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(150rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.section-title {
  display: block;
  margin: 0 4rpx 12rpx;
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 700;
}

.panel-card {
  overflow: hidden;
  margin-bottom: 20rpx;
  border: 1rpx solid #ebedf0;
  border-radius: 16rpx;
  background: #ffffff;
}

.warehouse-field {
  padding: 20rpx 24rpx;
}

.field-label {
  display: block;
  margin-bottom: 12rpx;
  color: #6b7280;
  font-size: 22rpx;
}

.warehouse-picker,
.date-picker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 52rpx;
  color: #1f2937;
  font-size: 25rpx;
}

.warehouse-picker text,
.date-chevron {
  color: #9ca3af;
  font-size: 32rpx;
}

.warehouse-divider {
  height: 1rpx;
  margin: 0 24rpx;
  background: #f0f1f3;
}

.warehouse-hint {
  padding: 0 24rpx 20rpx;
  color: #b45309;
  font-size: 21rpx;
}

.section-heading,
.image-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.section-count,
.image-count {
  margin: 0 4rpx 12rpx;
  color: #8b929c;
  font-size: 21rpx;
}

.detail-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-bottom: 1rpx solid #f0f1f3;
}

.detail-action {
  height: 96rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
  box-sizing: border-box;
}

.detail-action:first-child {
  border-right: 1rpx solid #f0f1f3;
}

.detail-action--hover {
  background: #f9fafb;
}

.detail-action.is-disabled {
  color: #9ca3af;
  opacity: 0.65;
}

.goods-empty {
  min-height: 180rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.goods-empty-title {
  color: #6b7280;
  font-size: 26rpx;
  font-weight: 600;
}

.goods-empty-desc {
  margin-top: 8rpx;
  color: #9ca3af;
  font-size: 22rpx;
}

.goods-list {
  padding: 0 24rpx;
  border-top: 1rpx solid #f0f1f3;
}

.goods-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  min-height: 100rpx;
}

.goods-row.has-divider {
  border-bottom: 1rpx solid #f0f1f3;
}

.goods-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5rpx;
}

.goods-name {
  overflow: hidden;
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.goods-sku,
.goods-batch {
  color: #8b929c;
  font-size: 20rpx;
}

.goods-quantity {
  flex-shrink: 0;
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 700;
}

.goods-empty {
  padding: 32rpx 0;
  border-top: 1rpx solid #f0f1f3;
  color: #9ca3af;
  font-size: 22rpx;
  text-align: center;
}

.date-picker {
  padding: 18rpx 24rpx;
  border-bottom: 1rpx solid #f0f1f3;
}

.date-picker .field-label {
  margin: 0;
}

.date-value {
  flex: 1;
  padding-left: 20rpx;
  text-align: right;
}

.notes-input {
  display: block;
  width: auto;
  min-height: 150rpx;
  margin: 18rpx 24rpx;
  padding: 16rpx;
  border-radius: 12rpx;
  color: #1f2937;
  background: #f8f9fa;
  font-size: 23rpx;
}

.image-heading {
  padding: 0 24rpx;
}

.image-heading .field-label {
  margin-bottom: 12rpx;
}

.image-count {
  margin: 0 0 12rpx;
}

.image-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  padding: 0 24rpx 22rpx;
}

.evidence-item,
.evidence-add {
  position: relative;
  width: 128rpx;
  height: 128rpx;
  overflow: hidden;
  border-radius: 12rpx;
}

.evidence-image {
  width: 100%;
  height: 100%;
}

.evidence-remove {
  position: absolute;
  top: 6rpx;
  right: 6rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36rpx;
  height: 36rpx;
  border-radius: 10rpx;
  color: #ffffff;
  background: rgba(31, 41, 55, 0.82);
}

.evidence-add {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  border: 1rpx dashed #cbd1d8;
  color: #6b7280;
  background: #f8f9fa;
  font-size: 20rpx;
}

.add-plus {
  font-size: 36rpx;
  line-height: 1;
}

.footer-bar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 16rpx;
  height: calc(112rpx + env(safe-area-inset-bottom));
  padding: 14rpx 24rpx env(safe-area-inset-bottom);
  border-top: 1rpx solid #e9eaec;
  box-sizing: border-box;
  background: #ffffff;
}

.footer-summary {
  flex: 1;
  min-width: 0;
}

.footer-title,
.footer-sub {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.footer-title {
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 700;
}

.footer-sub {
  margin-top: 5rpx;
  color: #8b929c;
  font-size: 18rpx;
}

.save-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 210rpx;
  height: 78rpx;
  border-radius: 12rpx;
  color: #ffffff;
  background: #1f2937;
  font-size: 25rpx;
  font-weight: 700;
}

.save-button--hover {
  background: #374151;
}

.save-button.is-disabled {
  opacity: 0.6;
}

.loading-mask {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.18);
}

.loading-card {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 26rpx 32rpx;
  border-radius: 16rpx;
  color: #374151;
  background: #ffffff;
  font-size: 23rpx;
}
</style>
