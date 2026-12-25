<template>
  <view class="detail-page">
    <view v-if="loading" class="state-box">
      <text class="state-text">正在加载商品...</text>
    </view>

    <view v-else-if="errorMessage" class="state-box">
      <text class="state-title">商品加载失败</text>
      <text class="state-text">{{ errorMessage }}</text>
      <view class="retry-button" hover-class="retry-button--hover" @click="loadDetail">
        <text>重试</text>
      </view>
    </view>

    <view v-else-if="item" class="detail-content">
      <view class="product-header">
        <view class="product-image">
          <image v-if="imageUrl" class="product-image-main" :src="imageUrl" mode="aspectFill"
            @click="previewImage" />
          <van-icon v-else name="photo-o" size="34px" color="#a1a6ae" />
        </view>
        <view class="product-heading">
          <text class="product-name">{{ item.name }}</text>
          <text v-if="item.code" class="product-code">编号：{{ item.code }}</text>
          <view v-if="item.groupName" class="group-tag">
            <text>{{ item.groupName }}</text>
          </view>
        </view>
        <view class="stock-block">
          <text class="stock-label">库存</text>
          <text class="stock-value" :class="{ 'stock-value--low': item.quantity < 5 }">
            {{ item.quantity }}<text v-if="item.unit" class="stock-unit">{{ item.unit }}</text>
          </text>
        </view>
      </view>

      <view class="section-header-row">
        <text class="section-title">规格 / SKU</text>
        <view v-if="canManageProducts" class="add-sku-btn" hover-class="add-sku-btn--hover" @click="openAddSkuPopup">
          <text>＋ 添加规格</text>
        </view>
      </view>
      <view class="info-panel sku-panel">
        <view v-if="item.skus && item.skus.length > 0" class="sku-list">
          <view
            v-for="(sku, index) in item.skus"
            :key="sku.skuId"
            class="sku-row"
            :class="{ 'sku-row--divider': index < item.skus.length - 1 }"
            hover-class="sku-row--hover"
            @click="openSkuStockBatches(sku)"
          >
            <view class="sku-main">
              <text class="sku-name">{{ sku.name }}</text>
              <text class="sku-meta">
                编码：{{ sku.code || '未设置' }} · 条码：{{ sku.barcode || '未设置' }}
              </text>
              <text v-if="sku.costPrice !== undefined || sku.suggestedRetailPrice !== undefined" class="sku-meta">
                <text v-if="sku.costPrice !== undefined">成本价：{{ sku.costPrice }} 元</text>
                <text v-if="sku.costPrice !== undefined && sku.suggestedRetailPrice !== undefined"> · </text>
                <text v-if="sku.suggestedRetailPrice !== undefined">建议零售价：{{ sku.suggestedRetailPrice }} 元</text>
              </text>
            </view>
            <view class="sku-right">
              <text class="sku-qty">{{ formatStock(sku.quantity, item.unit) }}</text>
              <van-icon name="arrow" size="13px" color="#9ca3af" />
              <view
                v-if="sku.barcode"
                class="sku-barcode-btn"
                hover-class="sku-barcode-btn--hover"
                @click.stop="openSkuBarcodePage(sku)"
              >
                <van-icon name="qr" size="16px" color="#4b5563" />
              </view>
            </view>
          </view>
        </view>
        <view v-else class="sku-empty-row">
          <text class="sku-meta">暂无规格记录，点击右上角“＋ 添加规格”</text>
        </view>
      </view>

      <view class="section-title">基础信息</view>
      <view class="info-panel">
        <van-cell-group :border="false">
          <van-cell
            title="商品条码"
            :border="true"
            :value="item.barcode || '未设置'"
            :is-link="!!item.barcode"
            @click="openBarcodePage"
          >
            <template v-if="item.barcode" #right-icon>
              <view class="barcode-trigger" aria-label="查看条码打印选项">
                <van-icon name="arrow" size="16px" color="#4b5563" />
              </view>
            </template>
          </van-cell>
          <van-cell title="计量单位" :border="true" :value="item.unit || '未设置'" />
          <van-cell title="品牌" :border="false" :value="item.brand || item.specification || '未设置'" />
        </van-cell-group>
      </view>

      <view class="section-title">库存信息</view>
      <view class="info-panel">
        <van-cell-group :border="false">
          <van-cell title="当前库存" :border="true" :value="formatStock(item.quantity, item.unit)" />
          <van-cell title="最低预警" :border="true"
            :value="item.lowStockThreshold !== undefined ? formatStock(item.lowStockThreshold, item.unit) : '未设置'" />
          <van-cell title="最高预警" :border="false"
            :value="item.highStockThreshold !== undefined ? formatStock(item.highStockThreshold, item.unit) : '未设置'" />
        </van-cell-group>
      </view>

      <view class="auxiliary-section">
        <view class="auxiliary-header" hover-class="auxiliary-header--hover" @click="toggleAuxiliary">
          <view class="auxiliary-copy">
            <text class="auxiliary-title">辅助信息</text>
            <text class="auxiliary-description">
              {{ showAuxiliary ? '收起存放位置、参考价等信息' : '查看存放位置、参考价等信息' }}
            </text>
          </view>
          <van-icon :name="showAuxiliary ? 'arrow-down' : 'arrow'" size="16px" color="#9ca3af" />
        </view>
        <view v-if="showAuxiliary" class="info-panel auxiliary-panel">
          <van-cell-group :border="false">
            <van-cell title="存放位置" :border="true" :value="item.location || '未设置'" />
            <van-cell title="到期管理" :border="item.requiresExpiry" :value="item.requiresExpiry ? '已开启' : '未开启'" />
            <van-cell v-if="item.requiresExpiry" title="临期提醒" :border="true"
              :value="`到期前 ${item.expiryWarningDays ?? 15} 天`" />
            <van-cell title="备注" :border="false" :value="item.notes || '无'" />
          </van-cell-group>
        </view>
      </view>

      <view v-if="item.customFields && item.customFields.length" class="section-title">自定义字段</view>
      <view v-if="item.customFields && item.customFields.length" class="info-panel">
        <van-cell-group :border="false">
          <van-cell v-for="(field, index) in item.customFields" :key="`${field.key}-${index}`"
            :title="field.key" :border="index < item.customFields.length - 1" :value="field.value" />
        </van-cell-group>
      </view>
    </view>

    <view v-if="item" class="footer-bar">
      <view class="footer-button" hover-class="footer-button--hover" @click="handleStockCorrection">
        <text>库存校正</text>
      </view>
      <view class="footer-button" hover-class="footer-button--hover" @click="handleViewRecords">
        <text>查看记录</text>
      </view>
      <view class="footer-button footer-button--more" hover-class="footer-button--hover" @click="showMoreSheet = true">
        <van-icon name="ellipsis" size="16px" color="#1f2937" />
        <text>更多</text>
      </view>
    </view>

    <van-action-sheet :show="showMoreSheet" :actions="moreActions" cancel-text="取消" close-on-click-action
      close-on-click-overlay @select="handleMoreSelect" @close="showMoreSheet = false"
      @cancel="showMoreSheet = false" />

    <van-popup :show="showAddSkuPopup" position="bottom" round safe-area-inset-bottom @close="showAddSkuPopup = false">
      <view class="sku-popup">
        <view class="sku-popup-header">
          <text class="sku-popup-title">添加规格 / SKU</text>
          <view class="sku-popup-close" @click="showAddSkuPopup = false">×</view>
        </view>
        <view class="sku-popup-form">
          <van-cell-group :border="false">
            <van-field label="规格名称" required :border="true" :value="newSkuForm.name" maxlength="40"
              placeholder="例如：红色 / L、500ml" @change="updateNewSkuField('name', $event)" />
            <van-field label="成本价" type="digit" :border="true" :value="newSkuForm.costPrice" maxlength="12"
              placeholder="选填，最多两位小数" @change="updateNewSkuField('costPrice', $event)" />
            <van-field label="建议零售价" type="digit" :border="true" :value="newSkuForm.suggestedRetailPrice" maxlength="12"
              placeholder="选填，最多两位小数" @change="updateNewSkuField('suggestedRetailPrice', $event)" />
            <van-field label="规格条码" :border="true" :value="newSkuForm.barcode" maxlength="64"
              placeholder="可扫码，留空自动生成" @change="updateNewSkuField('barcode', $event)">
              <template #button>
                <view class="inline-scan-btn" @click="scanNewSkuBarcode">扫码</view>
              </template>
            </van-field>
            <van-field label="规格编码" :border="false" :value="newSkuForm.code" maxlength="64"
              placeholder="留空自动生成" @change="updateNewSkuField('code', $event)" />
          </van-cell-group>
        </view>
        <view class="sku-popup-actions">
          <view class="sku-popup-btn sku-popup-cancel" @click="showAddSkuPopup = false">取消</view>
          <view class="sku-popup-btn sku-popup-confirm" :class="{ 'is-disabled': addingSku }" @click="submitAddSku">
            {{ addingSku ? '保存中...' : '保存规格' }}
          </view>
        </view>
      </view>
    </van-popup>
  </view>
