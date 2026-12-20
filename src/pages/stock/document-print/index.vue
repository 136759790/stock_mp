<template>
  <view class="print-page">
    <view v-if="errorMessage" class="state-card">
      <text class="state-error">{{ errorMessage }}</text>
      <view class="retry-button" @click="retry">重试</view>
    </view>
    <view v-else class="loading-mask">
      <view class="loading-card">
        <van-loading size="24px" />
        <text>{{ loadingMessage }}</text>
      </view>
    </view>
    <canvas
      canvas-id="stockDocumentPrintCanvas"
      class="print-canvas"
      :width="pageSize.width"
      :height="pageSize.height"
      :style="canvasStyle"
    />
  </view>
</template>

<script setup lang="ts">
import { onLoad, onReady } from '@dcloudio/uni-app'
import { computed, nextTick, ref } from 'vue'
import { cloudService } from '@/services/CloudService'
import { createImagePdf } from '@/utils/image-pdf'
import type {
  StockPrintPaperFormat,
  StockPrintSettings,
} from '@/services/stock'
import type { StockDocumentPrintData } from '@/utils/stock-document-print'

const CANVAS_ID = 'stockDocumentPrintCanvas'
const FORM_SIZE: PageSize = {
  width: 1366,
  height: 794,
  widthMm: 241,
  heightMm: 140,
}
const PX_PER_INCH = 144
const MM_PER_INCH = 25.4

interface PrintJob {
  document: StockDocumentPrintData
  miniCodeFileId: string
}

interface PageSize {
  width: number
  height: number
  widthMm: number
  heightMm: number
}

interface ReceiptItemLayout {
  titleLines: string[]
  detailLines: string[]
}

interface ReceiptLayout {
  margin: number
  qrSize: number
  bodyFont: number
  lineHeight: number
  titleFont: number
  titleLineHeight: number
  titleLines: string[]
  headerLines: string[]
  metadataLines: string[]
  items: ReceiptItemLayout[]
  noteLines: string[]
  signatureLines: string[]
  headerHeight: number
  height: number
}

interface PrintFileSystemManager {
  readFileSync(filePath: string): ArrayBuffer
  writeFileSync(filePath: string, data: ArrayBuffer): void
}

interface PrintWechatRuntime {
  env: { USER_DATA_PATH: string }
  getFileSystemManager(): PrintFileSystemManager
}

type GlobalWithWechat = typeof globalThis & { wx?: PrintWechatRuntime }

const job = ref<PrintJob | null>(null)
const pageSize = ref<PageSize>(FORM_SIZE)
const loading = ref(true)
const loadingMessage = ref('正在准备打印文件...')
const errorMessage = ref('')
let printStarted = false
const canvasStyle = computed(() => ({
  width: `${pageSize.value.width}px`,
  height: `${pageSize.value.height}px`,
}))

onLoad((options) => {
  const key = typeof options?.key === 'string' ? options.key : ''
  const stored: unknown = key ? uni.getStorageSync(key) : null
  if (key) uni.removeStorageSync(key)
  if (!isPrintJob(stored)) {
    loading.value = false
    errorMessage.value = '打印数据已失效，请返回单据详情重试'
    return
  }
  job.value = stored
  pageSize.value = getPageSize(stored.document)
})

onReady(() => {
  void generateAndOpenPdf()
})

function isPrintJob(value: unknown): value is PrintJob {
  if (typeof value !== 'object' || value === null || !('document' in value) || !('miniCodeFileId' in value)) {
    return false
  }
  const document = value.document
  return (
    typeof document === 'object' &&
    document !== null &&
    'title' in document &&
    typeof document.title === 'string' &&
    'documentCode' in document &&
    typeof document.documentCode === 'string' &&
    'paperFormat' in document &&
    isPaperFormat(document.paperFormat) &&
    'metaRows' in document &&
    Array.isArray(document.metaRows) &&
    'columns' in document &&
    Array.isArray(document.columns) &&
    'rows' in document &&
    Array.isArray(document.rows) &&
    typeof value.miniCodeFileId === 'string' &&
    value.miniCodeFileId.startsWith('cloud://')
  )
}

