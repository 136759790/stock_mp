<template>
  <view class="correction-page">
    <view v-if="loading" class="state-card">正在准备库存校正...</view>
    <view v-else-if="errorMessage" class="state-card">
      <text>{{ errorMessage }}</text>
      <view class="state-button" @click="goBack">返回商品详情</view>
    </view>
    <template v-else-if="product">
      <view class="product-card">
        <text class="product-name">{{ product.name }}</text>
        <text class="product-code">{{ product.code ? `编号：${product.code}` : '库存校正将覆盖该商品的全部 SKU' }}</text>
        <view v-if="!check" class="warehouse-field">
          <text class="field-label">盘点仓库</text>
          <picker
            mode="selector"
            :range="warehouseNames"
            :value="warehouseIndex"
            @change="handleWarehouseChange"
          >
            <view class="warehouse-picker">
              {{ selectedWarehouse || '请选择仓库' }}
              <text>›</text>
            </view>
          </picker>
        </view>
        <view v-else-if="check" class="warehouse-caption">
          {{ check.warehouse }} · {{ check.items.length ? check.items[0].skus.length : 0 }} 个规格
        </view>
      </view>

      <template v-if="!check">
        <view class="hint-card">
          将对所选仓库中该商品的所有 SKU 和批次进行盘点。盘点期间仅锁定该仓库中该商品的库存操作。
        </view>
        <view class="start-button" :class="{ 'is-disabled': starting || !selectedWarehouse }" @click="startCorrection">
          {{ starting ? '正在开始...' : '开始快速盘点' }}
        </view>
      </template>

      <template v-else-if="snapshot">
        <view class="progress-card">
          <view class="progress-copy">
            <text class="progress-title">已盘 {{ countedCount }} / {{ skuDrafts.length }} 个规格</text>
            <text class="progress-hint">逐个核对实盘数量，可展开批次分别录入</text>
          </view>
          <text class="progress-quantity">账面 {{ snapshot.quantity }} {{ snapshot.unit }}</text>
        </view>

        <view class="evidence-card">
          <view
            class="card-heading collapsible-heading"
            :class="{ 'is-expanded': summaryEvidenceExpanded }"
            @click="toggleSummaryEvidence"
          >
            <text class="card-title">本次备注与照片</text>
            <view class="evidence-heading-action">
              <text class="photo-count">{{ summaryPhotoUrls.length }}/9</text>
              <text class="collapse-label">{{ summaryEvidenceExpanded ? '收起 −' : '展开 +' }}</text>
            </view>
          </view>
          <view v-if="summaryEvidenceExpanded">
            <textarea
              class="notes-input"
              :value="summaryNotes"
              maxlength="500"
              placeholder="填写本次库存校正说明（选填）"
              @input="handleSummaryNotesInput"
            />
            <view class="photo-grid">
              <view
                v-for="(url, index) in summaryPhotoUrls"
                :key="`${index}-${url}`"
                class="photo-wrap"
              >
                <image
                  v-if="url"
                  class="photo-image"
                  :src="url"
                  mode="aspectFill"
                  @click="previewPhotos(summaryPhotoUrls, index)"
                />
                <view class="photo-remove" @click="removeSummaryPhoto(index)">×</view>
              </view>
              <view v-if="summaryPhotoUrls.length < 9" class="photo-add" @click="chooseSummaryPhotos">
                <text class="photo-add-mark">＋</text>
                <text>添加照片</text>
              </view>
            </view>
          </view>
        </view>

        <view class="sku-list">
          <view
            v-for="(sku, index) in snapshot.skus"
            :key="`${snapshot.productId}-${sku.skuId}`"
            class="sku-card"
          >
            <view class="sku-header">
              <view class="sku-copy">
                <text class="sku-name">{{ sku.name || '默认规格' }}</text>
                <text class="sku-book">账面 {{ sku.quantity }} {{ snapshot.unit }}</text>
              </view>
              <view
                class="confirm-toggle"
                :class="{ 'is-confirmed': skuDrafts[index]?.confirmed }"
                @click="toggleConfirmed(index)"
              >
                {{ skuDrafts[index]?.confirmed ? '✓ 已核对' : '标记已核对' }}
              </view>
            </view>

            <view class="quantity-row">
              <text class="field-label">实盘数量</text>
              <input
                class="quantity-input"
                type="number"
                :value="skuDrafts[index]?.actualTotal"
                placeholder="输入数量"
                @input="handleTotalInput($event, index)"
              />
              <text class="quantity-unit">{{ snapshot.unit }}</text>
              <view class="book-button" @click="useBookQuantity(index)">按账面</view>
            </view>

            <view v-if="skuDrafts[index]?.batchRows.length" class="batch-section">
              <view class="batch-heading">
                <text class="field-label">批次实盘</text>
                <text class="batch-total">
                  合计 {{ batchTotal(skuDrafts[index].batchRows) }} {{ snapshot.unit }}
                </text>
              </view>
              <view
                v-for="(batch, batchIndex) in skuDrafts[index].batchRows"
                :key="batch.batchId"
                class="batch-row"
              >
                <view class="batch-copy">
                  <text class="batch-name">{{ batch.batchNo || '未命名批次' }}</text>
                  <text class="batch-book">
                    账面 {{ batch.bookQuantity }}{{ snapshot.unit }}
                    <text v-if="batch.expiryDate"> · 到期 {{ batch.expiryDate }}</text>
                  </text>
                </view>
                <input
                  class="batch-input"
                  type="number"
                  :value="batch.actualQuantity"
                  placeholder="实盘"
                  @input="handleBatchInput($event, index, batchIndex)"
                />
              </view>
            </view>

            <view
              v-else-if="skuDrafts[index]?.confirmed && Number(skuDrafts[index]?.actualTotal) > 0"
              class="new-batch-fields"
            >
              <view class="field-row">
                <text class="field-label">新增批次号（选填）</text>
                <input
                  class="text-input"
                  :value="skuDrafts[index]?.batchNo"
                  placeholder="留空自动生成"
                  @input="handleBatchNoInput($event, index)"
                />
              </view>
              <view v-if="snapshot.requiresExpiry" class="field-row">
                <text class="field-label">到期日期</text>
                <picker
                  mode="date"
                  :value="skuDrafts[index]?.expiryDate || today"
                  @change="handleExpiryDateChange($event, index)"
                >
                  <view class="date-picker">
                    {{ skuDrafts[index]?.expiryDate || '请选择到期日期' }} <text>›</text>
                  </view>
                </picker>
              </view>
            </view>

            <view v-if="skuDrafts[index]?.confirmed" class="item-evidence">
              <view
                class="item-evidence-heading"
                @click="toggleSkuEvidence(index)"
              >
                <text class="field-label">本项备注与照片</text>
                <view class="evidence-heading-action">
                  <text class="photo-count">{{ skuDrafts[index]?.photoUrls.length || 0 }}/9</text>
                  <text class="collapse-label">
                    {{ skuDrafts[index]?.evidenceExpanded ? '收起 −' : '展开 +' }}
                  </text>
                </view>
              </view>
              <view v-if="skuDrafts[index]?.evidenceExpanded">
                <textarea
                  class="notes-input item-notes"
                  :value="skuDrafts[index]?.notes"
                  maxlength="500"
                  placeholder="填写本 SKU 备注（选填）"
                  @input="handleSkuNotesInput($event, index)"
                />
                <view class="photo-grid">
                  <view
                    v-for="(url, photoIndex) in skuDrafts[index]?.photoUrls"
                    :key="`${photoIndex}-${url}`"
                    class="photo-wrap"
                  >
                    <image
                      v-if="url"
                      class="photo-image"
                      :src="url"
                      mode="aspectFill"
                      @click="previewPhotos(skuDrafts[index].photoUrls, photoIndex)"
                    />
                    <view class="photo-remove" @click="removeSkuPhoto(index, photoIndex)">×</view>
                  </view>
                  <view
                    v-if="(skuDrafts[index]?.photoUrls.length || 0) < 9"
                    class="photo-add"
                    @click="chooseSkuPhotos(index)"
                  >
                    <text class="photo-add-mark">＋</text>
                    <text>添加照片</text>
                  </view>
                </view>
              </view>
            </view>
            <text v-else class="evidence-tip">录入或确认实盘数量后，可添加本项备注和照片</text>
          </view>
        </view>

        <view class="footer-spacer" />
        <view class="footer-bar">
          <view class="footer-button cancel-button" :class="{ 'is-disabled': saving || completing }" @click="confirmCancel">
            取消校正
          </view>
          <view class="footer-button save-button" :class="{ 'is-disabled': saving || completing }" @click="saveDraft">
            {{ saving ? '暂存中...' : '暂存' }}
          </view>
          <view class="footer-button complete-button" :class="{ 'is-disabled': saving || completing }" @click="completeCorrection">
            {{ completing ? '完成中...' : '完成校正' }}
          </view>
        </view>
      </template>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { listInventory } from '@/services/inventory'