</template>

<script setup lang="ts">
import { onLoad, onShow } from '@dcloudio/uni-app'
import { computed, reactive, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { listInventory } from '@/services/inventory'
import { addStockProductSku, delistStockInventoryItem } from '@/services/stock'
import { cloudService } from '@/services/CloudService'
import type { InventoryItem, ProductSku } from '@/types/inventory'

const authStore = useAuthStore()
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')
const canManageProducts = computed(() =>
  authStore.currentTenant?.role === 'admin' ||
  authStore.currentTenant?.role === 'user',
)
const item = ref<InventoryItem | null>(null)
const imageUrl = ref('')
const loading = ref(false)
const errorMessage = ref('')
const productId = ref('')
const showAuxiliary = ref(false)
const showMoreSheet = ref(false)
const showAddSkuPopup = ref(false)
const addingSku = ref(false)
const newSkuForm = reactive({
  name: '',
  barcode: '',
  code: '',
  costPrice: '',
  suggestedRetailPrice: '',
})

interface MoreAction {
  name: string
  key: 'inbound' | 'outbound' | 'edit' | 'delist'
}

const moreActions = computed<MoreAction[]>(() => [
  { name: '入库', key: 'inbound' },
  { name: '出库', key: 'outbound' },
  ...(canManageProducts.value ? [{ name: '编辑', key: 'edit' as const }] : []),
  ...(isAdmin.value ? [{ name: '下架', key: 'delist' as const }] : []),
])

onLoad((options) => {
  productId.value =
    typeof options?.id === 'string' ? decodeURIComponent(options.id) : ''
  uni.setNavigationBarTitle({ title: '商品详情' })
})

onShow(() => {
  if (productId.value) void loadDetail()
})

async function loadDetail() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!authStore.isAuthenticated || !tenantId) {
    uni.switchTab({ url: '/pages/home/index' })
    return
  }
  if (!productId.value) {
    errorMessage.value = '商品信息不存在'
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const items = await listInventory(tenantId)
    const found = items.find((entry) => entry._id === productId.value) || null
    if (!found) {
      throw new Error('未找到该商品')
    }
    item.value = found
    imageUrl.value = found.imageFileId
      ? await cloudService.getTempFileURL(found.imageFileId)
      : ''
  } catch (error) {
    item.value = null
    imageUrl.value = ''
    errorMessage.value = error instanceof Error ? error.message : '商品加载失败，请重试'
  } finally {
    loading.value = false
  }
}

