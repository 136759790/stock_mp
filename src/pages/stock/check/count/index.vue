<template>
  <view class="count-page">
    <view v-if="loading" class="state-card">正在加载实盘信息...</view>
    <view v-else-if="errorMessage" class="state-card">
      <text>{{ errorMessage }}</text>
      <view class="back-button" @click="goBack">返回盘点</view>
    </view>
    <template v-else-if="check && item && sku">
      <view class="product-card">
        <text class="warehouse-label">{{ check.warehouse }}</text>
        <text class="product-name">{{ item.name }}</text>
        <text class="sku-name">{{ sku.name || '默认规格' }}</text>

        <view class="total-panel">
          <view class="total-copy">
            <text class="field-label">实盘总数量</text>
            <text class="book-quantity">账面 {{ sku.quantity }} {{ item.unit }}</text>
          </view>
          <view class="total-input-wrap">
            <input
              class="total-input"
              type="number"
              :value="actualTotal"
              :selection-start="totalSelectionStart"
              :selection-end="totalSelectionEnd"
              placeholder="输入实盘总数"
              @focus="selectTotalInput"
              @input="handleTotalInput"
            />
            <text class="quantity-unit">{{ item.unit }}</text>
          </view>
        </view>
        <view v-if="totalDifference !== null" class="difference-line" :class="differenceClass(totalDifference)">
          {{ differenceLabel(totalDifference) }}
        </view>
      </view>

      <view class="evidence-card">
        <view class="section-header evidence-heading">
          <text class="section-title">本项备注与照片</text>
          <text class="section-hint">{{ evidenceUrls.length }}/9 张</text>
        </view>
        <textarea
          class="notes-input"
          :value="notes"
          maxlength="500"
          placeholder="填写本项盘点备注（选填）"
          @input="handleNotesInput"
        />
        <view class="image-grid">
          <view v-for="(url, index) in evidenceUrls" :key="`${index}-${url}`" class="evidence-item">
            <image
              v-if="url"
              class="evidence-image"
              :src="url"
              mode="aspectFill"
              @click="previewEvidence(index)"
            />
            <view class="evidence-remove" @click="removeEvidence(index)">×</view>
          </view>
          <view v-if="evidenceUrls.length < 9" class="evidence-add" @click="chooseEvidence">
            <text class="add-photo-plus">＋</text>
            <text class="add-photo-text">添加照片</text>
          </view>
        </view>
      </view>

      <view class="section-header">
        <text class="section-title">批次数量分配</text>
        <text class="section-hint">合计 {{ allocationTotal }} {{ item.unit }}</text>
      </view>
      <view class="batch-list">
        <view v-for="(batch, index) in batchRows" :key="batch.batchId || 'new-batch'" class="batch-row">
          <view class="batch-info">
            <text class="batch-name">{{ batch.batchNo || '新增盘点批次' }}</text>
            <text class="batch-book">
              账面 {{ batch.bookQuantity }} {{ item.unit }}
              <text v-if="batch.locationName"> · 库位 {{ batch.locationName }}</text>
              <text v-if="batch.expiryDate"> · 到期 {{ batch.expiryDate }}</text>
            </text>
          </view>
          <view class="batch-quantity">
            <input
              class="batch-input"
              type="number"
              :value="String(batch.actualQuantity)"
              @input="handleBatchInput($event, index)"
            />
            <text class="quantity-unit">{{ item.unit }}</text>
          </view>
          <text
            class="batch-difference"
            :class="differenceClass(batch.actualQuantity - batch.bookQuantity)"
          >
            {{ differenceLabel(batch.actualQuantity - batch.bookQuantity) }}
          </text>
        </view>

        <view v-if="batchRows.length === 1 && !batchRows[0].batchId" class="new-batch-fields">
          <view class="batch-field">
            <text class="field-label">盘点批次号（选填）</text>
            <input
              class="batch-text-input"
              :value="batchNo"
              placeholder="留空自动生成"
              @input="handleBatchNoInput"
            />
          </view>
          <view v-if="item.requiresExpiry && parsedActualTotal !== null && parsedActualTotal > 0" class="batch-field">
            <text class="field-label">到期日期</text>
            <picker mode="date" :value="expiryDate || today" @change="handleExpiryDateChange">
              <view class="date-picker">{{ expiryDate || '请选择到期日期' }} <text>›</text></view>
            </picker>
          </view>
        </view>
      </view>

      <view class="allocation-tip">
        输入总数量时，差额默认分配到最新批次；盘亏按最新批次顺序扣减。也可以直接修改下方各批次数量。
      </view>

      <view class="footer-bar">
        <view class="footer-button cancel-button" @click="goBack">取消</view>
        <view class="footer-button save-button" :class="{ 'is-disabled': saving }" @click="saveCount">
          {{ saving ? '保存中...' : '保存本项' }}
        </view>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import {
  getStockCheckStatus,
  saveStockCheckDraft,
  type StockCheck,
  type StockCheckBatchSnapshot,
  type StockCheckCount,
  type StockCheckItemSnapshot,
  type StockCheckSkuSnapshot,
} from '@/services/stock'
import { cloudService } from '@/services/CloudService'