import {
  cancelStockCheck,
  completeStockCheck,
  getStockCheckStatus,
  listStockOptions,
  saveStockCheckDraft,
  startStockCheck,
  type StockCheck,
  type StockCheckBatchSnapshot,
  type StockCheckCount,
  type StockCheckItemSnapshot,
  type StockCheckSkuSnapshot,
  type StockOption,
} from '@/services/stock'
import { cloudService } from '@/services/CloudService'
import type { InventoryItem } from '@/types/inventory'

interface BatchDraft {
  batchId: string
  batchNo: string
  bookQuantity: number
  actualQuantity: string
  expiryDate: string
}

interface SkuDraft {
  skuId: string
  actualTotal: string
  confirmed: boolean
  batchRows: BatchDraft[]
  batchNo: string
  expiryDate: string
  notes: string
  photoUrls: string[]
  evidenceFileIds: string[]
  evidenceExpanded: boolean
}

const authStore = useAuthStore()
const loading = ref(true)
const starting = ref(false)
const saving = ref(false)
const completing = ref(false)
const cancelling = ref(false)
const errorMessage = ref('')
const productId = ref('')
const product = ref<InventoryItem | null>(null)
const warehouses = ref<StockOption[]>([])
const selectedWarehouse = ref('')
const check = ref<StockCheck | null>(null)
const skuDrafts = ref<SkuDraft[]>([])
const summaryNotes = ref('')
const summaryPhotoUrls = ref<string[]>([])
const summaryEvidenceFileIds = ref<string[]>([])
const summaryEvidenceExpanded = ref(false)
const today = formatToday()