async function generateAndOpenPdf() {
  if (printStarted || !job.value) return
  printStarted = true
  loading.value = true
  errorMessage.value = ''
  try {
    loadingMessage.value = '正在读取小程序码...'
    const miniCodeUrl = await cloudService.getTempFileURL(job.value.miniCodeFileId)
    if (!miniCodeUrl) throw new Error('获取小程序码图片失败')
    const miniCodePath = await getLocalImagePath(miniCodeUrl)
    await nextTick()
    const fileSystem = getWechatFileSystem()
    loadingMessage.value = '正在生成单页 PDF...'
    const imagePath = await renderPage(job.value, miniCodePath)
    const image = new Uint8Array(fileSystem.readFileSync(imagePath))
    const pdf = createImagePdf(image, {
      widthMm: pageSize.value.widthMm,
      heightMm: pageSize.value.heightMm,
    })
    const runtime = (globalThis as GlobalWithWechat).wx
    if (!runtime) throw new Error('当前微信环境不支持生成 PDF')
    const safeCode = job.value.document.documentCode.replace(/[^a-zA-Z0-9_-]/g, '_')
    const filePath = `${runtime.env.USER_DATA_PATH}/${safeCode}.pdf`
    fileSystem.writeFileSync(filePath, pdf)
    uni.openDocument({
      filePath,
      fileType: 'pdf',
      showMenu: true,
      fail: (error) => {
        const message = error.errMsg || '打开 PDF 失败'
        console.error('打开库存单据 PDF 失败', error)
        errorMessage.value = message
      },
    })
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '生成 PDF 失败'
  } finally {
    loading.value = false
  }
}

function retry() {
  printStarted = false
  void generateAndOpenPdf()
}

function getWechatFileSystem() {
  const runtime = (globalThis as GlobalWithWechat).wx
  if (!runtime) throw new Error('当前微信环境不支持文件操作')
  return runtime.getFileSystemManager()
}

function getLocalImagePath(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    uni.getImageInfo({
      src,
      success: (result) => resolve(result.path),
      fail: (error) => reject(new Error(error.errMsg || '下载小程序码图片失败')),
    })
  })
}

function isPaperFormat(value: unknown): value is StockPrintPaperFormat {
  return value === 'form-241x140' || value === 'receipt-58' || value === 'receipt-88'
}

function getPageSize(document: StockDocumentPrintData): PageSize {
  if (document.paperFormat === 'form-241x140') return FORM_SIZE
  const widthMm = document.paperFormat === 'receipt-58' ? 58 : 88
  const width = document.paperFormat === 'receipt-58' ? 329 : 499
  const layout = createReceiptLayout(document, width)
  return {
    width,
    height: layout.height,
    widthMm,
    heightMm: (layout.height * MM_PER_INCH) / PX_PER_INCH,
  }
}

function renderPage(job: PrintJob, miniCodePath: string): Promise<string> {
  const context = uni.createCanvasContext(CANVAS_ID)
  const { document } = job
  const { width, height } = pageSize.value
  context.setFillStyle('#ffffff')
  context.fillRect(0, 0, width, height)
  if (document.paperFormat === 'form-241x140') {
    drawFormPage(context, document, miniCodePath)
  } else {
    drawReceiptPage(context, document, miniCodePath, width)
  }

  return new Promise((resolve, reject) => {
    context.draw(false, () => {
      uni.canvasToTempFilePath({
        canvasId: CANVAS_ID,
        width,
        height,
        destWidth: width,
        destHeight: height,
        fileType: 'jpg',
        quality: 0.9,
        success: (result) => resolve(result.tempFilePath),
        fail: (error) => reject(new Error(error.errMsg || '导出 PDF 页面失败')),
      })
    })
  })
}

