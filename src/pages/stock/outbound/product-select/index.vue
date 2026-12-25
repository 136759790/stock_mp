<template>
  <view class="select-page">
    <!-- 顶部搜索栏 -->
    <view class="top-bar">
      <van-search :value="keyword" shape="round" background="#ffffff" placeholder="搜索商品名称、编号或条码"
        @change="handleSearchChange" @clear="keyword = ''" />
      <text class="stock-source">库存按仓库统计：{{ warehouseName || '未选择仓库' }}</text>
    </view>

    <!-- 左右双栏选品区 -->
    <view class="select-body">
      <scroll-view scroll-y class="category-sidebar">
        <view class="category-item" :class="{ active: !selectedPrimaryId }" hover-class="category-item--hover"
          @click="selectPrimary('')">
          <text>全部分类</text>
        </view>
        <view v-for="primary in primaryGroups" :key="primary.groupId" class="category-item"
          :class="{ active: selectedPrimaryId === primary.groupId }" hover-class="category-item--hover"
          @click="selectPrimary(primary.groupId)">
          <text class="category-name">{{ primary.name }}</text>
        </view>
      </scroll-view>

      <scroll-view scroll-y class="product-list">
        <view v-if="secondaryGroups.length" class="secondary-list">
          <scroll-view scroll-x :show-scrollbar="false" class="secondary-scroll">
            <view class="secondary-inner">
              <view class="secondary-chip" :class="{ active: !selectedSecondaryId }" hover-class="secondary-chip--hover"
                @click="selectSecondary('')">
                <text>全部</text>
              </view>
              <view v-for="secondary in secondaryGroups" :key="secondary.groupId" class="secondary-chip"
                :class="{ active: selectedSecondaryId === secondary.groupId }" hover-class="secondary-chip--hover"
                @click="selectSecondary(secondary.groupId)">
                <text>{{ secondary.name }}</text>
              </view>
            </view>
          </scroll-view>
        </view>

        <view v-for="(item, index) in filteredItems" :key="item._id" class="product-group" :class="{
          'has-divider': index < filteredItems.length - 1,
        }">
          <view class="product-row" :class="{
            'is-selected': getProductSelectedQuantity(item) > 0,
          }" hover-class="product-row--hover">
            <view class="product-main" hover-class="product-main--hover"
              @click="isMultiSku(item) ? toggleExpand(item._id) : openProductSheet(item, false, item.skus?.[0])">
              <view class="product-title-row">
                <text class="product-name">{{ item.name }}</text>
              </view>
              <text class="product-code">
                {{ isMultiSku(item) ? `${item.skus?.length} 个规格` : `编号：${item.code || '未设置'}` }}
              </text>
              <text class="warehouse-stock">库存 {{ item.quantity }}{{ item.unit ? ` ${item.unit}` : '' }}</text>
              <text v-if="!isMultiSku(item) && strategyLabel(getCartEntry(item._id, item.skus?.[0]?.skuId)?.outboundStrategy)" class="selection-strategy">
                {{ strategyLabel(getCartEntry(item._id, item.skus?.[0]?.skuId)?.outboundStrategy) }}
              </text>
              <text
                v-if="locationManagementEnabled && getCartLocationName(getCartEntry(item._id, item.skus?.[0]?.skuId))"
                class="selection-strategy"
              >
                {{ isTransferFlow ? '调出' : '出库' }}库位：{{ getCartLocationName(getCartEntry(item._id, item.skus?.[0]?.skuId)) }}
              </text>
            </view>

            <view v-if="isMultiSku(item)" class="multi-sku-trigger" @click="toggleExpand(item._id)">
              <text v-if="getProductSelectedQuantity(item) > 0" class="multi-selected-badge">
                已选 {{ getProductSelectedQuantity(item) }}
              </text>
              <text v-else class="multi-sku-hint">选规格</text>
              <van-icon :name="expandedProductIds[item._id] ? 'arrow-down' : 'arrow'" size="14px" color="#6b7280" />
            </view>

            <view v-else class="stepper">
              <view class="step-btn" :class="{ disabled: !getCartEntry(item._id, item.skus?.[0]?.skuId) }"
                hover-class="step-btn--hover" @click.stop="decreaseProductQuantity(item, item.skus?.[0])">−</view>
              <text class="step-value">{{ getCartEntry(item._id, item.skus?.[0]?.skuId)?.quantity || 0 }}</text>
              <view class="step-btn step-btn--add"
                :class="{ disabled: (getCartEntry(item._id, item.skus?.[0]?.skuId)?.quantity || 0) >= item.quantity }"
                hover-class="step-btn--add-hover" @click.stop="increaseProductQuantity(item, item.skus?.[0])">＋</view>
            </view>
          </view>

          <view v-if="isMultiSku(item) && expandedProductIds[item._id]" class="sku-sub-list">
            <view v-for="sku in item.skus" :key="sku.skuId" class="sku-sub-row">
              <view class="sku-sub-main" @click="openProductSheet(item, false, sku)">
                <text class="sku-sub-name">{{ sku.name }}</text>
                <text class="sku-sub-code">库存 {{ sku.quantity }}{{ item.unit ? ` ${item.unit}` : '' }}</text>
                <text v-if="strategyLabel(getCartEntry(item._id, sku.skuId)?.outboundStrategy)" class="selection-strategy">
                  {{ strategyLabel(getCartEntry(item._id, sku.skuId)?.outboundStrategy) }}
                </text>
                <text
                  v-if="locationManagementEnabled && getCartLocationName(getCartEntry(item._id, sku.skuId))"
                  class="selection-strategy"
                >
                  {{ isTransferFlow ? '调出' : '出库' }}库位：{{ getCartLocationName(getCartEntry(item._id, sku.skuId)) }}
                </text>
              </view>
              <view class="stepper">
                <view class="step-btn" :class="{ disabled: !getCartEntry(item._id, sku.skuId) }"
                  hover-class="step-btn--hover" @click.stop="decreaseProductQuantity(item, sku)">−</view>
                <text class="step-value">{{ getCartEntry(item._id, sku.skuId)?.quantity || 0 }}</text>
                <view class="step-btn step-btn--add"
                  :class="{ disabled: (getCartEntry(item._id, sku.skuId)?.quantity || 0) >= sku.quantity }"
                  hover-class="step-btn--add-hover" @click.stop="increaseProductQuantity(item, sku)">＋</view>
              </view>
            </view>
          </view>
        </view>

        <view v-if="filteredItems.length === 0" class="empty-state">
          <text class="empty-mark">∅</text>
          <text class="empty-title">暂无匹配商品</text>
          <text class="empty-sub">换个关键词或切换分类试试</text>
        </view>
      </scroll-view>
    </view>

    <!-- 底部已选汇总与完成胶囊按钮 -->
    <view class="bottom-bar">
      <view class="summary">
        <text class="summary-title">已选 {{ selectedCount }} 种商品</text>
        <text class="summary-sub">合计数量 {{ totalQuantity }}</text>
      </view>
      <view class="complete-button" hover-class="complete-button--hover" @click="completeSelection">
        <text>完成</text>
      </view>
    </view>

    <van-popup :show="showSheet" position="bottom" round safe-area-inset-bottom @close="closeSheet">
      <view class="batch-sheet">
        <view class="sheet-grabber" />
        <view class="sheet-header">
          <view class="sheet-title-wrap">
            <text class="sheet-title">{{ isTransferFlow ? '设置调拨商品' : '设置出库商品' }}</text>
            <view class="sheet-meta">
              <text class="sheet-product-name">{{ activeProduct?.name || '选择商品' }}</text>
              <text v-if="activeSku && activeSku.name !== '默认'" class="sheet-sku-tag">{{ activeSku.name }}</text>
            </view>
            <view class="sheet-stock-info">
              <text class="sheet-warehouse">仓库：{{ warehouseName || '未选择' }}</text>
              <text class="sheet-stock-value">可用 {{ availableQuantity }}{{ activeProduct?.unit ? ` ${activeProduct.unit}` : ' 件' }}</text>
            </view>
          </view>
          <view class="sheet-close" hover-class="sheet-close--hover" @click="closeSheet">
            <van-icon name="cross" size="16px" color="#6b7280" />
          </view>
        </view>

        <view
          v-if="locationManagementEnabled"
          class="location-select-row"
        >
          <text class="location-select-label">{{ isTransferFlow ? '调出库位' : '出库库位' }}</text>
          <picker
            mode="selector"
            :range="activeLocations"
            range-key="name"
            :value="selectedLocationIndex"
            @change="handleLocationChange"
          >
            <view class="location-select-control">
              <text :class="{ 'location-select-placeholder': !activeLocationName }">
                {{ activeLocationName || '请选择库位' }}
              </text>
              <van-icon name="arrow-down" size="14px" color="#8a9099" />
            </view>
          </picker>
        </view>

        <view
          v-if="locationManagementEnabled && !activeLocations.length"
          class="sheet-error"
        >
          {{ locationError || '该仓库暂无启用库位，请先在仓库管理中启用库位。' }}
        </view>
        <view v-if="batchLoading" class="sheet-state">
          <van-loading type="spinner" size="20px" color="#1684fc" />
          <text>正在读取批次库存...</text>
        </view>
        <view v-else-if="batchError" class="sheet-error">
          <van-icon name="warning-o" size="18px" color="#dc2626" />
          <text>{{ batchError }}</text>
        </view>
        <view
          v-else-if="locationManagementEnabled && !activeLocationId"
          class="sheet-state"
        >
          请先选择{{ isTransferFlow ? '调出' : '出库' }}库位
        </view>
        <view v-else-if="activeBatches.length === 0" class="sheet-state">
          {{ isTransferFlow ? '该仓库暂无可调拨批次' : '该仓库暂无可出库批次' }}
        </view>
        <template v-else>
          <view class="quantity-card">
            <view class="quantity-card-head">
              <text class="quantity-card-label">{{ isTransferFlow ? '调拨数量' : '出库数量' }}</text>
              <text class="quantity-card-tip">最多 {{ availableQuantity }}{{ activeProduct?.unit ? ` ${activeProduct.unit}` : ' 件' }}</text>
            </view>
            <view class="quantity-stepper">
              <view
                class="quantity-step-btn"
                :class="{ 'is-disabled': Number(quantityInput) <= 1 }"
                hover-class="quantity-step-btn--hover"
                @click="adjustQuantity(-1)"
              >
                <text>−</text>
              </view>
              <view class="quantity-input-wrap">
                <input class="quantity-input" type="number" :value="quantityInput" maxlength="16"
                  placeholder="1" @input="handleQuantityInput" />
                <text v-if="activeProduct?.unit" class="quantity-unit">{{ activeProduct.unit }}</text>
              </view>
              <view class="quantity-step-btn quantity-step-btn--add"
                :class="{ 'is-disabled': Number(quantityInput) >= availableQuantity }"
                hover-class="quantity-step-btn--add-hover" @click="adjustQuantity(1)">
                <text>＋</text>
              </view>
            </view>
            <view class="quantity-presets">
              <view v-for="delta in [5, 10, 50, 100]" :key="delta"
                class="quantity-preset-chip" hover-class="quantity-preset-chip--hover"
                @click="adjustQuantityPreset(delta)">
                <text>+{{ delta }}</text>
              </view>
            </view>
          </view>

          <view class="strategy-section">
            <text class="sheet-label">批次分配策略</text>
            <view class="strategy-options">
              <view class="strategy-option" :class="{ active: selectedStrategy === 'fifo' }"
                @click="selectAutoStrategy('fifo')">先进先出</view>
              <view v-if="hasExpiryBatch" class="strategy-option"
                :class="{ active: selectedStrategy === 'expiry' }" @click="selectAutoStrategy('expiry')">
                先到期先出
              </view>
              <text v-if="selectedStrategy === 'manual'" class="manual-strategy">手动批次</text>
            </view>
          </view>

          <view class="manual-batch-row" hover-class="manual-batch-row--hover" @click="openBatchSelect">
            <view class="manual-batch-copy">
              <text class="sheet-label">手动选择批次</text>
              <text class="manual-batch-hint">
                {{ manualBatchAllocations.length
                  ? `已选 ${manualBatchAllocations.length} 个批次，共 ${manualTotal} 件`
                  : '进入批次列表分别设置数量' }}
              </text>
            </view>
            <van-icon name="arrow" size="16px" color="#9ca3af" />
          </view>
        </template>

        <view v-if="!batchLoading && getCartEntry(activeProduct?._id || '', activeSku?.skuId)" class="sheet-actions">
          <view class="sheet-remove" hover-class="sheet-remove--hover" @click="removeActiveProduct">移除商品</view>
          <view v-if="!batchError && activeBatches.length" class="sheet-confirm" @click="confirmProduct">
            {{ selectedStrategy === 'manual' ? `确认 ${manualTotal} 件` : '确定' }}
          </view>
        </view>
        <view v-else-if="!batchLoading && !batchError && activeBatches.length" class="sheet-actions">
          <view class="sheet-confirm" @click="confirmProduct">
            {{ selectedStrategy === 'manual' ? `确认 ${manualTotal} 件` : '确定' }}
          </view>
        </view>
      </view>
    </van-popup>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { listInventory } from '@/services/inventory'
