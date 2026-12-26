<template>
  <view class="records-page">
    <view class="records-toolbar">
      <van-search class="records-search" :value="searchKeyword" background="transparent" placeholder="搜索单号、商品、仓库、客户/供应商"
        @change="handleSearchChange" @clear="handleSearchClear" />
      <view v-if="mode !== 'package'" class="more-button" hover-class="more-button--hover"
        @click="showMoreActions = true">
        <van-icon name="ellipsis" size="22px" color="#374151" />
      </view>
    </view>

    <view v-if="loading && !hasLoaded" class="state-card">
      <text>正在加载{{ pageTitle }}...</text>
    </view>

    <view v-else-if="errorMessage" class="state-card">
      <text class="state-message">{{ errorMessage }}</text>
      <view class="retry-button" @click="loadRecords">重试</view>
    </view>

    <view v-else-if="isEmpty" class="state-card">
      <text class="empty-title">
        {{ normalizedKeyword ? '没有匹配的记录' : `暂无${pageTitle}记录` }}
      </text>
      <text class="empty-description">
        {{ normalizedKeyword ? '试试其他关键词' : '新增后，相关单据会显示在这里' }}
      </text>
    </view>

    <view v-else class="record-content">
      <view v-if="pendingViewList.length" class="record-section">
        <text class="record-section-title">待审批</text>
        <view class="record-list">
          <view v-for="entry in pendingViewList" :key="entry.task.taskId" class="record-card pending-record-card"
            :class="{ 'pending-record-card--expanded': expandedTaskId === entry.task.taskId }"
            @click="togglePendingDetails(entry.task.taskId)">
            <view class="record-header">
              <view class="record-title-row">
                <text class="record-kind pending">待审批</text>
                <text class="record-title">{{ entry.task.title }}</text>
              </view>
              <text class="record-date">{{ entry.date }}</text>
            </view>

            <view class="record-body">
              <text class="pending-status">{{ entry.statusLabel }}</text>
              <text v-if="entry.task.lastError" class="pending-error">
                审批暂未完成：{{ entry.task.lastError }}
              </text>
              <text class="record-line">仓库：{{ entry.warehouse || '未设置' }}</text>
              <template v-if="mode === 'package'">
                <text class="record-line">套餐：{{ entry.packageNames }}</text>
                <text class="record-line">
                  {{ entry.packages.length }} 种套餐，共 {{ entry.packageQuantity }} 套
                </text>
              </template>
              <template v-else>
                <text class="record-line">
                  {{ counterpartyLabel }}：{{ entry.supplier || '未设置' }}
                </text>
                <text class="record-line">
                  商品：{{ entry.items.length }} 种，共 {{ entry.itemQuantity }} 件
                </text>
              </template>
            </view>

            <view class="pending-detail-hint">
              {{ expandedTaskId === entry.task.taskId ? '收起表单详情' : '点击查看表单详情' }}
            </view>

            <view v-if="expandedTaskId === entry.task.taskId" class="pending-details" @click.stop>
              <view class="pending-detail-fields">
                <view v-if="entry.date" class="pending-detail-row">
                  <text class="pending-detail-label">单据日期</text>
                  <text class="pending-detail-value">{{ entry.date }}</text>
                </view>
                <view v-if="entry.payloadTitle" class="pending-detail-row">
                  <text class="pending-detail-label">单据类型</text>
                  <text class="pending-detail-value">{{ entry.payloadTitle }}</text>
                </view>
                <view v-if="mode !== 'package'" class="pending-detail-row">
                  <text class="pending-detail-label">{{ counterpartyLabel }}</text>
                  <text class="pending-detail-value">{{ entry.supplier || '未设置' }}</text>
                </view>
                <view class="pending-detail-row">
                  <text class="pending-detail-label">仓库</text>
                  <text class="pending-detail-value">{{ entry.warehouse || '未设置' }}</text>
                </view>
                <view v-if="entry.recorder" class="pending-detail-row">
                  <text class="pending-detail-label">记录人</text>
                  <text class="pending-detail-value">{{ entry.recorder }}</text>
                </view>
                <view v-if="entry.trackingNumber" class="pending-detail-row">
                  <text class="pending-detail-label">物流单号</text>
                  <text class="pending-detail-value">{{ entry.trackingNumber }}</text>
                </view>
                <view v-if="entry.evidenceCount > 0" class="pending-detail-row">
                  <text class="pending-detail-label">图片凭证</text>
                  <text class="pending-detail-value">{{ entry.evidenceCount }} 张</text>
                </view>
              </view>

              <view v-if="mode === 'package' && entry.packages.length" class="pending-detail-section">
                <text class="pending-detail-title">套餐明细</text>
                <view v-for="(pkg, index) in entry.packages" :key="`${entry.task.taskId}-pkg-${index}`"
                  class="pending-detail-item">
                  <text class="pending-detail-item-title">
                    {{ readField(pkg, 'packageName') || '套餐' }}
                    × {{ readField(pkg, 'quantity') || '0' }}
                  </text>
                  <text v-if="readField(pkg, 'packageCode')" class="pending-detail-item-meta">
                    套餐码：{{ readField(pkg, 'packageCode') }}
                  </text>
                </view>
              </view>

              <view v-if="mode !== 'package' && entry.items.length" class="pending-detail-section">
                <text class="pending-detail-title">商品明细（{{ entry.items.length }}）</text>
                <view v-for="(item, index) in entry.items" :key="`${entry.task.taskId}-item-${index}`"
                  class="pending-detail-item">
                  <text class="pending-detail-item-title">
                    {{ readField(item, 'name') || '商品' }}
                    × {{ readField(item, 'quantity') || '0' }}
                    {{ readField(item, 'unit') }}
                  </text>
                  <text v-if="readField(item, 'skuName')" class="pending-detail-item-meta">
                    规格：{{ readField(item, 'skuName') }}
                  </text>
                  <text v-if="readField(item, 'code')" class="pending-detail-item-meta">
                    编号：{{ readField(item, 'code') }}
                  </text>
                  <text v-if="readField(item, 'outboundStrategy')" class="pending-detail-item-meta">
                    出库策略：{{ strategyLabel(readField(item, 'outboundStrategy')) }}
                  </text>
                  <text v-if="readField(item, 'batchNo')" class="pending-detail-item-meta">
                    批次：{{ readField(item, 'batchNo') }}
                  </text>
                  <text v-if="readField(item, 'productionDate')" class="pending-detail-item-meta">
                    生产日期：{{ readField(item, 'productionDate') }}
                  </text>
                  <text v-if="readField(item, 'expiryDate')" class="pending-detail-item-meta">
                    到期日期：{{ readField(item, 'expiryDate') }}
                  </text>
                  <view v-for="(allocation, allocationIndex) in readAllocations(item)"
                    :key="`${entry.task.taskId}-batch-${index}-${allocationIndex}`" class="pending-detail-item-meta">
                    批次 {{ readField(allocation, 'batchNo') || '未编号' }}：
                    {{ readField(allocation, 'quantity') || '0' }} 件
                  </view>
                </view>
              </view>

              <view v-if="entry.notes" class="pending-detail-section">
                <text class="pending-detail-title">备注</text>
                <text class="pending-detail-value">{{ entry.notes }}</text>
              </view>
            </view>
          </view>
        </view>
      </view>

      <view v-if="filteredRecords.length" class="record-section">
        <text v-if="pendingViewList.length" class="record-section-title">已入账</text>
        <view class="record-list">
          <view v-for="record in filteredRecords" :key="record.recordId" class="record-card"
            hover-class="record-card--hover" @click="openRecord(record.recordId)">
            <view class="record-header">
              <view class="record-title-row">
                <text class="record-kind" :class="record.type">
                  {{ mode === 'package' ? '套餐出库' : mode === 'inbound' ? '入库' : '出库' }}
                </text>
                <text class="record-title">{{ record.title }}</text>
              </view>
              <text class="record-date">{{ record.date }}</text>
            </view>
            <view class="record-body">
              <text class="record-line">仓库：{{ record.warehouse || '未设置' }}</text>
              <template v-if="mode === 'package'">
                <text class="record-line">套餐：{{ packageNames(record) }}</text>
                <text class="record-line">
                  {{ record.packages?.length || 0 }} 种套餐，共 {{ packageQuantity(record) }} 套
                </text>
              </template>
              <template v-else>
                <text class="record-line">
                  {{ counterpartyLabel }}：{{ record.supplier || '未设置' }}
                </text>
                <text class="record-line">
                  商品：{{ record.items.length }} 种，共 {{ record.totalQuantity }} 件
                </text>
              </template>
            </view>
          </view>
        </view>
      </view>
    </view>

    <view class="records-fab" hover-class="records-fab--hover" @click="createRecord">
      <text class="records-fab-plus">＋</text>
    </view>

    <van-action-sheet :show="showMoreActions" :actions="moreActions" cancel-text="取消" close-on-click-action
      close-on-click-overlay @select="handleMoreSelect" @close="showMoreActions = false"
      @cancel="showMoreActions = false" />

    <van-popup :show="showExportDialog" position="center" round @close="closeExportDialog">
      <view class="export-dialog">
        <text class="export-title">导出{{ pageTitle }}记录</text>
        <text class="export-description">选择单据日期范围，导出 Excel 文件</text>
        <view class="export-date-row">
          <text class="export-date-label">开始日期</text>
          <picker mode="date" :value="exportStartDate" :start="minExportDate" :end="exportEndDate"
            @change="handleExportStartDateChange">
            <view class="export-date-value">{{ exportStartDate }}</view>
          </picker>
        </view>
        <view class="export-date-row">
          <text class="export-date-label">结束日期</text>
          <picker mode="date" :value="exportEndDate" :start="exportStartDate" :end="todayDate"
            @change="handleExportEndDateChange">
            <view class="export-date-value">{{ exportEndDate }}</view>
          </picker>
        </view>
        <view class="export-actions">
          <view class="export-button export-button--cancel" @click="closeExportDialog">取消</view>
          <view class="export-button export-button--confirm" :class="{ 'is-exporting': exporting }"
            @click="exportRecords">
            {{ exporting ? '正在导出...' : '导出 Excel' }}
          </view>
        </view>
      </view>
    </van-popup>
  </view>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  listStockApprovalTasks,
  listStockRecords,
  type StockApprovalSubmittedTask,
  type StockRecord,
} from '@/services/stock'

