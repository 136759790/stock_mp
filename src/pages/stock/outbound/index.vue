<template>
  <view class="outbound-page">
    <view class="section-title">出库信息</view>
    <view class="panel-card">
      <van-cell-group :border="false">
        <picker mode="date" :value="date" @change="handleDateChange">
          <van-cell title="出库日期" :border="true" :value="date" is-link />
        </picker>
        <van-cell title="出库类型" :border="true" :value="titleName" is-link
          @click="openOption('outboundType')" />
        <van-cell title="客户" :border="true" :value="customerName || '请选择客户'" is-link
          @click="openOption('customer')" />
        <van-cell title="出货仓库" :border="true" :value="warehouseName || '请选择出货仓库'" is-link
          @click="openOption('warehouse')" />
        <van-cell title="记录人" :border="false" :value="recorderName" is-link
          @click="openOption('recorder')" />
      </van-cell-group>
      <view v-if="!isPackageMode" class="tracking-field">
        <text class="tracking-label">快递单号</text>
        <view class="tracking-control">
          <input class="tracking-input" :value="trackingNumber" maxlength="128"
            placeholder="请输入或扫描快递单号" @input="handleTrackingNumberChange" />
          <view class="tracking-scan-button" hover-class="tracking-scan-button--hover"
            @click="scanTrackingNumber">
            <van-icon name="scan" size="20px" color="#2563eb" />
          </view>
        </view>
      </view>
    </view>

    <view class="detail-heading">
      <text class="section-title">{{ isPackageMode ? '套餐明细' : '货物明细' }}</text>
      <text class="detail-count">
        {{ isPackageMode ? packageLines.length + ' 种套餐' : goods.length + ' 种商品' }}
      </text>
    </view>
    <view class="panel-card">
      <view v-if="isPackageMode" class="detail-actions">
        <view class="detail-action" hover-class="detail-action--hover" @click="scanAdd">
          <van-icon name="scan" size="18px" color="#1f2937" />
          <text>扫码包裹</text>
        </view>
        <view class="detail-action" hover-class="detail-action--hover" @click="openPackageSelect">
          <van-icon name="plus" size="18px" color="#1f2937" />
          <text>选择套餐</text>
        </view>
      </view>
      <view v-else class="detail-actions">
        <view class="detail-action" hover-class="detail-action--hover" @click="scanAdd">
          <van-icon name="scan" size="18px" color="#1f2937" />
          <text>扫码添加</text>
        </view>
        <view class="detail-action" hover-class="detail-action--hover" @click="openProductSelect()">
          <van-icon name="plus" size="18px" color="#1f2937" />
          <text>手动添加</text>
        </view>
      </view>

      <view v-if="isPackageMode && packageLines.length === 0" class="goods-empty">
        <text class="goods-empty-title">暂未添加套餐</text>
        <text class="goods-empty-desc">可扫码包裹码，或点击“选择套餐”添加</text>
      </view>
      <view v-else-if="isPackageMode" class="goods-list">
        <view
          v-for="(packageLine, index) in packageLines"
          :key="packageLine.packageId"
          class="goods-row"
          :class="{ 'has-divider': index < packageLines.length - 1 }"
        >
          <view class="goods-main">
            <view class="goods-title-line">
              <text class="goods-name">{{ packageLine.name }}</text>
              <text v-if="packageLine.groupName" class="goods-sku-tag">{{ packageLine.groupName }}</text>
            </view>
            <text class="goods-code">包裹码：{{ packageLine.packageCode }}</text>
            <text class="goods-code">{{ componentSummary(packageLine) }}</text>
            <text v-if="packageLine.retailPrice !== undefined" class="goods-price">
              零售价：¥{{ packageLine.retailPrice }}
            </text>
            <text v-if="isAdmin && packageLine.costPrice !== undefined" class="goods-price">
              成本：¥{{ packageLine.costPrice }}
            </text>
          </view>
          <view class="package-stepper">
            <view class="package-step-button" @click="adjustSelectedPackage(packageLine.packageId, -1)">−</view>
            <text class="package-step-value">{{ packageLine.quantity }} 套</text>
            <view class="package-step-button package-step-button--add"
              @click="adjustSelectedPackage(packageLine.packageId, 1)">＋</view>
          </view>
        </view>
      </view>
      <view v-else-if="goods.length === 0" class="goods-empty">
        <text class="goods-empty-title">暂未添加商品</text>
        <text class="goods-empty-desc">可扫码添加，或手动选择商品</text>
      </view>
      <view v-else class="goods-list">
        <view v-for="(goodsItem, index) in goods" :key="goodsItem.skuId ? `${goodsItem.productId}::${goodsItem.skuId}` : goodsItem.productId"
          class="goods-row" :class="{ 'has-divider': index < goods.length - 1 }"
          hover-class="goods-row--hover" @click="openProductSelect()">
          <view class="goods-main">
            <view class="goods-title-line">
              <text class="goods-name">{{ goodsItem.name }}</text>
              <text v-if="goodsItem.skuName && goodsItem.skuName !== '默认'" class="goods-sku-tag">{{ goodsItem.skuName }}</text>
            </view>
            <text class="goods-code">编号：{{ goodsItem.code || '未设置' }}</text>
            <text v-if="locationManagementEnabled && goodsItem.locationName" class="goods-code">
              库位：{{ goodsItem.locationName }}
            </text>
          </view>
          <view class="goods-selection">
            <text class="goods-quantity">{{ goodsItem.quantity }} 件</text>
          </view>
        </view>
        <view
          v-if="isPackageMode && locationManagementEnabled && goods.length"
          class="package-location-list"
        >
          <view
            v-for="item in goods"
            :key="item.skuId ? `${item.productId}::${item.skuId}` : item.productId"
            class="package-location-row"
          >
            <view class="package-location-copy">
              <text class="package-location-name">{{ item.name }}</text>
              <text class="package-location-quantity">出库 {{ item.quantity }} 件</text>
            </view>
            <picker
              mode="selector"
              :range="activeWarehouseLocations"
              range-key="name"
              :value="getLocationIndex(item.locationId)"
              @change="handlePackageLocationChange(item, $event)"
            >
              <view class="package-location-picker">
                {{ item.locationName || '请选择库位' }}
                <van-icon name="arrow-down" size="13px" color="#8a9099" />
              </view>
            </picker>
          </view>
          <text v-if="locationLoading" class="location-hint">正在加载库位...</text>
          <text v-else-if="locationError" class="location-hint location-hint--error">
            {{ locationError }}
          </text>
          <text v-else-if="!activeWarehouseLocations.length" class="location-hint location-hint--error">
            该仓库暂无启用库位，请先在仓库管理中启用库位。
          </text>
        </view>
      </view>
    </view>

    <view class="section-title">凭证与备注</view>
    <view class="panel-card">
      <view class="image-section">
        <text class="field-label">图片凭证</text>
        <view class="image-grid">
          <view v-for="(url, index) in evidenceUrls" :key="url" class="evidence-item">
            <image class="evidence-image" :src="url" mode="aspectFill" @click="previewEvidence(index)" />
            <view class="evidence-remove" @click="removeEvidence(index)">×</view>
          </view>
          <view v-if="evidenceUrls.length < 9" class="evidence-add" hover-class="evidence-add--hover"
            @click="chooseEvidence">
            <van-icon name="photograph" size="22px" color="#6b7280" />
            <text>上传</text>
          </view>
        </view>
      </view>
      <van-cell-group :border="false">
        <van-field label="备注信息" type="textarea" :border="false" :value="notes" maxlength="500" autosize
          placeholder="请输入备注信息（选填）" @change="handleNotesChange" />
      </van-cell-group>
    </view>

    <view class="footer-bar">
      <view class="footer-summary">
        <text class="footer-summary-title">
          合计 {{ totalQuantity }} {{ isPackageMode ? '套' : '件' }}
        </text>
        <text class="footer-summary-sub">
          {{ isPackageMode ? packageLines.length + ' 种套餐' : goods.length + ' 种商品' }}
        </text>
      </view>
      <view class="save-button" :class="{ 'is-disabled': saving }" hover-class="save-button--hover" @click="save">
        <text>{{ saving ? '保存中...' : '保存出库' }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  createOutboundRecord,
  getStockCheckStatus,
  getWarehouseLocationSettings,
  listStockContacts,
  listStockOptions,
  listWarehouseLocations,
  listStockPackages,
  type StockWarehouseLocation,
  type StockPackageTemplate,
  type OutboundRecordItem,
  type OutboundStrategy,
} from '@/services/stock'
import { listInventory } from '@/services/inventory'
import { cloudService } from '@/services/CloudService'
import type { InventoryItem } from '@/types/inventory'