const warehouseNames = computed(() => warehouses.value.map((warehouse) => warehouse.name))
const warehouseIndex = computed(() => {
  const index = warehouseNames.value.indexOf(selectedWarehouse.value)
  return index < 0 ? 0 : index
})
const snapshot = computed<StockCheckItemSnapshot | null>(() =>
  check.value?.items.find((entry) => entry.productId === productId.value) || null,
)
const countedCount = computed(() => skuDrafts.value.filter((draft) => draft.confirmed).length)

onLoad((options) => {
  productId.value = typeof options?.id === 'string' ? decodeURIComponent(options.id) : ''
  void loadPage()
})

async function loadPage() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !productId.value) {
    errorMessage.value = '商品信息无效'
    loading.value = false
    return
  }
  try {
    const [statusResult, warehouseResult, items] = await Promise.all([
      getStockCheckStatus(tenantId),
      listStockOptions(tenantId, 'warehouse'),
      listInventory(tenantId),
    ])
    product.value = items.find((entry) => entry._id === productId.value) || null
    if (!product.value) {
      errorMessage.value = '未找到该商品'
      return
    }
    warehouses.value = warehouseResult.options
    const activeChecks = statusResult.checks || (statusResult.check ? [statusResult.check] : [])
    const activeCheck = activeChecks.find(
      (entry) =>
        entry.source === 'product-correction' &&
        entry.selectedProductIds.includes(productId.value),
    )
    if (activeCheck) {
      check.value = activeCheck
      selectedWarehouse.value = activeCheck.warehouse
      await initializeDrafts(activeCheck)
    } else {
      selectedWarehouse.value = warehouseNames.value[0] || ''
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载库存校正信息失败'
  } finally {
    loading.value = false
  }
}

