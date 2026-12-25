<template>
  <view class="inbound-page">
    <!-- 入库信息 -->
    <view class="section-header">
      <text class="section-title">入库信息</text>
      <text class="section-hint">点击项可修改</text>
    </view>
    <view class="panel-card">
      <van-cell-group :border="false">
        <picker mode="date" :value="date" @change="handleDateChange">
          <van-cell title="入库日期" :border="true" :value="date" value-class="cell-value--filled" is-link />
        </picker>
        <van-cell title="入库类型" :border="true" :value="titleName || '请选择入库类型'"
          :value-class="titleName ? 'cell-value--filled' : 'cell-value--placeholder'" is-link
          @click="openOption('inboundType')" />
        <van-cell title="供应商" :border="true" :value="supplierName || '请选择供应商'"
          :value-class="supplierName ? 'cell-value--filled' : 'cell-value--placeholder'" is-link
          @click="openOption('supplier')" />
        <van-cell title="存储仓库" :border="true" :value="warehouseName || '请选择存储仓库'"
          :value-class="warehouseName ? 'cell-value--filled' : 'cell-value--placeholder'" is-link
          @click="openOption('warehouse')" />
        <van-cell title="记录人" :border="false" :value="recorderName" value-class="cell-value--filled" is-link
          @click="openOption('recorder')" />
      </van-cell-group>
    </view>

    <!-- 货物明细 -->
    <view class="section-header">
      <text class="section-title">货物明细</text>
      <text class="section-hint">{{ goods.length }} 种商品</text>
    </view>
    <view class="panel-card">
      <view class="detail-actions">
        <view class="detail-action" hover-class="detail-action--hover" @click="scanAdd">
          <van-icon name="scan" size="18px" color="#1f2937" />
          <text>扫码添加</text>
        </view>
        <view class="detail-action" hover-class="detail-action--hover" @click="openProductSelect()">
          <text class="action-plus">＋</text>
          <text>手动添加</text>
        </view>
      </view>

      <view v-if="goods.length === 0" class="goods-empty">
        <text class="empty-mark">∅</text>
        <text class="goods-empty-title">暂未添加商品</text>
        <text class="goods-empty-desc">可扫码添加，或点击上方“手动添加”</text>
      </view>

      <view v-else class="goods-list">
        <view
          v-for="(goodsItem, index) in goods"
          :key="goodsItem.skuId ? `${goodsItem.productId}::${goodsItem.skuId}` : goodsItem.productId"
          class="goods-row"
          :class="{ 'has-divider': index < goods.length - 1 }"
        >
          <view class="goods-main" hover-class="goods-main--hover" @click="openQuantitySheet(index)">
            <view class="goods-title-line">
              <text class="goods-name">{{ goodsItem.name }}</text>
              <text v-if="goodsItem.skuName && goodsItem.skuName !== '默认'" class="goods-sku-tag">{{ goodsItem.skuName }}</text>
              <text v-if="goodsItem.unit" class="goods-unit">/{{ goodsItem.unit }}</text>
            </view>
            <text class="goods-code">编号：{{ goodsItem.code || '未设置' }}</text>
          </view>

          <view class="goods-stepper">
            <view class="goods-step-btn" hover-class="goods-step-btn--hover" @click.stop="decreaseGoods(index)">
              <text>−</text>
            </view>
            <view class="goods-step-value-wrap" hover-class="goods-step-value-wrap--hover" @click.stop="openQuantitySheet(index)">
              <text class="goods-step-value">{{ goodsItem.quantity }}</text>
            </view>
            <view class="goods-step-btn goods-step-btn--add" hover-class="goods-step-btn--add-hover" @click.stop="increaseGoods(index)">
              <text>＋</text>
            </view>
          </view>

          <view v-if="locationManagementEnabled" class="location-field">
            <text class="location-label">库位（必填）</text>
            <picker
              v-if="warehouseLocations.length > 0"
              mode="selector"
              :range="locationNames"
              :value="locationIndex(goodsItem.locationId)"
              @change="handleLocationChange(index, $event)"
            >
              <view class="location-picker" :class="{ 'is-empty': !locationName(goodsItem.locationId) }">
                <text>{{ locationName(goodsItem.locationId) || '请选择库位' }}</text>
                <van-icon name="arrow" size="14px" color="#9ca3af" />
              </view>
            </picker>
            <view v-else class="location-picker is-empty" @click="handleEmptyLocationClick">
              <text>{{ warehouseLocationsLoading ? '加载中...' : '暂无可用库位' }}</text>
              <van-icon name="replay" size="14px" color="#9ca3af" />
            </view>
          </view>

          <view
            v-if="goodsItem.requiresExpiry"
            class="expiry-field"
            hover-class="expiry-field--hover"
            @click="openExpirySheet(index)"
          >
            <text class="expiry-label">到期日期（必填）</text>
            <view class="expiry-picker" :class="{ 'is-empty': !goodsItem.expiryDate }">
              {{ goodsItem.expiryDate || '填写到期日期' }}
              <van-icon name="arrow" size="14px" color="#9ca3af" />
            </view>
          </view>
        </view>
      </view>
    </view>

    <!-- 凭证与备注 -->
    <view class="section-header">
      <text class="section-title">凭证与备注</text>
      <text class="section-hint">最多 9 张</text>
    </view>
    <view class="panel-card">
      <view class="image-section">
        <view class="image-header">
          <text class="field-label">图片凭证</text>
          <text class="image-counter">{{ evidenceUrls.length }}/9</text>
        </view>
        <view class="image-grid">
          <view v-for="(url, index) in evidenceUrls" :key="url" class="evidence-item">
            <image class="evidence-image" :src="url" mode="aspectFill" @click="previewEvidence(index)" />
            <view class="evidence-remove" hover-class="evidence-remove--hover" @click.stop="removeEvidence(index)">
              <text class="remove-mark">×</text>
            </view>
          </view>

          <view
            v-if="evidenceUrls.length < 9"
            class="evidence-add"
            hover-class="evidence-add--hover"
            @click="chooseEvidence"
          >
            <text class="add-photo-plus">＋</text>
            <text class="add-photo-text">上传</text>
          </view>
        </view>
      </view>

      <van-cell-group :border="false">
        <van-field
          label="备注信息"
          type="textarea"
          :border="false"
          :value="notes"
          maxlength="500"
          autosize
          placeholder="请输入备注信息（选填）"
          @change="handleNotesChange"
        />
      </van-cell-group>
    </view>

    <!-- 底部汇总与保存栏 -->
    <view class="footer-bar">
      <view class="footer-summary">
        <text class="footer-summary-title">合计数量 {{ totalQuantity }}</text>
        <text class="footer-summary-sub">共 {{ goods.length }} 种商品</text>
      </view>
      <view class="save-button" :class="{ 'is-disabled': saving }" hover-class="save-button--hover" @click="save">
        <text>{{ saving ? '保存中...' : '保存入库' }}</text>
      </view>
    </view>

    <van-popup :show="showExpirySheet" position="bottom" round safe-area-inset-bottom @close="closeExpirySheet">
      <view class="expiry-sheet">
        <view class="expiry-sheet-header">
          <view class="expiry-sheet-title-wrap">
            <text class="expiry-sheet-title">设置商品有效期</text>
            <text class="expiry-sheet-subtitle">{{ activeExpiryProduct?.name || '' }}</text>
          </view>
          <view class="expiry-sheet-close" @click="closeExpirySheet">×</view>
        </view>

        <view class="expiry-mode-selector">
          <view
            class="expiry-mode-option"
            :class="{ 'is-active': expiryMode === 'direct' }"
            @click="selectExpiryMode('direct')"
          >
            直接填写到期日期
          </view>
          <view
            class="expiry-mode-option"
            :class="{ 'is-active': expiryMode === 'calculate' }"
            @click="selectExpiryMode('calculate')"
          >
            按生产日期计算
          </view>
        </view>

        <template v-if="expiryMode === 'direct'">
          <view class="expiry-sheet-field">
            <text class="expiry-sheet-label">到期日期</text>
            <picker mode="date" :value="expiryDraft.expiryDate || date" @change="handleExpiryDateChange">
              <view class="expiry-sheet-picker" :class="{ 'is-empty': !expiryDraft.expiryDate }">
                {{ expiryDraft.expiryDate || '请选择到期日期' }}
                <van-icon name="arrow" size="14px" color="#9ca3af" />
              </view>
            </picker>
          </view>
        </template>
        <template v-else>
          <view class="expiry-sheet-field">
            <text class="expiry-sheet-label">生产日期</text>
            <picker mode="date" :value="expiryDraft.productionDate || date" @change="handleProductionDateChange">
              <view class="expiry-sheet-picker" :class="{ 'is-empty': !expiryDraft.productionDate }">
                {{ expiryDraft.productionDate || '请选择生产日期' }}
                <van-icon name="arrow" size="14px" color="#9ca3af" />
              </view>
            </picker>
          </view>

          <view class="expiry-sheet-field">
            <text class="expiry-sheet-label">保质期</text>
            <view class="shelf-life-input-wrap">
              <input
                class="shelf-life-input"
                type="number"
                :value="expiryDraft.shelfLifeDays"
                placeholder="输入天数"
                @input="handleShelfLifeInput"
              />
              <text class="shelf-life-unit">天</text>
            </view>
          </view>

          <view class="calculated-expiry">
            <text class="expiry-sheet-label">计算到期日期</text>
            <text class="calculated-expiry-value">
              {{ calculatedExpiryDate || '填写生产日期和保质期后自动计算' }}
            </text>
          </view>
        </template>

        <view class="expiry-sheet-actions">
          <view class="expiry-sheet-cancel" @click="closeExpirySheet">取消</view>
          <view class="expiry-sheet-confirm" @click="confirmExpirySheet">确定</view>
        </view>
      </view>
    </van-popup>

    <van-popup
      :show="showQuantitySheet"
      position="bottom"
      round
      safe-area-inset-bottom
      z-index="1200"
      @close="closeQuantitySheet"
    >
      <view class="quantity-sheet">
        <view class="sheet-grabber" />
        <view class="quantity-sheet-header">
          <view class="quantity-sheet-title-wrap">
            <text class="quantity-sheet-title">修改入库数量</text>
            <view v-if="activeQuantityGoods" class="quantity-sheet-meta">
              <text class="quantity-sheet-product">{{ activeQuantityGoods.name }}</text>
              <text
                v-if="activeQuantityGoods.skuName && activeQuantityGoods.skuName !== '默认'"
                class="quantity-sheet-sku"
              >
                {{ activeQuantityGoods.skuName }}
              </text>
              <text v-if="activeQuantityGoods.unit" class="quantity-sheet-stock">
                单位：{{ activeQuantityGoods.unit }}
              </text>
            </view>
          </view>
          <view class="quantity-sheet-close" hover-class="quantity-sheet-close--hover" @click="closeQuantitySheet">
            <van-icon name="cross" size="16px" color="#6b7280" />
          </view>
        </view>

        <view class="quantity-card">
          <view class="quantity-card-head">
            <text class="quantity-card-label">入库数量</text>
            <text class="quantity-card-tip">输入 0 将移除该商品</text>
          </view>
          <view class="quantity-stepper">
            <view
              class="quantity-step-btn"
              :class="{ 'is-disabled': Number(quantityDraft) <= 0 }"
              hover-class="quantity-step-btn--hover"
              @click="adjustQuantityDraft(-1)"
            >
              <text>−</text>
            </view>
            <view class="quantity-input-wrap">
              <input
                class="quantity-input"
                type="number"
                :focus="quantityInputFocus"
                :value="quantityDraft"
                maxlength="16"
                placeholder="0"
                @input="handleQuantityInput"
              />
              <text v-if="activeQuantityGoods?.unit" class="quantity-unit">{{ activeQuantityGoods.unit }}</text>
            </view>
            <view
              class="quantity-step-btn quantity-step-btn--add"
              hover-class="quantity-step-btn--add-hover"
              @click="adjustQuantityDraft(1)"
            >
              <text>＋</text>
            </view>
          </view>
          <view class="quantity-presets">
            <view
              v-for="delta in [5, 10, 50, 100]"
              :key="delta"
              class="quantity-preset-chip"
              hover-class="quantity-preset-chip--hover"
              @click="adjustQuantityDraft(delta)"
            >
              <text>+{{ delta }}</text>
            </view>
            <view
              v-if="Number(quantityDraft) > 0"
              class="quantity-preset-chip quantity-preset-chip--clear"
              hover-class="quantity-preset-chip--hover"
              @click="quantityDraft = '0'"
            >
              <text>清零</text>
            </view>
          </view>
        </view>

        <view class="quantity-sheet-actions">
          <view class="quantity-cancel" hover-class="quantity-cancel--hover" @click="closeQuantitySheet">取消</view>
          <view class="quantity-confirm" hover-class="quantity-confirm--hover" @click="confirmQuantity">
            {{ Number(quantityDraft) === 0 ? '移除商品' : '确定' }}
          </view>
        </view>
      </view>
    </van-popup>
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  createInboundRecord,
  getStockCheckStatus,
  getStockRecord,
  getWarehouseLocationSettings,
  listWarehouseLocations,
  type StockWarehouseLocation,
  type StockOption,
  type InboundRecordItem,
} from '@/services/stock'
import { listStockContacts, listStockOptions } from '@/services/stock'
import { listInventory } from '@/services/inventory'
import { cloudService } from '@/services/CloudService'
import type { InventoryItem, ProductSku } from '@/types/inventory'