const OPTION_EVENT = 'stock:option-selected'
const PRODUCTS_EVENT = 'stock:outbound-products-selected'
const PACKAGES_EVENT = 'stock:outbound-packages-selected'
const authStore = useAuthStore()
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')
const isPackageMode = ref(false)
const date = ref(formatToday())
const titleName = ref('销售出库')
const customerName = ref('')
const warehouseName = ref('')
const warehouseId = ref('')
const locationManagementEnabled = ref(false)
const activeWarehouseLocations = ref<StockWarehouseLocation[]>([])
const locationLoading = ref(false)
const locationError = ref('')
const recorderName = ref(authStore.profileName || '微信用户')
const recorderId = ref(authStore.user?.userId || '')
const goods = ref<OutboundRecordItem[]>([])
const packageLines = ref<Array<StockPackageTemplate & { quantity: number }>>([])
const evidenceUrls = ref<string[]>([])
const evidenceFileIds = ref<string[]>([])
const notes = ref('')
const trackingNumber = ref('')
const saving = ref(false)
let pendingProductSelection: { productId: string; skuId: string } | null = null

const totalQuantity = computed(() =>
  isPackageMode.value
    ? packageLines.value.reduce((total, item) => total + item.quantity, 0)
    : goods.value.reduce((total, item) => total + item.quantity, 0),
)