import {
  listStockBatches,
  listStockProductGroups,
  getWarehouseLocationSettings,
  listWarehouseLocations,
  type OutboundRecordItem,
  type OutboundStrategy,
  type StockBatch,
  type StockBatchAllocation,
  type StockProductGroup,
  type StockWarehouseLocation,
} from '@/services/stock'
import type { InventoryItem, ProductSku } from '@/types/inventory'

const authStore = useAuthStore()
const items = ref<InventoryItem[]>([])
const groups = ref<StockProductGroup[]>([])
const selectedPrimaryId = ref('')
const selectedSecondaryId = ref('')
const keyword = ref('')
const cart = ref<Record<string, OutboundRecordItem>>({})
const expandedProductIds = ref<Record<string, boolean>>({})
const warehouseName = ref('')
const warehouseId = ref('')
const locationManagementEnabled = ref(false)
const activeLocations = ref<StockWarehouseLocation[]>([])
const locationError = ref('')
const activeLocationId = ref('')
const activeLocationName = ref('')
const isTransferFlow = ref(false)
const showSheet = ref(false)
const activeProduct = ref<InventoryItem | null>(null)
const activeSku = ref<ProductSku | null>(null)
const activeBatches = ref<StockBatch[]>([])
const batchLoading = ref(false)
const batchError = ref('')
const quantityInput = ref('1')
const selectedStrategy = ref<OutboundStrategy>('fifo')
const manualBatchAllocations = ref<StockBatchAllocation[]>([])
let batchRequestSequence = 0

