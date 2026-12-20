<template>
  <view class="check-page">
    <view v-if="loading && !hasLoaded" class="state-card">
      <text>正在加载盘点状态...</text>
    </view>

    <template v-else>
      <template v-if="activeCheck">
        <view class="lock-banner">
          <view class="lock-icon">!</view>
          <view class="lock-copy">
            <text class="lock-title">正在盘点：{{ activeCheck.warehouse }}</text>
            <text class="lock-desc">仅锁定本次盘点涉及的商品库存</text>
          </view>
        </view>
        <view class="switch-check-action" @click="switchToCheckList">
          返回进行中盘点列表，或开始其他范围
        </view>
        <view v-if="activeCheck.legacyCounts?.length" class="legacy-draft-banner">
          旧版暂存的是商品总数，无法准确拆到批次。请按下方仓库和批次重新录入实盘数量。
        </view>

        <view class="evidence-card">
          <view class="evidence-heading">
            <text class="section-title">本次盘点备注与照片</text>
            <text class="section-hint">{{ evidenceUrls.length }}/9 张</text>
          </view>
          <textarea
            class="notes-input"
            :value="checkNotes"
            maxlength="500"
            placeholder="填写本次盘点说明（选填）"
            @input="handleCheckNotesInput"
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
          <text class="section-title">实盘录入</text>
          <text class="section-hint">{{ activeCheck.items.length }} 种商品</text>
        </view>
        <view class="scan-action" @click="scanForCount">
          <text class="scan-action-icon">扫</text>
          <text>扫码商品 SKU，直接进入实盘</text>
        </view>

        <view class="item-list">
          <view v-for="item in activeCheck.items" :key="item.productId" class="item-card">
            <view class="item-heading">
              <view class="item-heading-copy">
                <text class="item-name">{{ item.name }}</text>
                <text class="item-book">账面 {{ item.quantity }} {{ item.unit }}</text>
              </view>
            </view>

            <view class="sku-list">
              <view
                v-for="sku in item.skus"
                :key="`${item.productId}-${sku.skuId}`"
                class="count-row count-row--interactive"
                hover-class="count-row--hover"
                @click="openSkuCountPage(item, sku)"
              >
                <view class="count-name">
                  <text>{{ sku.name || '默认规格' }}</text>
                  <text class="count-book">账面 {{ sku.quantity }} {{ item.unit }}</text>
                  <text v-if="countFor(item.productId, sku.skuId)" class="variance-note">
                    {{ adjustmentDescriptionForItem(item, sku.skuId) }}
                  </text>
                </view>
                <view class="count-result" :class="{ 'count-result--pending': !countFor(item.productId, sku.skuId) }">
                  <text>{{ displaySkuCount(item.productId, sku.skuId, item.unit) }}</text>
                  <text class="count-chevron">›</text>
                </view>
              </view>
            </view>
          </view>
        </view>

        <view class="footer-bar">
          <view class="footer-summary">
            <text class="footer-summary-title">已盘 {{ countedCount }} / {{ totalCount }}</text>
            <text class="footer-summary-sub">暂存后可稍后继续</text>
          </view>
          <view class="footer-actions">
            <view class="cancel-button" @click="cancelCheck">取消盘点</view>
            <view class="save-draft-button" :class="{ 'is-disabled': savingDraft }" @click="saveDraft">
              {{ savingDraft ? '暂存中...' : '暂存' }}
            </view>
            <view class="complete-button" :class="{ 'is-disabled': completing }" @click="completeCheck">
              {{ completing ? '完成中...' : '完成盘点' }}
            </view>
          </view>
        </view>
      </template>

      <template v-else>
        <view v-if="activeChecks.length" class="active-checks-card">
          <view class="section-header">
            <text class="section-title">进行中的盘点</text>
            <text class="section-hint">可继续任一不冲突的盘点</text>
          </view>
          <view
            v-for="check in activeChecks"
            :key="check.checkId"
            class="active-check-row"
          >
            <view class="active-check-copy">
              <text class="active-check-title">{{ check.warehouse }} · {{ check.mode === 'all' ? '全部盘点' : '部分盘点' }}</text>
              <text class="active-check-subtitle">{{ check.items.length }} 种商品 · {{ activeCheckProductNames(check) }}</text>
            </view>
            <view class="active-check-button" @click="resumeCheck(check)">继续</view>
          </view>
        </view>
        <view class="section-header">
          <text class="section-title">选择盘点仓库</text>
          <text class="section-hint">选择不与进行中盘点重叠的范围</text>
        </view>
        <view class="mode-card warehouse-select-card">
          <picker
            mode="selector"
            :range="warehouseNames"
            :value="warehouseIndex(selectedWarehouse)"
            @change="handleStartWarehouseChange"
          >
            <view class="count-popup-picker">
              {{ selectedWarehouse || '请选择仓库' }}
              <text>›</text>
            </view>
          </picker>
          <text v-if="warehouses.length === 0" class="warehouse-empty">请先在空间设置中添加仓库</text>
        </view>

        <template v-if="selectedWarehouse">
        <view class="section-header">
          <text class="section-title">盘点方式</text>
          <text class="section-hint">请选择盘点范围</text>
        </view>
        <view class="mode-card">
          <view class="mode-options">
            <view class="mode-option" :class="{ 'is-active': mode === 'all' }" @click="mode = 'all'">
              <view class="mode-icon mode-icon--all">全</view>
              <view class="mode-copy">
                <text class="mode-name">全部盘点</text>
                <text class="mode-desc">盘点所选仓库中的全部商品</text>
              </view>
              <view class="mode-radio">{{ mode === 'all' ? '✓' : '' }}</view>
            </view>
            <view class="mode-option" :class="{ 'is-active': mode === 'partial' }" @click="selectPartialMode">
              <view class="mode-icon mode-icon--partial">选</view>
              <view class="mode-copy">
                <text class="mode-name">部分盘点</text>
                <text class="mode-desc">只盘点选中的商品</text>
              </view>
              <view class="mode-radio">{{ mode === 'partial' ? '✓' : '' }}</view>
            </view>
          </view>
        </view>

        <view v-if="mode === 'partial'" class="section-header">
          <text class="section-title">盘点商品</text>
          <text class="section-hint">已选 {{ selectedIds.length }} 种</text>
        </view>
        <view v-if="mode === 'partial'" class="selection-entry" hover-class="selection-entry--hover"
          @click="openProductSelection">
          <view class="selection-entry-copy">
            <text class="selection-entry-title">
              {{ selectedIds.length ? `已选择 ${selectedIds.length} 种商品` : '请选择要盘点的商品' }}
            </text>
            <text v-if="selectedItemNames" class="selection-entry-subtitle">{{ selectedItemNames }}</text>
          </view>
          <text class="selection-entry-action">{{ selectedIds.length ? '修改' : '选择商品' }}　›</text>
        </view>

        <view class="footer-bar is-single">
          <view class="footer-summary">
            <text class="footer-summary-title">{{ mode === 'all' ? '全部商品' : `已选择 ${selectedIds.length} 种` }}</text>
            <text class="footer-summary-sub">{{ selectedWarehouse }} · 差额默认调整到最新批次</text>
          </view>
          <view class="complete-button" :class="{ 'is-disabled': starting }" @click="startCheck">
            {{ starting ? '开始中...' : '开始盘点并锁定所选范围' }}
          </view>
        </view>
        </template>
      </template>
    </template>
  </view>