const OPTION_EVENT = 'stock:option-selected'
const PRODUCTS_EVENT = 'stock:products-selected'

const authStore = useAuthStore()
const date = ref(formatToday())
const titleName = ref('采购入库')
const supplierName = ref('')
const warehouseName = ref('')
const warehouseId = ref('')
const locationManagementEnabled = ref(false)
const warehouseOptions = ref<StockOption[]>([])
const warehouseLocations = ref<StockWarehouseLocation[]>([])
const warehouseLocationsLoading = ref(false)
const recorderName = ref(authStore.profileName || '微信用户')
const recorderId = ref(authStore.user?.userId || '')
const goods = ref<InboundRecordItem[]>([])
const evidenceUrls = ref<string[]>([])
const evidenceFileIds = ref<string[]>([])
const notes = ref('')
const saving = ref(false)
const showExpirySheet = ref(false)
const activeExpiryIndex = ref<number | null>(null)
const expiryMode = ref<'direct' | 'calculate'>('direct')
const expiryDraft = ref({ expiryDate: '', productionDate: '', shelfLifeDays: '' })
const showQuantitySheet = ref(false)
const quantityInputFocus = ref(false)
const activeQuantityIndex = ref<number | null>(null)
const quantityDraft = ref('')

const totalQuantity = computed(() =>
  goods.value.reduce((total, item) => total + item.quantity, 0),
)
const locationNames = computed(() =>
  warehouseLocations.value.map((location) => location.name),
)
const activeExpiryProduct = computed(() =>
  activeExpiryIndex.value === null ? null : goods.value[activeExpiryIndex.value],
)
const activeQuantityGoods = computed(() =>
  activeQuantityIndex.value === null ? null : goods.value[activeQuantityIndex.value],
)
const calculatedExpiryDate = computed(() =>
  calculateExpiryDate(
    expiryDraft.value.productionDate,
    Number(expiryDraft.value.shelfLifeDays),
  ),
)

