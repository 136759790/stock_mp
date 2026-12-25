<template>
  <view class="page">
    <view v-if="loading" class="state-card">
      <text>正在加载单据详情...</text>
    </view>
    <view v-else-if="errorMessage" class="state-card">
      <text class="state-error">{{ errorMessage }}</text>
      <view class="retry-button" @click="retryLoadRecord">重试</view>
    </view>

    <template v-else-if="record">
      <view class="summary-card">
        <view class="summary-header">
          <view class="record-kind" :class="record.type">
            {{ record.type === 'inbound' ? '入库' : record.type === 'outbound' ? '出库' : '调拨' }}
          </view>
          <text class="record-status">{{ statusLabel }}</text>
        </view>
        <text class="record-title">{{ record.title || '未命名单据' }}</text>
        <text class="record-total">共 {{ record.items.length }} 种商品 · {{ record.totalQuantity }} 件</text>
      </view>

      <view class="section-card">
        <text class="section-title">单据信息</text>
        <view class="info-row">
          <text class="info-label">单据日期</text>
          <text class="info-value">{{ record.date || '未设置' }}</text>
        </view>
        <view v-if="record.type !== 'transfer'" class="info-row">
          <text class="info-label">{{ record.type === 'inbound' ? '供应商' : '客户' }}</text>
          <text class="info-value">{{ record.supplier || '未设置' }}</text>
        </view>
        <view v-if="record.type !== 'transfer'" class="info-row">
          <text class="info-label">{{ record.type === 'inbound' ? '存储仓库' : '出货仓库' }}</text>
          <text class="info-value">{{ record.warehouse || '未设置' }}</text>
        </view>
        <view v-else class="info-row">
          <text class="info-label">调拨仓库</text>
          <text class="info-value">
            {{ record.sourceWarehouse || record.warehouse || '未设置' }} → {{ record.destinationWarehouse || '未设置' }}
          </text>
        </view>
        <view v-if="record.type === 'outbound' && record.trackingNumber" class="info-row">
          <text class="info-label">快递单号</text>
          <view class="tracking-action" hover-class="tracking-action--hover" @click="openTrackingQuery">
            <view class="tracking-copy">
              <text class="tracking-number">{{ record.trackingNumber }}</text>
            </view>
            <van-icon name="arrow" size="14px" color="#1684fc" />
          </view>
        </view>
        <view class="info-row">
          <text class="info-label">记录人</text>
          <text class="info-value">{{ record.recorder || '未设置' }}</text>
        </view>
        <view class="info-row">
          <text class="info-label">创建时间</text>
          <text class="info-value">{{ formatTimestamp(record.createdAt) }}</text>
        </view>
      </view>

      <view v-if="record.type === 'outbound' && record.packages?.length" class="section-card">
        <view class="section-header">
          <text class="section-title">套餐明细</text>
          <text class="section-count">{{ record.packages.length }} 种</text>
        </view>
        <view v-for="(packageLine, index) in record.packages" :key="packageLine.packageId"
          class="package-record-row" :class="{ 'has-divider': index < record.packages.length - 1 }">
          <view class="package-record-copy">
            <text class="package-record-name">{{ packageLine.packageName }}</text>
            <text class="package-record-code">包裹码：{{ packageLine.packageCode || '未设置' }}</text>
          </view>
          <text class="package-record-quantity">{{ packageLine.quantity }} 套</text>
        </view>
      </view>

      <view class="section-card">
        <view class="section-header">
          <text class="section-title">货物明细</text>
          <text class="section-count">{{ record.items.length }} 种</text>
        </view>

        <view v-for="(item, index) in detailItems" :key="`${item.productId}::${item.skuId || ''}`"
          class="item-card" :class="{ 'has-divider': index < detailItems.length - 1 }">
          <view class="item-header">
            <view class="item-title-wrap">
              <text class="item-name">{{ item.name }}</text>
              <text v-if="item.skuName && item.skuName !== '默认'" class="item-sku">{{ item.skuName }}</text>
            </view>
            <text class="item-quantity">{{ item.quantity }}{{ item.unit ? ` ${item.unit}` : ' 件' }}</text>
          </view>
          <text class="item-code">编号：{{ item.code || '未设置' }}</text>

          <template v-if="record.type === 'inbound'">
            <view v-if="item.batchNo" class="item-info-row">
              <text class="item-info-label">批次</text>
              <text class="item-info-value">{{ item.batchNo }}</text>
            </view>
            <view v-if="item.locationName" class="item-info-row">
              <text class="item-info-label">库位</text>
              <text class="item-info-value">{{ item.locationName }}</text>
            </view>
            <view v-if="item.productionDate" class="item-info-row">
              <text class="item-info-label">生产日期</text>
              <text class="item-info-value">{{ item.productionDate }}</text>
            </view>
            <view v-if="item.expiryDate" class="item-info-row">
              <text class="item-info-label">到期日期</text>
              <text class="item-info-value">{{ item.expiryDate }}</text>
            </view>
          </template>
          <template v-else-if="record.type === 'outbound'">
            <view class="item-info-row">
              <text class="item-info-label">出库策略</text>
              <text class="item-info-value">{{ outboundStrategyLabel(item.outboundStrategy) }}</text>
            </view>
            <view v-for="allocation in item.batchAllocations || []" :key="allocation.batchId" class="item-info-row">
              <text class="item-info-label">
                {{ allocation.locationName ? `${allocation.locationName} · ${allocation.batchNo || '未编号'}` : `批次 ${allocation.batchNo || '未编号'}` }}
              </text>
              <text class="item-info-value">{{ allocation.quantity }} 件</text>
            </view>
          </template>
          <template v-else>
            <view v-for="allocation in item.batchAllocations || []" :key="allocation.destinationBatchId || allocation.batchId" class="item-info-row">
              <text class="item-info-label">
                {{ allocation.batchNo || '未编号' }}
              </text>
              <text class="item-info-value">
                {{ allocation.sourceLocationName || allocation.locationName || '未分配库位' }} → {{ allocation.destinationLocationName || '未分配库位' }} · {{ allocation.quantity }} 件
              </text>
            </view>
          </template>
        </view>
      </view>

      <view v-if="record.notes" class="section-card">
        <text class="section-title">备注信息</text>
        <text class="notes">{{ record.notes }}</text>
      </view>

      <view v-if="evidenceUrls.length" class="section-card">
        <text class="section-title">图片凭证</text>
        <view class="image-grid">
          <image v-for="(url, index) in evidenceUrls" :key="url" class="evidence-image" :src="url"
            mode="aspectFill" @click="previewEvidence(index)" />
        </view>
      </view>
    </template>

    <view v-if="record && !loading && !publicView" class="footer-bar">
      <view
        class="footer-button"
        :class="{ 'is-disabled': printing }"
        hover-class="footer-button--hover"
        @click="exportAndOpenPdf"
      >
        <text>{{ printing ? '生成中...' : '打印' }}</text>
      </view>
      <view
        v-if="!shareToken"
        class="footer-button share-button"
        :class="{ 'is-disabled': sharePreparing }"
        hover-class="footer-button--hover"
        @click="enableShare"
      >
        <van-icon name="share" size="18px" color="#1f2937" />
        <text>{{ sharePreparing ? '准备中...' : '分享' }}</text>
      </view>
      <button v-else class="footer-button share-button" open-type="share">
        <van-icon name="share" size="18px" color="#1f2937" />
        <text>分享</text>
      </button>
      <view class="footer-button" hover-class="footer-button--hover" @click="showMoreSheet = true">
        <van-icon name="ellipsis" size="18px" color="#1f2937" />
        <text>更多</text>
      </view>
    </view>

    <van-action-sheet v-if="!publicView" :show="showMoreSheet" :actions="moreActions" cancel-text="取消"
      close-on-click-action close-on-click-overlay @select="handleMoreSelect"
      @close="showMoreSheet = false" @cancel="showMoreSheet = false" />
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { cloudService } from '@/services/CloudService'
import {
  createStockRecordShare,
  getPublicStockDocument,
  getStockRecord,
  getStockDocumentMiniCode,
  getStockPrintSettings,
  getSharedStockRecord,
  type OutboundStrategy,
  type StockBatchAllocation,
  type StockRecord,
  revokeStockRecordShare,
} from '@/services/stock'
import {
  guideToStockPrintSettings,
  openStockDocumentPrint,
} from '@/utils/stock-document-print'