type RecordMode = 'inbound' | 'outbound' | 'package'
type PayloadMap = Record<string, unknown>

interface MoreAction {
  name: string
  key: 'export'
}

interface PendingViewEntry {
  task: StockApprovalSubmittedTask
  date: string
  payloadTitle: string
  supplier: string
  warehouse: string
  recorder: string
  trackingNumber: string
  notes: string
  statusLabel: string
  evidenceCount: number
  items: PayloadMap[]
  itemQuantity: number
  packages: PayloadMap[]
  packageNames: string
  packageQuantity: number
  searchHaystack: string
}

interface ExportFileSystemManager {
  writeFileSync(filePath: string, data: string, encoding: 'utf8'): void
}

interface ExportWechatRuntime {
  env: { USER_DATA_PATH: string }
  getFileSystemManager(): ExportFileSystemManager
}

interface GlobalWithWechat {
  wx?: ExportWechatRuntime
}

const MIN_EXPORT_DATE = '2000-01-01'
const MORE_ACTIONS: MoreAction[] = [{ name: '导出 Excel', key: 'export' }]

const authStore = useAuthStore()
const mode = ref<RecordMode>('inbound')
const records = ref<StockRecord[]>([])
const submittedTasks = ref<StockApprovalSubmittedTask[]>([])
const expandedTaskId = ref('')
const searchKeyword = ref('')
const debouncedKeyword = ref('')
const loading = ref(false)
const hasLoaded = ref(false)
const errorMessage = ref('')
const showMoreActions = ref(false)
const showExportDialog = ref(false)
const exporting = ref(false)
const todayDate = ref(formatDate(new Date()))
const minExportDate = MIN_EXPORT_DATE
const exportStartDate = ref(firstOfMonth(new Date()))
const exportEndDate = ref(todayDate.value)
const moreActions = MORE_ACTIONS