function formatStock(quantity: number, unit?: string) {
  return `${quantity}${unit ? ` ${unit}` : ''}`
}

function previewImage() {
  if (imageUrl.value) {
    uni.previewImage({ urls: [imageUrl.value], current: imageUrl.value })
  }
}

function openBarcodePage() {
  const currentItem = item.value
  if (!currentItem?.barcode) return
  navigateToBarcode(currentItem.barcode, currentItem.name)
}

function openSkuBarcodePage(sku: ProductSku) {
  const currentItem = item.value
  if (!currentItem || !sku.barcode) return
  navigateToBarcode(sku.barcode, `${currentItem.name} (${sku.name})`)
}

function openSkuStockBatches(sku: ProductSku) {
  const currentItem = item.value
  if (!currentItem) return
  const query = [
    `id=${encodeURIComponent(currentItem._id)}`,
    `skuId=${encodeURIComponent(sku.skuId)}`,
    `skuName=${encodeURIComponent(sku.name)}`,
    `productName=${encodeURIComponent(currentItem.name)}`,
    `unit=${encodeURIComponent(currentItem.unit || '')}`,
    `requiresExpiry=${currentItem.requiresExpiry ? 'true' : 'false'}`,
    `expiryWarningDays=${currentItem.expiryWarningDays ?? 15}`,
  ].join('&')
  uni.navigateTo({ url: `/pages/product/sku-stock/index?${query}` })
}