</template>

<script setup lang="ts">
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { listInventory } from '@/services/inventory'
import {
  cancelStockCheck,
  completeStockCheck,
  getStockCheckStatus,
  listStockOptions,
  saveStockCheckDraft,
  startStockCheck,
  type StockCheckBatchSnapshot,
  type StockCheckItemSnapshot,
  type StockCheckSkuSnapshot,
  type StockCheck,
  type StockCheckCount,
  type StockOption,
} from '@/services/stock'
import { cloudService } from '@/services/CloudService'
import type { InventoryItem } from '@/types/inventory'

const authStore = useAuthStore()
const CHECK_PRODUCTS_EVENT = 'stock:check-products-selected'
const CHECK_COUNT_SAVED_EVENT = 'stock:check-count-saved'
const loading = ref(true)
const hasLoaded = ref(false)
const starting = ref(false)
const completing = ref(false)
const savingDraft = ref(false)
const mode = ref<'all' | 'partial'>('all')
const inventory = ref<InventoryItem[]>([])
const warehouses = ref<StockOption[]>([])
const selectedIds = ref<string[]>([])
const selectedWarehouse = ref('')
const activeChecks = ref<StockCheck[]>([])
const activeCheck = ref<StockCheck | null>(null)
const actualCounts = ref<StockCheckCount[]>([])
const checkNotes = ref('')
const evidenceUrls = ref<string[]>([])
const evidenceFileIds = ref<string[]>([])
const warehouseNames = computed(() => warehouses.value.map((warehouse) => warehouse.name))
const selectedItemNames = computed(() => {
  const selectedItems = inventory.value.filter((item) => selectedIds.value.includes(item._id))
  const visibleNames = selectedItems.slice(0, 3).map((item) => item.name)
  const remainingCount = selectedItems.length - visibleNames.length
  return `${visibleNames.join('、')}${remainingCount > 0 ? ` 等 ${selectedItems.length} 种` : ''}`
})