let searchTimer: ReturnType<typeof setTimeout> | undefined

const pageTitle = computed(() =>
  mode.value === 'package' ? '套餐出库' : mode.value === 'inbound' ? '入库' : '出库',
)
const counterpartyLabel = computed(() => (mode.value === 'inbound' ? '供应商' : '客户'))
const normalizedKeyword = computed(() => debouncedKeyword.value.trim().toLocaleLowerCase())

const filteredRecords = computed(() => {
  const keyword = normalizedKeyword.value
  return records.value.filter(
    (record) => matchesRecordMode(record, mode.value) && matchesRecordSearch(record, keyword),
  )
})

const pendingViewList = computed<PendingViewEntry[]>(() => {
  const keyword = normalizedKeyword.value
  return submittedTasks.value
    .filter((task) => task.payload && (task.status === 'pending' || task.status === 'processing'))
    .map((task) => buildPendingViewEntry(task))
    .filter(
      (entry) =>
        matchesPendingMode(entry, mode.value) &&
        (!keyword || entry.searchHaystack.includes(keyword)),
    )
})

const isEmpty = computed(
  () => filteredRecords.value.length === 0 && pendingViewList.value.length === 0,
)

onLoad((options) => {
  if (options?.type === 'outbound' || options?.type === 'package') {
    mode.value = options.type
  } else {
    mode.value = 'inbound'
  }
  uni.setNavigationBarTitle({ title: `${pageTitle.value}记录` })
})

