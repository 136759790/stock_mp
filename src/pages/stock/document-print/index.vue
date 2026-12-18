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
      :width="PAGE_WIDTH"
      :height="PAGE_HEIGHT"
    />
  </view>
</template>

<script setup lang="ts">
import { onLoad, onReady } from '@dcloudio/uni-app'
import { ref } from 'vue'
import { cloudService } from '@/services/CloudService'
import { createImagePdf } from '@/utils/image-pdf'
import type { StockDocumentPrintData } from '@/utils/stock-document-print'

const PAGE_WIDTH = 1190
const PAGE_HEIGHT = 1684
const PAGE_MARGIN = 60
const ROWS_PER_PAGE = 18
const CANVAS_ID = 'stockDocumentPrintCanvas'

interface PrintJob {
  document: StockDocumentPrintData
  miniCodeFileId: string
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
const loading = ref(true)
const loadingMessage = ref('正在准备打印文件...')
const errorMessage = ref('')
let printStarted = false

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
    'metaRows' in document &&
    Array.isArray(document.metaRows) &&
    'columns' in document &&
    Array.isArray(document.columns) &&
    'rows' in document &&
    Array.isArray(document.rows) &&
    'copies' in document &&
    typeof document.copies === 'number' &&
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
    const chunks = splitRows(job.value.document.rows, ROWS_PER_PAGE)
    const pageChunks = chunks.length ? chunks : [[]]
    const totalPages = pageChunks.length * Math.max(1, job.value.document.copies)
    const fileSystem = getWechatFileSystem()
    const jpegPages: Uint8Array[] = []
    let pageNumber = 0

    for (let copyIndex = 0; copyIndex < Math.max(1, job.value.document.copies); copyIndex += 1) {
      for (let chunkIndex = 0; chunkIndex < pageChunks.length; chunkIndex += 1) {
        pageNumber += 1
        loadingMessage.value = `正在生成 PDF（${pageNumber}/${totalPages}）...`
        const imagePath = await renderPage({
          document: job.value.document,
          miniCodePath,
          rows: pageChunks[chunkIndex],
          copyIndex,
          pageNumber,
          totalPages,
          isLastChunk: chunkIndex === pageChunks.length - 1,
        })
        jpegPages.push(new Uint8Array(fileSystem.readFileSync(imagePath)))
      }
    }

    loadingMessage.value = '正在整理 PDF...'
    const pdf = createImagePdf(jpegPages)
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

function splitRows(rows: string[][], size: number) {
  const chunks: string[][][] = []
  for (let index = 0; index < rows.length; index += size) {
    chunks.push(rows.slice(index, index + size))
  }
  return chunks
}

interface RenderPageOptions {
  document: StockDocumentPrintData
  miniCodePath: string
  rows: string[][]
  copyIndex: number
  pageNumber: number
  totalPages: number
  isLastChunk: boolean
}

function renderPage(options: RenderPageOptions): Promise<string> {
  const context = uni.createCanvasContext(CANVAS_ID)
  const { document } = options
  context.setFillStyle('#ffffff')
  context.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT)

  context.setFillStyle('#111827')
  context.setTextAlign('left')
  context.setTextBaseline('middle')
  context.setFontSize(42)
  context.fillText(document.title, PAGE_MARGIN, 100, 820)
  context.setFontSize(20)
  context.setFillStyle('#4b5563')
  context.fillText(`第 ${options.copyIndex + 1} 联`, PAGE_MARGIN, 156)

  context.drawImage(options.miniCodePath, PAGE_WIDTH - PAGE_MARGIN - 190, 40, 190, 190)
  context.setTextAlign('center')
  context.setFontSize(17)
  context.fillText('微信扫码查看单据', PAGE_WIDTH - PAGE_MARGIN - 95, 250, 220)
  context.setFontSize(14)
  context.fillText(document.documentCode, PAGE_WIDTH - PAGE_MARGIN - 95, 275, 220)
  context.setTextAlign('left')

