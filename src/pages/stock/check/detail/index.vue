<template>
  <view class="detail-page">
    <view v-if="loading" class="state-card">正在加载盘点详情...</view>
    <view v-else-if="errorMessage" class="state-card">{{ errorMessage }}</view>
    <template v-else-if="check">
      <view class="summary-card">
        <view class="summary-top">
          <view
            class="status-tag"
            :class="check.approvalStatus === 'pending' ? 'status-pending' : `status-${check.status}`"
          >
            {{ statusLabel(check.status, check.approvalStatus) }}
          </view>
          <text class="check-time">{{ formatTimestamp(check.completedAt || check.createdAt) }}</text>
        </view>
        <text class="check-title">{{ check.mode === 'all' ? '全部盘点' : '部分盘点' }}</text>
        <text class="check-warehouse">{{ check.warehouse }}</text>

        <view class="summary-stats">
          <view class="stat-cell">
            <text class="stat-label">商品种类</text>
            <text class="stat-value">{{ check.items.length }}</text>
          </view>
          <view class="stat-cell">
            <text class="stat-label">已盘规格</text>
            <text class="stat-value">{{ countedSkuCount }}/{{ totalSkuCount }}</text>
          </view>
          <view class="stat-cell">
            <text class="stat-label">账面总数</text>
            <text class="stat-value">{{ bookQuantity }}</text>
          </view>
          <view class="stat-cell">
            <text class="stat-label">实盘总数</text>
            <text class="stat-value">{{ actualQuantity }}</text>
          </view>
        </view>
      </view>

      <view class="section-title">本次盘点备注与照片</view>
      <view class="info-card">
        <text v-if="check.notes" class="note-text">{{ check.notes }}</text>
        <text v-else class="empty-note">未填写备注</text>
        <view v-if="check.evidenceFileIds?.length" class="image-grid">
          <view
            v-for="(fileId, index) in check.evidenceFileIds"
            :key="fileId"
            class="image-wrap"
          >
            <image
              v-if="imageUrl(fileId)"
              class="evidence-image"
              :src="imageUrl(fileId)"
              mode="aspectFill"
              @click="previewImages(check.evidenceFileIds || [], index)"
            />
            <view v-else class="image-error">照片加载失败</view>
          </view>
        </view>
        <text v-else class="empty-note">未添加照片</text>
      </view>

      <view class="section-heading">
        <text class="section-title">商品明细</text>
        <text class="section-hint">{{ check.items.length }} 种商品</text>
      </view>

      <view class="item-list">
        <view v-for="item in check.items" :key="item.productId" class="item-card">
          <view class="item-heading">
            <view class="item-copy">
              <text class="item-name">{{ item.name }}</text>
              <text class="item-unit">账面 {{ item.quantity }} {{ item.unit }}</text>
            </view>
            <text class="item-actual">
              实盘 {{ actualQuantityForItem(item.productId) }} {{ item.unit }}
            </text>
          </view>

          <view
            v-for="sku in item.skus"
            :key="`${item.productId}-${sku.skuId}`"
            class="sku-card"
          >
            <view class="sku-heading">
              <view class="sku-copy">
                <text class="sku-name">{{ sku.name || '默认规格' }}</text>
                <text class="sku-book">账面 {{ sku.quantity }} {{ item.unit }}</text>
              </view>
              <view class="sku-actual-wrap">
                <text class="sku-actual">
                  {{ countFor(item.productId, sku.skuId)?.actualQuantity ?? '未盘点' }}
                </text>
                <text v-if="countFor(item.productId, sku.skuId)" class="sku-unit">{{ item.unit }}</text>
              </view>
            </view>
            <view
              v-if="countFor(item.productId, sku.skuId)"
              class="difference-line"
              :class="differenceClass(countFor(item.productId, sku.skuId)!.actualQuantity - sku.quantity)"
            >
              {{ differenceLabel(countFor(item.productId, sku.skuId)!.actualQuantity - sku.quantity) }}
            </view>

            <view
              v-if="countFor(item.productId, sku.skuId)?.notes || countFor(item.productId, sku.skuId)?.evidenceFileIds?.length"
              class="item-evidence"
            >
              <text class="evidence-label">本项备注</text>
              <text v-if="countFor(item.productId, sku.skuId)?.notes" class="note-text">
                {{ countFor(item.productId, sku.skuId)?.notes }}
              </text>
              <text v-else class="empty-note">未填写备注</text>
              <view
                v-if="countFor(item.productId, sku.skuId)?.evidenceFileIds?.length"
                class="image-grid"
              >
                <view
                  v-for="(fileId, index) in countFor(item.productId, sku.skuId)?.evidenceFileIds"
                  :key="fileId"
                  class="image-wrap"
                >
                  <image
                    v-if="imageUrl(fileId)"
                    class="evidence-image"
                    :src="imageUrl(fileId)"
                    mode="aspectFill"
                    @click="previewImages(countFor(item.productId, sku.skuId)?.evidenceFileIds || [], index)"
                  />
                  <view v-else class="image-error">照片加载失败</view>
                </view>
              </view>
            </view>
            <text
              v-else-if="countFor(item.productId, sku.skuId)"
              class="empty-note item-empty-note"
            >
              本项没有备注或照片
            </text>
          </view>
        </view>
      </view>
    </template>
    <view v-if="check && !loading && !publicView" class="print-bar">
      <view class="print-button" :class="{ 'is-disabled': printing }" @click="printStockCheck">
        {{ printing ? '生成中...' : '打印 PDF' }}
      </view>
      <view class="settings-button" @click="openPrintSettings">打印设置</view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  getStockCheck,
  getStockDocumentMiniCode,
  getStockPrintSettings,
  getPublicStockDocument,
  type StockCheck,
  type StockCheckCount,
} from '@/services/stock'
import { cloudService } from '@/services/CloudService'
import {
  guideToStockPrintSettings,
  openStockDocumentPrint,
} from '@/utils/stock-document-print'