onLoad((options) => {
  uni.$on(OPTION_EVENT, handleOptionSelected)
  uni.$on(PRODUCTS_EVENT, handleProductsSelected)
  uni.$on(PACKAGES_EVENT, handlePackagesSelected)
  isPackageMode.value = options?.mode === 'package'
  if (isPackageMode.value) {
    titleName.value = '套餐出库'
    uni.setNavigationBarTitle({ title: '套餐出库' })
  }
  const productId = typeof options?.productId === 'string' ? options.productId : ''
  const skuId = typeof options?.skuId === 'string' ? options.skuId : ''
  void initializePage(productId, skuId)
})

onUnload(() => {
  uni.$off(OPTION_EVENT, handleOptionSelected)
  uni.$off(PRODUCTS_EVENT, handleProductsSelected)
  uni.$off(PACKAGES_EVENT, handlePackagesSelected)
})

function formatToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function getLocationIndex(locationId?: string) {
  const index = activeWarehouseLocations.value.findIndex(
    (location) => location.locationId === locationId,
  )
  return Math.max(index, 0)
}

function handlePackageLocationChange(
  item: OutboundRecordItem,
  event: { detail?: { value?: string | number } },
) {
  const index = Number(event.detail?.value)
  const location = activeWarehouseLocations.value[index]
  if (!location) return
  const key = item.skuId ? `${item.productId}::${item.skuId}` : item.productId
  goods.value = goods.value.map((current) =>
    (current.skuId ? `${current.productId}::${current.skuId}` : current.productId) === key
      ? { ...current, locationId: location.locationId, locationName: location.name }
      : current,
  )
}

async function initializePage(productId: string, skuId: string) {
  await loadDefaultOptions()
  if (!productId) return
  if (warehouseName.value) {
    openProductSelect(productId, true, skuId)
    return
  }
  pendingProductSelection = { productId, skuId }
  uni.showToast({ title: '请先选择出货仓库，随后继续添加商品', icon: 'none' })
}

async function loadDefaultOptions() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    const [customers, warehouses, locationSettings] = await Promise.all([
      listStockContacts(tenantId, 'customer'),
      listStockOptions(tenantId, 'warehouse'),
      getWarehouseLocationSettings(tenantId),
    ])
    locationManagementEnabled.value = locationSettings.locationManagementEnabled
    if (!customerName.value && customers.contacts.length) {
      customerName.value = customers.contacts[0].name
    }
    if (!warehouseName.value && warehouses.options.length) {
      const defaultWarehouse = warehouses.options[0]
      warehouseName.value = defaultWarehouse.name
      warehouseId.value = defaultWarehouse.optionId
    }
    if (locationManagementEnabled.value && warehouseId.value) {
      await loadWarehouseLocations()
    }
  } catch (error) {
    console.error('加载出库默认选项失败', error)
  }
}