interface BatchAllocation {
  batchId: string
  batchNo: string
  locationName?: string
  bookQuantity: number
  actualQuantity: number
  expiryDate?: string
}

const authStore = useAuthStore()
const loading = ref(true)
const saving = ref(false)
const errorMessage = ref('')
const check = ref<StockCheck | null>(null)
const item = ref<StockCheckItemSnapshot | null>(null)
const sku = ref<StockCheckSkuSnapshot | null>(null)
const batchRows = ref<BatchAllocation[]>([])
const actualTotal = ref('')
const totalSelectionStart = ref(-1)
const totalSelectionEnd = ref(-1)
const batchNo = ref('')
const expiryDate = ref('')
const notes = ref('')
const evidenceUrls = ref<string[]>([])
const evidenceFileIds = ref<string[]>([])
const today = formatToday()
const parsedActualTotal = computed(() => {
  if (!actualTotal.value.trim()) return null
  const quantity = Number(actualTotal.value)
  return Number.isSafeInteger(quantity) && quantity >= 0 ? quantity : null
})
const allocationTotal = computed(() =>
  batchRows.value.reduce((total, batch) => total + batch.actualQuantity, 0),
)
const totalDifference = computed(() =>
  parsedActualTotal.value === null || !sku.value
    ? null
    : parsedActualTotal.value - sku.value.quantity,
)

onLoad((options) => {
  void loadCountPage(options || {})
})