const primaryGroups = computed(() => groups.value.filter((group) => !group.parentId))
const secondaryGroups = computed(() =>
  selectedPrimaryId.value
    ? groups.value.filter((group) => group.parentId === selectedPrimaryId.value)
    : [],
)
const filteredItems = computed(() => {
  const search = keyword.value.trim().toLocaleLowerCase()
  return items.value.filter((item) => {
    const matchesCategory =
      !selectedPrimaryId.value ||
      (selectedSecondaryId.value
        ? item.groupId === selectedSecondaryId.value
        : item.groupId === selectedPrimaryId.value ||
        groups.value.some(
          (group) =>
            group.groupId === item.groupId &&
            group.parentId === selectedPrimaryId.value,
        ))
    const matchesSearch =
      !search ||
      item.name.toLocaleLowerCase().includes(search) ||
      (item.code?.toLocaleLowerCase().includes(search) ?? false) ||
      (item.barcode?.toLocaleLowerCase().includes(search) ?? false) ||
      (item.skus?.some(
        (sku) =>
          sku.name.toLocaleLowerCase().includes(search) ||
          (sku.code?.toLocaleLowerCase().includes(search) ?? false) ||
          (sku.barcode?.toLocaleLowerCase().includes(search) ?? false),
      ) ?? false)
    return matchesCategory && matchesSearch
  })
})
const selectedCount = computed(() => Object.keys(cart.value).length)
const totalQuantity = computed(() =>
  Object.values(cart.value).reduce((total, entry) => total + entry.quantity, 0),
)
const availableQuantity = computed(() =>
  activeBatches.value.reduce((total, batch) => total + batch.remainingQuantity, 0),
)
const hasExpiryBatch = computed(() => activeBatches.value.some((batch) => Boolean(batch.expiryDate)))
const manualTotal = computed(() =>
  manualBatchAllocations.value.reduce((total, allocation) => total + allocation.quantity, 0),
)

onLoad((pageOptions) => {
  uni.$on('stock:outbound-batches-selected', handleManualBatchesSelected)
  uni.$on('stock:transfer-batches-selected', handleManualBatchesSelected)
  isTransferFlow.value = pageOptions?.workflow === 'transfer'
  if (isTransferFlow.value) uni.setNavigationBarTitle({ title: '选择调拨商品' })
  if (typeof pageOptions?.warehouse === 'string') {
    try {
      warehouseName.value = decodeURIComponent(pageOptions.warehouse)
    } catch {
      warehouseName.value = pageOptions.warehouse
    }
    if (typeof pageOptions?.warehouseId === 'string') {
      try {
        warehouseId.value = decodeURIComponent(pageOptions.warehouseId)
      } catch {
        warehouseId.value = pageOptions.warehouseId
      }
    }
  }
  try {
    const selected = typeof pageOptions?.selected === 'string'
      ? JSON.parse(decodeURIComponent(pageOptions.selected))
      : []
    if (Array.isArray(selected)) {
      cart.value = {}
      for (const entry of selected) {
        if (
          entry &&
          typeof entry.productId === 'string' &&
          typeof entry.name === 'string' &&
          Number.isSafeInteger(entry.quantity) &&
          entry.quantity > 0
        ) {
          const skuId = typeof entry.skuId === 'string' ? entry.skuId : undefined
          const key = getCartKey(entry.productId, skuId)
          cart.value[key] = {
            productId: entry.productId,
            ...(skuId ? { skuId } : {}),
            ...(typeof entry.skuName === 'string' ? { skuName: entry.skuName } : {}),
            name: entry.name,
            code: typeof entry.code === 'string' ? entry.code : undefined,
            unit: typeof entry.unit === 'string' ? entry.unit : undefined,
            quantity: entry.quantity,
            outboundStrategy: isOutboundStrategy(entry.outboundStrategy)
              ? entry.outboundStrategy
              : 'fifo',
            ...(typeof entry.locationId === 'string'
              ? { locationId: entry.locationId }
              : {}),
            ...(typeof entry.locationName === 'string'
              ? { locationName: entry.locationName }
              : {}),
            ...(typeof entry.sourceLocationId === 'string'
              ? { sourceLocationId: entry.sourceLocationId }
              : {}),
            ...(typeof entry.sourceLocationName === 'string'
              ? { sourceLocationName: entry.sourceLocationName }
              : {}),
            ...(typeof entry.destinationLocationId === 'string'
              ? { destinationLocationId: entry.destinationLocationId }
              : {}),
            ...(typeof entry.destinationLocationName === 'string'
              ? { destinationLocationName: entry.destinationLocationName }
              : {}),
            batchAllocations: Array.isArray(entry.batchAllocations)
              ? entry.batchAllocations.filter(isBatchAllocation)
              : [],
          }
          if (skuId) {
            expandedProductIds.value[entry.productId] = true
          }
        }
      }
    }
  } catch (error) {
    console.error('恢复已选商品失败', error)
  }
  void loadData(
    typeof pageOptions?.productId === 'string' ? pageOptions.productId : '',
    pageOptions?.addOne === '1',
    typeof pageOptions?.skuId === 'string' ? pageOptions.skuId : '',
  )
})