onLoad((options) => {
  uni.$on(OPTION_EVENT, handleOptionSelected)
  uni.$on(PRODUCTS_EVENT, handleProductsSelected)
  void loadDefaultOptions()
  const productId = typeof options?.productId === 'string' ? options.productId : ''
  const copyFrom = typeof options?.copyFrom === 'string' ? options.copyFrom : ''
  if (copyFrom) {
    void loadPreviousInboundItems(copyFrom)
  } else if (productId) {
    void addProductFromDetail(productId)
  }
})

onUnload(() => {
  uni.$off(OPTION_EVENT, handleOptionSelected)
  uni.$off(PRODUCTS_EVENT, handleProductsSelected)
})

async function loadDefaultOptions() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    const [suppliers, warehouses, locationSettings] = await Promise.all([
      listStockContacts(tenantId, 'supplier'),
      listStockOptions(tenantId, 'warehouse'),
      getWarehouseLocationSettings(tenantId),
    ])
    warehouseOptions.value = warehouses.options
    locationManagementEnabled.value = locationSettings.locationManagementEnabled
    if (!supplierName.value && suppliers.contacts.length) {
      supplierName.value = suppliers.contacts[0].name
    }
    if (!warehouseName.value && warehouses.options.length) {
      const selectedWarehouse = warehouses.options[0]
      warehouseName.value = selectedWarehouse.name
      warehouseId.value = selectedWarehouse.optionId
    } else {
      warehouseId.value =
        warehouses.options.find((warehouse) => warehouse.name === warehouseName.value)?.optionId || ''
    }
    if (locationManagementEnabled.value && warehouseId.value) {
      await loadWarehouseLocations(warehouseId.value)
    }
  } catch (error) {
    console.error('加载入库默认选项失败', error)
    uni.showToast({
      title: error instanceof Error ? error.message : '加载入库选项失败',
      icon: 'none',
    })
  }
}

function formatToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function handleDateChange(event: { detail?: { value?: string } }) {
  date.value = event.detail?.value || date.value
}

function openOption(mode: 'title' | 'supplier' | 'warehouse' | 'recorder' | 'inboundType' | 'outboundType') {
  uni.navigateTo({ url: `/pages/stock/option-select/index?mode=${mode}` })
}

async function handleOptionSelected(payload: {
  mode?: 'title' | 'supplier' | 'warehouse' | 'recorder' | 'inboundType' | 'outboundType'
  name?: string
  optionId?: string
  recorderId?: string
}) {
  if (!payload.name) return
  if (payload.mode === 'title' || payload.mode === 'inboundType') titleName.value = payload.name
  if (payload.mode === 'supplier') supplierName.value = payload.name
  if (payload.mode === 'warehouse') {
    warehouseName.value = payload.name
    warehouseId.value =
      payload.optionId ||
      warehouseOptions.value.find((warehouse) => warehouse.name === payload.name)?.optionId ||
      ''
    if (locationManagementEnabled.value && warehouseId.value) {
      try {
        await loadWarehouseLocations(warehouseId.value, true)
      } catch (error) {
        uni.showToast({
          title: error instanceof Error ? error.message : '加载库位失败',
          icon: 'none',
        })
      }
    }
  }
  if (payload.mode === 'recorder') {
    recorderName.value = payload.name
    recorderId.value = payload.recorderId || ''
  }
}

function openProductSelect(focusProductId = '') {
  if (locationManagementEnabled.value && warehouseLocationsLoading.value) {
    uni.showToast({ title: '库位列表正在加载，请稍后再选商品', icon: 'none' })
    return
  }
  uni.navigateTo({
    url: `/pages/stock/inbound/product-select/index?selected=${encodeURIComponent(JSON.stringify(goods.value))}${focusProductId ? `&focusProductId=${encodeURIComponent(focusProductId)}` : ''}`,
  })
}

function handleProductsSelected(items: InboundRecordItem[]) {
  const defaultLocationId =
    warehouseLocations.value.find((location) => location.isDefault)?.locationId || ''
  goods.value = items.map((item) => {
    const validLocationId = warehouseLocations.value.some(
      (location) => location.locationId === item.locationId,
    )
      ? item.locationId
      : defaultLocationId
    return {
      ...item,
      ...(locationManagementEnabled.value
        ? {
            locationId: validLocationId,
            locationName: locationName(validLocationId),
          }
        : {}),
    }
  })
}

async function loadWarehouseLocations(warehouseIdValue: string, reset = false) {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !warehouseIdValue) return
  if (reset) {
    warehouseLocations.value = []
    goods.value = goods.value.map((item) => ({
      ...item,
      locationId: '',
      locationName: '',
    }))
  }
  warehouseLocationsLoading.value = true
  try {
    const result = await listWarehouseLocations(tenantId, warehouseIdValue)
    warehouseLocations.value = result.locations.filter(
      (location) => location.status === 'active',
    )
    const defaultLocationId =
      warehouseLocations.value.find((location) => location.isDefault)?.locationId || ''
    if (reset) {
      goods.value = goods.value.map((item) => ({
        ...item,
        locationId: defaultLocationId,
        locationName: locationName(defaultLocationId),
      }))
    } else {
      goods.value = goods.value.map((item) => {
        const validLocationId = warehouseLocations.value.some(
          (location) => location.locationId === item.locationId,
        )
          ? item.locationId
          : defaultLocationId
        return {
          ...item,
          locationId: validLocationId,
          locationName: locationName(validLocationId),
        }
      })
    }
  } finally {
    warehouseLocationsLoading.value = false
  }
}

function locationIndex(locationId?: string) {
  return Math.max(
    0,
    warehouseLocations.value.findIndex((location) => location.locationId === locationId),
  )
}

function locationName(locationId?: string) {
  return warehouseLocations.value.find((location) => location.locationId === locationId)?.name || ''
}

function handleLocationChange(index: number, event: { detail?: { value?: string | number } }) {
  const location = warehouseLocations.value[Number(event.detail?.value)]
  const item = goods.value[index]
  if (!item || !location) return
  item.locationId = location.locationId
  item.locationName = location.name
}

async function handleEmptyLocationClick() {
  if (warehouseLocationsLoading.value || !warehouseId.value) return
  try {
    await loadWarehouseLocations(warehouseId.value)
    if (!warehouseLocations.value.length) {
      uni.showToast({ title: '当前仓库暂无启用的库位', icon: 'none' })
    }
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载库位失败',
      icon: 'none',
    })
  }
}