async function initializeDrafts(activeCheck: StockCheck) {
  const itemSnapshot = activeCheck.items.find((entry) => entry.productId === productId.value)
  if (!itemSnapshot) {
    errorMessage.value = '盘点商品快照不存在'
    check.value = null
    return
  }
  const counts = activeCheck.counts || []
  skuDrafts.value = itemSnapshot.skus.map((sku) => {
    const existing = counts.find(
      (count) =>
        count.productId === productId.value &&
        (count.skuId || '') === (sku.skuId || ''),
    )
    const batches = (itemSnapshot.batches || []).filter(
      (batch) => (batch.skuId || '') === (sku.skuId || ''),
    )
    const allocations = new Map(
      (existing?.batchQuantities || []).map((entry) => [entry.batchId, entry.actualQuantity]),
    )
    if (existing && batches.length && !existing.batchQuantities?.length) {
      distributeQuantity(existing.actualQuantity, batches).forEach((entry) => {
        allocations.set(entry.batchId, entry.actualQuantity)
      })
    }
    return {
      skuId: sku.skuId,
      actualTotal: existing ? String(existing.actualQuantity) : String(sku.quantity),
      confirmed: Boolean(existing),
      batchRows: batches.map((batch) => ({
        batchId: batch.batchId,
        batchNo: batch.batchNo,
        bookQuantity: batch.quantity,
        actualQuantity: existing
          ? String(allocations.get(batch.batchId) ?? batch.quantity)
          : String(batch.quantity),
        expiryDate: batch.expiryDate,
      })),
      batchNo: existing?.batchNo || '',
      expiryDate: existing?.expiryDate || '',
      notes: existing?.notes || '',
      photoUrls: [],
      evidenceFileIds: [...(existing?.evidenceFileIds || [])],
      evidenceExpanded: false,
    }
  })
  summaryNotes.value = activeCheck.notes || ''
  summaryEvidenceFileIds.value = [...(activeCheck.evidenceFileIds || [])]
  summaryEvidenceExpanded.value = false
  await loadEvidenceUrls()
}

async function loadEvidenceUrls() {
  const fileIds = [
    ...summaryEvidenceFileIds.value,
    ...skuDrafts.value.flatMap((draft) => draft.evidenceFileIds),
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
      console.error('加载库存校正照片失败', result.reason)
    }
  })
  summaryPhotoUrls.value = summaryEvidenceFileIds.value.map((fileId) => urls[fileId] || '')
  skuDrafts.value.forEach((draft) => {
    draft.photoUrls = draft.evidenceFileIds.map((fileId) => urls[fileId] || '')
  })
  if (results.some((result) => result.status === 'rejected')) {
    uni.showToast({ title: '部分库存校正照片加载失败', icon: 'none' })
  }
}

function handleWarehouseChange(event: { detail?: { value?: number | string } }) {
  const warehouse = warehouseNames.value[Number(event.detail?.value)]
  if (warehouse) selectedWarehouse.value = warehouse
}

async function startCorrection() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !product.value || !selectedWarehouse.value || starting.value) return
  starting.value = true
  try {
    const result = await startStockCheck(
      tenantId,
      selectedWarehouse.value,
      'partial',
      [productId.value],
      'product-correction',
    )
    check.value = result.check
    await initializeDrafts(result.check)
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '开始库存校正失败',
      icon: 'none',
    })
  } finally {
    starting.value = false
  }
}

function toggleConfirmed(index: number) {
  const draft = skuDrafts.value[index]
  const sku = snapshot.value?.skus[index]
  if (!draft || !sku) return
  if (draft.confirmed) {
    draft.confirmed = false
    return
  }
  useBookQuantity(index)
}

function useBookQuantity(index: number) {
  const draft = skuDrafts.value[index]
  const sku = snapshot.value?.skus[index]
  if (!draft || !sku) return
  draft.actualTotal = String(sku.quantity)
  draft.batchRows.forEach((batch) => {
    batch.actualQuantity = String(batch.bookQuantity)
  })
  draft.confirmed = true
}

function handleTotalInput(event: Event & { detail?: { value?: string } }, index: number) {
  const draft = skuDrafts.value[index]
  if (!draft) return
  const value = event.detail?.value ?? (event.target as HTMLInputElement | null)?.value ?? ''
  draft.actualTotal = value
  const quantity = parseQuantity(value)
  if (quantity === null) {
    draft.confirmed = false
    return
  }
  if (draft.batchRows.length) {
    const batches = draft.batchRows.map((batch) => ({
      batchId: batch.batchId,
      quantity: batch.bookQuantity,
    }))
    const allocation = distributeQuantity(quantity, batches)
    draft.batchRows.forEach((batch) => {
      batch.actualQuantity = String(
        allocation.find((entry) => entry.batchId === batch.batchId)?.actualQuantity ?? 0,
      )
    })
  }
  draft.confirmed = true
}

function handleBatchInput(
  event: Event & { detail?: { value?: string } },
  skuIndex: number,
  batchIndex: number,
) {
  const draft = skuDrafts.value[skuIndex]
  const batch = draft?.batchRows[batchIndex]
  if (!draft || !batch) return
  const value = event.detail?.value ?? (event.target as HTMLInputElement | null)?.value ?? ''
  batch.actualQuantity = value
  const quantities = draft.batchRows.map((row) => parseQuantity(row.actualQuantity))
  if (quantities.some((quantity) => quantity === null)) {
    draft.actualTotal = ''
    draft.confirmed = false
    return
  }
  draft.actualTotal = String(
    quantities.reduce<number>((total, quantity) => total + (quantity ?? 0), 0),
  )
  draft.confirmed = true
}

