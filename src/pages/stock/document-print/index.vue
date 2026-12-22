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
import { encodeCode128, stockDocumentBarcodePayload } from '@/utils/barcode'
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
  barcodeHeight: number
  height: number
}

interface PrintFileSystemManager {
  readFileSync(filePath: string): ArrayBuffer
  writeFileSync(filePath: string, data: ArrayBuffer): void
}

interface WechatApiError {
  errMsg?: string
}

interface WechatApiCallbacks<TResult> {
  success?: (result: TResult) => void
  fail?: (error: WechatApiError) => void
}

interface WechatBluetoothDevice {
  deviceId: string
  name?: string
  localName?: string
}

interface WechatBluetoothService {
  uuid: string
}

interface WechatBluetoothCharacteristic {
  uuid: string
  properties: { write?: boolean; writeNoResponse?: boolean }
}

interface WechatBluetoothRuntime {
  openBluetoothAdapter(callbacks: WechatApiCallbacks<{ errMsg?: string }>): void
  startBluetoothDevicesDiscovery(
    options: WechatApiCallbacks<{ errMsg?: string }> & { allowDuplicatesKey?: boolean },
  ): void
  stopBluetoothDevicesDiscovery(callbacks: WechatApiCallbacks<{ errMsg?: string }>): void
  getBluetoothDevices(
    callbacks: WechatApiCallbacks<{ devices: WechatBluetoothDevice[] }>,
  ): void
  createBLEConnection(
    options: WechatApiCallbacks<{ errMsg?: string }> & { deviceId: string; timeout?: number },
  ): void
  closeBLEConnection(
    options: WechatApiCallbacks<{ errMsg?: string }> & { deviceId: string },
  ): void
  getBLEDeviceServices(
    options: WechatApiCallbacks<{ services: WechatBluetoothService[] }> & { deviceId: string },
  ): void
  getBLEDeviceCharacteristics(
    options: WechatApiCallbacks<{ characteristics: WechatBluetoothCharacteristic[] }> & {
      deviceId: string
      serviceId: string
    },
  ): void
  setBLEMTU(
    options: WechatApiCallbacks<{ mtu?: number }> & { deviceId: string; mtu: number },
  ): void
  writeBLECharacteristicValue(
    options: WechatApiCallbacks<{ errMsg?: string }> & {
      deviceId: string
      serviceId: string
      characteristicId: string
      value: ArrayBuffer
    },
  ): void
}

interface PrintWechatRuntime {
  env: { USER_DATA_PATH: string }
  getFileSystemManager(): PrintFileSystemManager
  readonly openBluetoothAdapter: WechatBluetoothRuntime['openBluetoothAdapter']
  readonly startBluetoothDevicesDiscovery: WechatBluetoothRuntime['startBluetoothDevicesDiscovery']
  readonly stopBluetoothDevicesDiscovery: WechatBluetoothRuntime['stopBluetoothDevicesDiscovery']
  readonly getBluetoothDevices: WechatBluetoothRuntime['getBluetoothDevices']
  readonly createBLEConnection: WechatBluetoothRuntime['createBLEConnection']
  readonly closeBLEConnection: WechatBluetoothRuntime['closeBLEConnection']
  readonly getBLEDeviceServices: WechatBluetoothRuntime['getBLEDeviceServices']
  readonly getBLEDeviceCharacteristics: WechatBluetoothRuntime['getBLEDeviceCharacteristics']
  readonly setBLEMTU: WechatBluetoothRuntime['setBLEMTU']
  readonly writeBLECharacteristicValue: WechatBluetoothRuntime['writeBLECharacteristicValue']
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
  void startPrinting()
})

function isPrintJob(value: unknown): value is PrintJob {
  if (typeof value !== 'object' || value === null || !('document' in value) || !('miniCodeFileId' in value)) {
    return false
  }
  const document = value.document
  if (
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
    typeof value.miniCodeFileId === 'string'
  ) {
    if (document.paperFormat === 'form-241x140') {
      return value.miniCodeFileId.startsWith('cloud://')
    }
    return value.miniCodeFileId === '' || value.miniCodeFileId.startsWith('cloud://')
  }
  return false
}