interface DetailItem {
  productId: string
  skuId?: string
  skuName?: string
  name: string
  code?: string
  unit?: string
  quantity: number
  batchNo?: string
  locationId?: string
  locationName?: string
  productionDate?: string
  expiryDate?: string
  outboundStrategy?: OutboundStrategy
  batchAllocations?: StockBatchAllocation[]
}

interface MoreAction {
  name: string
  key: 'copySummary' | 'createAnother' | 'viewRecords' | 'enableShare' | 'revokeShare' | 'printSettings'
}

const authStore = useAuthStore()
const recordId = ref('')
const shareToken = ref('')
const publicDocumentCode = ref('')
const publicView = ref(false)
const record = ref<StockRecord | null>(null)
const evidenceUrls = ref<string[]>([])
const loading = ref(false)
const errorMessage = ref('')
const showMoreSheet = ref(false)
const printing = ref(false)
const sharePreparing = ref(false)
const isSharedView = computed(() => Boolean(shareToken.value) || publicView.value)
const canManageShareLinks = computed(() =>
  ['admin', 'owner', 'operator'].includes(authStore.currentTenant?.role || ''),
)

const statusLabel = computed(() => {
  if (!record.value) return ''
  return record.value.status === 'completed' ? '已完成' : record.value.status
})