function handleBatchNoInput(event: Event & { detail?: { value?: string } }, index: number) {
  const draft = skuDrafts.value[index]
  if (draft) draft.batchNo = event.detail?.value ?? (event.target as HTMLInputElement | null)?.value ?? ''
}

function handleExpiryDateChange(event: { detail?: { value?: string } }, index: number) {
  const draft = skuDrafts.value[index]
  if (draft) draft.expiryDate = event.detail?.value || ''
}

function handleSummaryNotesInput(event: Event & { detail?: { value?: string } }) {
  summaryNotes.value = event.detail?.value ?? (event.target as HTMLTextAreaElement | null)?.value ?? ''
}

function toggleSummaryEvidence() {
  summaryEvidenceExpanded.value = !summaryEvidenceExpanded.value
}

function toggleSkuEvidence(index: number) {
  const draft = skuDrafts.value[index]
  if (draft) draft.evidenceExpanded = !draft.evidenceExpanded
}

function handleSkuNotesInput(event: Event & { detail?: { value?: string } }, index: number) {
  const draft = skuDrafts.value[index]
  if (draft) draft.notes = event.detail?.value ?? (event.target as HTMLTextAreaElement | null)?.value ?? ''
}

function chooseSummaryPhotos() {
  choosePhotos(summaryPhotoUrls.value, summaryEvidenceFileIds.value)
}

function chooseSkuPhotos(index: number) {
  const draft = skuDrafts.value[index]
  if (draft) choosePhotos(draft.photoUrls, draft.evidenceFileIds)
}

function choosePhotos(photoUrls: string[], fileIds: string[]) {
  uni.chooseImage({
    count: 9 - photoUrls.length,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success: (result) => {
      const filePaths = Array.isArray(result.tempFilePaths)
        ? result.tempFilePaths
        : [result.tempFilePaths]
      photoUrls.push(...filePaths)
      fileIds.push(...filePaths.map(() => ''))
    },
    fail: (error) => {
      if (!error.errMsg?.toLowerCase().includes('cancel')) {
        uni.showToast({ title: '选择照片失败，请重试', icon: 'none' })
      }
    },
  })
}

function previewPhotos(photoUrls: string[], index: number) {
  const urls = photoUrls.filter(Boolean)
  const current = photoUrls[index]
  if (current) uni.previewImage({ urls, current })
}

function removeSummaryPhoto(index: number) {
  summaryPhotoUrls.value.splice(index, 1)
  summaryEvidenceFileIds.value.splice(index, 1)
}

function removeSkuPhoto(skuIndex: number, photoIndex: number) {
  const draft = skuDrafts.value[skuIndex]
  if (!draft) return
  draft.photoUrls.splice(photoIndex, 1)
  draft.evidenceFileIds.splice(photoIndex, 1)
}

async function uploadPhotos(
  tenantId: string,
  checkId: string,
  photoUrls: string[],
  fileIds: string[],
  prefix: string,
) {
  const uploadedFileIds: string[] = []
  for (let index = 0; index < photoUrls.length; index += 1) {
    const existingFileId = fileIds[index]
    const fileUrl = photoUrls[index]
    if (existingFileId) {
      uploadedFileIds.push(existingFileId)
    } else if (fileUrl.startsWith('cloud://')) {
      uploadedFileIds.push(fileUrl)
    } else {
      uploadedFileIds.push(await cloudService.uploadFile(
        `st/stock-check/${tenantId}/${checkId}/${prefix}_${Date.now()}_${index}.jpg`,
        fileUrl,
      ))
    }
  }
  return uploadedFileIds
}

function buildCounts(): StockCheckCount[] {
  const activeCheck = check.value
  if (!activeCheck) return []
  const draftsBySku = new Map(skuDrafts.value.map((draft) => [draft.skuId, draft]))
  const itemSnapshot = snapshot.value
  if (!itemSnapshot) return []
  return itemSnapshot.skus.flatMap((sku) => {
    const draft = draftsBySku.get(sku.skuId)
    if (!draft?.confirmed) return []
    const actualQuantity = parseQuantity(draft.actualTotal)
    if (actualQuantity === null) return []
    return [{
      productId: itemSnapshot.productId,
      skuId: sku.skuId,
      actualQuantity,
      batchQuantities: draft.batchRows.map((batch) => ({
        batchId: batch.batchId,
        actualQuantity: parseQuantity(batch.actualQuantity) ?? 0,
      })),
      notes: draft.notes,
      evidenceFileIds: draft.evidenceFileIds,
      ...(!draft.batchRows.length && actualQuantity > 0
        ? {
            newBatch: true,
            batchNo: draft.batchNo,
            expiryDate: draft.expiryDate,
          }
        : {}),
    }]
  })
}