onUnload(() => {
  uni.$off('stock:outbound-batches-selected', handleManualBatchesSelected)
  uni.$off('stock:transfer-batches-selected', handleManualBatchesSelected)
})

function isOutboundStrategy(value: unknown): value is OutboundStrategy {
  return value === 'fifo' || value === 'expiry' || value === 'manual'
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

async function loadData(initialProductId: string, addOne: boolean, initialSkuId = '') {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    const [inventory, groupResult, locationSettings] = await Promise.all([
      listInventory(tenantId, warehouseName.value),
      listStockProductGroups(tenantId),
      getWarehouseLocationSettings(tenantId),
    ])
    locationManagementEnabled.value = locationSettings.locationManagementEnabled
    if (locationManagementEnabled.value) {
      if (!warehouseId.value) {
        locationError.value = '仓库信息无效，无法加载库位'
      } else {
        const locationResult = await listWarehouseLocations(tenantId, warehouseId.value)
        activeLocations.value = locationResult.locations.filter(
          (location) => location.status === 'active',
        )
      }
    }
    items.value = inventory
    groups.value = groupResult.groups
    if (initialProductId) {
      const initialProduct = items.value.find((item) => item._id === initialProductId)
      if (initialProduct) {
        const targetSku = initialSkuId
          ? initialProduct.skus?.find((sku) => sku.skuId === initialSkuId)
          : initialProduct.skus?.length === 1
            ? initialProduct.skus[0]
            : undefined
        if (isMultiSku(initialProduct) && !targetSku) {
          expandedProductIds.value[initialProduct._id] = true
          return
        }
        if (targetSku) expandedProductIds.value[initialProduct._id] = true
        await openProductSheet(initialProduct, addOne, targetSku)
      }
    }
  } catch (error) {
    locationError.value = error instanceof Error ? error.message : '加载库位列表失败'
    uni.showToast({
      title: error instanceof Error ? error.message : '加载失败',
      icon: 'none',
    })
  }
}

function getCartKey(productId: string, skuId?: string) {
  return skuId ? `${productId}::${skuId}` : productId
}

function isMultiSku(item: InventoryItem) {
  return Array.isArray(item.skus) && item.skus.length > 1
}

function toggleExpand(productId: string) {
  expandedProductIds.value[productId] = !expandedProductIds.value[productId]
}

function getCartEntry(productId: string, skuId?: string) {
  return cart.value[getCartKey(productId, skuId)]
}

function getCartLocationName(entry?: OutboundRecordItem) {
  return isTransferFlow.value
    ? entry?.sourceLocationName
    : entry?.locationName
}