async function loadWarehouseLocations() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !warehouseId.value || !locationManagementEnabled.value) {
    activeWarehouseLocations.value = []
    return
  }
  activeWarehouseLocations.value = []
  locationLoading.value = true
  locationError.value = ''
  try {
    const result = await listWarehouseLocations(tenantId, warehouseId.value)
    activeWarehouseLocations.value = result.locations.filter(
      (location) => location.status === 'active',
    )
  } catch (error) {
    locationError.value = error instanceof Error ? error.message : '加载库位列表失败'
  } finally {
    locationLoading.value = false
  }
}

function handleDateChange(event: { detail?: { value?: string } }) {
  date.value = event.detail?.value || date.value
}

function openOption(mode: 'customer' | 'warehouse' | 'recorder' | 'outboundType') {
  uni.navigateTo({ url: `/pages/stock/option-select/index?mode=${mode}` })
}

function handleOptionSelected(payload: {
  mode?: 'customer' | 'warehouse' | 'recorder' | 'outboundType'
  name?: string
  optionId?: string
  recorderId?: string
}) {
  if (!payload.name) return
  if (payload.mode === 'outboundType') titleName.value = payload.name
  if (payload.mode === 'customer') customerName.value = payload.name
  if (
    payload.mode === 'warehouse' &&
    (payload.name !== warehouseName.value || payload.optionId !== warehouseId.value)
  ) {
    const applyWarehouse = () => {
      warehouseName.value = payload.name || ''
      warehouseId.value = payload.optionId || ''
      void loadWarehouseLocations()
    }
    if (goods.value.length > 0) {
      uni.showModal({
        title: '更换出货仓库',
        content: '更换仓库会清空已选商品和批次分配，是否继续？',
        confirmText: '清空并更换',
        success: (result) => {
          if (result.confirm) {
            goods.value = []
            packageLines.value = []
            applyWarehouse()
          }
        },
      })
    } else {
      applyWarehouse()
      openPendingProductSelection()
    }
  }
  if (payload.mode === 'recorder') {
    recorderName.value = payload.name
    recorderId.value = payload.recorderId || ''
  }
}

function openPendingProductSelection() {
  if (!pendingProductSelection || !warehouseName.value) return
  const { productId, skuId } = pendingProductSelection
  pendingProductSelection = null
  openProductSelect(productId, true, skuId)
}

function openProductSelect(productId = '', addOne = false, skuId = '') {
  if (!warehouseName.value) {
    uni.showToast({ title: '请先选择出货仓库', icon: 'none' })
    return
  }
  uni.navigateTo({
    url: `/pages/stock/outbound/product-select/index?selected=${encodeURIComponent(JSON.stringify(goods.value))}&warehouse=${encodeURIComponent(warehouseName.value)}&warehouseId=${encodeURIComponent(warehouseId.value)}${productId ? `&productId=${encodeURIComponent(productId)}&addOne=${addOne ? '1' : '0'}${skuId ? `&skuId=${encodeURIComponent(skuId)}` : ''}` : ''}`,
  })
}

function openPackageSelect() {
  if (!warehouseName.value) {
    uni.showToast({ title: '请先选择出货仓库', icon: 'none' })
    return
  }
  const selected = packageLines.value.map((item) => ({
    packageId: item.packageId,
    quantity: item.quantity,
  }))
  uni.navigateTo({
    url: `/pages/stock/outbound/package-select/index?warehouse=${encodeURIComponent(warehouseName.value)}&selected=${encodeURIComponent(JSON.stringify(selected))}`,
  })
}

function handlePackagesSelected(
  items: Array<StockPackageTemplate & { quantity: number }>,
) {
  packageLines.value = items.map((item) => ({ ...item }))
  syncPackageGoods()
}

function syncPackageGoods() {
  const expanded = new Map<string, OutboundRecordItem>()
  const previous = new Map(
    goods.value.map((item) => [
      item.skuId ? `${item.productId}::${item.skuId}` : item.productId,
      item,
    ]),
  )
  for (const packageLine of packageLines.value) {
    for (const component of packageLine.components) {
      const key = `${component.productId}::${component.skuId || ''}`
      const quantity = component.quantity * packageLine.quantity
      const existing = expanded.get(key)
      if (existing) {
        existing.quantity += quantity
      } else {
        expanded.set(key, {
          productId: component.productId,
          ...(component.skuId ? { skuId: component.skuId } : {}),
          ...(component.skuName ? { skuName: component.skuName } : {}),
          name: component.productName,
          code: component.code || '',
          unit: component.unit || '',
          quantity,
          ...(previous.get(key)?.locationId
            ? {
                locationId: previous.get(key)?.locationId,
                locationName: previous.get(key)?.locationName,
              }
            : {}),
          outboundStrategy: 'fifo',
        })
      }
    }
  }
  goods.value = [...expanded.values()]
}