function navigateToBarcode(barcode: string, name: string) {
  const key = `product-barcode-${Date.now()}`
  try {
    uni.setStorageSync(key, { barcode, name })
    uni.navigateTo({
      url: `/pages/product/barcode/index?key=${key}`,
      fail: (error) => {
        uni.removeStorageSync(key)
        uni.showToast({ title: error.errMsg || '无法打开条码打印页', icon: 'none' })
      },
    })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '无法打开条码打印页',
      icon: 'none',
    })
  }
}

function openAddSkuPopup() {
  if (!canManageProducts.value) {
    uni.showToast({ title: '当前角色没有添加商品规格的权限', icon: 'none' })
    return
  }
  newSkuForm.name = ''
  newSkuForm.barcode = ''
  newSkuForm.code = ''
  newSkuForm.costPrice = ''
  newSkuForm.suggestedRetailPrice = ''
  showAddSkuPopup.value = true
}

function updateNewSkuField(
  field: 'name' | 'barcode' | 'code' | 'costPrice' | 'suggestedRetailPrice',
  event: { detail?: string | { value?: string } },
) {
  newSkuForm[field] =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function scanNewSkuBarcode() {
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['barCode', 'qrCode'],
    success(result) {
      newSkuForm.barcode = result.result.trim()
    },
    fail(result) {
      if (!result.errMsg?.includes('cancel')) {
        uni.showToast({ title: '扫码失败，请重试', icon: 'none' })
      }
    },
  })
}

async function submitAddSku() {
  if (!canManageProducts.value) {
    uni.showToast({ title: '当前角色没有添加商品规格的权限', icon: 'none' })
    return
  }
  if (addingSku.value) return
  const tenantId = authStore.currentTenant?.tenantId
  const currentItem = item.value
  if (!tenantId || !currentItem) return
  const name = newSkuForm.name.trim()
  if (!name || name.length > 40) {
    uni.showToast({ title: '请输入 1 至 40 个字符的规格名称', icon: 'none' })
    return
  }

  const skuPrices: { costPrice: number | null; suggestedRetailPrice: number | null } = {
    costPrice: null,
    suggestedRetailPrice: null,
  }
  for (const [field, label] of [
    ['costPrice', '成本价'],
    ['suggestedRetailPrice', '建议零售价'],
  ] as const) {
    const priceText = newSkuForm[field].trim()
    if (!priceText) continue
    if (!/^\d+(?:\.\d{1,2})?$/.test(priceText)) {
      uni.showToast({ title: `${label}最多保留两位小数`, icon: 'none' })
      return
    }
    const value = Number(priceText)
    if (!Number.isFinite(value) || value < 0 || value > 999999999.99) {
      uni.showToast({ title: `请输入有效的${label}`, icon: 'none' })
      return
    }
    skuPrices[field] = value
  }

  addingSku.value = true
  try {
    const result = await addStockProductSku(tenantId, currentItem._id, {
      name,
      ...(newSkuForm.barcode.trim() ? { barcode: newSkuForm.barcode.trim() } : {}),
      ...(newSkuForm.code.trim() ? { code: newSkuForm.code.trim() } : {}),
      ...skuPrices,
    })
    item.value = result.item
    showAddSkuPopup.value = false
    uni.showToast({ title: '规格已添加', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '添加规格失败',
      icon: 'none',
    })
  } finally {
    addingSku.value = false
  }
}

function toggleAuxiliary() {
  showAuxiliary.value = !showAuxiliary.value
}

function handleStockCorrection() {
  if (!item.value) return
  uni.navigateTo({
    url: `/pages/product/stock-correction/index?id=${encodeURIComponent(item.value._id)}`,
  })
}

function handleViewRecords() {
  if (!item.value) return
  uni.navigateTo({
    url: `/pages/product/stock-movements/index?id=${encodeURIComponent(item.value._id)}`,
  })
}