function getProductSelectedQuantity(item: InventoryItem) {
  return Object.values(cart.value)
    .filter((entry) => entry.productId === item._id)
    .reduce((total, entry) => total + entry.quantity, 0)
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  keyword.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function selectPrimary(groupId: string) {
  selectedPrimaryId.value = groupId
  selectedSecondaryId.value = ''
}

function selectSecondary(groupId: string) {
  selectedSecondaryId.value = groupId
}

async function openProductSheet(item: InventoryItem, addOne = false, sku?: ProductSku) {
  activeProduct.value = item
  activeSku.value = sku || (item.skus?.length === 1 ? item.skus[0] : null)
  activeBatches.value = []
  batchError.value = ''
  batchLoading.value = false
  showSheet.value = true
  const existing = getCartEntry(item._id, activeSku.value?.skuId)
  const existingLocationId = isTransferFlow.value
    ? existing?.sourceLocationId
    : existing?.locationId
  const existingLocation = activeLocations.value.find(
    (location) => location.locationId === existingLocationId,
  )
  activeLocationId.value = existingLocation?.locationId || ''
  activeLocationName.value = existingLocation?.name || ''
  if (existingLocationId && !existingLocation && locationManagementEnabled.value) {
    uni.showToast({ title: '原库位已停用，请重新选择库位', icon: 'none' })
  }
  selectedStrategy.value = existing?.outboundStrategy || 'fifo'
  const startingQuantity = (existing?.quantity || 0) +
    (addOne && existing?.outboundStrategy !== 'manual' ? 1 : 0)
  quantityInput.value = String(startingQuantity || 1)
  manualBatchAllocations.value = (existing?.batchAllocations || []).map((allocation) => ({
    ...allocation,
  }))

  if (!warehouseName.value) {
    batchError.value = isTransferFlow.value
      ? '请先返回调拨单选择调出仓库'
      : '请先返回出库单选择出货仓库'
    return
  }

  await loadActiveBatches()
}

async function loadActiveBatches() {
  const requestSequence = ++batchRequestSequence
  const item = activeProduct.value
  const tenantId = authStore.currentTenant?.tenantId
  activeBatches.value = []
  batchError.value = ''
  if (!item || !tenantId) {
    batchError.value = '当前工作空间不可用'
    return
  }
  if (locationManagementEnabled.value) {
    if (!activeLocations.value.length) {
      batchError.value = locationError.value || '该仓库暂无启用库位'
      return
    }
    if (!activeLocationId.value) return
  }
  batchLoading.value = true
  try {
    const result = await listStockBatches(tenantId, {
      productId: item._id,
      ...(activeSku.value?.skuId ? { skuId: activeSku.value.skuId } : {}),
      warehouse: warehouseName.value,
      ...(locationManagementEnabled.value && activeLocationId.value
        ? { locationId: activeLocationId.value }
        : {}),
    })
    if (requestSequence !== batchRequestSequence) return
    activeBatches.value = result.batches
      .filter((batch) =>
        batch.productId === item._id &&
        (!activeSku.value?.skuId || batch.skuId === activeSku.value.skuId) &&
        batch.warehouse === warehouseName.value &&
        (!locationManagementEnabled.value ||
          batch.locationId === activeLocationId.value) &&
        batch.status === 'active' &&
        batch.remainingQuantity > 0,
      )
      .sort((first, second) => first.createdAt - second.createdAt)
    const refreshedAllocations: StockBatchAllocation[] = []
    let allocationsChanged = false
    for (const allocation of manualBatchAllocations.value) {
      const batch = activeBatches.value.find(
        (candidate) => candidate.batchId === allocation.batchId,
      )
      const available = batch?.remainingQuantity || 0
      if (!batch || allocation.quantity > available) allocationsChanged = true
      if (batch && Math.min(allocation.quantity, available) > 0) {
        refreshedAllocations.push({
          batchId: batch.batchId,
          batchNo: batch.batchNo,
          quantity: Math.min(allocation.quantity, available),
        })
      }
    }
    manualBatchAllocations.value = refreshedAllocations
    if (selectedStrategy.value === 'manual') {
      quantityInput.value = String(manualTotal.value || 1)
    }
    if (allocationsChanged) {
      uni.showToast({ title: '批次库存有变化，请重新确认各批次数量', icon: 'none' })
    }
    if (selectedStrategy.value === 'expiry' && !hasExpiryBatch.value) {
      selectedStrategy.value = 'fifo'
    }
  } catch (error) {
    if (requestSequence !== batchRequestSequence) return
    batchError.value = error instanceof Error ? error.message : '批次库存加载失败'
  } finally {
    if (requestSequence === batchRequestSequence) batchLoading.value = false
  }
}

function handleLocationChange(event: { detail?: { value?: string | number } }) {
  const index = Number(event.detail?.value)
  const location = activeLocations.value[index]
  if (!location) return
  activeLocationId.value = location.locationId
  activeLocationName.value = location.name
  manualBatchAllocations.value = []
  selectedStrategy.value = 'fifo'
  void loadActiveBatches()
}

const selectedLocationIndex = computed(() => {
  const index = activeLocations.value.findIndex(
    (location) => location.locationId === activeLocationId.value,
  )
  return Math.max(index, 0)
})

function closeSheet() {
  batchRequestSequence += 1
  batchLoading.value = false
  showSheet.value = false
}

function handleQuantityInput(event: Event) {
  const detail = (event as Event & { detail?: { value?: string } }).detail
  const targetValue = (event.target as HTMLInputElement | null)?.value
  quantityInput.value = detail?.value ?? targetValue ?? ''
}

function adjustQuantity(delta: number) {
  const current = Number(quantityInput.value) || 0
  const next = Math.max(1, current + delta)
  if (delta > 0 && next > availableQuantity.value) {
    uni.showToast({
      title: `${isTransferFlow.value ? '调拨' : '出库'}数量超过该仓库可用库存`,
      icon: 'none',
    })
    return
  }
  quantityInput.value = String(next)
}

function adjustQuantityPreset(delta: number) {
  const current = Number(quantityInput.value) || 0
  quantityInput.value = String(
    Math.max(1, Math.min(availableQuantity.value, current + delta)),
  )
}

function selectAutoStrategy(strategy: 'fifo' | 'expiry') {
  selectedStrategy.value = strategy
  manualBatchAllocations.value = []
}

function openBatchSelect() {
  const item = activeProduct.value
  if (!item) return
  const quantity = Number(quantityInput.value)
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    uni.showToast({ title: `请先输入有效的${isTransferFlow.value ? '调拨' : '出库'}数量`, icon: 'none' })
    return
  }
  if (quantity > availableQuantity.value) {
    uni.showToast({ title: `${isTransferFlow.value ? '调拨' : '出库'}数量超过该仓库可用库存`, icon: 'none' })
    return
  }
  navigateToBatchSelect(item, quantity, manualBatchAllocations.value, false, activeSku.value)
}

function navigateToBatchSelect(
  item: InventoryItem,
  quantity: number,
  allocations: StockBatchAllocation[],
  applyToCart: boolean,
  sku?: ProductSku | null,
) {
  if (isMultiSku(item) && !sku?.skuId) {
    uni.showToast({ title: '请先选择商品规格', icon: 'none' })
    return
  }
  const maxQuantity = sku ? sku.quantity : item.quantity
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > maxQuantity) {
    uni.showToast({ title: '出库数量超过该仓库可用库存', icon: 'none' })
    return
  }
  const selected = encodeURIComponent(JSON.stringify(allocations))
  const query = [
    `productId=${encodeURIComponent(item._id)}`,
    ...(sku?.skuId ? [`skuId=${encodeURIComponent(sku.skuId)}`] : []),
    `productName=${encodeURIComponent(sku && sku.name !== '默认' ? `${item.name} (${sku.name})` : item.name)}`,
    `warehouse=${encodeURIComponent(warehouseName.value)}`,
    ...(locationManagementEnabled.value && activeLocationId.value
      ? [`locationId=${encodeURIComponent(activeLocationId.value)}`]
      : []),
    `maxQuantity=${maxQuantity}`,
    `selected=${selected}`,
    `applyToCart=${applyToCart ? '1' : '0'}`,
    ...(isTransferFlow.value ? ['workflow=transfer'] : []),
  ].join('&')
  uni.navigateTo({ url: `/pages/stock/outbound/batch-select/index?${query}` })
}