const detailItems = computed<DetailItem[]>(() => {
  if (!record.value) return []
  if (record.value.type === 'inbound') {
    return record.value.items.map((item) => ({
      productId: item.productId,
      skuId: item.skuId,
      skuName: item.skuName,
      name: item.name,
      code: item.code,
      unit: item.unit,
      quantity: item.quantity,
      batchNo: item.batchNo,
      locationId: item.locationId,
      locationName: item.locationName,
      productionDate: item.productionDate,
      expiryDate: item.expiryDate,
    }))
  }
  return record.value.items.map((item) => ({
    productId: item.productId,
    skuId: item.skuId,
    skuName: item.skuName,
    name: item.name,
    code: item.code,
    unit: item.unit,
    quantity: item.quantity,
    outboundStrategy: item.outboundStrategy,
    batchAllocations: item.batchAllocations,
  }))
})

const moreActions = computed<MoreAction[]>(() => {
  const actions: MoreAction[] = [{ name: '复制单据摘要', key: 'copySummary' }]
  if (!isSharedView.value) {
    actions.push({
      name: record.value?.type === 'outbound'
        ? '再开一张出库单'
        : record.value?.type === 'transfer'
          ? '再开一张调拨单'
          : '再开一张入库单',
      key: 'createAnother',
    })
    if (shareToken.value) {
      if (canManageShareLinks.value) {
        actions.push({ name: '关闭链接分享', key: 'revokeShare' })
      }
    } else {
      actions.push({ name: '开启链接分享', key: 'enableShare' })
    }
    actions.push({ name: '打印设置', key: 'printSettings' })
    actions.push({ name: '返回单据列表', key: 'viewRecords' })
  }
  return actions
})