const totalCount = computed(() => {
  return activeCheck.value?.items.reduce(
    (total, item) => total + item.skus.length,
    0,
  ) || 0
})
const countedCount = computed(() => {
  if (!activeCheck.value) return 0
  return activeCheck.value.items.reduce(
    (total, item) =>
      total +
      item.skus.filter((sku) => Boolean(countFor(item.productId, sku.skuId))).length,
    0,
  )
})

onLoad(() => {
  uni.$on(CHECK_PRODUCTS_EVENT, handleCheckProductsSelected)
  uni.$on(CHECK_COUNT_SAVED_EVENT, handleCountSaved)
})

onUnload(() => {
  uni.$off(CHECK_PRODUCTS_EVENT, handleCheckProductsSelected)
  uni.$off(CHECK_COUNT_SAVED_EVENT, handleCountSaved)
})

onShow(() => {
  void loadPage()
})

async function loadPage() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    uni.showToast({ title: '请先选择工作空间', icon: 'none' })
    return
  }
  loading.value = true
  try {
    const [statusResult, warehouseResult] = await Promise.all([
      getStockCheckStatus(tenantId),
      listStockOptions(tenantId, 'warehouse'),
    ])
    warehouses.value = warehouseResult.options
    activeChecks.value = statusResult.checks || (statusResult.check ? [statusResult.check] : [])
    const previousCheckId = activeCheck.value?.checkId
    const nextActiveCheck = previousCheckId
      ? activeChecks.value.find((check) => check.checkId === previousCheckId) || null
      : null
    const sameActiveCheck = Boolean(nextActiveCheck)
    activeCheck.value = nextActiveCheck
    if (!sameActiveCheck) {
      checkNotes.value = activeCheck.value?.notes || ''
      evidenceFileIds.value = [...(activeCheck.value?.evidenceFileIds || [])]
      if (activeCheck.value) await loadEvidenceUrls(evidenceFileIds.value)
      else evidenceUrls.value = []
    }
    if (activeCheck.value) {
      selectedWarehouse.value = activeCheck.value.warehouse
    } else if (!warehouseNames.value.includes(selectedWarehouse.value)) {
      selectedWarehouse.value = warehouseNames.value[0] || ''
    }
    inventory.value = selectedWarehouse.value
      ? await listInventory(tenantId, selectedWarehouse.value)
      : []
    if (activeCheck.value) {
      initializeCounts(activeCheck.value)
    }
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '盘点状态加载失败',
      icon: 'none',
    })
  } finally {
    loading.value = false
    hasLoaded.value = true
  }
}

function initializeCounts(check: StockCheck) {
  actualCounts.value = check.counts || []
}

function activeCheckProductNames(check: StockCheck) {
  const names = check.items.slice(0, 2).map((item) => item.name)
  const remaining = check.items.length - names.length
  return `${names.join('、')}${remaining > 0 ? ` 等 ${check.items.length} 种` : ''}`
}

async function resumeCheck(check: StockCheck) {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  loading.value = true
  try {
    activeCheck.value = check
    selectedWarehouse.value = check.warehouse
    inventory.value = await listInventory(tenantId, check.warehouse)
    checkNotes.value = check.notes || ''
    evidenceFileIds.value = [...(check.evidenceFileIds || [])]
    await loadEvidenceUrls(evidenceFileIds.value)
    initializeCounts(check)
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载进行中的盘点失败',
      icon: 'none',
    })
    activeCheck.value = null
  } finally {
    loading.value = false
  }
}