const authStore = useAuthStore()
const loading = ref(true)
const errorMessage = ref('')
const check = ref<StockCheck | null>(null)
const imageUrls = ref<Record<string, string>>({})
const printing = ref(false)
const publicView = ref(false)

const totalSkuCount = computed(() =>
  check.value?.items.reduce((total, item) => total + item.skus.length, 0) || 0,
)
const countedSkuCount = computed(() =>
  check.value?.counts?.length || 0,
)
const bookQuantity = computed(() =>
  check.value?.items.reduce(
    (total, item) => total + item.skus.reduce((skuTotal, sku) => skuTotal + sku.quantity, 0),
    0,
  ) || 0,
)
const actualQuantity = computed(() =>
  check.value?.counts?.reduce((total, count) => total + count.actualQuantity, 0) || 0,
)

onLoad((options) => {
  const scene = decodeMiniCodeScene(options?.scene)
  const checkId = typeof options?.checkId === 'string' ? options.checkId : ''
  publicView.value = false
  if (checkId) {
    void loadCheck(checkId)
  } else if (scene.startsWith('C')) {
    publicView.value = true
    void loadPublicCheck(scene)
  } else {
    void loadCheck('')
  }
})

function decodeMiniCodeScene(value: unknown) {
  if (typeof value !== 'string') return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

async function loadPublicCheck(code: string) {
  try {
    const target = await getPublicStockDocument(code)
    if (target.kind !== 'stock-check') throw new Error('二维码未关联到盘点单据')
    check.value = target.check
    await loadImageUrls(target.check)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载公开盘点单失败'
  } finally {
    loading.value = false
  }
}

async function loadCheck(checkId: string) {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !checkId) {
    errorMessage.value = '盘点记录信息无效'
    loading.value = false
    return
  }
  try {
    const result = await getStockCheck(tenantId, checkId)
    const target = result.check
    if (!target) {
      errorMessage.value = '未找到该盘点记录'
      return
    }
    check.value = target
    await loadImageUrls(target)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载盘点详情失败'
  } finally {
    loading.value = false
  }
}