function handleMoreSelect(event: { detail?: MoreAction }) {
  const key = event.detail?.key
  showMoreSheet.value = false
  if (key === 'edit' && !canManageProducts.value) {
    uni.showToast({ title: '当前角色没有编辑商品的权限', icon: 'none' })
    return
  }
  if (key === 'delist' && !isAdmin.value) {
    uni.showToast({ title: '仅管理员可以下架商品', icon: 'none' })
    return
  }
  if (key === 'delist') {
    if (item.value) confirmDelist(item.value)
    return
  }
  const labels: Record<MoreAction['key'], string> = {
    inbound: '入库',
    outbound: '出库',
    edit: '商品编辑',
    delist: '商品下架',
  }
  if (key) {
    if (key === 'inbound') {
      if (!item.value) return
      uni.navigateTo({
        url: `/pages/stock/inbound/index?productId=${encodeURIComponent(item.value._id)}`,
      })
      return
    }
    if (key === 'outbound') {
      if (!item.value) return
      uni.navigateTo({
        url: `/pages/stock/outbound/index?productId=${encodeURIComponent(item.value._id)}`,
      })
      return
    }
    if (key === 'edit') {
      if (!item.value) return
      uni.navigateTo({
        url: `/pages/product/create/index?id=${encodeURIComponent(item.value._id)}`,
      })
      return
    }
    uni.showToast({ title: `${labels[key]}功能待接入`, icon: 'none' })
  }
}

function confirmDelist(currentItem: InventoryItem) {
  if (!isAdmin.value) return
  const quantity = Number(currentItem.quantity || 0)
  const stockWarning = quantity > 0
    ? `当前库存：${formatStock(quantity, currentItem.unit)}。`
    : ''
  uni.showModal({
    title: '确认下架商品',
    content: `${stockWarning}下架后，该商品将从商品列表及入库、出库、调拨、盘点等操作中隐藏，现有库存不会清除，原有单据仍可查看。确定继续吗？`,
    confirmText: '确认下架',
    cancelText: '取消',
    success(result) {
      if (result.confirm) void delistProduct(currentItem)
    },
  })
}

async function delistProduct(currentItem: InventoryItem) {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    await delistStockInventoryItem(tenantId, currentItem._id)
    uni.showToast({ title: '商品已下架', icon: 'success' })
    uni.navigateBack()
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '下架失败，请重试',
      icon: 'none',
    })
  }
}

</script>

<style scoped>
.detail-page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(168rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.detail-content,
.state-box {
  width: 100%;
}

.product-header {
  display: flex;
  align-items: center;
  gap: 20rpx;
  padding: 24rpx;
  border-radius: 18rpx;
  background: #ffffff;
  border: 1rpx solid #ebedf0;
  box-sizing: border-box;
}

.product-image {
  width: 112rpx;
  height: 112rpx;
  border-radius: 16rpx;
  background: #f3f4f6;
  border: 1rpx solid #eceef1;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
}

.product-image-main {
  width: 100%;
  height: 100%;
  display: block;
}

.product-heading {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.product-name,
.product-code,
.stock-label,
.stock-value,
.stock-unit,
.section-title,
.state-title,
.state-text {
  display: block;
}

.product-name {
  overflow: hidden;
  color: #1f2937;
  font-size: 32rpx;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.product-code {
  color: #8b929c;
  font-size: 22rpx;
}

.group-tag {
  align-self: flex-start;
  padding: 4rpx 12rpx;
  border-radius: 8rpx;
  background: #f3f4f6;
  color: #6b7280;
  font-size: 20rpx;
}

.stock-block {
  width: 180rpx;
  text-align: right;
  flex: 0 0 180rpx;
}

.stock-label {
  color: #8b929c;
  font-size: 22rpx;
}

.stock-value {
  margin-top: 6rpx;
  color: #1f2937;
  font-size: 34rpx;
  font-weight: 700;
  white-space: nowrap;
}

.stock-value--low {
  color: #c2410c;
}

.stock-unit {
  display: inline;
  margin-left: 6rpx;
  color: #6b7280;
  font-size: 22rpx;
  font-weight: 500;
}

.section-title {
  margin: 28rpx 4rpx 12rpx;
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
}

.section-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 28rpx 4rpx 12rpx;
}

.section-header-row .section-title {
  margin: 0;
}

.add-sku-btn {
  padding: 8rpx 18rpx;
  border-radius: 12rpx;
  border: 1rpx solid #d1d5db;
  background: #ffffff;
  color: #1f2937;
  font-size: 22rpx;
  font-weight: 600;
}

.add-sku-btn--hover {
  background: #f3f4f6;
}

.sku-list {
  padding: 0 24rpx;
}

.sku-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 20rpx 0;
}

.sku-row--hover {
  background: #f9fafb;
}

.sku-row--divider {
  border-bottom: 1rpx solid #f0f1f3;
}

.sku-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.sku-name {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}

.sku-meta {
  color: #8b929c;
  font-size: 22rpx;
  word-break: break-all;
}

.sku-right {
  display: flex;
  align-items: center;
  gap: 14rpx;
  flex-shrink: 0;
}

.sku-qty {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 700;
}

.sku-barcode-btn {
  width: 52rpx;
  height: 52rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
  display: flex;
  align-items: center;
  justify-content: center;
}

.sku-barcode-btn--hover {
  background: #e5e7eb;
}

.sku-empty-row {
  padding: 24rpx;
  text-align: center;
}

.sku-popup {
  padding: 28rpx 28rpx calc(28rpx + env(safe-area-inset-bottom));
  background: #ffffff;
}

.sku-popup-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20rpx;
}

