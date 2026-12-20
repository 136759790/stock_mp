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
    </view>

    <view class="detail-heading">
      <text class="section-title">货物明细</text>
      <text class="detail-count">{{ goods.length }} 种商品</text>
    </view>
    <view class="panel-card">
      <view class="detail-actions">
        <view class="detail-action" hover-class="detail-action--hover" @click="scanAdd">
          <van-icon name="scan" size="18px" color="#1f2937" />
          <text>扫码添加</text>
        </view>
        <view class="detail-action" hover-class="detail-action--hover" @click="openProductSelect()">
          <van-icon name="plus" size="18px" color="#1f2937" />
          <text>手动添加</text>
        </view>
      </view>

      <view v-if="goods.length === 0" class="goods-empty">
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
          </view>
          <view class="goods-selection">
            <text class="goods-quantity">{{ goodsItem.quantity }} 件</text>
            <text class="goods-strategy">{{ strategyLabel(goodsItem.outboundStrategy) }}</text>
          </view>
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
        <text class="footer-summary-title">合计 {{ totalQuantity }}</text>
        <text class="footer-summary-sub">{{ goods.length }} 种商品</text>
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
  listStockContacts,
  listStockOptions,
  type OutboundRecordItem,
  type OutboundStrategy,
} from '@/services/stock'
import { listInventory } from '@/services/inventory'
import { cloudService } from '@/services/CloudService'

const OPTION_EVENT = 'stock:option-selected'
const PRODUCTS_EVENT = 'stock:outbound-products-selected'
const authStore = useAuthStore()
const date = ref(formatToday())
const titleName = ref('销售出库')
const customerName = ref('')
const warehouseName = ref('')
const recorderName = ref(authStore.profileName || '微信用户')
const recorderId = ref(authStore.user?.userId || '')
const goods = ref<OutboundRecordItem[]>([])
const evidenceUrls = ref<string[]>([])
const evidenceFileIds = ref<string[]>([])
const notes = ref('')
const saving = ref(false)

const totalQuantity = computed(() =>
  goods.value.reduce((total, item) => total + item.quantity, 0),
)

onLoad(() => {
  uni.$on(OPTION_EVENT, handleOptionSelected)
  uni.$on(PRODUCTS_EVENT, handleProductsSelected)
  void loadDefaultOptions()
})

onUnload(() => {
  uni.$off(OPTION_EVENT, handleOptionSelected)
  uni.$off(PRODUCTS_EVENT, handleProductsSelected)
})

function formatToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

async function loadDefaultOptions() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    const [customers, warehouses] = await Promise.all([
      listStockContacts(tenantId, 'customer'),
      listStockOptions(tenantId, 'warehouse'),
    ])
    if (!customerName.value && customers.contacts.length) {
      customerName.value = customers.contacts[0].name
    }
    if (!warehouseName.value && warehouses.options.length) {
      warehouseName.value = warehouses.options[0].name
    }
  } catch (error) {
    console.error('加载出库默认选项失败', error)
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
  recorderId?: string
}) {
  if (!payload.name) return
  if (payload.mode === 'outboundType') titleName.value = payload.name
  if (payload.mode === 'customer') customerName.value = payload.name
  if (payload.mode === 'warehouse' && payload.name !== warehouseName.value) {
    if (goods.value.length > 0) {
      uni.showModal({
        title: '更换出货仓库',
        content: '更换仓库会清空已选商品和批次分配，是否继续？',
        confirmText: '清空并更换',
        success: (result) => {
          if (result.confirm) {
            goods.value = []
            warehouseName.value = payload.name || ''
          }
        },
      })
    } else {
      warehouseName.value = payload.name
    }
  }
  if (payload.mode === 'recorder') {
    recorderName.value = payload.name
    recorderId.value = payload.recorderId || ''
  }
}

function openProductSelect(productId = '', addOne = false, skuId = '') {
  if (!warehouseName.value) {
    uni.showToast({ title: '请先选择出货仓库', icon: 'none' })
    return
  }
  uni.navigateTo({
    url: `/pages/stock/outbound/product-select/index?selected=${encodeURIComponent(JSON.stringify(goods.value))}&warehouse=${encodeURIComponent(warehouseName.value)}${productId ? `&productId=${encodeURIComponent(productId)}&addOne=${addOne ? '1' : '0'}${skuId ? `&skuId=${encodeURIComponent(skuId)}` : ''}` : ''}`,
  })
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
  if (goods.value.length === 0) {
    uni.showToast({ title: '请至少添加一个商品', icon: 'none' })
    return
  }
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  const checkStatus = await getStockCheckStatus(tenantId, {
    warehouse: warehouseName.value,
    productIds: goods.value.map((item) => item.productId),
  })
  if (checkStatus.check) {
    uni.showToast({ title: `商品正在${checkStatus.check.warehouse}盘点，暂不能出库`, icon: 'none' })
    return
  }

  saving.value = true
  try {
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
.outbound-page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(168rpx + env(safe-area-inset-bottom));
  background: #f5f6f8;
  box-sizing: border-box;
}
.section-title { display: block; margin: 0 4rpx 12rpx; color: #1f2937; font-size: 28rpx; font-weight: 700; }
.panel-card { overflow: hidden; margin-bottom: 20rpx; border: 1rpx solid #ebedf0; border-radius: 18rpx; background: #fff; }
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
.goods-strategy { color: #8b929c; font-size: 20rpx; }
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