function switchToCheckList() {
  activeCheck.value = null
  actualCounts.value = []
  checkNotes.value = ''
  evidenceUrls.value = []
  evidenceFileIds.value = []
}

function handleCountSaved(payload: { checkId: string; counts: StockCheckCount[] }) {
  const check = activeCheck.value
  if (!check || payload.checkId !== check.checkId) return
  actualCounts.value = payload.counts
  activeCheck.value = { ...check, counts: payload.counts }
}

async function handleStartWarehouseChange(event: { detail?: { value?: number | string } }) {
  const warehouse = warehouseNames.value[Number(event.detail?.value)]
  if (!warehouse || warehouse === selectedWarehouse.value) return
  selectedWarehouse.value = warehouse
  selectedIds.value = []
  inventory.value = []
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  loading.value = true
  try {
    inventory.value = await listInventory(tenantId, warehouse)
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载仓库库存失败',
      icon: 'none',
    })
  } finally {
    loading.value = false
  }
}

function selectPartialMode() {
  mode.value = 'partial'
  openProductSelection()
}

function openProductSelection() {
  if (!selectedWarehouse.value) {
    uni.showToast({ title: '请先选择盘点仓库', icon: 'none' })
    return
  }
  uni.navigateTo({
    url: `/pages/stock/check/product-select/index?warehouse=${encodeURIComponent(selectedWarehouse.value)}&selected=${encodeURIComponent(JSON.stringify(selectedIds.value))}`,
  })
}

function handleCheckProductsSelected(productIds: unknown) {
  if (!Array.isArray(productIds)) {
    uni.showToast({ title: '商品选择结果无效，请重试', icon: 'none' })
    return
  }
  const validIds = productIds.filter(
    (productId): productId is string => typeof productId === 'string',
  )
  if (validIds.length !== productIds.length) {
    uni.showToast({ title: '商品选择结果无效，请重试', icon: 'none' })
    return
  }
  selectedIds.value = [...new Set(validIds)]
}

function countFor(productId: string, skuId: string) {
  return actualCounts.value.find(
    (count) => count.productId === productId && (count.skuId || '') === skuId,
  )
}

function displaySkuCount(productId: string, skuId: string, unit: string) {
  const count = countFor(productId, skuId)
  return count ? `${count.actualQuantity} ${unit}` : '点击盘点'
}

function scanForCount() {
  if (!activeCheck.value) return
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['barCode', 'qrCode'],
    success: (result) => {
      const barcode = result.result.trim()
      if (!barcode) {
        uni.showToast({ title: '未识别到条码内容', icon: 'none' })
        return
      }

      const matches: Array<{ productId: string; skuId: string }> = []
      let productNeedsSku = false
      for (const product of activeCheck.value?.items || []) {
        for (const sku of product.skus) {
          if (sku.barcode === barcode || sku.code === barcode) {
            matches.push({ productId: product.productId, skuId: sku.skuId })
          }
        }
      }
      for (const product of inventory.value) {
        const skuMatches = (product.skus || []).filter(
          (entry) => entry.barcode === barcode || entry.code === barcode,
        )
        for (const sku of skuMatches) {
          matches.push({ productId: product._id, skuId: sku.skuId })
        }
        if (product.barcode === barcode || product.code === barcode) {
          if (product.skus?.length === 1) {
            matches.push({
              productId: product._id,
              skuId: product.skus[0].skuId,
            })
          } else if ((product.skus?.length || 0) > 1) {
            productNeedsSku = true
          } else {
            matches.push({ productId: product._id, skuId: '' })
          }
        }
      }
      const uniqueMatches = matches.filter(
        (match, index) =>
          matches.findIndex(
            (entry) =>
              entry.productId === match.productId && entry.skuId === match.skuId,
          ) === index,
      )
      if (uniqueMatches.length === 0) {
        uni.showToast({
          title: productNeedsSku ? '该商品有多个规格，请扫描 SKU 条码' : '未找到该商品 SKU 条码',
          icon: 'none',
        })
        return
      }
      if (uniqueMatches.length > 1) {
        uni.showToast({ title: '该条码对应多个商品规格，请检查条码', icon: 'none' })
        return
      }

      const match = uniqueMatches[0]
      const checkItem = activeCheck.value?.items.find(
        (entry) => entry.productId === match.productId,
      )
      if (!checkItem) {
        uni.showToast({ title: '该商品不在本次盘点范围内', icon: 'none' })
        return
      }
      const checkSku = checkItem.skus.find(
        (entry) => (entry.skuId || '') === match.skuId,
      )
      if (!checkSku) {
        uni.showToast({ title: '该 SKU 不在本次盘点范围内', icon: 'none' })
        return
      }
      void openSkuCountPage(checkItem, checkSku)
    },
    fail: (error) => {
      if (!error.errMsg?.toLowerCase().includes('cancel')) {
        uni.showToast({ title: '扫码失败，请重试', icon: 'none' })
      }
    },
  })
}