async function loadPreviousInboundItems(recordId: string) {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    const [recordResult, inventory] = await Promise.all([
      getStockRecord(tenantId, recordId),
      listInventory(tenantId),
    ])
    const previousRecord = recordResult.record
    if (previousRecord.type !== 'inbound') {
      throw new Error('原单不是入库单')
    }

    const defaultLocationId =
      warehouseLocations.value.find((location) => location.isDefault)?.locationId || ''
    goods.value = previousRecord.items.map((item) => {
      const currentProduct = inventory.find((product) => product._id === item.productId)
      const locationId = warehouseLocations.value.some(
        (location) => location.locationId === item.locationId,
      )
        ? item.locationId
        : defaultLocationId
      return {
        productId: item.productId,
        ...(item.skuId ? { skuId: item.skuId } : {}),
        ...(item.skuName ? { skuName: item.skuName } : {}),
        name: item.name,
        code: item.code,
        unit: item.unit,
        quantity: item.quantity,
        ...(locationManagementEnabled.value && locationId
          ? {
              locationId,
              locationName: locationName(locationId),
            }
          : {}),
        ...(currentProduct?.requiresExpiry || item.requiresExpiry
          ? { requiresExpiry: true }
          : {}),
      }
    })
    if (!goods.value.length) {
      uni.showToast({ title: '原单没有货物明细', icon: 'none' })
    }
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '原单货物加载失败',
      icon: 'none',
    })
  }
}

async function addProductFromDetail(productId: string) {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    const items = await listInventory(tenantId)
    const product = items.find((item) => item._id === productId)
    if (!product) throw new Error('未找到该商品')
    if (product.skus && product.skus.length > 1) {
      openProductSelect(product._id)
      return
    }
    addInboundProduct(product, product.skus?.[0])
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '带入商品失败',
      icon: 'none',
    })
  }
}

function addInboundProduct(product: InventoryItem, sku?: ProductSku) {
  const skuId = sku?.skuId || ''
  const existing = goods.value.find(
    (item) => item.productId === product._id && (item.skuId || '') === skuId,
  )
  if (existing) {
    existing.quantity += 1
    return
  }
  const defaultLocationId =
    warehouseLocations.value.find((location) => location.isDefault)?.locationId || ''
  goods.value.push({
    productId: product._id,
    ...(skuId ? { skuId, skuName: sku?.name } : {}),
    name: product.name,
    code: sku?.code || product.code,
    unit: product.unit,
    quantity: 1,
    ...(locationManagementEnabled.value
      ? {
          locationId: defaultLocationId,
          locationName: locationName(defaultLocationId),
        }
      : {}),
    requiresExpiry: product.requiresExpiry === true,
  })
}

function increaseGoods(index: number) {
  goods.value[index].quantity += 1
}

function decreaseGoods(index: number) {
  if (goods.value[index].quantity <= 1) {
    goods.value.splice(index, 1)
  } else {
    goods.value[index].quantity -= 1
  }
}

function openQuantitySheet(index: number) {
  const item = goods.value[index]
  if (!item) return
  activeQuantityIndex.value = index
  quantityDraft.value = String(item.quantity)
  quantityInputFocus.value = false
  showQuantitySheet.value = true
  void nextTick(() => {
    setTimeout(() => {
      if (showQuantitySheet.value) quantityInputFocus.value = true
    }, 180)
  })
}

function handleQuantityInput(event: Event & { detail?: { value?: string } }) {
  quantityDraft.value =
    event.detail?.value ?? (event.target as HTMLInputElement | null)?.value ?? ''
}

function adjustQuantityDraft(delta: number) {
  const current = Number(quantityDraft.value)
  const base = Number.isSafeInteger(current) && current >= 0 ? current : 0
  quantityDraft.value = String(Math.max(0, base + delta))
}

function closeQuantitySheet() {
  quantityInputFocus.value = false
  showQuantitySheet.value = false
}

function confirmQuantity() {
  const index = activeQuantityIndex.value
  if (index === null || !goods.value[index]) return

  const quantity = Number(quantityDraft.value)
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    uni.showToast({ title: '请输入有效的非负整数', icon: 'none' })
    return
  }

  if (quantity === 0) {
    goods.value.splice(index, 1)
  } else {
    goods.value[index].quantity = quantity
  }
  closeQuantitySheet()
}

async function scanAdd() {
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
        if (matchedProduct.skus && matchedProduct.skus.length > 1 && !matchedSku) {
          uni.showToast({ title: '该商品有多个规格，请手动选择规格', icon: 'none' })
          openProductSelect()
          return
        }
        addInboundProduct(matchedProduct, matchedSku)
      } catch (error) {
        uni.showToast({ title: error instanceof Error ? error.message : '扫码添加失败', icon: 'none' })
      }
    },
  })
}

function openExpirySheet(index: number) {
  const item = goods.value[index]
  if (!item || !item.requiresExpiry) return
  activeExpiryIndex.value = index
  expiryMode.value = 'direct'
  expiryDraft.value = {
    expiryDate: item.expiryDate || '',
    productionDate: item.productionDate || '',
    shelfLifeDays: item.shelfLifeDays ? String(item.shelfLifeDays) : '',
  }
  showExpirySheet.value = true
}

function closeExpirySheet() {
  showExpirySheet.value = false
  activeExpiryIndex.value = null
}

function handleProductionDateChange(event: { detail?: { value?: string } }) {
  expiryDraft.value.productionDate = event.detail?.value || ''
}

function handleExpiryDateChange(event: { detail?: { value?: string } }) {
  expiryDraft.value.expiryDate = event.detail?.value || ''
}

function selectExpiryMode(mode: 'direct' | 'calculate') {
  expiryMode.value = mode
}

function handleShelfLifeInput(event: Event) {
  const detail = (event as Event & { detail?: { value?: string } }).detail
  const targetValue = (event.target as HTMLInputElement | null)?.value
  expiryDraft.value.shelfLifeDays = detail?.value ?? targetValue ?? ''
}