function componentSummary(item: StockPackageTemplate) {
  return item.components
    .map((component) =>
      `${component.productName}${component.skuName ? `(${component.skuName})` : ''} × ${component.quantity}`,
    )
    .join('、')
}

function adjustSelectedPackage(packageId: string, delta: number) {
  if (delta > 0) {
    openPackageSelect()
    return
  }
  const target = packageLines.value.find((item) => item.packageId === packageId)
  if (!target) return
  const next = target.quantity + delta
  if (next <= 0) {
    packageLines.value = packageLines.value.filter((item) => item.packageId !== packageId)
  } else {
    packageLines.value = packageLines.value.map((item) =>
      item.packageId === packageId ? { ...item, quantity: next } : item,
    )
  }
  syncPackageGoods()
}

function handleProductsSelected(items: OutboundRecordItem[]) {
  goods.value = items.map((item) => ({ ...item }))
}

function strategyLabel(strategy?: OutboundStrategy) {
  if (strategy === 'expiry') return '先到期先出'
  if (strategy === 'manual') return '手动批次'
  return '先进先出'
}

async function scanAdd() {
  if (!warehouseName.value) {
    uni.showToast({ title: '请先选择出货仓库', icon: 'none' })
    return
  }
  if (isPackageMode.value) {
    scanPackage()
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

function scanPackage() {
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['barCode', 'qrCode'],
    success: async (result) => {
      const packageCode = result.result.trim()
      const tenantId = authStore.currentTenant?.tenantId
      if (!tenantId) return
      try {
        const [packageResult, inventory] = await Promise.all([
          listStockPackages(tenantId),
          listInventory(tenantId, warehouseName.value),
        ])
        const matched = packageResult.packages.find(
          (item) => item.packageCode === packageCode,
        )
        if (!matched) {
          uni.showToast({ title: '未找到该包裹码', icon: 'none' })
          return
        }
        const available = getAvailablePackageCount(matched, inventory)
        const selected = packageLines.value.find(
          (item) => item.packageId === matched.packageId,
        )?.quantity || 0
        if (selected >= available) {
          uni.showToast({ title: '套餐组成商品库存不足', icon: 'none' })
          return
        }
        packageLines.value = packageLines.value.some(
          (item) => item.packageId === matched.packageId,
        )
          ? packageLines.value.map((item) =>
              item.packageId === matched.packageId
                ? { ...item, quantity: item.quantity + 1 }
                : item,
            )
          : [...packageLines.value, { ...matched, quantity: 1 }]
        syncPackageGoods()
      } catch (error) {
        uni.showToast({
          title: error instanceof Error ? error.message : '扫描包裹失败',
          icon: 'none',
        })
      }
    },
    fail: (error) => {
      if (!error.errMsg?.toLowerCase().includes('cancel')) {
        uni.showToast({ title: '扫码失败，请重试', icon: 'none' })
      }
    },
  })
}

function getAvailablePackageCount(
  item: StockPackageTemplate,
  inventory: InventoryItem[],
) {
  if (!item.components.length) return 0
  let available = Number.MAX_SAFE_INTEGER
  for (const component of item.components) {
    const product = inventory.find((entry) => entry._id === component.productId)
    if (!product) return 0
    let stock = Number(product.quantity || 0)
    if (product.skus?.length) {
      const sku = component.skuId
        ? product.skus.find((entry) => entry.skuId === component.skuId)
        : product.skus.length === 1
          ? product.skus[0]
          : undefined
      if (!sku) return 0
      stock = Number(sku.quantity || 0)
    }
    available = Math.min(available, Math.floor(stock / component.quantity))
  }
  return Number.isFinite(available) ? available : 0
}