async function loadCountPage(options: Record<string, string>) {
  const tenantId = authStore.currentTenant?.tenantId
  const productId = options.productId || ''
  const skuId = options.skuId || ''
  if (!tenantId || !productId) {
    errorMessage.value = '盘点商品信息无效'
    loading.value = false
    return
  }
  try {
    const result = await getStockCheckStatus(tenantId, {
      ...(options.checkId ? { checkId: options.checkId } : {}),
    })
    if (!result.check) {
      errorMessage.value = '没有进行中的盘点，请返回后刷新'
      return
    }
    const targetItem = result.check.items.find((entry) => entry.productId === productId)
    const targetSku = targetItem?.skus.find((entry) => (entry.skuId || '') === skuId)
    if (!targetItem || !targetSku) {
      errorMessage.value = '盘点商品已不存在，请返回刷新'
      return
    }
    check.value = result.check
    item.value = targetItem
    sku.value = targetSku

    const batches = (targetItem.batches || []).filter(
      (batch) => (batch.skuId || '') === skuId,
    )
    const existing = (result.check.counts || []).find(
      (count) => count.productId === productId && (count.skuId || '') === skuId,
    )
    notes.value = existing?.notes || ''
    evidenceFileIds.value = [...(existing?.evidenceFileIds || [])]
    await loadEvidenceUrls(evidenceFileIds.value)
    actualTotal.value = String(existing?.actualQuantity ?? targetSku.quantity)
    batchNo.value = existing?.batchNo || ''
    expiryDate.value = existing?.expiryDate || ''
    batchRows.value = batches.length
      ? batches.map((batch) => ({
          batchId: batch.batchId,
          batchNo: batch.batchNo,
          locationName: batch.locationName,
          bookQuantity: batch.quantity,
          actualQuantity:
            existing?.batchQuantities?.find((entry) => entry.batchId === batch.batchId)?.actualQuantity ??
            batch.quantity,
          expiryDate: batch.expiryDate,
        }))
      : [{
          batchId: '',
          batchNo: batchNo.value,
          bookQuantity: 0,
          actualQuantity: existing?.actualQuantity ?? targetSku.quantity,
          expiryDate: expiryDate.value,
        }]

    if (existing && batches.length && !existing.batchQuantities?.length) {
      distributeQuantity(existing.actualQuantity, batches, existing.adjustBatchId)
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载实盘信息失败'
  } finally {
    loading.value = false
  }
}

function distributeQuantity(
  quantity: number,
  batches: StockCheckBatchSnapshot[],
  preferredBatchId = '',
) {
  if (batches.length === 0) {
    batchRows.value = [{
      batchId: '',
      batchNo: batchNo.value,
      bookQuantity: 0,
      actualQuantity: quantity,
      expiryDate: expiryDate.value,
    }]
    return
  }
  const ordered = [...batches]
  const preferredIndex = ordered.findIndex((batch) => batch.batchId === preferredBatchId)
  if (preferredIndex > 0) {
    ordered.unshift(...ordered.splice(preferredIndex, 1))
  }
  const allocations = new Map(ordered.map((batch) => [batch.batchId, batch.quantity]))
  const bookTotal = ordered.reduce((total, batch) => total + batch.quantity, 0)
  const difference = quantity - bookTotal
  if (difference > 0) {
    const first = ordered[0]
    allocations.set(first.batchId, (allocations.get(first.batchId) || 0) + difference)
  } else if (difference < 0) {
    let remaining = -difference
    for (const batch of ordered) {
      const current = allocations.get(batch.batchId) || 0
      const reduction = Math.min(current, remaining)
      allocations.set(batch.batchId, current - reduction)
      remaining -= reduction
      if (remaining === 0) break
    }
  }
  const batchById = new Map(batches.map((batch) => [batch.batchId, batch]))
  batchRows.value = batches.map((batch) => ({
    batchId: batch.batchId,
    batchNo: batch.batchNo,
    bookQuantity: batch.quantity,
    actualQuantity: allocations.get(batch.batchId) || 0,
    expiryDate: batchById.get(batch.batchId)?.expiryDate,
  }))
}

function handleTotalInput(event: Event & { detail?: { value?: string } }) {
  const value = event.detail?.value ?? (event.target as HTMLInputElement | null)?.value ?? ''
  actualTotal.value = value
  totalSelectionStart.value = -1
  totalSelectionEnd.value = -1
  const quantity = Number(value)
  if (value !== '' && Number.isSafeInteger(quantity) && quantity >= 0 && item.value && sku.value) {
    distributeQuantity(quantity, batchesForCurrentSku())
  }
}

function selectTotalInput() {
  totalSelectionStart.value = 0
  totalSelectionEnd.value = actualTotal.value.length
}

function handleBatchInput(event: Event & { detail?: { value?: string } }, index: number) {
  const value = event.detail?.value ?? (event.target as HTMLInputElement | null)?.value ?? ''
  const quantity = value === '' ? 0 : Number(value)
  if (!Number.isSafeInteger(quantity) || quantity < 0) return
  const row = batchRows.value[index]
  if (!row) return
  row.actualQuantity = quantity
  actualTotal.value = String(allocationTotal.value)
}

function handleBatchNoInput(event: Event & { detail?: { value?: string } }) {
  batchNo.value = event.detail?.value ?? (event.target as HTMLInputElement | null)?.value ?? ''
  const row = batchRows.value[0]
  if (row && !row.batchId) row.batchNo = batchNo.value
}

function handleExpiryDateChange(event: { detail?: { value?: string } }) {
  expiryDate.value = event.detail?.value || ''
  const row = batchRows.value[0]
  if (row && !row.batchId) row.expiryDate = expiryDate.value
}

function batchesForCurrentSku() {
  if (!item.value || !sku.value) return []
  return (item.value.batches || []).filter(
    (batch) => (batch.skuId || '') === (sku.value?.skuId || ''),
  )
}

function differenceClass(difference: number) {
  return difference > 0 ? 'is-gain' : difference < 0 ? 'is-loss' : 'is-same'
}

function differenceLabel(difference: number) {
  return difference > 0 ? `盘盈 +${difference}` : difference < 0 ? `盘亏 ${difference}` : '无变化'
}

function handleNotesInput(event: Event & { detail?: { value?: string } }) {
  notes.value = event.detail?.value ?? (event.target as HTMLTextAreaElement | null)?.value ?? ''
}

function chooseEvidence() {
  uni.chooseImage({
    count: 9 - evidenceUrls.value.length,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: (result) => {
      const filePaths = Array.isArray(result.tempFilePaths)
        ? result.tempFilePaths
        : [result.tempFilePaths]
      evidenceUrls.value.push(...filePaths)
      evidenceFileIds.value.push(...filePaths.map(() => ''))
    },
    fail: (error) => {
      if (!error.errMsg?.toLowerCase().includes('cancel')) {
        uni.showToast({ title: '选择照片失败，请重试', icon: 'none' })
      }
    },
  })
}

function previewEvidence(index: number) {
  const urls = evidenceUrls.value.filter(Boolean)
  const current = evidenceUrls.value[index]
  if (current) uni.previewImage({ urls, current })
}

function removeEvidence(index: number) {
  evidenceUrls.value.splice(index, 1)
  evidenceFileIds.value.splice(index, 1)
}

async function loadEvidenceUrls(fileIds: string[]) {
  const results = await Promise.allSettled(
    fileIds.map((fileId) => cloudService.getTempFileURL(fileId)),
  )
  evidenceUrls.value = results.map((result) =>
    result.status === 'fulfilled' ? result.value : '',
  )
  const failures = results.filter((result) => result.status === 'rejected')
  failures.forEach((result) => {
    if (result.status === 'rejected') console.error('加载盘点照片失败', result.reason)
  })
  if (failures.length) {
    uni.showToast({ title: '部分盘点照片加载失败', icon: 'none' })
  }
}

async function uploadEvidence(tenantId: string, checkId: string) {
  const fileIds: string[] = []
  for (let index = 0; index < evidenceUrls.value.length; index += 1) {
    const existingFileId = evidenceFileIds.value[index]
    const fileUrl = evidenceUrls.value[index]
    if (existingFileId) {
      fileIds.push(existingFileId)
    } else if (fileUrl.startsWith('cloud://')) {
      fileIds.push(fileUrl)
    } else {
      fileIds.push(await cloudService.uploadFile(
        `st/stock-check/${tenantId}/${checkId}/item_${Date.now()}_${index}.png`,
        fileUrl,
      ))
    }
  }
  evidenceFileIds.value = fileIds
  return fileIds
}

async function saveCount() {
  const tenantId = authStore.currentTenant?.tenantId
  const activeCheck = check.value
  const targetItem = item.value
  const targetSku = sku.value
  const quantity = parsedActualTotal.value
  if (!tenantId || !activeCheck || !targetItem || !targetSku || saving.value) return
  if (quantity === null) {
    uni.showToast({ title: '请输入有效的实盘总数量', icon: 'none' })
    return
  }
  if (allocationTotal.value !== quantity) {
    uni.showToast({ title: '批次数量合计与实盘总数不一致', icon: 'none' })
    return
  }
  if (targetItem.requiresExpiry && !batchesForCurrentSku().length && quantity > 0 && !expiryDate.value) {
    uni.showToast({ title: '请填写新增盘点批次的到期日期', icon: 'none' })
    return
  }

  saving.value = true
  try {
    const photoFileIds = await uploadEvidence(tenantId, activeCheck.checkId)
    const count: StockCheckCount = {
    productId: targetItem.productId,
    skuId: targetSku.skuId,
    actualQuantity: quantity,
    notes: notes.value,
    evidenceFileIds: photoFileIds,
    batchQuantities: batchesForCurrentSku().map((batch) => ({
      batchId: batch.batchId,
      actualQuantity:
        batchRows.value.find((row) => row.batchId === batch.batchId)?.actualQuantity ??
        batch.quantity,
    })),
    ...(!batchesForCurrentSku().length && quantity > 0
      ? { newBatch: true, batchNo: batchNo.value, expiryDate: expiryDate.value }
      : {}),
    }
    const counts = (activeCheck.counts || []).filter(
      (entry) =>
        entry.productId !== targetItem.productId ||
        (entry.skuId || '') !== (targetSku.skuId || ''),
    )
    const result = await saveStockCheckDraft(tenantId, activeCheck.checkId, [...counts, count])
    uni.$emit('stock:check-count-saved', {
      checkId: activeCheck.checkId,
      counts: result.counts,
    })
    uni.showToast({ title: '本项盘点已保存', icon: 'success' })
    uni.navigateBack()
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '保存实盘数量失败',
      icon: 'none',
    })
  } finally {
    saving.value = false
  }
}