onShow(() => {
  void loadRecords()
})

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

async function loadRecords() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    errorMessage.value = '当前工作空间不可用'
    hasLoaded.value = true
    return
  }
  loading.value = true
  errorMessage.value = ''
  try {
    const [result, approvals] = await Promise.all([
      listStockRecords(tenantId),
      listStockApprovalTasks(tenantId, true),
    ])
    records.value = result.records
    submittedTasks.value = approvals.submittedTasks
    if (
      expandedTaskId.value &&
      !approvals.submittedTasks.some((task) => task.taskId === expandedTaskId.value)
    ) {
      expandedTaskId.value = ''
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载单据失败'
  } finally {
    loading.value = false
    hasLoaded.value = true
  }
}

function createRecord() {
  const url =
    mode.value === 'inbound'
      ? '/pages/stock/inbound/index'
      : mode.value === 'package'
        ? '/pages/stock/outbound/index?mode=package'
        : '/pages/stock/outbound/index'
  uni.navigateTo({ url })
}

function scheduleKeywordUpdate(nextValue: string) {
  searchKeyword.value = nextValue
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    debouncedKeyword.value = nextValue
  }, 150)
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  const value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  scheduleKeywordUpdate(value)
}

function handleSearchClear() {
  if (searchTimer) clearTimeout(searchTimer)
  searchKeyword.value = ''
  debouncedKeyword.value = ''
}

function openRecord(recordId: string) {
  uni.navigateTo({
    url: `/pages/stock/record-detail/index?recordId=${encodeURIComponent(recordId)}`,
  })
}

function matchesRecordMode(record: StockRecord, currentMode: RecordMode) {
  if (currentMode === 'inbound') return record.type === 'inbound'
  if (currentMode === 'package') return record.type === 'outbound' && Boolean(record.packages?.length)
  return record.type === 'outbound' && !record.packages?.length
}

function matchesPendingMode(entry: PendingViewEntry, currentMode: RecordMode) {
  const { type } = entry.task
  if (currentMode === 'inbound') return type === 'inbound'
  if (currentMode === 'package') return type === 'outbound' && entry.packages.length > 0
  return type === 'outbound' && entry.packages.length === 0
}