onLoad((options) => {
  const scene = decodeMiniCodeScene(options?.scene)
  recordId.value = typeof options?.recordId === 'string' ? options.recordId : ''
  shareToken.value = typeof options?.shareToken === 'string' ? options.shareToken : ''
  publicDocumentCode.value = ''
  publicView.value = false
  if (recordId.value || shareToken.value) {
    void loadRecord()
  } else if (scene.startsWith('R')) {
    publicDocumentCode.value = scene
    publicView.value = true
    void loadPublicRecord(scene)
  } else {
    void loadRecord()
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

function retryLoadRecord() {
  if (publicView.value && publicDocumentCode.value) {
    void loadPublicRecord(publicDocumentCode.value)
  } else {
    void loadRecord()
  }
}

async function loadPublicRecord(code: string) {
  loading.value = true
  errorMessage.value = ''
  try {
    const target = await getPublicStockDocument(code)
    if (target.kind !== 'record') throw new Error('二维码未关联到库存单据')
    record.value = target.record
    recordId.value = target.record.recordId
    await loadEvidenceUrls(target.record.imageFileIds || [])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载公开单据失败'
  } finally {
    loading.value = false
  }
}

onShareAppMessage(() => ({
  title: record.value
    ? `${record.value.type === 'inbound' ? '入库' : record.value.type === 'outbound' ? '出库' : '调拨'}单据详情`
    : '库存单据详情',
  path: `/pages/stock/record-detail/index?recordId=${encodeURIComponent(recordId.value)}&shareToken=${encodeURIComponent(shareToken.value)}`,
}))

async function loadRecord() {
  if (loading.value) return
  const tenantId = authStore.currentTenant?.tenantId
  if ((!tenantId && !shareToken.value) || (!recordId.value && !shareToken.value)) {
    errorMessage.value = '单据或当前工作空间无效'
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    let found: StockRecord
    if (shareToken.value) {
      const result = await getSharedStockRecord(recordId.value, shareToken.value)
      found = result.record
    } else {
      const result = await getStockRecord(tenantId!, recordId.value)
      found = result.record
      recordId.value = found.recordId
    }
    record.value = found
    recordId.value = found.recordId
    if (!shareToken.value) {
      await ensureShareToken(tenantId!)
    }
    await loadEvidenceUrls(found.imageFileIds || [])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载单据详情失败'
  } finally {
    loading.value = false
  }
}

async function loadEvidenceUrls(fileIds: string[]) {
  const results = await Promise.allSettled(
    fileIds.map((fileId) => cloudService.getTempFileURL(fileId)),
  )
  evidenceUrls.value = results.flatMap((result) =>
    result.status === 'fulfilled' && result.value ? [result.value] : [],
  )
  const failures = results.filter((result) => result.status === 'rejected')
  if (failures.length) {
    failures.forEach((result) => {
      if (result.status === 'rejected') console.error('加载单据图片凭证失败', result.reason)
    })
    uni.showToast({ title: '部分图片凭证加载失败', icon: 'none' })
  }
}

function outboundStrategyLabel(strategy?: OutboundStrategy) {
  if (strategy === 'manual') return '手动批次'
  if (strategy === 'expiry') return '先到期先出'
  return '先进先出'
}

function openTrackingQuery() {
  if (record.value?.type !== 'outbound' || !record.value.trackingNumber) return
  const trackingNumber = record.value.trackingNumber.trim()
  if (!trackingNumber) return

  uni.navigateToMiniProgram({
    appId: 'wx6885acbedba59c14',
    path: `pages/result/result?nu=${encodeURIComponent(trackingNumber)}&querysource=third_xcx`,
    fail: (error) => {
      if (!error.errMsg?.toLowerCase().includes('cancel')) {
        console.error('打开快递100查询失败', error)
        uni.showToast({ title: '无法打开快递100，请稍后重试', icon: 'none' })
      }
    },
  })
}

function formatTimestamp(timestamp: number) {
  if (!timestamp) return '未记录'
  const value = new Date(timestamp)
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}`
}

function previewEvidence(index: number) {
  uni.previewImage({ urls: evidenceUrls.value, current: evidenceUrls.value[index] })
}

function summaryText() {
  if (!record.value) return ''
  const typeLabel =
    record.value.type === 'inbound'
      ? '入库'
      : record.value.type === 'outbound'
        ? '出库'
        : '调拨'
  const itemLines = detailItems.value.map((item) => {
    const sku = item.skuName && item.skuName !== '默认' ? `（${item.skuName}）` : ''
    const unit = item.unit ? ` ${item.unit}` : ' 件'
    const allocations = item.batchAllocations?.length
      ? `，批次：${item.batchAllocations.map((allocation) => `${allocation.batchNo}×${allocation.quantity}`).join('、')}`
      : ''
    return `- ${item.name}${sku} × ${item.quantity}${unit}${allocations}`
  })
  const packageLines = record.value.type === 'outbound'
    ? (record.value.packages || []).map(
        (item) => `- 套餐：${item.packageName} × ${item.quantity} 套（${item.packageCode || '无包裹码'}）`,
      )
    : []
  return [
    `${typeLabel}单据：${record.value.title}`,
    `单号：${record.value.recordId}`,
    `日期：${record.value.date || '未设置'}`,
    ...(record.value.type === 'transfer'
      ? [`调拨仓库：${record.value.sourceWarehouse || record.value.warehouse || '未设置'} → ${record.value.destinationWarehouse || '未设置'}`]
      : [
          `${record.value.type === 'inbound' ? '供应商' : '客户'}：${record.value.supplier || '未设置'}`,
          `仓库：${record.value.warehouse || '未设置'}`,
        ]),
    `记录人：${record.value.recorder || '未设置'}`,
    record.value.type === 'outbound' && record.value.trackingNumber
      ? `快递单号：${record.value.trackingNumber}`
      : '',
    ...packageLines,
    ...itemLines,
    record.value.notes ? `备注：${record.value.notes}` : '',
  ].filter(Boolean).join('\n')
}

function copySummary() {
  const text = summaryText()
  if (!text) return
  uni.setClipboardData({
    data: text,
    success: () => uni.showToast({ title: '单据摘要已复制', icon: 'success' }),
    fail: (error) => {
      console.error('复制单据摘要失败', error)
      uni.showToast({ title: '复制失败，请重试', icon: 'none' })
    },
  })
}

function xmlEscape(value: unknown) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function excelCell(value: unknown, style: string, mergeAcross = 0) {
  const merge = mergeAcross ? ` ss:MergeAcross="${mergeAcross}"` : ''
  return `<Cell ss:StyleID="${style}"${merge}><Data ss:Type="String">${xmlEscape(value)}</Data></Cell>`
}

function excelRow(cells: string[], height = 24) {
  return `<Row ss:AutoFitHeight="1" ss:Height="${height}">${cells.join('')}</Row>`
}

function buildTriplicateWorkbook() {
  if (!record.value) return ''
  const isInbound = record.value.type === 'inbound'
  const isTransfer = record.value.type === 'transfer'
  const transferRecord = record.value.type === 'transfer' ? record.value : undefined
  const typeLabel = isInbound ? '入库单' : isTransfer ? '调拨单' : '出库单'
  const partnerLabel = isInbound ? '供应商' : isTransfer ? '调出仓库' : '客户'
  const thirdSignature = isInbound
    ? '供应商签收：________'
    : isTransfer
      ? '调入仓库签收：________'
      : '客户签收：________'
  const columns = [
    '<Column ss:Width="40"/>',
    '<Column ss:Width="140"/>',
    '<Column ss:Width="90"/>',
    '<Column ss:Width="90"/>',
    '<Column ss:Width="55"/>',
    '<Column ss:Width="60"/>',
    '<Column ss:Width="170"/>',
  ]
  const rows: string[] = []

  for (let copyIndex = 0; copyIndex < 3; copyIndex += 1) {
    rows.push(excelRow([excelCell(typeLabel, 'Title', 6)], 34))
    rows.push(excelRow([
      excelCell('单号', 'Label'),
      excelCell(record.value.recordId, 'Value', 1),
      excelCell('日期', 'Label'),
      excelCell(record.value.date || '', 'Value', 2),
    ]))
    rows.push(excelRow([
      excelCell(partnerLabel, 'Label'),
      excelCell(
        isTransfer
          ? transferRecord?.sourceWarehouse || record.value.warehouse || ''
          : record.value.supplier || '',
        'Value',
        1,
      ),
      excelCell(isTransfer ? '调入仓库' : '仓库', 'Label'),
      excelCell(
        isTransfer
          ? transferRecord?.destinationWarehouse || ''
          : record.value.warehouse || '',
        'Value',
        2,
      ),
    ]))
    rows.push(excelRow([
      excelCell('记录人', 'Label'),
      excelCell(record.value.recorder || '', 'Value', 5),
    ]))
    rows.push(excelRow([
      excelCell('序号', 'Header'),
      excelCell('商品名称', 'Header'),
      excelCell('规格', 'Header'),
      excelCell('商品编号', 'Header'),
      excelCell('单位', 'Header'),
      excelCell('数量', 'Header'),
      excelCell(isInbound ? '批次/有效期' : '批次', 'Header'),
    ]))
    detailItems.value.forEach((item, index) => {
      const batchInfo = isInbound
        ? [
          item.batchNo ? `批次 ${item.batchNo}` : '',
          item.productionDate ? `生产 ${item.productionDate}` : '',
          item.expiryDate ? `到期 ${item.expiryDate}` : '',
        ]
          .filter(Boolean)
          .join('；')
        : (item.batchAllocations || [])
          .map((allocation) => `${allocation.batchNo || '未编号'} × ${allocation.quantity}`)
          .join('；')
      rows.push(excelRow([
        excelCell(index + 1, 'Cell'),
        excelCell(item.name, 'Cell'),
        excelCell(item.skuName === '默认' ? '' : item.skuName || '', 'Cell'),
        excelCell(item.code || '', 'Cell'),
        excelCell(item.unit || '', 'Cell'),
        excelCell(item.quantity, 'Cell'),
        excelCell(batchInfo, 'Cell'),
      ], 28))
    })
    rows.push(excelRow([
      excelCell('备注', 'Label'),
      excelCell(record.value.notes || '', 'Value', 5),
    ], 32))
    rows.push(excelRow([
      excelCell('经办人：________', 'Signature', 1),
      excelCell('复核人：________', 'Signature', 1),
      excelCell(thirdSignature, 'Signature', 2),
    ], 30))
    if (copyIndex < 2) rows.push(excelRow([excelCell('', 'Spacer', 6)], 16))
  }

  const styles = `
    <Styles>
      <Style ss:ID="Default" ss:Name="Normal">
        <Alignment ss:Vertical="Center" ss:WrapText="1"/>
        <Font ss:FontName="宋体" ss:Size="10"/>
      </Style>
      <Style ss:ID="Title">
        <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
        <Font ss:FontName="宋体" ss:Size="16" ss:Bold="1"/>
        <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/></Borders>
      </Style>
      <Style ss:ID="Label">
        <Alignment ss:Vertical="Center"/>
        <Font ss:FontName="宋体" ss:Size="10" ss:Bold="1"/>
        <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/></Borders>
      </Style>
      <Style ss:ID="Value">
        <Alignment ss:Vertical="Center" ss:WrapText="1"/>
        <Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/></Borders>
      </Style>
      <Style ss:ID="Header">
        <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
        <Font ss:FontName="宋体" ss:Size="10" ss:Bold="1"/>
        <Interior ss:Color="#E5E7EB" ss:Pattern="Solid"/>
        <Borders>
          <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
          <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/>
          <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/>
          <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/>
        </Borders>
      </Style>
      <Style ss:ID="Cell">
        <Alignment ss:Vertical="Center" ss:WrapText="1"/>
        <Borders>
          <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
          <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/>
          <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/>
          <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/>
        </Borders>
      </Style>
      <Style ss:ID="Signature">
        <Alignment ss:Vertical="Center"/>
        <Font ss:FontName="宋体" ss:Size="10"/>
      </Style>
      <Style ss:ID="Spacer"/>
    </Styles>`
  return `<?xml version="1.0" encoding="UTF-8"?>
    <?mso-application progid="Excel.Sheet"?>
    <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
      xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:x="urn:schemas-microsoft-com:office:excel"
      xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
      ${styles}
      <Worksheet ss:Name="三联单">
        <Table ss:ExpandedColumnCount="7" ss:ExpandedRowCount="${rows.length}" x:FullColumns="1" x:FullRows="1">
          ${columns.join('')}
          ${rows.join('')}
        </Table>
        <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
          <PageSetup>
            <Layout x:Orientation="Landscape" x:CenterHorizontal="1"/>
            <PageMargins x:Bottom="0.35" x:Left="0.35" x:Right="0.35" x:Top="0.35"/>
          </PageSetup>
          <FitToPage/>
          <FitWidth>1</FitWidth>
          <Print>
            <ValidPrinterInfo/>
            <PaperSizeIndex>9</PaperSizeIndex>
            <HorizontalResolution>600</HorizontalResolution>
            <VerticalResolution>600</VerticalResolution>
          </Print>
          <Selected/>
          <ProtectObjects>False</ProtectObjects>
          <ProtectScenarios>False</ProtectScenarios>
        </WorksheetOptions>
      </Worksheet>
    </Workbook>`
}

async function exportAndOpenPdf() {
  if (!record.value || printing.value) return
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    uni.showToast({ title: '请登录并选择工作空间后再打印', icon: 'none' })
    return
  }
  printing.value = true
  try {
    const currentRecord = record.value
    const printSettingsResult = await getStockPrintSettings(tenantId)
    if (!printSettingsResult.settings) {
      guideToStockPrintSettings()
      return
    }
    const printSettings = printSettingsResult.settings
    const paperFormat = printSettings.paperFormatByType[currentRecord.type]
    let documentCode = currentRecord.documentCode || ''
    let fileId = ''
    if (paperFormat === 'form-241x140' || !documentCode) {
      const miniCode = await getStockDocumentMiniCode(
        tenantId,
        'stock-record',
        currentRecord.recordId,
      )
      documentCode = miniCode.documentCode
      fileId = miniCode.fileId
    }
    const typeLabel =
      currentRecord.type === 'inbound'
        ? '入库单'
        : currentRecord.type === 'outbound'
          ? '出库单'
          : '调拨单'
    const isReceiptFormat =
      paperFormat === 'receipt-58' || paperFormat === 'receipt-88'
    const rows = detailItems.value.map((item, index) => {
      const batchInfo =
        isReceiptFormat
          ? item.expiryDate ? `有效期 ${item.expiryDate}` : ''
          : currentRecord.type === 'inbound'
            ? [
                item.batchNo ? `批次 ${item.batchNo}` : '',
                item.productionDate ? `生产 ${item.productionDate}` : '',
                item.expiryDate ? `有效期 ${item.expiryDate}` : '',
              ].filter(Boolean).join('；')
            : (item.batchAllocations || [])
                .map((allocation) => `${allocation.batchNo || '未编号'} × ${allocation.quantity}`)
                .join('；')
      return [
        String(index + 1),
        item.name,
        item.skuName === '默认' ? '' : item.skuName || '',
        item.code || '',
        item.unit || '',
        String(item.quantity),
        batchInfo,
      ]
    })
    const warehouse =
      currentRecord.type === 'transfer'
        ? `${currentRecord.sourceWarehouse || currentRecord.warehouse} → ${currentRecord.destinationWarehouse}`
        : currentRecord.warehouse
    const counterparty =
      currentRecord.type === 'inbound'
        ? `供应商：${currentRecord.supplier || '未设置'}`
        : currentRecord.type === 'outbound'
          ? `客户：${currentRecord.supplier || '未设置'}`
          : '业务类型：仓库调拨'
    openStockDocumentPrint(
      {
        title: typeLabel,
        companyName: authStore.currentTenant?.tenantName || '',
        documentCode,
        date: currentRecord.date || '',
        paperFormat,
        metaRows: [
          ...(
            currentRecord.type !== 'inbound' || !isReceiptFormat
              ? [{ label: '单号', value: currentRecord.recordId }]
              : []
          ),
          { label: '日期', value: currentRecord.date || '未设置' },
          { label: '仓库', value: warehouse || '未设置' },
          ...(
            currentRecord.type === 'inbound' && isReceiptFormat
              ? [{ label: '供应商', value: currentRecord.supplier || '未设置' }]
              : currentRecord.type === 'outbound' && isReceiptFormat
                ? [{ label: '客户', value: currentRecord.supplier || '未设置' }]
              : [{ label: '往来信息', value: counterparty }]
          ),
          { label: '记录人', value: currentRecord.recorder || '未设置' },
          ...(
            (currentRecord.type !== 'inbound' && currentRecord.type !== 'outbound') || !isReceiptFormat
              ? [{ label: '创建时间', value: formatTimestamp(currentRecord.createdAt) }]
              : []
          ),
          ...(
            isReceiptFormat
              ? []
              : currentRecord.type === 'outbound' && currentRecord.trackingNumber
                ? [{ label: '快递单号', value: currentRecord.trackingNumber }]
                : []
          ),
          ...(currentRecord.type === 'outbound' && currentRecord.packages?.length
            ? [{
                label: '套餐明细',
                value: currentRecord.packages
                  .map((item) => `${item.packageName} × ${item.quantity}`)
                  .join('、'),
              }]
            : []),
        ],
        columns: [
          { label: '序号', weight: 5 },
          { label: '商品名称', weight: 25 },
          { label: '规格', weight: 15 },
          { label: '商品编号', weight: 17 },
          { label: '单位', weight: 8 },
          { label: '数量', weight: 8 },
          { label: '批次/有效期', weight: 22 },
        ],
        rows,
        notes: currentRecord.notes || '',
        signatures: [
          '经办人',
          '复核人',
          currentRecord.type === 'inbound'
            ? '供应商签收'
            : currentRecord.type === 'outbound'
              ? '客户签收'
              : '调入仓库签收',
        ],
      },
      fileId,
    )
  } catch (error) {
    console.error('生成库存单据 PDF 失败', error)
    uni.showToast({ title: error instanceof Error ? error.message : '生成 PDF 失败', icon: 'none' })
  } finally {
    printing.value = false
  }
}

function handleMoreSelect(event: { detail?: MoreAction }) {
  const key = event.detail?.key
  showMoreSheet.value = false
  if (key === 'copySummary') {
    copySummary()
  } else if (key === 'createAnother') {
    if (!record.value) return
    uni.navigateTo({
      url: record.value.type === 'outbound'
        ? '/pages/stock/outbound/index'
        : record.value.type === 'transfer'
          ? '/pages/stock/transfer/create/index'
          : '/pages/stock/inbound/index',
    })
  } else if (key === 'viewRecords') {
    uni.navigateBack({
      fail: () => uni.switchTab({ url: '/pages/operations/index' }),
    })
  } else if (key === 'enableShare') {
    void enableShare()
  } else if (key === 'revokeShare') {
    revokeShare()
  } else if (key === 'printSettings') {
    uni.navigateTo({ url: '/pages/stock/print-settings/index' })
  }
}

async function enableShare() {
  if (sharePreparing.value || shareToken.value) return
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !record.value) {
    uni.showToast({ title: '无法创建分享链接', icon: 'none' })
    return
  }
  await ensureShareToken(tenantId)
}

async function ensureShareToken(tenantId: string) {
  if (!record.value || shareToken.value || sharePreparing.value) return
  sharePreparing.value = true
  try {
    const result = await createStockRecordShare(tenantId, record.value.recordId)
    shareToken.value = result.shareToken
  } catch (error) {
    console.error('创建单据分享链接失败', error)
    uni.showToast({
      title: error instanceof Error ? error.message : '分享链接创建失败',
      icon: 'none',
    })
  } finally {
    sharePreparing.value = false
  }
}

function revokeShare() {
  if (!record.value) return
  uni.showModal({
    title: '关闭链接分享',
    content: '关闭后，已发送的分享链接将立即失效。',
    confirmText: '关闭分享',
    success: async (result) => {
      if (!result.confirm) return
      const tenantId = authStore.currentTenant?.tenantId
      if (!tenantId || !record.value) return
      try {
        await revokeStockRecordShare(tenantId, record.value.recordId)
        shareToken.value = ''
        uni.showToast({ title: '链接分享已关闭', icon: 'success' })
      } catch (error) {
        console.error('关闭单据分享失败', error)
        uni.showToast({
          title: error instanceof Error ? error.message : '关闭分享失败',
          icon: 'none',
        })
      }
    },
  })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(136rpx + env(safe-area-inset-bottom));
  background: #f5f6f8;
  box-sizing: border-box;
}

.state-card,
.summary-card,
.section-card {
  margin-bottom: 20rpx;
  padding: 24rpx;
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #fff;
  box-sizing: border-box;
}

.state-card {
  min-height: 240rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #8b929c;
  font-size: 26rpx;
}

.state-error {
  color: #dc2626;
  text-align: center;
}

.retry-button {
  margin-top: 20rpx;
  padding: 12rpx 28rpx;
  border-radius: 12rpx;
  background: #1f2937;
  color: #fff;
}

.summary-header,
.section-header,
.item-header,
.info-row,
.item-info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.record-kind {
  padding: 6rpx 12rpx;
  border-radius: 8rpx;
  font-size: 24rpx;
  font-weight: 600;
}

.record-kind.inbound {
  background: #e7f7f4;
  color: #0d9488;
}

.record-kind.outbound {
  background: #edf5ff;
  color: #1684fc;
}

.record-kind.transfer {
  background: #dbeafe;
  color: #1d4ed8;
}

.record-status,
.record-total,
.section-count,
.item-code,
.info-label,
.item-info-label {
  color: #8b929c;
  font-size: 22rpx;
}

.record-title {
  display: block;
  margin-top: 16rpx;
  color: #1f2937;
  font-size: 34rpx;
  font-weight: 700;
}

.record-total {
  display: block;
  margin-top: 10rpx;
}

.section-title {
  display: block;
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
}

.info-row {
  align-items: flex-start;
  padding-top: 18rpx;
}

.info-label,
.item-info-label {
  flex-shrink: 0;
}

.info-value,
.item-info-value {
  color: #374151;
  font-size: 24rpx;
  text-align: right;
  word-break: break-all;
}

.tracking-action {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  justify-content: flex-end;
  gap: 10rpx;
  padding: 8rpx 12rpx;
  border-radius: 10rpx;
  background: #eff6ff;
}

.tracking-action--hover {
  background: #dbeafe;
}

.tracking-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: flex-end;
  gap: 5rpx;
}

.tracking-number {
  color: #1d4ed8;
  font-size: 24rpx;
  text-align: right;
  text-decoration: underline;
  word-break: break-all;
}

.tracking-hint {
  color: #1684fc;
  font-size: 20rpx;
}

.section-header {
  margin-bottom: 8rpx;
}

.package-record-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 18rpx 0;
}

.package-record-row.has-divider {
  border-bottom: 1rpx solid #f0f1f3;
}

.package-record-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 6rpx;
}

.package-record-name {
  color: #1f2937;
  font-size: 25rpx;
  font-weight: 600;
}

.package-record-code {
  color: #8b929c;
  font-size: 21rpx;
}

.package-record-quantity {
  flex-shrink: 0;
  color: #1f2937;
  font-size: 24rpx;
  font-weight: 600;
}

.item-card {
  padding: 20rpx 0;
}

.item-card.has-divider {
  border-bottom: 1rpx solid #f0f1f3;
}

.item-title-wrap {
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10rpx;
}

.item-name {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
}

.item-sku {
  padding: 4rpx 10rpx;
  border-radius: 8rpx;
  background: #f3f4f6;
  color: #6b7280;
  font-size: 20rpx;
}

.item-quantity {
  flex-shrink: 0;
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 700;
}

.item-code {
  display: block;
  margin-top: 8rpx;
}

.item-info-row {
  margin-top: 12rpx;
}

.notes {
  display: block;
  margin-top: 14rpx;
  color: #4b5563;
  font-size: 24rpx;
  line-height: 1.6;
  white-space: pre-wrap;
}

.image-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12rpx;
  margin-top: 16rpx;
}

.evidence-image {
  width: 100%;
  height: 190rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
}

.footer-bar {
  position: fixed;
  z-index: 10;
  right: 0;
  bottom: 0;
  left: 0;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12rpx;
  padding: 14rpx 24rpx calc(14rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #e5e7eb;
  background: #fff;
  box-sizing: border-box;
}

.footer-button {
  height: 76rpx;
  margin: 0;
  padding: 0 12rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 12rpx;
  background: #fff;
  color: #1f2937;
  font-size: 25rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  line-height: normal;
}

.footer-button--hover {
  background: #f3f4f6;
}

.share-button::after {
  border: 0;
}
</style>