function batchesForSku(item: StockCheckItemSnapshot, skuId: string) {
  return (item.batches || []).filter((batch) => (batch.skuId || '') === skuId)
}

function adjustmentDescriptionForItem(
  item: StockCheckItemSnapshot,
  skuId: string,
) {
  const count = countFor(item.productId, skuId)
  if (!count) return ''
  const batches = batchesForSku(item, skuId)
  if (count.batchQuantities?.length) {
    const changes = count.batchQuantities.flatMap((batchCount) => {
      const batch = batches.find((entry) => entry.batchId === batchCount.batchId)
      const delta = batchCount.actualQuantity - (batch?.quantity || 0)
      return delta === 0
        ? []
        : [`${batch?.batchNo || '批次'} ${delta > 0 ? '+' : ''}${delta}`]
    })
    return changes.length ? changes.join('，') : '数量无变化'
  }
  if (count.newBatch && count.actualQuantity > 0) {
    return `新增盘点批次 +${count.actualQuantity}`
  }
  const sku = item.skus.find((entry) => (entry.skuId || '') === skuId)
  if (!sku) return ''
  const delta = count.actualQuantity - sku.quantity
  if (delta === 0) return '数量无变化'
  return delta > 0 ? `盘盈 +${delta}` : `盘亏 ${delta}`
}

function warehouseIndex(warehouse: string) {
  const index = warehouseNames.value.indexOf(warehouse)
  return index < 0 ? 0 : index
}

async function openSkuCountPage(item: StockCheckItemSnapshot, sku: StockCheckSkuSnapshot) {
  const tenantId = authStore.currentTenant?.tenantId
  const check = activeCheck.value
  if (!tenantId || !check || savingDraft.value) return
  if (loading.value) {
    uni.showToast({ title: '盘点数据正在同步，请稍后再试', icon: 'none' })
    return
  }

  savingDraft.value = true
  uni.showLoading({ title: '正在准备实盘', mask: true })
  try {
    await persistDraft()
    uni.navigateTo({
      url: `/pages/stock/check/count/index?checkId=${encodeURIComponent(check.checkId)}&productId=${encodeURIComponent(item.productId)}&skuId=${encodeURIComponent(sku.skuId)}`,
    })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '保存盘点数据失败',
      icon: 'none',
    })
  } finally {
    uni.hideLoading()
    savingDraft.value = false
  }
}

async function startCheck() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !selectedWarehouse.value || starting.value) return
  if (mode.value === 'partial' && selectedIds.value.length === 0) {
    uni.showToast({ title: '请至少选择一个商品', icon: 'none' })
    return
  }
  starting.value = true
  try {
    const result = await startStockCheck(
      tenantId,
      selectedWarehouse.value,
      mode.value,
      mode.value === 'partial' ? selectedIds.value : [],
    )
    activeCheck.value = result.check
    activeChecks.value = [
      ...activeChecks.value.filter((check) => check.checkId !== result.check.checkId),
      result.check,
    ]
    checkNotes.value = result.check.notes || ''
    evidenceUrls.value = []
    evidenceFileIds.value = []
    initializeCounts(result.check)
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '盘点开始失败',
      icon: 'none',
    })
  } finally {
    starting.value = false
  }
}

async function saveDraft() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !activeCheck.value || savingDraft.value) return

  savingDraft.value = true
  try {
    await persistDraft()
    uni.showToast({ title: '盘点数据已暂存', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '盘点暂存失败',
      icon: 'none',
    })
  } finally {
    savingDraft.value = false
  }
}