function handleManualBatchesSelected(payload: {
  productId?: string
  skuId?: string
  allocations?: StockBatchAllocation[]
  quantity?: number
  applyToCart?: boolean
}) {
  if (
    !payload.productId ||
    !Array.isArray(payload.allocations) ||
    typeof payload.quantity !== 'number' ||
    !Number.isSafeInteger(payload.quantity) ||
    payload.quantity <= 0 ||
    payload.allocations.length === 0 ||
    payload.allocations.some(
      (allocation) =>
        !allocation.batchId ||
        !Number.isSafeInteger(allocation.quantity) ||
        allocation.quantity <= 0,
    ) ||
    payload.allocations.reduce((total, allocation) => total + allocation.quantity, 0) !==
      payload.quantity
  ) {
    uni.showToast({ title: '手动批次数量无效，请重新选择', icon: 'none' })
    return
  }
  const allocations = payload.allocations.map((allocation) => ({ ...allocation }))
  if (payload.applyToCart) {
    const key = getCartKey(payload.productId, payload.skuId)
    const existing = cart.value[key]
    const item = items.value.find((candidate) => candidate._id === payload.productId)
    const sku = payload.skuId
      ? item?.skus?.find((candidate) => candidate.skuId === payload.skuId)
      : undefined
    const maxQty = sku ? sku.quantity : item?.quantity || 0
    if (!existing || !item || payload.quantity > maxQty) {
      uni.showToast({ title: '商品库存已变化，请重新选择批次', icon: 'none' })
      return
    }
    cart.value[key] = {
      ...existing,
      quantity: payload.quantity,
      outboundStrategy: 'manual',
      batchAllocations: allocations,
    }
    return
  }
  if (
    payload.productId !== activeProduct.value?._id ||
    (payload.skuId || '') !== (activeSku.value?.skuId || '')
  ) {
    return
  }
  manualBatchAllocations.value = allocations
  quantityInput.value = String(payload.quantity)
  selectedStrategy.value = 'manual'
}

function strategyLabel(strategy?: OutboundStrategy) {
  if (strategy === 'expiry') return '先到期先出'
  if (strategy === 'manual') return '手动批次'
  return ''
}

function confirmProduct() {
  const item = activeProduct.value
  if (!item) return
  if (
    locationManagementEnabled.value &&
    (!activeLocationId.value || !activeLocationName.value)
  ) {
    uni.showToast({ title: isTransferFlow.value ? '请选择调出库位' : '请选择出库库位', icon: 'none' })
    return
  }
  const quantity = Number(quantityInput.value)
  let batchAllocations: StockBatchAllocation[] | undefined
  if (selectedStrategy.value === 'manual') {
    if (manualBatchAllocations.value.length === 0 || manualTotal.value !== quantity) {
      uni.showToast({ title: `手动批次数量需要与${isTransferFlow.value ? '调拨' : '出库'}数量一致`, icon: 'none' })
      return
    }
    batchAllocations = manualBatchAllocations.value.map((allocation) => ({ ...allocation }))
  }
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    uni.showToast({ title: `请输入有效的${isTransferFlow.value ? '调拨' : '出库'}数量`, icon: 'none' })
    return
  }
  if (quantity > availableQuantity.value) {
    uni.showToast({ title: `${isTransferFlow.value ? '调拨' : '出库'}数量超过该仓库可用库存`, icon: 'none' })
    return
  }
  const sku = activeSku.value
  const key = getCartKey(item._id, sku?.skuId)
  const existing = getCartEntry(item._id, sku?.skuId)
  cart.value[key] = {
    ...(isTransferFlow.value && existing?.destinationLocationId
      ? {
          destinationLocationId: existing.destinationLocationId,
          destinationLocationName: existing.destinationLocationName,
        }
      : {}),
    productId: item._id,
    ...(sku?.skuId ? { skuId: sku.skuId, skuName: sku.name } : {}),
    name: item.name,
    code: sku?.code || item.code,
    unit: item.unit,
    quantity,
    outboundStrategy: selectedStrategy.value,
    ...(locationManagementEnabled.value
      ? isTransferFlow.value
        ? {
            sourceLocationId: activeLocationId.value,
            sourceLocationName: activeLocationName.value,
          }
        : {
          locationId: activeLocationId.value,
          locationName: activeLocationName.value,
          }
      : {}),
    ...(batchAllocations ? { batchAllocations } : {}),
  }
  closeSheet()
}

function removeActiveProduct() {
  if (activeProduct.value) {
    delete cart.value[getCartKey(activeProduct.value._id, activeSku.value?.skuId)]
  }
  closeSheet()
}

function increaseProductQuantity(item: InventoryItem, sku?: ProductSku) {
  const key = getCartKey(item._id, sku?.skuId)
  const existing = cart.value[key]
  if (locationManagementEnabled.value) {
    if (existing?.outboundStrategy === 'manual') {
      if (!existing.batchAllocations?.length) {
        uni.showToast({ title: '请重新选择手动出库批次', icon: 'none' })
        return
      }
      navigateToBatchSelect(item, existing.quantity + 1, existing.batchAllocations, true, sku)
      return
    }
    void openProductSheet(item, true, sku)
    return
  }
  const current = existing?.quantity || 0
  const maxQuantity = sku ? sku.quantity : item.quantity
  if (current >= maxQuantity) {
    uni.showToast({ title: `${isTransferFlow.value ? '调拨' : '出库'}数量超过该仓库可用库存`, icon: 'none' })
    return
  }
  if (existing?.outboundStrategy === 'manual') {
    if (!existing.batchAllocations?.length) {
      uni.showToast({ title: `请重新选择手动${isTransferFlow.value ? '调拨' : '出库'}批次`, icon: 'none' })
      return
    }
    navigateToBatchSelect(item, current + 1, existing.batchAllocations, true, sku)
    return
  }
  cart.value[key] = {
    productId: item._id,
    ...(sku?.skuId ? { skuId: sku.skuId, skuName: sku.name } : {}),
    name: item.name,
    code: sku?.code || item.code,
    unit: item.unit,
    quantity: current + 1,
    outboundStrategy: existing?.outboundStrategy || 'fifo',
    ...(existing?.locationId
      ? {
          locationId: existing.locationId,
          locationName: existing.locationName,
        }
      : {}),
  }
}