  let metaY = 220
  context.setFontSize(21)
  context.setFillStyle('#111827')
  document.metaRows.forEach((row) => {
    const text = `${row.label}：${row.value || '未设置'}`
    context.fillText(trimText(text, 820, 21), PAGE_MARGIN, metaY, 850)
    metaY += 42
  })

  const tableX = PAGE_MARGIN
  const tableWidth = PAGE_WIDTH - PAGE_MARGIN * 2
  const tableTop = Math.max(390, metaY + 28)
  const totalWeight = document.columns.reduce((total, column) => total + column.weight, 0)
  const columnWidths = document.columns.map(
    (column) => (tableWidth * column.weight) / totalWeight,
  )
  const headerHeight = 48
  const rowHeight = 48
  context.setFillStyle('#e5e7eb')
  context.fillRect(tableX, tableTop, tableWidth, headerHeight)
  context.setStrokeStyle('#9ca3af')
  context.setLineWidth(1)
  context.strokeRect(tableX, tableTop, tableWidth, headerHeight)

  let columnX = tableX
  document.columns.forEach((column, index) => {
    context.setFillStyle('#111827')
    context.setFontSize(19)
    context.setTextAlign('center')
    context.fillText(column.label, columnX + columnWidths[index] / 2, tableTop + headerHeight / 2, columnWidths[index] - 8)
    if (index > 0) {
      context.beginPath()
      context.moveTo(columnX, tableTop)
      context.lineTo(columnX, tableTop + headerHeight + options.rows.length * rowHeight)
      context.stroke()
    }
    columnX += columnWidths[index]
  })

  options.rows.forEach((row, rowIndex) => {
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
      context.setFontSize(18)
      context.setTextAlign(columnIndex === 0 ? 'left' : 'center')
      context.fillText(
        trimText(value, cellWidth - 14, 18),
        cellX + (columnIndex === 0 ? 8 : cellWidth / 2),
        rowY + rowHeight / 2,
        cellWidth - 14,
      )
      if (columnIndex > 0) {
        context.beginPath()
        context.moveTo(cellX, rowY)
        context.lineTo(cellX, rowY + rowHeight)
        context.stroke()
      }
      cellX += cellWidth
    })
  })

  let footerY = tableTop + headerHeight + options.rows.length * rowHeight + 48
  if (options.isLastChunk) {
    if (document.notes) {
      context.setTextAlign('left')
      context.setFillStyle('#111827')
      context.setFontSize(19)
      context.fillText(`备注：${trimText(document.notes, tableWidth - 10, 19)}`, tableX, footerY, tableWidth)
      footerY += 54
    }
    context.setFontSize(18)
    context.setFillStyle('#374151')
    const signatureWidth = tableWidth / Math.max(1, document.signatures.length)
    document.signatures.forEach((signature, index) => {
      context.fillText(
        `${signature}：____________`,
        tableX + index * signatureWidth,
        Math.min(footerY + 36, PAGE_HEIGHT - 95),
        signatureWidth - 10,
      )
    })
  }
  context.setTextAlign('center')
  context.setFontSize(16)
  context.setFillStyle('#6b7280')
  context.fillText(`${options.pageNumber} / ${options.totalPages}`, PAGE_WIDTH / 2, PAGE_HEIGHT - 35)

  return new Promise((resolve, reject) => {
    context.draw(false, () => {
      uni.canvasToTempFilePath({
        canvasId: CANVAS_ID,
        width: PAGE_WIDTH,
        height: PAGE_HEIGHT,
        destWidth: PAGE_WIDTH,
        destHeight: PAGE_HEIGHT,
        fileType: 'jpg',
        quality: 0.9,
        success: (result) => resolve(result.tempFilePath),
        fail: (error) => reject(new Error(error.errMsg || '导出 PDF 页面失败')),
      })
    })
  })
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
  left: -1500rpx;
  top: 0;
  width: 1190rpx;
  height: 1684rpx;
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