.sku-popup-title {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.sku-popup-close {
  width: 56rpx;
  height: 56rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #6b7280;
  font-size: 38rpx;
}

.sku-popup-form {
  border: 1rpx solid #ebedf0;
  border-radius: 16rpx;
  overflow: hidden;
  margin-bottom: 24rpx;
}

.inline-scan-btn {
  padding: 6rpx 16rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
  color: #1f2937;
  font-size: 22rpx;
  font-weight: 600;
}

.sku-popup-actions {
  display: grid;
  grid-template-columns: 1fr 1.6fr;
  gap: 16rpx;
}

.sku-popup-btn {
  height: 84rpx;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28rpx;
  font-weight: 600;
}

.sku-popup-cancel {
  border: 1rpx solid #dfe3e8;
  background: #ffffff;
  color: #1f2937;
}

.sku-popup-confirm {
  background: #1f2937;
  color: #ffffff;
}

.sku-popup-confirm.is-disabled {
  opacity: 0.6;
}

.info-panel {
  overflow: hidden;
  border-radius: 18rpx;
  background: #ffffff;
  border: 1rpx solid #ebedf0;
}

.barcode-trigger {
  display: flex;
  align-items: center;
  justify-content: center;
}

.barcode-trigger {
  width: 52rpx;
  height: 48rpx;
  margin-left: 12rpx;
}

.auxiliary-section {
  margin-top: 28rpx;
  overflow: hidden;
  border-radius: 18rpx;
  background: #ffffff;
  border: 1rpx solid #ebedf0;
}

.auxiliary-header {
  min-height: 112rpx;
  padding: 20rpx 24rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  box-sizing: border-box;
}

.auxiliary-header--hover {
  background: #f9fafb;
}

.auxiliary-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.auxiliary-title {
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
}

.auxiliary-description {
  color: #8b929c;
  font-size: 22rpx;
}

.auxiliary-panel {
  border: 0;
  border-top: 1rpx solid #f2f3f5;
  border-radius: 0;
}

.footer-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  height: calc(112rpx + env(safe-area-inset-bottom));
  padding: 16rpx 24rpx env(safe-area-inset-bottom);
  background: #ffffff;
  border-top: 1rpx solid #e9eaec;
  display: grid;
  grid-template-columns: 1fr 1fr 0.72fr;
  gap: 12rpx;
  box-sizing: border-box;
}

.footer-button {
  height: 78rpx;
  border: 1rpx solid #dfe3e8;
  border-radius: 12rpx;
  background: #ffffff;
  color: #1f2937;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 26rpx;
  font-weight: 600;
}

.footer-button--more {
  gap: 8rpx;
}

.footer-button--hover {
  background: #f3f4f6;
}

.state-box {
  min-height: 420rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 18rpx;
  background: #ffffff;
  border: 1rpx solid #ebedf0;
  text-align: center;
  box-sizing: border-box;
}

.state-title {
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
}

.state-text {
  margin-top: 10rpx;
  color: #6b7280;
  font-size: 23rpx;
}

.retry-button {
  height: 64rpx;
  margin-top: 20rpx;
  padding: 0 28rpx;
  border-radius: 12rpx;
  background: #1f2937;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
}

.retry-button--hover {
  opacity: 0.9;
}
</style>