function formatToday() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function goBack() {
  uni.navigateBack()
}
</script>

<style scoped>
.count-page {
  min-height: 100vh;
  padding: 24rpx 28rpx calc(160rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.state-card,
.product-card,
.batch-list {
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

.back-button {
  width: 220rpx;
  height: 76rpx;
  margin: 28rpx auto 0;
  border-radius: 12rpx;
  background: #18181b;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
}

.product-card {
  padding: 24rpx;
}

.evidence-card {
  margin-top: 20rpx;
  padding: 18rpx 22rpx 22rpx;
  border: 1rpx solid #ebedf0;
  border-radius: 16rpx;
  background: #ffffff;
}

.evidence-heading {
  margin: 0 0 12rpx;
}

.notes-input {
  width: 100%;
  min-height: 120rpx;
  padding: 16rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 10rpx;
  box-sizing: border-box;
  color: #374151;
  background: #ffffff;
  font-size: 23rpx;
}

.image-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 14rpx;
}

.evidence-item,
.evidence-image,
.evidence-add {
  width: 132rpx;
  height: 132rpx;
  border-radius: 10rpx;
}

.evidence-item {
  position: relative;
}

.evidence-image {
  display: block;
}

.evidence-remove {
  position: absolute;
  top: -8rpx;
  right: -8rpx;
  width: 38rpx;
  height: 38rpx;
  border-radius: 12rpx;
  background: rgba(31, 41, 55, 0.78);
  color: #ffffff;
  text-align: center;
  line-height: 38rpx;
  font-size: 28rpx;
}

.evidence-add {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 1rpx dashed #d1d5db;
  box-sizing: border-box;
  color: #6b7280;
  background: #fafafa;
}

.add-photo-plus {
  font-size: 38rpx;
  line-height: 1;
}

.add-photo-text {
  margin-top: 8rpx;
  font-size: 20rpx;
}

.warehouse-label,
.product-name,
.sku-name {
  display: block;
}

.warehouse-label {
  color: #0f766e;
  font-size: 22rpx;
  font-weight: 600;
}

.product-name {
  margin-top: 10rpx;
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.sku-name {
  margin-top: 6rpx;
  color: #6b7280;
  font-size: 23rpx;
}

.total-panel {
  margin-top: 24rpx;
  padding-top: 20rpx;
  border-top: 1rpx solid #f0f1f3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.total-copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.field-label {
  color: #374151;
  font-size: 24rpx;
  font-weight: 600;
}

.book-quantity {
  color: #9ca3af;
  font-size: 21rpx;
}

.total-input-wrap,
.batch-quantity {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.total-input {
  width: 220rpx;
  height: 78rpx;
  padding: 0 16rpx;
  border: 1rpx solid #d1d5db;
  border-radius: 12rpx;
  background: #ffffff;
  color: #1f2937;
  box-sizing: border-box;
  text-align: right;
  font-size: 30rpx;
  font-weight: 700;
}

.quantity-unit {
  color: #6b7280;
  font-size: 22rpx;
  flex-shrink: 0;
}

.difference-line {
  margin-top: 16rpx;
  text-align: right;
  font-size: 22rpx;
  font-weight: 600;
}

.is-gain {
  color: #b45309;
}

.is-loss {
  color: #dc2626;
}

.is-same {
  color: #9ca3af;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 24rpx 8rpx 12rpx;
}

.section-title {
  color: #6e7781;
  font-size: 24rpx;
  font-weight: 600;
}

.section-hint {
  color: #8c959f;
  font-size: 22rpx;
}

.batch-list {
  overflow: hidden;
  padding: 0 22rpx;
}

.batch-row {
  min-height: 108rpx;
  padding: 16rpx 0;
  border-bottom: 1rpx solid #f0f1f3;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 16rpx;
}

.batch-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.batch-name {
  overflow: hidden;
  color: #374151;
  font-size: 24rpx;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.batch-book {
  color: #9ca3af;
  font-size: 20rpx;
}

.batch-input {
  width: 160rpx;
  height: 64rpx;
  padding: 0 12rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 10rpx;
  background: #ffffff;
  color: #1f2937;
  box-sizing: border-box;
  text-align: right;
  font-size: 25rpx;
  font-weight: 600;
}

.batch-difference {
  grid-column: 1 / -1;
  margin-top: 6rpx;
  text-align: right;
  font-size: 20rpx;
}

.new-batch-fields {
  padding: 14rpx 0;
}

.batch-field {
  min-height: 72rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.batch-text-input,
.date-picker {
  min-width: 220rpx;
  color: #374151;
  text-align: right;
  font-size: 23rpx;
}

.date-picker text {
  margin-left: 8rpx;
  color: #9ca3af;
  font-size: 30rpx;
}

.allocation-tip {
  margin: 16rpx 4rpx;
  color: #8b929c;
  font-size: 21rpx;
  line-height: 1.5;
}

.footer-bar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  gap: 14rpx;
  padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #ffffff;
}

.footer-button {
  height: 82rpx;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 26rpx;
  font-weight: 600;
}

.cancel-button {
  flex: 1;
  border: 1rpx solid #d1d5db;
  color: #374151;
}

.save-button {
  flex: 2;
  background: #18181b;
  color: #ffffff;
}

.is-disabled {
  opacity: 0.55;
}
</style>