function decreaseProductQuantity(item: InventoryItem, sku?: ProductSku) {
  const key = getCartKey(item._id, sku?.skuId)
  const existing = cart.value[key]
  if (!existing) return
  if (existing.quantity <= 1) {
    delete cart.value[key]
    return
  }
  if (existing.outboundStrategy === 'manual') {
    if (!existing.batchAllocations?.length) {
      uni.showToast({ title: `请重新选择手动${isTransferFlow.value ? '调拨' : '出库'}批次`, icon: 'none' })
      return
    }
    const allocations = existing.batchAllocations.map((allocation) => ({ ...allocation }))
    let remaining = 1
    for (let index = allocations.length - 1; index >= 0 && remaining > 0; index -= 1) {
      const allocated = allocations[index].quantity
      const reduced = Math.min(allocated, remaining)
      allocations[index].quantity -= reduced
      remaining -= reduced
      if (allocations[index].quantity === 0) allocations.splice(index, 1)
    }
    if (remaining > 0) {
      uni.showToast({ title: '手动批次数量不一致，请重新选择批次', icon: 'none' })
      return
    }
    cart.value[key] = {
      ...existing,
      quantity: existing.quantity - 1,
      batchAllocations: allocations,
    }
    return
  }
  cart.value[key] = { ...existing, quantity: existing.quantity - 1 }
}

function completeSelection() {
  uni.$emit(
    isTransferFlow.value
      ? 'stock:transfer-products-selected'
      : 'stock:outbound-products-selected',
    Object.values(cart.value),
  )
  uni.navigateBack()
}
</script>

<style scoped>
.select-page {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: #f5f6f8;
  box-sizing: border-box;
}

/* 顶部搜索栏 */
.top-bar {
  padding: 14rpx 24rpx;
  background: #ffffff;
  border-bottom: 1rpx solid #eceef2;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.top-bar :deep(.van-search) {
  padding: 0;
}

.top-bar :deep(.van-search__content) {
  background: #f3f4f6;
}

.stock-source {
  padding: 0 4rpx;
  color: #8b929c;
  font-size: 21rpx;
}