function drawFormPage(
  context: ReturnType<typeof uni.createCanvasContext>,
  document: StockDocumentPrintData,
  miniCodePath: string,
) {
  const width = pageSize.value.width
  const height = pageSize.value.height
  const margin = 32
  const qrSize = 84
  context.setTextBaseline('middle')
  context.setTextAlign('left')
  context.setFillStyle('#111827')
  context.setFontSize(28)
  context.fillText(document.title, margin, 48, width - margin * 2 - qrSize - 20)
  context.setFontSize(12)
  context.setFillStyle('#4b5563')
  context.fillText(`单号：${trimText(document.documentCode, 340, 12)}`, margin, 82, 360)
  context.fillText(`日期：${document.date || '未设置'}`, margin, 102, 360)
  context.drawImage(miniCodePath, width - margin - qrSize, margin, qrSize, qrSize)

  const metadataTop = 132
  const metadataWidth = (width - margin * 2) / 2
  const metadataLines = Math.ceil(document.metaRows.length / 2)
  document.metaRows.forEach((row, index) => {
    const column = index % 2
    const line = Math.floor(index / 2)
    const text = `${row.label}：${row.value || '未设置'}`
    context.setFillStyle('#374151')
    context.setFontSize(12)
    context.fillText(
      trimText(text, metadataWidth - 12, 12),
      margin + column * metadataWidth,
      metadataTop + line * 22,
      metadataWidth - 12,
    )
  })

  const tableX = margin
  const tableWidth = width - margin * 2
  const tableTop = metadataTop + metadataLines * 22 + 12
  const footerBase = height - margin
  const signatureY = footerBase - 8
  const noteY = signatureY - 22
  const tableBottom = (document.notes ? noteY : signatureY) - 14
  const headerHeight = 26
  const availableRowHeight = Math.max(1, tableBottom - tableTop - headerHeight)
  const rowHeight = document.rows.length
    ? Math.min(30, availableRowHeight / document.rows.length)
    : 30
  const fontSize = Math.max(4, Math.min(13, rowHeight * 0.52))
  const totalWeight = document.columns.reduce((total, column) => total + column.weight, 0)
  const columnWidths = document.columns.map(
    (column) => (tableWidth * column.weight) / totalWeight,
  )

  context.setFillStyle('#e5e7eb')
  context.fillRect(tableX, tableTop, tableWidth, headerHeight)
  context.setStrokeStyle('#9ca3af')
  context.setLineWidth(1)
  context.strokeRect(tableX, tableTop, tableWidth, headerHeight)
  let columnX = tableX
  document.columns.forEach((column, index) => {
    const columnWidth = columnWidths[index]
    context.setFillStyle('#111827')
    context.setFontSize(11)
    context.setTextAlign('center')
    context.fillText(
      trimText(column.label, columnWidth - 8, 11),
      columnX + columnWidth / 2,
      tableTop + headerHeight / 2,
      columnWidth - 8,
    )
    columnX += columnWidth
  })

  document.rows.forEach((row, rowIndex) => {
    const rowY = tableTop + headerHeight + rowIndex * rowHeight
    context.setFillStyle(rowIndex % 2 ? '#f9fafb' : '#ffffff')
    context.fillRect(tableX, rowY, tableWidth, rowHeight)
    context.setStrokeStyle('#d1d5db')
    context.strokeRect(tableX, rowY, tableWidth, rowHeight)
    let cellX = tableX
    document.columns.forEach((_, columnIndex) => {
      const cellWidth = columnWidths[columnIndex]
      const value = row[columnIndex] || ''
      context.setFillStyle('#1f2937')
      context.setFontSize(fontSize)
      context.setTextAlign(columnIndex === 0 ? 'left' : 'center')
      context.fillText(
        trimText(value, cellWidth - 10, fontSize),
        cellX + (columnIndex === 0 ? 5 : cellWidth / 2),
        rowY + rowHeight / 2,
        cellWidth - 10,
      )
      cellX += cellWidth
    })
  })

  context.setFillStyle('#111827')
  context.setTextAlign('left')
  context.setFontSize(10)
  if (document.notes) {
    context.fillText(`备注：${trimText(document.notes, tableWidth - 8, 10)}`, tableX, noteY, tableWidth)
  }
  const signatureWidth = tableWidth / Math.max(1, document.signatures.length)
  document.signatures.forEach((signature, index) => {
    context.setFillStyle('#374151')
    context.setFontSize(10)
    context.fillText(
      `${signature}：________`,
      tableX + index * signatureWidth,
      signatureY,
      signatureWidth - 8,
    )
  })
}

function drawReceiptPage(
  context: ReturnType<typeof uni.createCanvasContext>,
  document: StockDocumentPrintData,
  miniCodePath: string,
  width: number,
) {
  const layout = createReceiptLayout(document, width)
  const margin = layout.margin
  const textWidth = width - margin * 2
  let y = margin
  context.setTextBaseline('top')
  context.setTextAlign('left')
  context.setFillStyle('#111827')

  const qrX = width - margin - layout.qrSize
  context.drawImage(miniCodePath, qrX, y, layout.qrSize, layout.qrSize)
  context.setFontSize(layout.titleFont)
  layout.titleLines.forEach((line) => {
    context.fillText(line, margin, y, qrX - margin - 8)
    y += layout.titleLineHeight
  })
  context.setFontSize(layout.bodyFont)
  context.setFillStyle('#374151')
  layout.headerLines.forEach((line) => {
    context.fillText(line, margin, y, qrX - margin - 8)
    y += layout.lineHeight
  })
  y = margin + layout.headerHeight + 6

  context.setFillStyle('#111827')
  layout.metadataLines.forEach((line) => {
    context.setFontSize(layout.bodyFont)
    context.fillText(line, margin, y, textWidth)
    y += layout.lineHeight
  })
  y += 6
  drawReceiptRule(context, margin, y, width - margin)
  y += 8

  layout.items.forEach((item) => {
    context.setFillStyle('#111827')
    context.setFontSize(layout.bodyFont + 2)
    item.titleLines.forEach((line) => {
      context.fillText(line, margin, y, textWidth)
      y += layout.lineHeight
    })
    context.setFillStyle('#374151')
    context.setFontSize(layout.bodyFont)
    item.detailLines.forEach((line) => {
      context.fillText(line, margin, y, textWidth)
      y += layout.lineHeight
    })
    y += 4
    drawReceiptRule(context, margin, y, width - margin)
    y += 8
  })

  context.setFillStyle('#111827')
  context.setFontSize(layout.bodyFont)
  layout.noteLines.forEach((line) => {
    context.fillText(line, margin, y, textWidth)
    y += layout.lineHeight
  })
  layout.signatureLines.forEach((line) => {
    context.fillText(line, margin, y, textWidth)
    y += layout.lineHeight
  })
}