function calculateExpiryDate(productionDate: string, shelfLifeDays: number) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(productionDate)
  if (!match || !Number.isSafeInteger(shelfLifeDays) || shelfLifeDays <= 0) return ''
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const result = new Date(0)
  result.setUTCHours(0, 0, 0, 0)
  result.setUTCFullYear(year, month - 1, day)
  if (
    result.getUTCFullYear() !== year ||
    result.getUTCMonth() !== month - 1 ||
    result.getUTCDate() !== day
  ) {
    return ''
  }
  result.setUTCDate(result.getUTCDate() + shelfLifeDays)
  if (Number.isNaN(result.getTime())) return ''
  return `${result.getUTCFullYear()}-${String(result.getUTCMonth() + 1).padStart(2, '0')}-${String(result.getUTCDate()).padStart(2, '0')}`
}

function confirmExpirySheet() {
  const index = activeExpiryIndex.value
  const item = index === null ? undefined : goods.value[index]
  const shelfLifeDays = Number(expiryDraft.value.shelfLifeDays)
  const expiryDate =
    expiryMode.value === 'direct' ? expiryDraft.value.expiryDate : calculatedExpiryDate.value
  if (index === null || !item) {
    uni.showToast({ title: '商品信息已失效，请重新选择', icon: 'none' })
    return
  }
  if (expiryMode.value === 'direct' && !expiryDate) {
    uni.showToast({ title: '请选择到期日期', icon: 'none' })
    return
  }
  if (expiryMode.value === 'calculate' && !expiryDraft.value.productionDate) {
    uni.showToast({ title: '请选择生产日期', icon: 'none' })
    return
  }
  if (
    expiryMode.value === 'calculate' &&
    (!Number.isSafeInteger(shelfLifeDays) || shelfLifeDays <= 0)
  ) {
    uni.showToast({ title: '请输入有效的保质期天数', icon: 'none' })
    return
  }
  if (!expiryDate) {
    uni.showToast({ title: '无法计算到期日期，请检查输入', icon: 'none' })
    return
  }
  goods.value[index] = {
    ...item,
    ...(expiryMode.value === 'calculate'
      ? {
          productionDate: expiryDraft.value.productionDate,
          shelfLifeDays,
        }
      : {
          productionDate: undefined,
          shelfLifeDays: undefined,
        }),
    expiryDate,
  }
  closeExpirySheet()
}

function handleNotesChange(event: { detail?: string | { value?: string } }) {
  notes.value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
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

function isExpiryInformationValid(item: InboundRecordItem) {
  if (!item.expiryDate) return false
  const productionDate = item.productionDate
  const shelfLifeDays = item.shelfLifeDays
  if (!productionDate && shelfLifeDays === undefined) return true
  if (
    !productionDate ||
    shelfLifeDays === undefined ||
    !Number.isSafeInteger(shelfLifeDays) ||
    shelfLifeDays <= 0
  ) {
    return false
  }
  return calculateExpiryDate(productionDate, shelfLifeDays) === item.expiryDate
}

async function save() {
  if (saving.value) return
  if (locationManagementEnabled.value && warehouseLocationsLoading.value) {
    uni.showToast({ title: '库位列表正在加载，请稍后提交', icon: 'none' })
    return
  }
  if (!titleName.value) {
    uni.showToast({ title: '请选择入库类型', icon: 'none' })
    return
  }
  if (!supplierName.value) {
    uni.showToast({ title: '请选择供应商', icon: 'none' })
    return
  }
  if (!warehouseName.value) {
    uni.showToast({ title: '请选择存储仓库', icon: 'none' })
    return
  }
  if (goods.value.length === 0) {
    uni.showToast({ title: '请至少添加一个商品', icon: 'none' })
    return
  }
  if (
    locationManagementEnabled.value &&
    goods.value.some((item) =>
      !warehouseLocations.value.some((location) => location.locationId === item.locationId),
    )
  ) {
    uni.showToast({ title: '请为每种商品选择有效库位', icon: 'none' })
    return
  }
  const invalidExpiry = goods.value.find(
    (item) => item.requiresExpiry && !isExpiryInformationValid(item),
  )
  if (invalidExpiry) {
    uni.showToast({
      title: `请填写${invalidExpiry.name}的到期日期或完整的生产日期和保质期`,
      icon: 'none',
    })
    return
  }

  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    uni.showToast({ title: '请先选择工作空间', icon: 'none' })
    return
  }

  saving.value = true
  try {
    const checkStatus = await getStockCheckStatus(tenantId, {
      warehouse: warehouseName.value,
      productIds: goods.value.map((item) => item.productId),
    })
    if (checkStatus.check) {
      uni.showToast({ title: `商品正在${checkStatus.check.warehouse}盘点，暂不能入库`, icon: 'none' })
      return
    }

    evidenceFileIds.value = []
    for (let index = 0; index < evidenceUrls.value.length; index += 1) {
      const fileUrl = evidenceUrls.value[index]
      if (fileUrl.startsWith('cloud://')) {
        evidenceFileIds.value.push(fileUrl)
        continue
      }
      const fileId = await cloudService.uploadFile(
        `st/inbound/${tenantId}/${Date.now()}_${index}.png`,
        fileUrl,
      )
      evidenceFileIds.value.push(fileId)
    }
    const result = await createInboundRecord(tenantId, {
      date: date.value,
      title: titleName.value,
      supplier: supplierName.value,
      warehouse: warehouseName.value,
      recorder: recorderName.value,
      recorderId: recorderId.value,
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
    const record = result.record as Record<string, unknown>
    const recordId = typeof record._id === 'string' ? record._id : ''
    const successParams = [
      ['type', 'inbound'],
      ['recordId', recordId],
      ['title', titleName.value],
      ['date', date.value],
      ['warehouse', warehouseName.value],
      ['supplier', supplierName.value],
      ['count', String(goods.value.length)],
      ['total', String(goods.value.reduce((total, item) => total + item.quantity, 0))],
    ].map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')
    uni.reLaunch({ url: `/pages/stock/success/index?${successParams}` })
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '保存失败', icon: 'none' })
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.inbound-page {
  min-height: 100vh;
  padding: 20rpx 28rpx calc(176rpx + env(safe-area-inset-bottom));
  background: #f5f6f8;
  box-sizing: border-box;
}

/* 分区标题栏 */
.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 22rpx 8rpx 12rpx;
}

.section-header:first-child {
  margin-top: 4rpx;
}

.section-title {
  color: #6e7781;
  font-size: 24rpx;
  font-weight: 500;
}

.section-hint {
  color: #8c959f;
  font-size: 22rpx;
}

/* 卡片容器 */
.panel-card {
  overflow: hidden;
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #ffffff;
}

.panel-card :deep(.van-cell) {
  padding: 24rpx 26rpx;
  background: #ffffff;
}

.panel-card :deep(.van-cell__title) {
  color: #374151;
  font-size: 27rpx;
  font-weight: 500;
}

.panel-card :deep(.cell-value--filled) {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 500;
}

.panel-card :deep(.cell-value--placeholder) {
  color: #9ca3af;
  font-size: 26rpx;
}

.panel-card :deep(.van-field__control) {
  color: #1f2937;
  font-size: 27rpx;
}

/* 货物明细操作区 */
.detail-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: #fafafa;
  border-bottom: 1rpx solid #f0f1f3;
}