/* 双栏容器 */
.select-body {
  flex: 1;
  min-height: 0;
  display: flex;
  padding-bottom: calc(120rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

/* 左侧一级分类栏 */
.category-sidebar {
  width: 204rpx;
  flex-shrink: 0;
  background: #eef0f4;
  border-right: 1rpx solid #e5e7eb;
}

.category-item {
  min-height: 104rpx;
  padding: 20rpx 18rpx;
  color: #6b7280;
  font-size: 25rpx;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  box-sizing: border-box;
}

.category-item--hover {
  background: #e5e7eb;
}

.category-item.active {
  background: #ffffff;
  color: #1f2937;
  font-weight: 700;
  box-shadow: inset 6rpx 0 0 #1f2937;
}

.category-name {
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  line-height: 1.35;
}

/* 右侧商品列表区 */
.product-list {
  flex: 1;
  min-width: 0;
  background: #ffffff;
  box-sizing: border-box;
}

.product-group.has-divider {
  border-bottom: 1rpx solid #f0f1f3;
}

.multi-sku-trigger {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.multi-sku-hint {
  color: #6b7280;
  font-size: 24rpx;
}

.multi-selected-badge {
  padding: 4rpx 12rpx;
  border-radius: 10rpx;
  background: #eff6ff;
  color: #1684fc;
  font-size: 22rpx;
  font-weight: 600;
}

.sku-sub-list {
  background: #f9fafb;
  padding: 4rpx 24rpx 12rpx 36rpx;
  border-top: 1rpx solid #f0f1f3;
}

.sku-sub-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 14rpx 0;
}

.sku-sub-row + .sku-sub-row {
  border-top: 1rpx solid #eef0f3;
}

.sku-sub-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.sku-sub-name {
  color: #1f2937;
  font-size: 25rpx;
  font-weight: 600;
}

.sku-sub-code {
  color: #8b929c;
  font-size: 21rpx;
}

.secondary-list {
  padding: 16rpx 16rpx 14rpx;
  background: #ffffff;
  border-bottom: 1rpx solid #f2f3f5;
}

.secondary-scroll {
  white-space: nowrap;
}

.secondary-inner {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
}

.secondary-chip {
  height: 54rpx;
  padding: 0 20rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 999rpx;
  background: #f9fafb;
  color: #4b5563;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 22rpx;
  font-weight: 500;
  box-sizing: border-box;
}

.secondary-chip--hover {
  background: #f3f4f6;
}

.secondary-chip.active {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
  font-weight: 600;
}

/* 商品行 */
.product-row {
  min-height: 132rpx;
  padding: 20rpx 20rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  box-sizing: border-box;
}

.product-row.has-divider {
  border-bottom: 1rpx solid #f2f3f5;
}

.product-row.is-selected {
  background: #fafafa;
}

.product-row--hover {
  background: #f9fafb;
}

.product-main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.product-title-row {
  display: flex;
  align-items: baseline;
  gap: 6rpx;
  min-width: 0;
}

.product-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}

.product-code {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #8b929c;
  font-size: 21rpx;
}

.warehouse-stock {
  color: #6b7280;
  font-size: 21rpx;
  font-weight: 600;
}

.selection-strategy {
  color: #8b929c;
  font-size: 20rpx;
}

.product-main--hover {
  opacity: 0.78;
}

.stepper {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.step-btn {
  width: 48rpx;
  height: 48rpx;
  border: 1rpx solid #d1d5db;
  border-radius: 8rpx;
  background: #ffffff;
  color: #1f2937;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 27rpx;
  line-height: 1;
  box-sizing: border-box;
}

.step-btn--hover {
  background: #f3f4f6;
}

.step-btn.disabled {
  opacity: 0.4;
}

.step-btn--add {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
}

.step-btn--add-hover {
  opacity: 0.88;
}

.step-value {
  min-width: 40rpx;
  color: #1f2937;
  text-align: center;
  font-size: 25rpx;
  font-weight: 700;
}

.batch-sheet {
  max-height: 82vh;
  overflow-y: auto;
  padding: 16rpx 28rpx calc(28rpx + env(safe-area-inset-bottom));
  background: #ffffff;
  box-sizing: border-box;
}

.sheet-grabber {
  width: 64rpx;
  height: 8rpx;
  margin: 0 auto 20rpx;
  border-radius: 999rpx;
  background: #e5e7eb;
}

.sheet-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
  margin-bottom: 26rpx;
}

.sheet-title-wrap {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.sheet-title {
  color: #111827;
  font-size: 32rpx;
  font-weight: 700;
  line-height: 1.3;
}

.sheet-meta,
.sheet-stock-info {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10rpx;
}

.sheet-product-name {
  color: #374151;
  font-size: 24rpx;
  font-weight: 600;
}

.sheet-sku-tag {
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  background: #eef2ff;
  color: #4f46e5;
  font-size: 21rpx;
  font-weight: 500;
}

.sheet-warehouse,
.sheet-stock-value {
  color: #8b929c;
  font-size: 22rpx;
}

.sheet-stock-value {
  color: #1684fc;
  font-weight: 600;
}

.sheet-close {
  width: 56rpx;
  height: 56rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.sheet-close--hover {
  background: #e5e7eb;
}

.location-select-row {
  display: flex;
  min-height: 78rpx;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  margin-bottom: 20rpx;
  padding: 0 18rpx;
  border: 1rpx solid #e8edf5;
  border-radius: 12rpx;
  background: #f8fafc;
}

.location-select-label {
  color: #374151;
  font-size: 23rpx;
  font-weight: 600;
}

.location-select-control {
  display: flex;
  align-items: center;
  gap: 8rpx;
  color: #315eb8;
  font-size: 23rpx;
}

.location-select-placeholder {
  color: #9ca3af;
}

.sheet-state,
.sheet-error {
  min-height: 144rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  color: #8b929c;
  font-size: 24rpx;
}

.sheet-error {
  color: #dc2626;
  text-align: center;
}

.quantity-card {
  margin-top: 4rpx;
  padding: 24rpx;
  border: 1rpx solid #eef0f4;
  border-radius: 16rpx;
  background: #f8fafc;
  box-sizing: border-box;
}

.quantity-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.quantity-card-label {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
}

.quantity-card-tip {
  color: #9ca3af;
  font-size: 22rpx;
}

.quantity-stepper {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  margin-top: 24rpx;
}

.quantity-step-btn {
  width: 84rpx;
  height: 84rpx;
  border: 1rpx solid #d1d5db;
  border-radius: 14rpx;
  background: #ffffff;
  color: #1f2937;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 36rpx;
  line-height: 1;
  box-sizing: border-box;
  flex-shrink: 0;
}

.quantity-step-btn--hover {
  background: #f3f4f6;
}

.quantity-step-btn.is-disabled {
  opacity: 0.38;
}

.quantity-step-btn--add {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
}

.quantity-step-btn--add-hover {
  opacity: 0.88;
}

.quantity-input-wrap {
  flex: 1;
  min-width: 0;
  height: 84rpx;
  padding: 0 20rpx;
  border: 1rpx solid #d1d5db;
  border-radius: 14rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  box-sizing: border-box;
}

.quantity-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  color: #111827;
  text-align: center;
  font-size: 38rpx;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.quantity-unit {
  color: #6b7280;
  font-size: 24rpx;
  font-weight: 500;
  flex-shrink: 0;
}

.quantity-presets {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 22rpx;
}

.quantity-preset-chip {
  height: 54rpx;
  padding: 0 22rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 12rpx;
  background: #ffffff;
  color: #374151;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 23rpx;
  font-weight: 600;
  box-sizing: border-box;
}

.quantity-preset-chip--hover {
  background: #f3f4f6;
}

.strategy-section {
  margin-top: 26rpx;
}

.sheet-label {
  display: block;
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 600;
}

.strategy-options {
  display: flex;
  gap: 12rpx;
  margin-top: 14rpx;
}

.strategy-option {
  min-height: 64rpx;
  padding: 0 18rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 10rpx;
  background: #ffffff;
  color: #4b5563;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 21rpx;
  box-sizing: border-box;
}

.strategy-option.active {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
  font-weight: 600;
}

.manual-strategy {
  min-height: 64rpx;
  padding: 0 16rpx;
  color: #6b7280;
  display: flex;
  align-items: center;
  font-size: 21rpx;
}

.manual-batch-row {
  min-height: 88rpx;
  margin-top: 22rpx;
  padding: 14rpx 16rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 12rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  box-sizing: border-box;
}

.manual-batch-row--hover {
  background: #f9fafb;
}

.manual-batch-copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.manual-batch-hint {
  color: #8b929c;
  font-size: 20rpx;
}

.sheet-actions {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-top: 24rpx;
}

.sheet-remove,
.sheet-confirm {
  min-height: 86rpx;
  border-radius: 16rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 25rpx;
  font-weight: 600;
}

.sheet-remove {
  padding: 0 26rpx;
  border: 1rpx solid #e5e7eb;
  background: #ffffff;
  color: #6b7280;
}

.sheet-remove--hover {
  background: #f9fafb;
}

.sheet-confirm {
  flex: 1;
  background: #1f2937;
  color: #ffffff;
}

/* 空状态 */
.empty-state {
  min-height: 320rpx;
  padding: 48rpx 24rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.empty-mark {
  color: #9ca3af;
  font-size: 40rpx;
  line-height: 1.2;
}

.empty-title {
  margin-top: 10rpx;
  color: #374151;
  font-size: 26rpx;
  font-weight: 500;
}

.empty-sub {
  margin-top: 6rpx;
  color: #8b929c;
  font-size: 22rpx;
}

/* 底部汇总与完成栏 */
.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  min-height: calc(116rpx + env(safe-area-inset-bottom));
  padding: 16rpx 24rpx calc(18rpx + env(safe-area-inset-bottom));
  background: #ffffff;
  border-top: 1rpx solid #eceef2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  box-sizing: border-box;
}

.summary {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.summary-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 700;
}

.summary-sub {
  color: #8b929c;
  font-size: 22rpx;
}

.complete-button {
  min-width: 210rpx;
  height: 82rpx;
  padding: 0 36rpx;
  border-radius: 999rpx;
  background: #1f2937;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 27rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.complete-button--hover {
  opacity: 0.9;
}
</style>