async function printStockCheck() {
  const stockCheck = check.value
  const tenantId = authStore.currentTenant?.tenantId
  if (!stockCheck || printing.value) return
  if (!tenantId) {
    uni.showToast({ title: '请登录并选择工作空间后再打印', icon: 'none' })
    return
  }
  printing.value = true
  try {
    const printSettingsResult = await getStockPrintSettings(tenantId)
    if (!printSettingsResult.settings) {
      guideToStockPrintSettings()
      return
    }
    const printSettings = printSettingsResult.settings
    const paperFormat = printSettings.paperFormatByType.stockCheck
    let documentCode = stockCheck.documentCode || ''
    let fileId = ''
    if (paperFormat === 'form-241x140' || !documentCode) {
      const miniCode = await getStockDocumentMiniCode(
        tenantId,
        'stock-check',
        stockCheck.checkId,
      )
      documentCode = miniCode.documentCode
      fileId = miniCode.fileId
    }
    const rows = stockCheck.items.flatMap((item) =>
      item.skus.map((sku, index) => {
        const count = countFor(item.productId, sku.skuId)
        const difference = count ? count.actualQuantity - sku.quantity : undefined
        return [
          String(index + 1),
          item.name,
          sku.name || '默认规格',
          String(sku.quantity),
          count ? String(count.actualQuantity) : '未盘点',
          difference === undefined ? '-' : difference > 0 ? `+${difference}` : String(difference),
          item.unit || '',
        ]
      }),
    )
    openStockDocumentPrint(
      {
        title: '库存盘点单',
        documentCode,
        date: formatTimestamp(stockCheck.createdAt),
        paperFormat,
        metaRows: [
          { label: '单号', value: stockCheck.checkId },
          { label: '盘点日期', value: formatTimestamp(stockCheck.createdAt) },
          { label: '仓库', value: stockCheck.warehouse },
          { label: '盘点范围', value: stockCheck.mode === 'all' ? '全部商品' : '部分商品' },
          { label: '盘点人', value: stockCheck.createdByName || '未设置' },
          { label: '状态', value: statusLabel(stockCheck.status, stockCheck.approvalStatus) },
        ],
        columns: [
          { label: '序号', weight: 5 },
          { label: '商品名称', weight: 27 },
          { label: '规格', weight: 20 },
          { label: '账面', weight: 12 },
          { label: '实盘', weight: 12 },
          { label: '差异', weight: 12 },
          { label: '单位', weight: 12 },
        ],
        rows,
        notes: stockCheck.notes || '',
        signatures: ['盘点人', '复核人'],
      },
      fileId,
    )
  } catch (error) {
    console.error('生成盘点 PDF 失败', error)
    uni.showToast({ title: error instanceof Error ? error.message : '生成 PDF 失败', icon: 'none' })
  } finally {
    printing.value = false
  }
}

function openPrintSettings() {
  uni.navigateTo({ url: '/pages/stock/print-settings/index' })
}

async function loadImageUrls(stockCheck: StockCheck) {
  const fileIds = [
    ...(stockCheck.evidenceFileIds || []),
    ...(stockCheck.counts || []).flatMap((count) => count.evidenceFileIds || []),
  ]
  const uniqueFileIds = [...new Set(fileIds)]
  const results = await Promise.allSettled(
    uniqueFileIds.map((fileId) => cloudService.getTempFileURL(fileId)),
  )
  const urls: Record<string, string> = {}
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      urls[uniqueFileIds[index]] = result.value
    } else {
      console.error('加载盘点详情照片失败', result.reason)
    }
  })
  imageUrls.value = urls
  if (results.some((result) => result.status === 'rejected')) {
    uni.showToast({ title: '部分盘点照片加载失败', icon: 'none' })
  }
}

function countFor(productId: string, skuId: string): StockCheckCount | undefined {
  return check.value?.counts?.find(
    (count) => count.productId === productId && (count.skuId || '') === (skuId || ''),
  )
}

function actualQuantityForItem(productId: string) {
  const itemCounts = check.value?.counts?.filter((count) => count.productId === productId) || []
  return itemCounts.length
    ? itemCounts.reduce((total, count) => total + count.actualQuantity, 0)
    : '未盘点'
}

function imageUrl(fileId: string) {
  return imageUrls.value[fileId] || ''
}

function previewImages(fileIds: string[], index: number) {
  const urls = fileIds.map((fileId) => imageUrl(fileId)).filter(Boolean)
  const current = imageUrl(fileIds[index] || '')
  if (current) uni.previewImage({ urls, current })
}

function statusLabel(
  status: StockCheck['status'],
  approvalStatus?: StockCheck['approvalStatus'],
) {
  if (approvalStatus === 'pending') return '待审批'
  if (status === 'completed') return '已完成'
  if (status === 'cancelled') return '已取消'
  return '进行中'
}