async function persistDraft() {
  const tenantId = authStore.currentTenant?.tenantId
  const activeCheck = check.value
  if (!tenantId || !activeCheck) throw new Error('没有进行中的库存校正')

  summaryEvidenceFileIds.value = await uploadPhotos(
    tenantId,
    activeCheck.checkId,
    summaryPhotoUrls.value,
    summaryEvidenceFileIds.value,
    'summary',
  )
  for (const draft of skuDrafts.value) {
    if (!draft.confirmed) continue
    const safeSkuId = draft.skuId.replace(/[^a-zA-Z0-9_-]/g, '_') || 'default'
    draft.evidenceFileIds = await uploadPhotos(
      tenantId,
      activeCheck.checkId,
      draft.photoUrls,
      draft.evidenceFileIds,
      `sku_${safeSkuId}`,
    )
  }
  const result = await saveStockCheckDraft(
    tenantId,
    activeCheck.checkId,
    buildCounts(),
    { notes: summaryNotes.value, evidenceFileIds: summaryEvidenceFileIds.value },
  )
  check.value = {
    ...activeCheck,
    counts: result.counts,
    notes: summaryNotes.value,
    evidenceFileIds: summaryEvidenceFileIds.value,
  }
  return result.counts
}

async function saveDraft() {
  if (saving.value || completing.value) return
  saving.value = true
  try {
    await persistDraft()
    uni.showToast({ title: '库存校正已暂存', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '暂存失败',
      icon: 'none',
    })
  } finally {
    saving.value = false
  }
}

async function completeCorrection() {
  const activeCheck = check.value
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !activeCheck || saving.value || completing.value) return
  const uncountedIndex = skuDrafts.value.findIndex((draft) => !draft.confirmed)
  if (uncountedIndex >= 0) {
    const sku = snapshot.value?.skus[uncountedIndex]
    uni.showToast({ title: `请先核对 ${sku?.name || '未命名规格'}`, icon: 'none' })
    return
  }
  const requiresExpirySku = snapshot.value?.skus.find((sku, index) =>
    snapshot.value?.requiresExpiry &&
    !skuDrafts.value[index]?.batchRows.length &&
    Number(skuDrafts.value[index]?.actualTotal) > 0 &&
    !skuDrafts.value[index]?.expiryDate,
  )
  if (requiresExpirySku) {
    uni.showToast({ title: `请填写${requiresExpirySku.name}的到期日期`, icon: 'none' })
    return
  }

  completing.value = true
  try {
    const counts = await persistDraft()
    await completeStockCheck(tenantId, activeCheck.checkId, counts)
    uni.showToast({ title: '库存校正完成', icon: 'success' })
    uni.navigateBack()
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '库存校正失败',
      icon: 'none',
    })
  } finally {
    completing.value = false
  }
}

function confirmCancel() {
  if (saving.value || completing.value || cancelling.value) return
  uni.showModal({
    title: '取消库存校正',
    content: '确定取消吗？本次盘点记录会保留为已取消，库存不会调整。',
    confirmText: '确认取消',
    success: (result) => {
      if (result.confirm) void cancelCorrection()
    },
  })
}

async function cancelCorrection() {
  const tenantId = authStore.currentTenant?.tenantId
  const activeCheck = check.value
  if (!tenantId || !activeCheck || cancelling.value) return
  cancelling.value = true
  try {
    await cancelStockCheck(tenantId, activeCheck.checkId)
    uni.showToast({ title: '库存校正已取消', icon: 'success' })
    uni.navigateBack()
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '取消失败',
      icon: 'none',
    })
  } finally {
    cancelling.value = false
  }
}

function batchTotal(batches: BatchDraft[]) {
  return batches.reduce((total, batch) => total + (parseQuantity(batch.actualQuantity) || 0), 0)
}

function parseQuantity(value: string) {
  if (!value.trim()) return null
  const quantity = Number(value)
  return Number.isSafeInteger(quantity) && quantity >= 0 ? quantity : null
}