function createReceiptLayout(
  document: StockDocumentPrintData,
  width: number,
): ReceiptLayout {
  const narrow = width < 400
  const margin = narrow ? 16 : 22
  const bodyFont = narrow ? 12 : 14
  const lineHeight = bodyFont + 6
  const titleFont = narrow ? 18 : 22
  const titleLineHeight = titleFont + 5
  const qrSize = narrow ? 64 : 78
  const contentWidth = width - margin * 2
  const titleWidthChars = Math.max(6, Math.floor((contentWidth - qrSize - 10) / titleFont))
  const bodyWidthChars = Math.max(8, Math.floor(contentWidth / bodyFont))
  const titleLines = wrapText(document.title, titleWidthChars)
  const headerLines = [
    ...wrapText(`单号：${document.documentCode}`, Math.max(6, Math.floor((contentWidth - qrSize - 10) / bodyFont))),
    ...wrapText(`日期：${document.date || '未设置'}`, Math.max(6, Math.floor((contentWidth - qrSize - 10) / bodyFont))),
  ]
  const headerHeight = Math.max(
    qrSize,
    titleLines.length * titleLineHeight + headerLines.length * lineHeight,
  ) + 8
  const metadataLines = document.metaRows.flatMap((row) =>
    wrapText(`${row.label}：${row.value || '未设置'}`, bodyWidthChars),
  )
  const items = document.rows.map((row, index) => {
    const titleLines = wrapText(`${row[0] || index + 1}. ${row[1] || '商品'}`, bodyWidthChars)
    const detailLines = document.columns.slice(2).flatMap((column, columnIndex) => {
      const value = row[columnIndex + 2] || ''
      return value ? wrapText(`${column.label}：${value}`, bodyWidthChars) : []
    })
    return { titleLines, detailLines }
  })
  const noteLines = document.notes
    ? wrapText(`备注：${document.notes}`, bodyWidthChars)
    : []
  const signatureLines = document.signatures.flatMap((signature) =>
    wrapText(`${signature}：____________`, bodyWidthChars),
  )
  const itemsHeight = items.reduce(
    (total, item) =>
      total +
      (item.titleLines.length + item.detailLines.length) * lineHeight +
      12,
    0,
  )
  const contentHeight =
    margin * 2 +
    headerHeight +
    14 +
    metadataLines.length * lineHeight +
    14 +
    itemsHeight +
    noteLines.length * lineHeight +
    signatureLines.length * lineHeight

  return {
    margin,
    qrSize,
    bodyFont,
    lineHeight,
    titleFont,
    titleLineHeight,
    titleLines,
    headerLines,
    metadataLines,
    items,
    noteLines,
    signatureLines,
    headerHeight,
    height: Math.ceil(contentHeight),
  }
}

function drawReceiptRule(
  context: ReturnType<typeof uni.createCanvasContext>,
  left: number,
  y: number,
  right: number,
) {
  context.setStrokeStyle('#9ca3af')
  context.setLineWidth(1)
  context.beginPath()
  context.moveTo(left, y)
  context.lineTo(right, y)
  context.stroke()
}

function wrapText(value: string, maxCharacters: number) {
  const characters = Array.from(value)
  const lines: string[] = []
  for (let index = 0; index < characters.length; index += maxCharacters) {
    lines.push(characters.slice(index, index + maxCharacters).join(''))
  }
  return lines.length ? lines : ['']
}

function trimText(value: string, width: number, fontSize: number) {
  const maxCharacters = Math.max(1, Math.floor(width / fontSize))
  if (value.length <= maxCharacters) return value
  return `${value.slice(0, Math.max(1, maxCharacters - 1))}…`
}
</script>

<style scoped>
.print-page {
  min-height: 100vh;
  background: #f5f6f8;
}

.print-canvas {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 1684px;
  height: 1190px;
}

.loading-mask {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.18);
}

.loading-card,
.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18rpx;
  padding: 32rpx 40rpx;
  border-radius: 16rpx;
  background: #ffffff;
  color: #4b5563;
  font-size: 24rpx;
}

.state-card {
  margin: 48rpx 24rpx;
  text-align: center;
}

.state-error {
  color: #b91c1c;
}

.retry-button {
  padding: 12rpx 24rpx;
  border-radius: 12rpx;
  background: #1f2937;
  color: #ffffff;
}
</style>