async function persistDraft() {
  const tenantId = authStore.currentTenant?.tenantId
  const check = activeCheck.value
  if (!tenantId || !check) throw new Error('没有进行中的盘点')
  const photoFileIds = await uploadEvidence(tenantId, check.checkId)
  const result = await saveStockCheckDraft(
    tenantId,
    check.checkId,
    actualCounts.value,
    { notes: checkNotes.value, evidenceFileIds: photoFileIds },
  )
  activeCheck.value = {
    ...check,
    counts: result.counts,
    notes: checkNotes.value,
    evidenceFileIds: photoFileIds,
  }
  actualCounts.value = result.counts
}

function handleCheckNotesInput(event: Event & { detail?: { value?: string } }) {
  checkNotes.value = event.detail?.value ?? (event.target as HTMLTextAreaElement | null)?.value ?? ''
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
        `st/stock-check/${tenantId}/${checkId}/check_${Date.now()}_${index}.png`,
        fileUrl,
      ))
    }
  }
  evidenceFileIds.value = fileIds
  return fileIds
}

function completionSummary() {
  const check = activeCheck.value
  if (!check) return ''
  const changes = []
  for (const item of check.items) {
    for (const sku of item.skus) {
      const count = countFor(item.productId, sku.skuId)
      if (!count) continue
      const delta = count.actualQuantity - sku.quantity
      if (delta !== 0) {
        changes.push(
              `${item.name} · ${sku.name}：账面 ${sku.quantity} → 实盘 ${count.actualQuantity} ${item.unit}（${adjustmentDescriptionForItem(item, sku.skuId)}）`,
        )
      }
    }
  }

  if (changes.length === 0) {
    return `仓库：${check.warehouse}\n所有实盘数量与账面一致，本次不会改变库存数量。`
  }
  const visibleChanges = changes.slice(0, 5)
  if (changes.length > visibleChanges.length) {
    visibleChanges.push(`另有 ${changes.length - visibleChanges.length} 项差异，详情见盘点列表。`)
  }
  return `仓库：${check.warehouse}\n将按以下差异更新库存：\n${visibleChanges.join('\n')}`
}

function completeCheck() {
  const check = activeCheck.value
  if (!check || completing.value) return
  for (const item of check.items) {
    for (const sku of item.skus) {
      if (!countFor(item.productId, sku.skuId)) {
        uni.showToast({ title: `请先盘点 ${item.name} · ${sku.name}`, icon: 'none' })
        return
      }
    }
  }
  uni.showModal({
    title: '确认盘点差异',
    content: completionSummary(),
    confirmText: '确认更新',
    success: (result) => {
      if (result.confirm) void applyStockCheck()
    },
  })
}

async function applyStockCheck() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !activeCheck.value || completing.value) return
  completing.value = true
  try {
    await persistDraft()
    const check = activeCheck.value
    if (!check) return
    const result = await completeStockCheck(tenantId, check.checkId, actualCounts.value)
    if ('pendingApproval' in result && result.pendingApproval) {
      uni.showToast({ title: '已提交审批，库存保持锁定', icon: 'success' })
      setTimeout(() => {
        uni.reLaunch({ url: '/pages/stock/approvals/index' })
      }, 350)
      return
    }
    uni.showToast({ title: '盘点完成，库存已解锁', icon: 'success' })
    activeCheck.value = null
    actualCounts.value = []
    await loadPage()
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '盘点完成失败',
      icon: 'none',
    })
  } finally {
    completing.value = false
  }
}

function cancelCheck() {
  uni.showModal({
    title: '取消盘点',
    content: '确定取消当前盘点吗？库存不会调整。',
    confirmText: '取消盘点',
    success: (result) => {
      if (result.confirm) {
        void doCancelCheck()
      }
    },
  })
}

async function doCancelCheck() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !activeCheck.value) return
  try {
    await cancelStockCheck(tenantId, activeCheck.value.checkId)
    uni.showToast({ title: '盘点已取消，库存已解锁', icon: 'success' })
    activeCheck.value = null
    await loadPage()
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '取消盘点失败',
      icon: 'none',
    })
  }
}
</script>

<style scoped>
.check-page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: 20rpx 28rpx calc(176rpx + env(safe-area-inset-bottom));
  background: #f5f6f8;
}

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