async function generateAndOpenPdf() {
  if (!job.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    let miniCodePath = ''
    if (job.value.document.paperFormat === 'form-241x140') {
      if (!job.value.miniCodeFileId) throw new Error('单据二维码不存在，请返回详情重试')
      loadingMessage.value = '正在读取单据二维码...'
      const miniCodeUrl = await cloudService.getTempFileURL(job.value.miniCodeFileId)
      if (!miniCodeUrl) throw new Error('获取单据二维码图片失败')
      miniCodePath = await getLocalImagePath(miniCodeUrl)
    }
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

async function startPrinting() {
  if (printStarted || !job.value) return
  printStarted = true
  if (job.value.document.paperFormat === 'form-241x140') {
    await generateAndOpenPdf()
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    loadingMessage.value = '正在连接 BLE 热敏打印机...'
    await printReceiptOverBluetooth(job.value)
    loading.value = false
    uni.showToast({ title: '已发送到打印机', icon: 'success' })
    setTimeout(() => {
      uni.navigateBack()
    }, 500)
  } catch (error) {
    console.error('蓝牙热敏打印失败', error)
    loading.value = false
    errorMessage.value =
      error instanceof Error
        ? `蓝牙打印失败：${error.message}`
        : '蓝牙打印失败，请检查打印机连接'
  }
}

function retry() {
  printStarted = false
  void startPrinting()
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
  const width = document.paperFormat === 'receipt-58' ? 384 : 576
  const layout = createReceiptLayout(document, width)
  return {
    width,
    height: layout.height,
    widthMm,
    heightMm: (layout.height * MM_PER_INCH) / PX_PER_INCH,
  }
}

function renderPage(job: PrintJob, miniCodePath: string): Promise<string> {
  const { width, height } = pageSize.value
  return drawPrintPage(job, miniCodePath).then(
    () =>
      new Promise((resolve, reject) => {
        uni.canvasToTempFilePath({
          canvasId: CANVAS_ID,
          width,
          height,
          destWidth: width,
          destHeight: height,
          fileType: 'jpg',
          quality: 0.95,
          success: (result) => resolve(result.tempFilePath),
          fail: (error) => reject(new Error(error.errMsg || '导出 PDF 页面失败')),
        })
      }),
  )
}

function drawPrintPage(job: PrintJob, miniCodePath: string): Promise<void> {
  const context = uni.createCanvasContext(CANVAS_ID)
  const { document } = job
  const { width, height } = pageSize.value
  context.setFillStyle('#ffffff')
  context.fillRect(0, 0, width, height)
  if (document.paperFormat === 'form-241x140') {
    if (!miniCodePath) throw new Error('三联单据缺少二维码图片')
    drawFormPage(context, document, miniCodePath)
  } else {
    drawReceiptPage(context, document, width)
  }

  return new Promise((resolve) => {
    context.draw(false, () => resolve())
  })
}

async function printReceiptOverBluetooth(printJob: PrintJob) {
  await drawPrintPage(printJob, '')
  const { width, height } = pageSize.value
  const image = await uni.canvasGetImageData({
    canvasId: CANVAS_ID,
    x: 0,
    y: 0,
    width,
    height,
  })
  const rasterCommand = createEscPosRasterCommand(
    image.data as number[],
    width,
    height,
  )
  await sendToBluetoothPrinter(rasterCommand)
}

function createEscPosRasterCommand(
  rgba: number[],
  width: number,
  height: number,
): Uint8Array {
  const bytesPerRow = Math.ceil(width / 8)
  const imageBytes = new Uint8Array(bytesPerRow * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixelOffset = (y * width + x) * 4
      const red = rgba[pixelOffset] ?? 255
      const green = rgba[pixelOffset + 1] ?? 255
      const blue = rgba[pixelOffset + 2] ?? 255
      const alpha = rgba[pixelOffset + 3] ?? 255
      const luminance = (red * 299 + green * 587 + blue * 114) / 1000
      if (alpha > 100 && luminance < 180) {
        imageBytes[y * bytesPerRow + Math.floor(x / 8)] |= 0x80 >> (x % 8)
      }
    }
  }

  const command = new Uint8Array(10 + imageBytes.length)
  command.set([0x1b, 0x40, 0x1d, 0x76, 0x30, 0x00], 0)
  command[6] = bytesPerRow & 0xff
  command[7] = (bytesPerRow >> 8) & 0xff
  command[8] = height & 0xff
  command[9] = (height >> 8) & 0xff
  command.set(imageBytes, 10)
  const result = new Uint8Array(command.length + 3)
  result.set(command)
  result.set([0x1b, 0x64, 0x03], command.length)
  return result
}

async function sendToBluetoothPrinter(data: Uint8Array) {
  const runtime = (globalThis as GlobalWithWechat).wx
  if (!runtime) throw new Error('当前微信环境不支持蓝牙打印')

  await callWechatApi((callbacks) => runtime.openBluetoothAdapter(callbacks))
  const configured = uni.getStorageSync('stock-printer-device') as unknown
  const configuredDeviceId =
    typeof configured === 'object'
    && configured !== null
    && typeof (configured as { deviceId?: unknown }).deviceId === 'string'
      ? (configured as { deviceId: string }).deviceId
      : ''
  let selectedDevice: WechatBluetoothDevice | undefined
  if (configuredDeviceId) {
    selectedDevice = {
      deviceId: configuredDeviceId,
      name: typeof (configured as { name?: unknown }).name === 'string'
        ? (configured as { name: string }).name
        : '已保存打印机',
    }
  } else {
    loadingMessage.value = '正在搜索附近的 BLE 打印机...'
    await callWechatApi((callbacks) =>
      runtime.startBluetoothDevicesDiscovery({
        allowDuplicatesKey: false,
        ...callbacks,
      }),
    )
    await new Promise((resolve) => setTimeout(resolve, 3000))
    let devices: WechatBluetoothDevice[] = []
    try {
      devices = (await callWechatApi<{ devices: WechatBluetoothDevice[] }>((callbacks) =>
        runtime.getBluetoothDevices(callbacks),
      )).devices
    } finally {
      try {
        await callWechatApi((callbacks) => runtime.stopBluetoothDevicesDiscovery(callbacks))
      } catch (error) {
        console.warn('停止蓝牙设备搜索失败', error)
      }
    }
    const availableDevices = devices.filter((device) => device.deviceId)
    if (!availableDevices.length) throw new Error('未发现 BLE 打印机')
    const selection = await uni.showActionSheet({
      itemList: availableDevices.map(
        (device) => device.name || device.localName || device.deviceId,
      ),
      alertText: '选择 BLE 热敏打印机',
    })
    selectedDevice = availableDevices[selection.tapIndex]
  }
  if (!selectedDevice) throw new Error('未选择蓝牙打印机')

  let shouldCloseConnection = false
  try {
    try {
      await callWechatApi((callbacks) =>
        runtime.createBLEConnection({
          deviceId: selectedDevice.deviceId,
          timeout: 10000,
          ...callbacks,
        }),
      )
      shouldCloseConnection = true
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!/already\s*(connect|connected)|已连接/i.test(message)) throw error
      console.info('打印机已处于连接状态，继续使用现有连接')
    }
    const characteristic = await findWritableCharacteristic(
      runtime,
      selectedDevice.deviceId,
    )
    uni.setStorageSync('stock-printer-device', {
      deviceId: selectedDevice.deviceId,
      name: selectedDevice.name || selectedDevice.localName || '已保存打印机',
    })
    loadingMessage.value = '正在向热敏打印机发送单据...'
    let chunkSize = 20
    try {
      const mtuResult = await callWechatApi<{ mtu?: number }>((callbacks) =>
        runtime.setBLEMTU({
          deviceId: selectedDevice.deviceId,
          mtu: 185,
          ...callbacks,
        }),
      )
      chunkSize = Math.max(20, Math.min(182, (mtuResult.mtu || 185) - 3))
    } catch (error) {
      console.info('打印机未协商 BLE MTU，使用兼容分包大小', error)
    }

    for (let offset = 0; offset < data.length; offset += chunkSize) {
      const chunk = data.slice(offset, Math.min(offset + chunkSize, data.length))
      const buffer = new ArrayBuffer(chunk.length)
      new Uint8Array(buffer).set(chunk)
      await callWechatApi((callbacks) =>
        runtime.writeBLECharacteristicValue({
          deviceId: selectedDevice.deviceId,
          serviceId: characteristic.serviceId,
          characteristicId: characteristic.characteristicId,
          value: buffer,
          ...callbacks,
        }),
      )
      if (chunkSize === 20) {
        await new Promise((resolve) => setTimeout(resolve, 12))
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  } finally {
    if (shouldCloseConnection) {
      try {
        await callWechatApi((callbacks) =>
          runtime.closeBLEConnection({
            deviceId: selectedDevice.deviceId,
            ...callbacks,
          }),
        )
      } catch (error) {
        console.warn('关闭蓝牙打印机连接失败', error)
      }
    }
  }
}

async function findWritableCharacteristic(
  runtime: PrintWechatRuntime,
  deviceId: string,
): Promise<{ serviceId: string; characteristicId: string }> {
  const services = await callWechatApi<{ services: WechatBluetoothService[] }>((callbacks) =>
    runtime.getBLEDeviceServices({ deviceId, ...callbacks }),
  )
  for (const service of services.services) {
    const result = await callWechatApi<{
      characteristics: WechatBluetoothCharacteristic[]
    }>((callbacks) =>
      runtime.getBLEDeviceCharacteristics({
        deviceId,
        serviceId: service.uuid,
        ...callbacks,
      }),
    )
    const characteristic =
      result.characteristics.find((item) => item.properties.writeNoResponse) ||
      result.characteristics.find((item) => item.properties.write)
    if (characteristic) {
      return {
        serviceId: service.uuid,
        characteristicId: characteristic.uuid,
      }
    }
  }
  throw new Error('所选设备没有可写入的 BLE 打印服务')
}

function callWechatApi<TResult>(
  operation: (callbacks: WechatApiCallbacks<TResult>) => void,
): Promise<TResult> {
  return new Promise((resolve, reject) => {
    operation({
      success: resolve,
      fail: (error) => reject(new Error(error.errMsg || '蓝牙操作失败')),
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
  width: number,
) {
  const layout = createReceiptLayout(document, width)
  const margin = layout.margin
  const textWidth = width - margin * 2
  let y = margin
  context.setTextBaseline('top')
  context.setTextAlign('left')
  context.setFillStyle('#111827')

  context.setFontSize(layout.titleFont)
  layout.titleLines.forEach((line) => {
    context.fillText(line, margin, y, textWidth)
    y += layout.titleLineHeight
  })
  context.setFontSize(layout.bodyFont)
  context.setFillStyle('#374151')
  layout.headerLines.forEach((line) => {
    context.fillText(line, margin, y, textWidth)
    y += layout.lineHeight
  })
  y += 6

  context.setFillStyle('#111827')
  layout.metadataLines.forEach((line) => {
    context.setFontSize(layout.bodyFont)
    context.fillText(line, margin, y, textWidth)
    y += layout.lineHeight
  })
  y += 6
  drawReceiptRule(context, margin, y, width - margin)
  y += 8

  if (document.title === '入库单' || document.title === '出库单') {
    const tableWidth = textWidth
    const nameWidth = tableWidth * 0.52
    const specWidth = tableWidth * 0.28
    const qtyWidth = tableWidth - nameWidth - specWidth
    const tableFont = layout.bodyFont
    const rowHeight = tableFont + 16
    const nameChars = Math.max(4, Math.floor((nameWidth - 4) / tableFont))

    context.setFillStyle('#111827')
    context.setFontSize(tableFont)
    context.setTextAlign('left')
    context.fillText('名称', margin, y, nameWidth)
    context.fillText('规格', margin + nameWidth, y, specWidth)
    context.fillText('数量', margin + nameWidth + specWidth, y, qtyWidth)
    y += rowHeight
    drawReceiptRule(context, margin, y, width - margin)
    y += 8

    document.rows.forEach((row) => {
      const name = row[1] || '商品'
      const spec = row[2] || ''
      const quantity = row[5] || ''
      const expiry = row[6] || ''
      const nameLines = wrapText(name, nameChars)
      context.setFillStyle('#111827')
      context.setFontSize(tableFont)
      nameLines.forEach((line, lineIndex) => {
        context.fillText(line, margin, y + lineIndex * layout.lineHeight, nameWidth - 4)
      })
      context.fillText(trimText(spec, specWidth - 4, tableFont), margin + nameWidth, y, specWidth - 4)
      context.setTextAlign('right')
      context.fillText(quantity, margin + tableWidth, y, qtyWidth)
      context.setTextAlign('left')
      y += Math.max(rowHeight, nameLines.length * layout.lineHeight)
      if (expiry) {
        context.setFillStyle('#4b5563')
        context.setFontSize(layout.bodyFont - 3)
        context.fillText(trimText(expiry, tableWidth - 4, layout.bodyFont - 3), margin, y, tableWidth - 4)
        y += rowHeight - 4
      }
      drawReceiptRule(context, margin, y, width - margin)
      y += 8
    })

    y += 8
    drawCode128Barcode(
      context,
      stockDocumentBarcodePayload(document.documentCode || document.companyName || document.title),
      document.companyName || '',
      margin,
      y,
      textWidth,
      layout.barcodeHeight,
      layout.bodyFont,
    )
    return
  }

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
  if (document.title === '入库单' || document.title === '出库单') {
    y += 8
    drawReceiptRule(context, margin, y, width - margin)
    return
  }
  y += 8
  drawReceiptRule(context, margin, y, width - margin)
  y += 10
  drawCode128Barcode(
    context,
    stockDocumentBarcodePayload(document.documentCode),
    document.documentCode,
    margin,
    y,
    textWidth,
    layout.barcodeHeight,
    layout.bodyFont,
  )
}

function createReceiptLayout(
  document: StockDocumentPrintData,
  width: number,
): ReceiptLayout {
  const narrow = width < 450
  const margin = narrow ? 18 : 24
  const compactReceipt = document.title === '入库单' || document.title === '出库单'
  const bodyFont = compactReceipt ? (narrow ? 22 : 24) : (narrow ? 14 : 16)
  const lineHeight = bodyFont + 8
  const titleFont = compactReceipt ? (narrow ? 30 : 34) : (narrow ? 21 : 25)
  const titleLineHeight = titleFont + 6
  const barcodeHeight = compactReceipt ? 112 : 62
  const contentWidth = width - margin * 2
  const titleWidthChars = Math.max(6, Math.floor(contentWidth / titleFont))
  const bodyWidthChars = Math.max(8, Math.floor(contentWidth / bodyFont))
  const titleLines = wrapText(document.title, titleWidthChars)
  const headerLines = compactReceipt
    ? []
    : [
        ...wrapText(`单号：${document.documentCode}`, bodyWidthChars),
        ...wrapText(`日期：${document.date || '未设置'}`, bodyWidthChars),
      ]
  const headerHeight =
    titleLines.length * titleLineHeight + headerLines.length * lineHeight + 8
  const metadataLines = document.metaRows
    .filter((row) => !compactReceipt || !['单号', '创建时间'].includes(row.label))
    .flatMap((row) =>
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
  const receiptRowHeight = bodyFont + 16
  const nameWidth = (contentWidth) * 0.52
  const nameChars = Math.max(4, Math.floor((nameWidth - 4) / bodyFont))
  const inboundItemsHeight = compactReceipt
    ? document.rows.reduce((total, row) => {
        const expiry = row[6] || ''
        const nameLines = wrapText(row[1] || '商品', nameChars).length
        const itemHeight = Math.max(receiptRowHeight, nameLines * lineHeight)
        return total + (itemHeight + (expiry ? receiptRowHeight - 4 : 0) + 8)
      }, receiptRowHeight + 8)
    : 0
  const contentHeight =
    compactReceipt
      ? margin * 2 +
        headerHeight +
        14 +
        metadataLines.length * lineHeight +
        14 +
        inboundItemsHeight +
        16 +
        barcodeHeight
      : margin * 2 +
        headerHeight +
        14 +
        metadataLines.length * lineHeight +
        14 +
        itemsHeight +
        noteLines.length * lineHeight +
        signatureLines.length * lineHeight +
        18 +
        barcodeHeight

  return {
    margin,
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
    barcodeHeight,
    height: Math.ceil(contentHeight),
  }
}

function drawCode128Barcode(
  context: ReturnType<typeof uni.createCanvasContext>,
  payload: string,
  label: string,
  left: number,
  top: number,
  width: number,
  height: number,
  fontSize: number,
) {
  const patterns = encodeCode128(payload)
  const moduleCount = patterns.reduce(
    (total, pattern) =>
      total + [...pattern].reduce((sum, segment) => sum + Number(segment), 0),
    0,
  )
  const moduleWidth = Math.floor(width / (moduleCount + 12))
  if (moduleWidth < 1) {
    throw new Error('单据条形码宽度不足，无法清晰打印')
  }

  const barcodeWidth = moduleCount * moduleWidth
  let x = left + Math.floor((width - barcodeWidth) / 2)
  const barHeight = Math.max(28, height - fontSize - 10)
  context.setFillStyle('#111827')
  patterns.forEach((pattern) => {
    [...pattern].forEach((segment, index) => {
      const segmentWidth = Number(segment) * moduleWidth
      if (index % 2 === 0) context.fillRect(x, top, segmentWidth, barHeight)
      x += segmentWidth
    })
  })

  context.setTextAlign('center')
  context.setTextBaseline('top')
  context.setFontSize(fontSize)
  context.fillText(label, left + width / 2, top + barHeight + 7, width)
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