.detail-action {
  height: 92rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
  box-sizing: border-box;
}

.detail-action:first-child {
  border-right: 1rpx solid #f0f1f3;
}

.detail-action--hover {
  background: #f3f4f6;
}

.action-plus {
  font-size: 28rpx;
  line-height: 1;
}

/* 空明细状态 */
.goods-empty {
  min-height: 200rpx;
  padding: 36rpx 24rpx;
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

.goods-empty-title {
  margin-top: 10rpx;
  color: #374151;
  font-size: 26rpx;
  font-weight: 600;
}

.goods-empty-desc {
  margin-top: 6rpx;
  color: #8b929c;
  font-size: 22rpx;
}

/* 已选货物列表 */
.goods-list {
  padding: 0 24rpx;
}

.goods-row {
  min-height: 120rpx;
  padding: 18rpx 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  box-sizing: border-box;
}

.goods-row.has-divider {
  border-bottom: 1rpx solid #f2f3f5;
}

.goods-main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.goods-main--hover {
  opacity: 0.78;
}

.goods-title-line {
  display: flex;
  align-items: baseline;
  gap: 6rpx;
  min-width: 0;
}

.goods-name {
  overflow: hidden;
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.goods-sku-tag {
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  background: #f3f4f6;
  color: #4b5563;
  font-size: 20rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.goods-unit {
  color: #8b929c;
  font-size: 21rpx;
  flex-shrink: 0;
}

.goods-code {
  color: #8b929c;
  font-size: 21rpx;
}

.location-field {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14rpx 0 2rpx;
  border-top: 1rpx solid #f2f3f5;
}

.location-label {
  color: #6b7280;
  font-size: 22rpx;
}

.location-picker {
  display: flex;
  align-items: center;
  gap: 8rpx;
  color: #1f2937;
  font-size: 23rpx;
}

.location-picker.is-empty {
  color: #9ca3af;
}

.expiry-field {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14rpx 0 2rpx;
  border-top: 1rpx solid #f2f3f5;
}

.expiry-field--hover {
  opacity: 0.75;
}

.expiry-label {
  color: #6b7280;
  font-size: 22rpx;
}

.expiry-picker {
  display: flex;
  align-items: center;
  gap: 8rpx;
  color: #1f2937;
  font-size: 23rpx;
}

.expiry-picker.is-empty {
  color: #9ca3af;
}

.expiry-sheet {
  padding: 28rpx 28rpx calc(28rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

.quantity-sheet {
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

.quantity-sheet-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
}

.quantity-sheet-title-wrap {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.quantity-sheet-title {
  color: #111827;
  font-size: 32rpx;
  font-weight: 700;
  line-height: 1.3;
}

.quantity-sheet-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10rpx;
}

.quantity-sheet-product {
  color: #374151;
  font-size: 24rpx;
  font-weight: 600;
}

.quantity-sheet-sku {
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  background: #eef2ff;
  color: #4f46e5;
  font-size: 21rpx;
  font-weight: 500;
}

.quantity-sheet-stock {
  color: #8b929c;
  font-size: 22rpx;
}

.quantity-sheet-close {
  width: 56rpx;
  height: 56rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.quantity-sheet-close--hover {
  background: #e5e7eb;
}

.quantity-card {
  margin-top: 26rpx;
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
  font-weight: 500;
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

.quantity-preset-chip--clear {
  margin-left: auto;
  border-color: #fee2e2;
  background: #fef2f2;
  color: #dc2626;
}

.quantity-sheet-actions {
  display: flex;
  gap: 16rpx;
  margin-top: 28rpx;
}

.quantity-cancel,
.quantity-confirm {
  min-height: 86rpx;
  border-radius: 16rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28rpx;
  font-weight: 600;
}

.quantity-cancel {
  width: 200rpx;
  border: 1rpx solid #e5e7eb;
  background: #ffffff;
  color: #4b5563;
}

.quantity-cancel--hover {
  background: #f9fafb;
}

.quantity-confirm {
  flex: 1;
  background: #1f2937;
  color: #ffffff;
}

.quantity-confirm--hover {
  opacity: 0.9;
}

.expiry-sheet-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
  margin-bottom: 20rpx;
}

.expiry-sheet-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.expiry-sheet-title {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.expiry-sheet-subtitle {
  color: #8b929c;
  font-size: 22rpx;
}

.expiry-sheet-close {
  width: 48rpx;
  height: 48rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
  color: #6b7280;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 34rpx;
  line-height: 1;
}

.expiry-mode-selector {
  display: flex;
  gap: 8rpx;
  padding: 6rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
}

.expiry-mode-option {
  flex: 1;
  min-height: 68rpx;
  padding: 0 12rpx;
  border-radius: 10rpx;
  color: #6b7280;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 23rpx;
  text-align: center;
}

.expiry-mode-option.is-active {
  background: #ffffff;
  color: #1f2937;
  font-weight: 600;
  box-shadow: 0 2rpx 8rpx rgba(31, 41, 55, 0.08);
}

.expiry-sheet-field {
  min-height: 92rpx;
  padding: 16rpx 0;
  border-bottom: 1rpx solid #f0f1f3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.expiry-sheet-label {
  color: #374151;
  font-size: 25rpx;
  font-weight: 600;
}

.expiry-sheet-picker {
  display: flex;
  align-items: center;
  gap: 8rpx;
  color: #1f2937;
  font-size: 24rpx;
}

.expiry-sheet-picker.is-empty {
  color: #9ca3af;
}

.shelf-life-input-wrap {
  width: 300rpx;
  height: 72rpx;
  padding: 0 18rpx;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 14rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 12rpx;
  background: #ffffff;
}

.shelf-life-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  color: #1f2937;
  text-align: right;
  font-size: 26rpx;
  font-weight: 600;
}

.shelf-life-unit {
  padding-left: 14rpx;
  border-left: 1rpx solid #e5e7eb;
  color: #6b7280;
  font-size: 24rpx;
}

.calculated-expiry {
  margin-top: 20rpx;
  padding: 18rpx 20rpx;
  border-radius: 12rpx;
  background: #f5f6f8;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.calculated-expiry-value {
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 700;
  text-align: right;
}

.expiry-sheet-actions {
  display: flex;
  gap: 16rpx;
  margin-top: 24rpx;
}

.expiry-sheet-cancel,
.expiry-sheet-confirm {
  min-height: 76rpx;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 25rpx;
  font-weight: 600;
}

.expiry-sheet-cancel {
  min-width: 180rpx;
  border: 1rpx solid #e5e7eb;
  color: #6b7280;
}

.expiry-sheet-confirm {
  flex: 1;
  background: #1f2937;
  color: #ffffff;
}

/* 步进器 */
.goods-stepper {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.goods-step-btn {
  width: 52rpx;
  height: 52rpx;
  border-radius: 50%;
  border: 1rpx solid #d1d5db;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #1f2937;
  font-size: 28rpx;
  line-height: 1;
  box-sizing: border-box;
}

.goods-step-btn--hover {
  background: #f3f4f6;
}

.goods-step-value-wrap {
  min-width: 58rpx;
  height: 52rpx;
  padding: 0 8rpx;
  border-radius: 10rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.goods-step-value-wrap--hover {
  background: #f3f4f6;
}

.goods-step-value {
  text-align: center;
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-decoration: underline;
  text-decoration-color: #d1d5db;
  text-underline-offset: 4rpx;
}

.goods-step-btn--add {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
}

.goods-step-btn--add-hover {
  opacity: 0.88;
}

/* 图片凭证区 */
.image-section {
  padding: 22rpx 26rpx;
  border-bottom: 1rpx solid #f2f3f5;
}

.image-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14rpx;
}

.field-label {
  color: #374151;
  font-size: 27rpx;
  font-weight: 500;
}

.image-counter {
  color: #8b929c;
  font-size: 22rpx;
}

.image-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 14rpx;
}

.evidence-item,
.evidence-add {
  position: relative;
  width: 136rpx;
  height: 136rpx;
  border-radius: 14rpx;
  overflow: hidden;
  box-sizing: border-box;
}

.evidence-image {
  width: 100%;
  height: 100%;
  display: block;
}

.evidence-remove {
  position: absolute;
  right: 8rpx;
  top: 8rpx;
  width: 38rpx;
  height: 38rpx;
  border-radius: 50%;
  background: rgba(31, 41, 55, 0.82);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
}

.evidence-remove--hover {
  background: #dc2626;
}

.remove-mark {
  font-size: 24rpx;
  line-height: 1;
}

.evidence-add {
  border: 2rpx dashed #d1d5db;
  background: #f9fafb;
  color: #6b7280;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4rpx;
}

.evidence-add--hover {
  background: #f3f4f6;
}

.add-photo-plus {
  font-size: 32rpx;
  line-height: 1;
  color: #4b5563;
}

.add-photo-text {
  font-size: 21rpx;
  font-weight: 500;
}

/* 底部固定保存栏 */
.footer-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  min-height: calc(118rpx + env(safe-area-inset-bottom));
  padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  background: #ffffff;
  border-top: 1rpx solid #eceef2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  box-sizing: border-box;
}

.footer-summary {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.footer-summary-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 700;
}

.footer-summary-sub {
  color: #8b929c;
  font-size: 22rpx;
}

.save-button {
  min-width: 220rpx;
  height: 84rpx;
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

.save-button--hover {
  opacity: 0.9;
}

.save-button.is-disabled {
  opacity: 0.55;
}
</style>