function distributeQuantity(
  quantity: number,
  batches: Array<Pick<StockCheckBatchSnapshot, 'batchId' | 'quantity'>>,
) {
  const allocations = new Map(batches.map((batch) => [batch.batchId, batch.quantity]))
  const bookTotal = batches.reduce((total, batch) => total + batch.quantity, 0)
  const difference = quantity - bookTotal
  if (difference > 0 && batches.length) {
    const newestBatch = batches[0]
    allocations.set(newestBatch.batchId, (allocations.get(newestBatch.batchId) || 0) + difference)
  } else if (difference < 0) {
    let remaining = -difference
    for (const batch of batches) {
      const current = allocations.get(batch.batchId) || 0
      const reduction = Math.min(current, remaining)
      allocations.set(batch.batchId, current - reduction)
      remaining -= reduction
      if (remaining === 0) break
    }
  }
  return batches.map((batch) => ({
    batchId: batch.batchId,
    actualQuantity: allocations.get(batch.batchId) || 0,
  }))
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
.correction-page {
  min-height: 100vh;
  padding: 22rpx 28rpx calc(180rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.state-card,
.product-card,
.hint-card,
.progress-card,
.evidence-card,
.sku-card {
  border: 1rpx solid #e8ebef;
  border-radius: 16rpx;
  background: #ffffff;
}

.state-card {
  margin-top: 40rpx;
  padding: 44rpx 28rpx;
  color: #6b7280;
  text-align: center;
  font-size: 24rpx;
  line-height: 1.5;
}

.state-button {
  width: 260rpx;
  min-height: 72rpx;
  margin: 24rpx auto 0;
  border-radius: 12rpx;
  color: #ffffff;
  background: #1f2937;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 23rpx;
}

.blocking-card {
  margin-top: 20rpx;
}

.product-card {
  padding: 22rpx;
}

.product-name {
  display: block;
  color: #1f2937;
  font-size: 29rpx;
  font-weight: 700;
}

.product-code {
  display: block;
  margin-top: 7rpx;
  color: #8b929c;
  font-size: 21rpx;
}

.warehouse-field {
  min-height: 74rpx;
  margin-top: 18rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid #f0f1f3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.warehouse-picker {
  min-width: 250rpx;
  color: #1f2937;
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 10rpx;
  font-size: 23rpx;
}

.warehouse-picker text {
  color: #9ca3af;
  font-size: 30rpx;
}

.warehouse-caption {
  margin-top: 10rpx;
  color: #0f766e;
  font-size: 22rpx;
}

.field-label {
  color: #374151;
  font-size: 22rpx;
  font-weight: 600;
}

.hint-card {
  margin-top: 18rpx;
  padding: 18rpx 20rpx;
  color: #6b7280;
  font-size: 21rpx;
  line-height: 1.5;
}

.start-button {
  min-height: 84rpx;
  margin-top: 20rpx;
  border-radius: 12rpx;
  color: #ffffff;
  background: #1f2937;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 26rpx;
  font-weight: 600;
}

.is-disabled {
  opacity: 0.55;
}

.progress-card {
  margin-top: 18rpx;
  padding: 18rpx 20rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.progress-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.progress-title {
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 700;
}

.progress-hint,
.progress-quantity {
  color: #8b929c;
  font-size: 20rpx;
}

.progress-quantity {
  flex-shrink: 0;
}

.evidence-card {
  margin-top: 16rpx;
  padding: 18rpx 20rpx;
}

.card-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12rpx;
}

.collapsible-heading {
  margin-bottom: 0;
}

.collapsible-heading.is-expanded {
  margin-bottom: 12rpx;
}

.card-title {
  color: #374151;
  font-size: 23rpx;
  font-weight: 600;
}

.evidence-heading-action {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.photo-count {
  color: #9ca3af;
  font-size: 20rpx;
}

.collapse-label {
  color: #0f766e;
  font-size: 20rpx;
}

.notes-input {
  width: 100%;
  min-height: 108rpx;
  padding: 14rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 10rpx;
  box-sizing: border-box;
  color: #374151;
  background: #ffffff;
  font-size: 22rpx;
}

.photo-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 14rpx;
}

.photo-wrap,
.photo-image,
.photo-add {
  width: 124rpx;
  height: 124rpx;
  border-radius: 10rpx;
}

.photo-wrap {
  position: relative;
}

.photo-image {
  display: block;
}

.photo-remove {
  position: absolute;
  top: -8rpx;
  right: -8rpx;
  width: 36rpx;
  height: 36rpx;
  border-radius: 12rpx;
  color: #ffffff;
  background: rgba(31, 41, 55, 0.78);
  text-align: center;
  line-height: 36rpx;
  font-size: 27rpx;
}

.photo-add {
  border: 1rpx dashed #d1d5db;
  box-sizing: border-box;
  color: #6b7280;
  background: #fafafa;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-size: 19rpx;
}

.photo-add-mark {
  margin-bottom: 4rpx;
  font-size: 36rpx;
  line-height: 1;
}

.sku-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin-top: 16rpx;
}

.sku-card {
  padding: 18rpx 20rpx;
}

.sku-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.sku-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5rpx;
}

.sku-name {
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 700;
}

.sku-book {
  color: #8b929c;
  font-size: 20rpx;
}

.confirm-toggle {
  min-height: 54rpx;
  padding: 0 14rpx;
  border: 1rpx solid #d1d5db;
  border-radius: 10rpx;
  color: #6b7280;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  font-size: 20rpx;
  flex-shrink: 0;
}

.confirm-toggle.is-confirmed {
  border-color: #0d9488;
  color: #0f766e;
  background: #f0fdfa;
}

.quantity-row {
  min-height: 76rpx;
  margin-top: 14rpx;
  padding-top: 12rpx;
  border-top: 1rpx solid #f0f1f3;
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.quantity-input,
.batch-input {
  height: 62rpx;
  padding: 0 12rpx;
  border: 1rpx solid #d1d5db;
  border-radius: 10rpx;
  color: #1f2937;
  background: #ffffff;
  box-sizing: border-box;
  text-align: right;
  font-size: 23rpx;
}

.quantity-input {
  width: 150rpx;
  margin-left: auto;
  font-weight: 700;
}

.quantity-unit {
  color: #6b7280;
  font-size: 20rpx;
}

.book-button {
  min-width: 78rpx;
  min-height: 56rpx;
  margin-left: 4rpx;
  padding: 0 10rpx;
  border-radius: 10rpx;
  color: #374151;
  background: #f3f4f6;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 19rpx;
  flex-shrink: 0;
}

.batch-section {
  margin-top: 8rpx;
  padding-top: 10rpx;
  border-top: 1rpx dashed #e5e7eb;
}

.batch-heading,
.batch-row,
.field-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.batch-heading {
  min-height: 46rpx;
}

.batch-total {
  color: #8b929c;
  font-size: 19rpx;
}

.batch-row {
  min-height: 72rpx;
  padding: 8rpx 0;
}

.batch-row + .batch-row {
  border-top: 1rpx solid #f2f3f5;
}

.batch-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5rpx;
}

.batch-name {
  overflow: hidden;
  color: #374151;
  font-size: 21rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.batch-book {
  color: #9ca3af;
  font-size: 18rpx;
}

.batch-input {
  width: 142rpx;
  flex-shrink: 0;
}

.new-batch-fields {
  margin-top: 10rpx;
  padding-top: 10rpx;
  border-top: 1rpx dashed #e5e7eb;
}

.field-row {
  min-height: 68rpx;
}

.text-input,
.date-picker {
  min-width: 220rpx;
  color: #374151;
  text-align: right;
  font-size: 21rpx;
}

.date-picker text {
  margin-left: 8rpx;
  color: #9ca3af;
  font-size: 28rpx;
}

.item-evidence {
  margin-top: 12rpx;
  padding-top: 12rpx;
  border-top: 1rpx dashed #e5e7eb;
}

.item-evidence-heading {
  min-height: 48rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.item-notes {
  margin-top: 8rpx;
}

.evidence-tip {
  display: block;
  margin-top: 14rpx;
  color: #9ca3af;
  font-size: 19rpx;
}

.footer-spacer {
  height: 20rpx;
}

.footer-bar {
  position: fixed;
  z-index: 20;
  right: 0;
  bottom: 0;
  left: 0;
  padding: 14rpx 20rpx calc(18rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #ffffff;
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.footer-button {
  min-width: 0;
  height: 76rpx;
  padding: 0 12rpx;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  font-size: 20rpx;
  font-weight: 600;
  flex: 1;
}

.cancel-button {
  border: 1rpx solid #d1d5db;
  color: #6b7280;
  background: #ffffff;
}

.save-button {
  border: 1rpx solid #d1d5db;
  color: #1f2937;
  background: #ffffff;
}

.complete-button {
  border: 1rpx solid #1f2937;
  color: #ffffff;
  background: #1f2937;
}
</style>