function handleNotesChange(event: { detail?: string | { value?: string } }) {
  notes.value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function handleTrackingNumberChange(event: Event) {
  const detail = (event as Event & { detail?: { value?: string } }).detail
  if (typeof detail?.value === 'string') {
    trackingNumber.value = detail.value
    return
  }
  trackingNumber.value = (event.target as HTMLInputElement | null)?.value ?? ''
}

function scanTrackingNumber() {
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['barCode', 'qrCode'],
    success: (result) => {
      const value = result.result.trim()
      if (!value) {
        uni.showToast({ title: '未识别到快递单号', icon: 'none' })
        return
      }
      if (value.length > 128) {
        uni.showToast({ title: '快递单号不能超过 128 个字符', icon: 'none' })
        return
      }
      trackingNumber.value = value
    },
    fail: (error) => {
      if (!error.errMsg?.toLowerCase().includes('cancel')) {
        uni.showToast({ title: '扫描快递单号失败，请重试', icon: 'none' })
      }
    },
  })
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

async function save() {
  if (saving.value) return
  if (!customerName.value) {
    uni.showToast({ title: '请选择客户', icon: 'none' })
    return
  }
  if (!warehouseName.value) {
    uni.showToast({ title: '请选择出货仓库', icon: 'none' })
    return
  }
  if (
    locationManagementEnabled.value &&
    goods.value.some((item) => !item.locationId)
  ) {
    uni.showToast({ title: '请为每种出库商品选择库位', icon: 'none' })
    return
  }
  if (isPackageMode.value ? packageLines.value.length === 0 : goods.value.length === 0) {
    uni.showToast({ title: isPackageMode.value ? '请至少添加一个套餐' : '请至少添加一个商品', icon: 'none' })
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
      uni.showToast({ title: `商品正在${checkStatus.check.warehouse}盘点，暂不能出库`, icon: 'none' })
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
        `st/outbound/${tenantId}/${Date.now()}_${index}.png`,
        fileUrl,
      )
      evidenceFileIds.value.push(fileId)
    }
    const result = await createOutboundRecord(tenantId, {
      date: date.value,
      title: titleName.value,
      supplier: customerName.value,
      warehouse: warehouseName.value,
      recorder: recorderName.value,
      recorderId: recorderId.value,
      items: goods.value.map((item) => ({ ...item })),
      ...(isPackageMode.value
        ? {
            packages: packageLines.value.map((item) => ({
              packageId: item.packageId,
              quantity: item.quantity,
            })),
          }
        : {}),
      ...(!isPackageMode.value && trackingNumber.value.trim()
        ? { trackingNumber: trackingNumber.value.trim() }
        : {}),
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
      ['type', 'outbound'],
      ['recordId', recordId],
      ['title', titleName.value],
      ['date', date.value],
      ['warehouse', warehouseName.value],
      ['supplier', customerName.value],
      ['count', String(isPackageMode.value ? packageLines.value.length : goods.value.length)],
      ['total', String(totalQuantity.value)],
      ...(isPackageMode.value ? [['packageMode', '1']] : []),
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
.outbound-page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(168rpx + env(safe-area-inset-bottom));
  background: #f5f6f8;
  box-sizing: border-box;
}
.section-title { display: block; margin: 0 4rpx 12rpx; color: #1f2937; font-size: 28rpx; font-weight: 700; }
.panel-card { overflow: hidden; margin-bottom: 20rpx; border: 1rpx solid #ebedf0; border-radius: 18rpx; background: #fff; }
.tracking-field { padding: 18rpx 24rpx; border-top: 1rpx solid #f0f1f3; }
.tracking-label { display: block; margin-bottom: 10rpx; color: #1f2937; font-size: 24rpx; font-weight: 600; }
.tracking-control { display: flex; align-items: center; gap: 12rpx; }
.tracking-input { flex: 1; min-width: 0; height: 66rpx; color: #1f2937; font-size: 25rpx; }
.tracking-scan-button { width: 60rpx; height: 60rpx; border-radius: 12rpx; background: #eff6ff; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.tracking-scan-button--hover { background: #dbeafe; }
.detail-heading { display: flex; align-items: center; justify-content: space-between; margin-top: 8rpx; }
.detail-heading .section-title { margin-bottom: 12rpx; }
.detail-count { margin: 0 4rpx 12rpx; color: #8b929c; font-size: 22rpx; }
.detail-actions { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1rpx solid #f0f1f3; }
.detail-action { height: 96rpx; display: flex; align-items: center; justify-content: center; gap: 10rpx; color: #1f2937; font-size: 26rpx; font-weight: 600; box-sizing: border-box; }
.detail-action:first-child { border-right: 1rpx solid #f0f1f3; }
.detail-action--hover { background: #f9fafb; }
.goods-empty { min-height: 180rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.goods-empty-title { color: #6b7280; font-size: 26rpx; font-weight: 600; }
.goods-empty-desc { margin-top: 8rpx; color: #9ca3af; font-size: 22rpx; }
.goods-list { padding: 0 24rpx; }
.goods-row { min-height: 112rpx; display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.goods-row.has-divider { border-bottom: 1rpx solid #f0f1f3; }
.goods-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 6rpx; }
.goods-title-line { display: flex; align-items: center; gap: 8rpx; min-width: 0; }
.goods-sku-tag { padding: 2rpx 10rpx; border-radius: 8rpx; background: #f3f4f6; color: #4b5563; font-size: 20rpx; font-weight: 600; flex-shrink: 0; }
.goods-name { overflow: hidden; color: #1f2937; font-size: 27rpx; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.goods-code { color: #8b929c; font-size: 21rpx; }
.goods-row--hover { background: #f9fafb; }
.goods-selection { display: flex; flex-direction: column; align-items: flex-end; gap: 6rpx; flex-shrink: 0; }
.goods-quantity { color: #1f2937; font-size: 24rpx; font-weight: 700; }
.goods-price { color: #6b7280; font-size: 20rpx; line-height: 1.35; }
.package-location-list { padding: 8rpx 24rpx 18rpx; border-top: 1rpx solid #f0f1f3; }
.package-location-row { min-height: 80rpx; display: flex; align-items: center; justify-content: space-between; gap: 16rpx; border-bottom: 1rpx solid #f0f1f3; }
.package-location-copy { min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.package-location-name { color: #1f2937; font-size: 23rpx; font-weight: 600; }
.package-location-quantity, .location-hint { color: #8b929c; font-size: 20rpx; }
.package-location-picker { display: flex; align-items: center; gap: 8rpx; max-width: 280rpx; color: #315eb8; font-size: 21rpx; }
.location-hint { display: block; padding-top: 12rpx; }
.location-hint--error { color: #dc2626; }
.package-stepper { display: flex; flex-shrink: 0; align-items: center; gap: 8rpx; }
.package-step-button { display: flex; width: 40rpx; height: 40rpx; align-items: center; justify-content: center; border-radius: 8rpx; background: #f3f4f6; color: #4b5563; font-size: 22rpx; line-height: 1; }
.package-step-button--add { background: #eff6ff; color: #2563eb; }
.package-step-value { min-width: 54rpx; color: #1f2937; font-size: 20rpx; text-align: center; }
.image-section { padding: 20rpx 24rpx; border-bottom: 1rpx solid #f0f1f3; }
.field-label { display: block; margin-bottom: 14rpx; color: #1f2937; font-size: 26rpx; font-weight: 600; }
.image-grid { display: flex; flex-wrap: wrap; gap: 12rpx; }
.evidence-item, .evidence-add { position: relative; width: 128rpx; height: 128rpx; border-radius: 12rpx; overflow: hidden; box-sizing: border-box; }
.evidence-image { width: 100%; height: 100%; display: block; }
.evidence-remove { position: absolute; right: 6rpx; top: 6rpx; width: 36rpx; height: 36rpx; border-radius: 10rpx; background: rgba(31,41,55,.82); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 24rpx; line-height: 1; }
.evidence-add { border: 1rpx dashed #cbd1d8; background: #f8f9fa; color: #6b7280; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6rpx; font-size: 21rpx; }
.evidence-add--hover { background: #f1f3f5; }
.footer-bar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; height: calc(112rpx + env(safe-area-inset-bottom)); padding: 16rpx 24rpx env(safe-area-inset-bottom); background: #fff; border-top: 1rpx solid #e9eaec; display: flex; align-items: center; gap: 20rpx; box-sizing: border-box; }
.footer-summary { flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.footer-summary-title { color: #1f2937; font-size: 26rpx; font-weight: 700; }
.footer-summary-sub { color: #8b929c; font-size: 22rpx; }
.save-button { width: 220rpx; height: 78rpx; border-radius: 12rpx; background: #1f2937; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 26rpx; font-weight: 700; }
.save-button--hover { opacity: .9; }
.save-button.is-disabled { opacity: .6; }
</style>