function matchesRecordSearch(record: StockRecord, keyword: string) {
  if (!keyword) return true
  const itemValues = record.items.flatMap((item) => [
    item.name,
    item.code || '',
    item.skuName || '',
    'batchNo' in item ? item.batchNo || '' : '',
    ...('batchAllocations' in item
      ? (item.batchAllocations || []).map((allocation) => allocation.batchNo)
      : []),
  ])
  return [
    record.recordId,
    record.documentCode || '',
    record.title,
    record.date,
    record.warehouse,
    record.supplier,
    record.recorder,
    record.notes || '',
    ...itemValues,
  ].some((value) => String(value ?? '').toLocaleLowerCase().includes(keyword))
}

function readObjectArray(source: unknown): PayloadMap[] {
  if (!Array.isArray(source)) return []
  return source.filter(
    (entry): entry is PayloadMap =>
      Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry),
  )
}

function readField(map: PayloadMap, key: string) {
  const value = map[key]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

function readAllocations(item: PayloadMap) {
  return readObjectArray(item.batchAllocations)
}

function sumQuantity(entries: PayloadMap[]) {
  return entries.reduce((total, entry) => {
    const quantity = Number(entry.quantity)
    return Number.isFinite(quantity) ? total + quantity : total
  }, 0)
}

function strategyLabel(strategy: string) {
  if (strategy === 'expiry') return '临期优先'
  if (strategy === 'manual') return '手动选择批次'
  return '先进先出'
}

function buildPendingViewEntry(task: StockApprovalSubmittedTask): PendingViewEntry {
  const payload = (task.payload ?? {}) as PayloadMap
  const items = readObjectArray(payload.items)
  const packages = readObjectArray(payload.packages)
  const date = readField(payload, 'date') || formatTimestamp(task.createdAt)
  const payloadTitle = readField(payload, 'title')
  const supplier = readField(payload, 'supplier')
  const warehouse = readField(payload, 'warehouse')
  const recorder = readField(payload, 'recorder')
  const trackingNumber = readField(payload, 'trackingNumber')
  const notes = readField(payload, 'notes')
  const fileIds = payload.imageFileIds
  const packageNames =
    packages
      .map((pkg) => readField(pkg, 'packageName'))
      .filter(Boolean)
      .join('、') || '未设置'

  const itemSearchValues = items.flatMap((item) => [
    readField(item, 'name'),
    readField(item, 'code'),
    readField(item, 'skuName'),
    readField(item, 'batchNo'),
  ])
  const searchHaystack = [
    task.taskId,
    task.title,
    task.status,
    date,
    payloadTitle,
    supplier,
    warehouse,
    recorder,
    trackingNumber,
    notes,
    packageNames,
    ...itemSearchValues,
  ]
    .join('\n')
    .toLocaleLowerCase()

  return {
    task,
    date,
    payloadTitle,
    supplier,
    warehouse,
    recorder,
    trackingNumber,
    notes,
    statusLabel: task.status === 'processing' ? '审批处理中' : '等待审批',
    evidenceCount: Array.isArray(fileIds) ? fileIds.length : 0,
    items,
    itemQuantity: sumQuantity(items),
    packages,
    packageNames,
    packageQuantity: sumQuantity(packages),
    searchHaystack,
  }
}

function packageNames(record: StockRecord) {
  return record.packages?.map((item) => item.packageName).join('、') || '未设置'
}

function packageQuantity(record: StockRecord) {
  return record.packages?.reduce((total, item) => total + item.quantity, 0) || 0
}

function togglePendingDetails(taskId: string) {
  expandedTaskId.value = expandedTaskId.value === taskId ? '' : taskId
}

function formatTimestamp(timestamp: number) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  return Number.isNaN(date.getTime()) ? '' : formatDate(date)
}