.active-checks-card {
  margin-bottom: 20rpx;
  padding: 18rpx 20rpx;
}

.active-check-row {
  min-height: 76rpx;
  padding: 12rpx 0;
  border-top: 1rpx solid #f0f1f3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
}

.active-check-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.active-check-title {
  color: #1f2937;
  font-size: 23rpx;
  font-weight: 600;
}

.active-check-subtitle {
  overflow: hidden;
  color: #8b929c;
  font-size: 20rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.active-check-button {
  min-width: 88rpx;
  min-height: 54rpx;
  border-radius: 12rpx;
  color: #ffffff;
  background: #0f766e;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 21rpx;
  flex-shrink: 0;
}

.switch-check-action {
  margin: -8rpx 4rpx 18rpx;
  color: #0f766e;
  text-align: right;
  font-size: 21rpx;
}

.scan-action {
  min-height: 76rpx;
  margin: 0 0 14rpx;
  padding: 0 20rpx;
  border: 1rpx solid #dfe3e8;
  border-radius: 12rpx;
  background: #ffffff;
  color: #374151;
  display: flex;
  align-items: center;
  gap: 12rpx;
  font-size: 23rpx;
  font-weight: 600;
}

.scan-action-icon {
  width: 38rpx;
  height: 38rpx;
  border-radius: 8rpx;
  background: #f0fdfa;
  color: #0f766e;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22rpx;
}

.warehouse-select-card {
  padding: 22rpx;
}

.warehouse-empty {
  display: block;
  margin-top: 16rpx;
  color: #9ca3af;
  font-size: 22rpx;
}

.selection-entry {
  min-height: 100rpx;
  margin-bottom: 4rpx;
  padding: 18rpx 22rpx;
  border: 1rpx solid #ebedf0;
  border-radius: 14rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  box-sizing: border-box;
}

.selection-entry--hover {
  background: #f9fafb;
}

.selection-entry-copy {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 6rpx;
}

.selection-entry-title {
  color: #1f2937;
  font-size: 25rpx;
  font-weight: 600;
}

.selection-entry-subtitle {
  overflow: hidden;
  color: #8b929c;
  font-size: 21rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.selection-entry-action {
  color: #1f2937;
  font-size: 23rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.state-card,
.mode-card,
.item-list {
  overflow: hidden;
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #fff;
}

.state-card {
  margin: 4rpx 0;
  padding: 80rpx 20rpx;
  color: #8b929c;
  text-align: center;
}

.lock-banner {
  display: flex;
  align-items: center;
  gap: 14rpx;
  margin: 4rpx 0 20rpx;
  padding: 20rpx 22rpx;
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #fff;
}

.lock-icon {
  width: 44rpx;
  height: 44rpx;
  border-radius: 12rpx;
  color: #e67e22;
  background: #fff4e6;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 25rpx;
  font-weight: 700;
  flex-shrink: 0;
}

.lock-copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.lock-title {
  color: #374151;
  font-size: 25rpx;
  font-weight: 600;
}

.lock-desc {
  color: #8b929c;
  font-size: 21rpx;
}

.legacy-draft-banner {
  margin: 0 0 16rpx;
  padding: 18rpx 20rpx;
  border: 1rpx solid #f4d7a1;
  border-radius: 12rpx;
  background: #fffaf0;
  color: #8a5a16;
  font-size: 22rpx;
  line-height: 1.5;
}

.evidence-card {
  margin-bottom: 20rpx;
  padding: 18rpx 22rpx 22rpx;
  border: 1rpx solid #ebedf0;
  border-radius: 16rpx;
  background: #ffffff;
}

.evidence-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12rpx;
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

.mode-card {
  margin: 0;
}

.mode-options {
  display: flex;
  flex-direction: column;
}

.mode-option {
  display: flex;
  align-items: center;
  gap: 14rpx;
  min-height: 108rpx;
  padding: 18rpx 22rpx;
  background: #fff;
  box-sizing: border-box;
}

.mode-option + .mode-option {
  border-top: 1rpx solid #f0f1f3;
}

.mode-option.is-active {
  background: #f9fbff;
}

.mode-icon {
  width: 58rpx;
  height: 58rpx;
  border-radius: 14rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 25rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.mode-icon--all {
  color: #0d9488;
  background: #e6f7f5;
}

.mode-icon--partial {
  color: #1684fc;
  background: #edf5ff;
}

.mode-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 7rpx;
}

.mode-name {
  color: #374151;
  font-size: 26rpx;
  font-weight: 600;
}

.mode-desc {
  color: #8b929c;
  font-size: 22rpx;
}

.mode-radio {
  width: 32rpx;
  height: 32rpx;
  border: 2rpx solid #d1d5db;
  border-radius: 50%;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  font-size: 22rpx;
  font-weight: 700;
  flex-shrink: 0;
}

.mode-option.is-active .mode-radio {
  border-color: #1f2937;
  background: #1f2937;
}

.item-list {
  padding: 0 24rpx;
}

.item-card {
  padding: 0;
}

.item-card + .item-card {
  border-top: 1rpx solid #f0f1f3;
}

.item-heading,
.count-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.item-heading {
  min-height: 82rpx;
  padding: 8rpx 0;
}

.item-heading-copy {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 4rpx;
}

.item-name {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}

.item-book,
.count-book,
.item-code,
.item-stock {
  color: #8b929c;
  font-size: 21rpx;
}

.variance-note {
  color: #b45309;
  font-size: 21rpx;
  line-height: 1.4;
}

.sku-list {
  display: flex;
  flex-direction: column;
}

.count-row {
  min-height: 92rpx;
  border-top: 1rpx solid #f2f3f5;
}

.count-row--interactive {
  padding: 8rpx 0;
}

.count-row--hover {
  background: #f9fafb;
}

.count-name {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  color: #374151;
  font-size: 24rpx;
}

.count-result {
  display: flex;
  align-items: center;
  gap: 12rpx;
  color: #1f2937;
  font-size: 25rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.count-result--pending {
  color: #9ca3af;
  font-size: 23rpx;
  font-weight: 400;
}

.count-chevron {
  color: #9ca3af;
  font-size: 36rpx;
  line-height: 1;
}

.count-popup-picker {
  min-width: 260rpx;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12rpx;
  color: #1f2937;
  font-size: 24rpx;
}

.count-popup-picker text {
  color: #9ca3af;
  font-size: 34rpx;
}

.select-row {
  display: flex;
  align-items: center;
  min-height: 108rpx;
  padding: 16rpx 0;
  box-sizing: border-box;
}

.select-row + .select-row {
  border-top: 1rpx solid #f2f3f5;
}

.select-row.is-selected {
  background: #fff;
}

.select-check {
  width: 36rpx;
  height: 36rpx;
  margin-right: 16rpx;
  border: 2rpx solid #d1d5db;
  border-radius: 8rpx;
  color: #fff;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  font-size: 24rpx;
  font-weight: 700;
  flex-shrink: 0;
}

.select-row.is-selected .select-check {
  border-color: #1f2937;
  background: #1f2937;
}

.select-main {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 6rpx;
}

.item-stock {
  margin-left: 16rpx;
  display: flex;
  align-items: baseline;
  gap: 6rpx;
  color: #1f2937;
  flex-shrink: 0;
}

.stock-value {
  font-size: 26rpx;
  font-weight: 600;
}

.stock-unit {
  color: #8b929c;
  font-size: 21rpx;
}

.footer-bar {
  position: fixed;
  z-index: 10;
  right: 0;
  bottom: 0;
  left: 0;
  min-height: calc(118rpx + env(safe-area-inset-bottom));
  padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  box-sizing: border-box;
}

.footer-bar.is-single {
  justify-content: space-between;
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

.footer-actions {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.cancel-button,
.save-draft-button,
.complete-button {
  min-width: 104rpx;
  height: 72rpx;
  padding: 0 14rpx;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22rpx;
  font-weight: 600;
  box-sizing: border-box;
  flex-shrink: 0;
}

.cancel-button,
.save-draft-button {
  border: 1rpx solid #e5e7eb;
  color: #6b7280;
  background: #fff;
}

.complete-button {
  min-width: 132rpx;
  border: 1rpx solid #1f2937;
  color: #fff;
  background: #1f2937;
}

.save-draft-button {
  color: #1f2937;
}

.is-disabled {
  opacity: 0.6;
}
</style>