function formatTimestamp(timestamp: number) {
  if (!timestamp) return '未记录'
  const date = new Date(timestamp)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hour = String(date.getHours()).padStart(2, '0')
  const minute = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day} ${hour}:${minute}`
}

function differenceClass(difference: number) {
  return difference > 0 ? 'is-gain' : difference < 0 ? 'is-loss' : 'is-same'
}

function differenceLabel(difference: number) {
  return difference > 0 ? `盘盈 +${difference}` : difference < 0 ? `盘亏 ${difference}` : '数量一致'
}
</script>

<style scoped>
.detail-page {
  min-height: 100vh;
  padding: 20rpx 28rpx calc(132rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.state-card,
.summary-card,
.info-card,
.item-card {
  border: 1rpx solid #ebedf0;
  border-radius: 16rpx;
  background: #ffffff;
}

.state-card {
  margin-top: 40rpx;
  padding: 48rpx 28rpx;
  color: #6b7280;
  text-align: center;
  line-height: 1.5;
}

.summary-card {
  padding: 22rpx;
}

.summary-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.status-tag {
  min-height: 38rpx;
  padding: 0 12rpx;
  border-radius: 8rpx;
  display: flex;
  align-items: center;
  font-size: 21rpx;
  font-weight: 600;
}

.status-completed {
  background: #e7f7f4;
  color: #0d9488;
}

.status-cancelled {
  background: #f3f4f6;
  color: #6b7280;
}

.status-active {
  background: #fff4e6;
  color: #e67e22;
}

.status-pending {
  background: #edf5ff;
  color: #2563eb;
}

.check-time {
  color: #8b929c;
  font-size: 21rpx;
}

.check-title {
  display: block;
  margin-top: 18rpx;
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.check-warehouse {
  display: block;
  margin-top: 6rpx;
  color: #6b7280;
  font-size: 23rpx;
}

.summary-stats {
  margin-top: 22rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid #f0f1f3;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8rpx;
}

.stat-cell {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.stat-label {
  color: #8b929c;
  font-size: 20rpx;
}

.stat-value {
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 700;
}

.section-title,
.section-heading {
  margin: 22rpx 8rpx 12rpx;
  color: #6e7781;
  font-size: 24rpx;
  font-weight: 600;
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.section-hint {
  color: #8c959f;
  font-size: 21rpx;
  font-weight: 400;
}

.info-card {
  padding: 20rpx;
}

.note-text {
  display: block;
  color: #374151;
  font-size: 23rpx;
  line-height: 1.6;
  white-space: pre-wrap;
}

.empty-note {
  display: block;
  color: #9ca3af;
  font-size: 21rpx;
}

.image-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 14rpx;
}

.image-wrap,
.evidence-image,
.image-error {
  width: 132rpx;
  height: 132rpx;
  border-radius: 10rpx;
}

.evidence-image {
  display: block;
}

.image-error {
  background: #f3f4f6;
  color: #9ca3af;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  font-size: 19rpx;
}

.item-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.item-card {
  overflow: hidden;
  padding: 0 20rpx;
}

.item-heading {
  min-height: 92rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.item-copy,
.sku-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 5rpx;
}

.item-name {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 700;
}

.item-unit,
.sku-book {
  color: #8b929c;
  font-size: 21rpx;
}

.item-actual {
  color: #374151;
  font-size: 22rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.sku-card {
  padding: 16rpx 0;
  border-top: 1rpx solid #f0f1f3;
}

.sku-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.sku-name {
  color: #374151;
  font-size: 23rpx;
  font-weight: 600;
}

.sku-actual-wrap {
  display: flex;
  align-items: baseline;
  gap: 4rpx;
  color: #1f2937;
  font-size: 23rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.sku-unit {
  color: #6b7280;
  font-size: 20rpx;
}

.difference-line {
  margin-top: 8rpx;
  text-align: right;
  font-size: 20rpx;
  font-weight: 600;
}

.print-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  display: flex;
  gap: 16rpx;
  padding: 16rpx 28rpx calc(16rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #e9eaec;
  background: #ffffff;
}

.print-button {
  flex: 1;
  height: 78rpx;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #1f2937;
  color: #ffffff;
  font-size: 26rpx;
  font-weight: 700;
}

.settings-button {
  display: flex;
  width: 180rpx;
  height: 78rpx;
  align-items: center;
  justify-content: center;
  border: 1rpx solid #dfe3e9;
  border-radius: 12rpx;
  color: #374151;
  font-size: 24rpx;
}

.print-button.is-disabled {
  opacity: 0.6;
}

.is-gain {
  color: #b45309;
}

.is-loss {
  color: #dc2626;
}

.is-same {
  color: #0d9488;
}

.item-evidence {
  margin-top: 12rpx;
  padding-top: 12rpx;
  border-top: 1rpx dashed #e5e7eb;
}

.evidence-label {
  display: block;
  margin-bottom: 8rpx;
  color: #6b7280;
  font-size: 20rpx;
  font-weight: 600;
}

.item-empty-note {
  margin-top: 10rpx;
}
</style>