function formatDate(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function firstOfMonth(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-01`
}

function handleMoreSelect(event: { detail?: MoreAction }) {
  showMoreActions.value = false
  if (event.detail?.key === 'export') {
    todayDate.value = formatDate(new Date())
    showExportDialog.value = true
  }
}

function closeExportDialog() {
  if (!exporting.value) showExportDialog.value = false
}

function handleExportStartDateChange(event: { detail?: { value?: string } }) {
  const value = event.detail?.value
  if (!value) return
  exportStartDate.value = value
  if (value > exportEndDate.value) exportEndDate.value = value
}

function handleExportEndDateChange(event: { detail?: { value?: string } }) {
  const value = event.detail?.value
  if (!value) return
  exportEndDate.value = value
  if (value < exportStartDate.value) exportStartDate.value = value
}

async function loadAllRecordsForExport() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) throw new Error('当前工作空间不可用')

  const allRecords: StockRecord[] = []
  const seenIds = new Set<string>()
  let page = 1
  let total: number | undefined

  while (total === undefined || allRecords.length < total) {
    const result = await listStockRecords(tenantId, page)
    if (!result.records.length) break
    for (const record of result.records) {
      if (seenIds.has(record.recordId)) {
        throw new Error('完整导出需要更新 stock 云函数，请部署最新版本后重试')
      }
      seenIds.add(record.recordId)
      allRecords.push(record)
    }
    total = result.total
    if (total === undefined && result.records.length < 100) break
    page += 1
  }
  return allRecords
}

function escapeXml(value: unknown) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function buildExcelWorkbook(exportRecords: StockRecord[], currentMode: RecordMode) {
  const columns = [
    '单据编号',
    '单据日期',
    '单据类型',
    '单据标题',
    '仓库',
    currentMode === 'inbound' ? '供应商' : '客户',
    '商品名称',
    '规格',
    '商品编号',
    '单位',
    '数量',
    '批次/生产及有效期',
    '经办人',
    '物流单号',
    '备注',
  ]
  const rows: string[][] = [columns]

  for (const record of exportRecords) {
    const items = record.items.length ? record.items : [undefined]
    for (const item of items) {
      const batchInfo = !item
        ? ''
        : 'batchNo' in item
          ? [
            item.batchNo ? `批次 ${item.batchNo}` : '',
            item.productionDate ? `生产 ${item.productionDate}` : '',
            item.expiryDate ? `到期 ${item.expiryDate}` : '',
          ]
            .filter(Boolean)
            .join('；')
          : 'batchAllocations' in item
            ? item.batchAllocations
              ?.map((allocation) => `${allocation.batchNo || '未编号'} × ${allocation.quantity}`)
              .join('；') || ''
            : ''
      rows.push([
        record.documentCode || record.recordId,
        record.date,
        currentMode === 'package' ? '套餐出库' : record.type === 'inbound' ? '入库' : '出库',
        record.title,
        record.warehouse,
        record.supplier,
        item?.name || '',
        item?.skuName || '',
        item?.code || '',
        item?.unit || '',
        item ? String(item.quantity) : '',
        batchInfo,
        record.recorder,
        record.type === 'outbound' ? record.trackingNumber || '' : '',
        record.notes || '',
      ])
    }
  }

  const xmlRows = rows.map((row, rowIndex) => {
    const styleAttr = rowIndex === 0 ? ' ss:StyleID="Header"' : ''
    const cells = row
      .map((value) => `<Cell${styleAttr}><Data ss:Type="String">${escapeXml(value)}</Data></Cell>`)
      .join('')
    return `<Row>${cells}</Row>`
  })

  const sheetName = escapeXml(
    currentMode === 'package' ? '套餐出库记录' : currentMode === 'inbound' ? '入库记录' : '出库记录',
  )

  return `<?xml version="1.0" encoding="UTF-8"?>
    <?mso-application progid="Excel.Sheet"?>
    <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
      xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
      <Styles>
        <Style ss:ID="Header">
          <Font ss:Bold="1"/>
          <Interior ss:Color="#E5E7EB" ss:Pattern="Solid"/>
        </Style>
      </Styles>
      <Worksheet ss:Name="${sheetName}">
        <Table>${xmlRows.join('')}</Table>
      </Worksheet>
    </Workbook>`
}

async function exportRecords() {
  if (exporting.value) return
  if (exportStartDate.value > exportEndDate.value) {
    uni.showToast({ title: '开始日期不能晚于结束日期', icon: 'none' })
    return
  }

  exporting.value = true
  try {
    const currentMode = mode.value
    const allRecords = await loadAllRecordsForExport()
    const matchingRecords = allRecords
      .filter(
        (record) =>
          matchesRecordMode(record, currentMode) &&
          record.date >= exportStartDate.value &&
          record.date <= exportEndDate.value,
      )
      .sort((left, right) => left.date.localeCompare(right.date))

    if (matchingRecords.length === 0) {
      uni.showToast({ title: '所选日期范围内没有记录', icon: 'none' })
      return
    }

    const runtime = (globalThis as GlobalWithWechat).wx
    if (!runtime) throw new Error('当前微信环境不支持导出文件')

    const prefix =
      currentMode === 'package' ? '套餐出库' : currentMode === 'inbound' ? '入库' : '出库'
    const safeFileName = `${prefix}记录_${exportStartDate.value}_${exportEndDate.value}`.replace(
      /[^a-zA-Z0-9_\-\u4e00-\u9fa5]/g,
      '_',
    )
    const filePath = `${runtime.env.USER_DATA_PATH}/${safeFileName}.xls`
    runtime.getFileSystemManager().writeFileSync(
      filePath,
      buildExcelWorkbook(matchingRecords, currentMode),
      'utf8',
    )
    showExportDialog.value = false
    uni.openDocument({
      filePath,
      fileType: 'xls',
      showMenu: true,
      success: () => uni.showToast({ title: 'Excel 已导出', icon: 'success' }),
      fail: (error) => {
        console.error('打开导出的 Excel 失败', error)
        uni.showToast({ title: '文件已生成，但打开失败', icon: 'none' })
      },
    })
  } catch (error) {
    console.error('导出库存记录失败', error)
    uni.showToast({
      title: error instanceof Error ? error.message : '导出失败，请重试',
      icon: 'none',
    })
  } finally {
    exporting.value = false
  }
}
</script>

<style scoped>
.records-page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(140rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.records-toolbar {
  display: flex;
  align-items: stretch;
  gap: 12rpx;
  margin: 0 0 20rpx;
}

.records-search {
  flex: 1 1 auto;
  width: 0;
  min-width: 0;
}

.records-toolbar :deep(.van-search) {
  width: 100%;
  height: 76rpx;
  padding: 0;
}

.records-toolbar :deep(.van-search__content) {
  height: 100%;
  box-sizing: border-box;
  border: 1rpx solid #e4e4e7;
  border-radius: 16rpx;
  background: #ffffff;
}

.more-button {
  width: 76rpx;
  height: 76rpx;
  flex: 0 0 76rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1rpx solid #e5e7eb;
  border-radius: 16rpx;
  background: #ffffff;
  box-sizing: border-box;
}

.more-button--hover {
  background: #f3f4f6;
}

.export-dialog {
  width: 620rpx;
  padding: 36rpx 30rpx 28rpx;
  box-sizing: border-box;
  border-radius: 20rpx;
  background: #ffffff;
}

.export-title,
.export-description {
  display: block;
  text-align: center;
}

.export-title {
  color: #18181b;
  font-size: 32rpx;
  font-weight: 650;
}

.export-description {
  margin: 12rpx 0 28rpx;
  color: #71717a;
  font-size: 24rpx;
}

.export-date-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 14rpx;
  padding: 20rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 12rpx;
}

.export-date-label {
  color: #52525b;
  font-size: 25rpx;
}

.export-date-value {
  min-width: 220rpx;
  color: #18181b;
  font-size: 25rpx;
  text-align: right;
}

.export-actions {
  display: flex;
  gap: 16rpx;
  margin-top: 32rpx;
}

.export-button {
  flex: 1;
  padding: 20rpx 0;
  border-radius: 12rpx;
  font-size: 26rpx;
  text-align: center;
}

.export-button--cancel {
  color: #3f3f46;
  background: #f4f4f5;
}

.export-button--confirm {
  color: #ffffff;
  background: #18181b;
}

.export-button--confirm.is-exporting {
  opacity: 0.6;
}

.record-content,
.record-section {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.record-section-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 650;
}

.record-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.record-card,
.state-card {
  padding: 24rpx;
  border: 1rpx solid #e8ebef;
  border-radius: 16rpx;
  background: #ffffff;
}

.record-card--hover {
  background: #f9fafb;
}

.record-header,
.record-title-row {
  display: flex;
  align-items: center;
}

.record-header {
  justify-content: space-between;
  gap: 16rpx;
  padding-bottom: 18rpx;
  border-bottom: 1rpx solid #f0f1f3;
}

.record-title-row {
  min-width: 0;
  gap: 12rpx;
}

.record-kind {
  flex-shrink: 0;
  padding: 6rpx 12rpx;
  border-radius: 8rpx;
  color: #0d9488;
  background: #e7f7f4;
  font-size: 22rpx;
  font-weight: 600;
}

.record-kind.outbound {
  color: #1684fc;
  background: #edf5ff;
}

.record-kind.pending {
  color: #b45309;
  background: #fff7ed;
}

.pending-record-card--expanded {
  border-color: #fed7aa;
}

.pending-status {
  color: #b45309;
  font-size: 22rpx;
  font-weight: 600;
}

.pending-error {
  color: #b45309;
  font-size: 22rpx;
  line-height: 1.5;
}

.pending-detail-hint {
  margin-top: 12rpx;
  color: #b45309;
  font-size: 22rpx;
  text-align: right;
}

.pending-details {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  margin-top: 14rpx;
  padding: 18rpx;
  border-radius: 12rpx;
  background: #fffaf5;
}

.pending-detail-fields,
.pending-detail-section {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.pending-detail-row {
  display: flex;
  justify-content: space-between;
  gap: 20rpx;
}

.pending-detail-label,
.pending-detail-value,
.pending-detail-item-meta {
  color: #6b7280;
  font-size: 22rpx;
  line-height: 1.5;
}

.pending-detail-value {
  color: #374151;
  text-align: right;
  word-break: break-all;
}

.pending-detail-title {
  color: #374151;
  font-size: 23rpx;
  font-weight: 650;
}

.pending-detail-item {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 12rpx 14rpx;
  border-radius: 10rpx;
  background: #ffffff;
}

.pending-detail-item-title {
  color: #1f2937;
  font-size: 23rpx;
  font-weight: 600;
}

.record-title,
.record-date {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.record-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}

.record-date {
  flex-shrink: 0;
  color: #8b929c;
  font-size: 22rpx;
}

.record-body {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding-top: 16rpx;
}

.record-line {
  color: #6b7280;
  font-size: 24rpx;
}

.state-card {
  min-height: 260rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #8b929c;
  font-size: 25rpx;
}

.state-message,
.empty-title,
.empty-description {
  display: block;
  text-align: center;
}

.empty-title {
  color: #6b7280;
  font-size: 28rpx;
  font-weight: 600;
}

.empty-description {
  margin-top: 10rpx;
  color: #9ca3af;
  font-size: 24rpx;
}

.retry-button {
  margin-top: 18rpx;
  padding: 12rpx 28rpx;
  border-radius: 12rpx;
  color: #ffffff;
  background: #1f2937;
}

.records-fab {
  position: fixed;
  right: 28rpx;
  bottom: calc(28rpx + env(safe-area-inset-bottom));
  z-index: 20;
  width: 96rpx;
  height: 96rpx;
  border: 1rpx solid #1f2937;
  border-radius: 16rpx;
  color: #ffffff;
  background: #1f2937;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8rpx 20rpx rgba(31, 41, 55, 0.18);
}

.records-fab--hover {
  background: #374151;
}

.records-fab-plus {
  font-size: 52rpx;
  line-height: 1;
}
</style>
