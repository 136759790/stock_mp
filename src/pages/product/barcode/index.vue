<template>
  <view class="page">
    <view class="product-card">
      <text class="product-name">{{ productName || '商品' }}</text>
      <text class="product-code">{{ barcode }}</text>
    </view>

    <view class="preview-card">
      <view v-if="generating" class="preview-state">正在生成条码...</view>
      <view v-else-if="errorMessage" class="preview-state preview-error">{{ errorMessage }}</view>
      <image v-else class="barcode-image" :src="barcodeImageUrl" mode="widthFix" @click="previewImage" />
    </view>

    <view class="section-title">标签尺寸</view>
    <view class="size-grid">
      <view
        v-for="size in labelSizes"
        :key="size.id"
        class="size-option"
        :class="{ 'size-option--selected': selectedSizeId === size.id }"
        @click="selectSize(size)"
      >
        <text class="size-name">{{ size.widthMm }} × {{ size.heightMm }} mm</text>
        <text class="size-pixels">{{ size.widthMm * PIXELS_PER_MM }} × {{ size.heightMm * PIXELS_PER_MM }} px</text>
      </view>
    </view>

    <text class="print-note">
      CODE 128 图片按 203 DPI 热敏打印机生成。打印时请按实际尺寸或 100% 输出，并选择对应标签纸尺寸。
    </text>

    <view
      class="save-button"
      :class="{ 'save-button--disabled': !barcodeImageUrl || generating || saving }"
      @click="saveImage"
    >
      {{ saving ? '保存中...' : '保存条码图片到相册' }}
    </view>

    <canvas
      canvas-id="barcodePrintCanvas"
      class="barcode-canvas"
      :width="CANVAS_WIDTH"
      :height="CANVAS_HEIGHT"
    />
  </view>
</template>

<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { encodeCode128 } from '@/utils/barcode'

const PIXELS_PER_MM = 8
const CANVAS_WIDTH = 640
const CANVAS_HEIGHT = 200
const labelSizes = [
  { id: '30x10', widthMm: 30, heightMm: 10 },
  { id: '40x12', widthMm: 40, heightMm: 12 },
  { id: '50x15', widthMm: 50, heightMm: 15 },
  { id: '60x20', widthMm: 60, heightMm: 20 },
  { id: '80x25', widthMm: 80, heightMm: 25 },
]

const barcode = ref('')
const productName = ref('')
const selectedSizeId = ref('60x20')
const barcodeImageUrl = ref('')
const errorMessage = ref('')
const generating = ref(false)
const saving = ref(false)

const selectedSize = computed(
  () => labelSizes.find((size) => size.id === selectedSizeId.value) || labelSizes[3],
)

onLoad((options) => {
  const key = typeof options?.key === 'string' ? options.key : ''
  if (!key) {
    errorMessage.value = '商品条码不存在'
    return
  }

  const data: unknown = uni.getStorageSync(key)
  uni.removeStorageSync(key)
  if (!isBarcodePrintData(data) || !data.barcode) {
    errorMessage.value = '商品条码不存在'
    return
  }
  barcode.value = data.barcode
  productName.value = data.name
  void generatePreview()
})

function isBarcodePrintData(value: unknown): value is { barcode: string; name: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'barcode' in value &&
    typeof value.barcode === 'string' &&
    'name' in value &&
    typeof value.name === 'string'
  )
}

async function selectSize(size: (typeof labelSizes)[number]) {
  if (generating.value || selectedSizeId.value === size.id) return
  selectedSizeId.value = size.id
  await generatePreview()
}

async function generatePreview() {
  if (!barcode.value || generating.value) return
  generating.value = true
  barcodeImageUrl.value = ''
  errorMessage.value = ''
  try {
    barcodeImageUrl.value = await renderBarcodeImage(barcode.value, productName.value, selectedSize.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '条码图片生成失败'
  } finally {
    generating.value = false
  }
}

function renderBarcodeImage(
  value: string,
  name: string,
  size: (typeof labelSizes)[number],
): Promise<string> {
  const patterns = encodeCode128(value)
  const width = size.widthMm * PIXELS_PER_MM
  const height = size.heightMm * PIXELS_PER_MM
  const moduleCount =
    patterns.reduce(
      (total, pattern) =>
        total + [...pattern].reduce((patternWidth, part) => patternWidth + Number(part), 0),
      0,
    )
  const moduleWidth = Math.floor(width / (moduleCount + 20))
  if (moduleWidth < 1) {
    throw new Error('此条码过长，所选标签尺寸无法清晰打印')
  }
  const quietZone = moduleWidth * 10

  const context = uni.createCanvasContext('barcodePrintCanvas')
  const verticalMargin = Math.max(3, Math.floor(height * 0.04))
  const textFontSize = Math.max(8, Math.floor(height * 0.07))
  const textLineHeight = Math.ceil(textFontSize * 1.35)
  const nameY = height - verticalMargin - textLineHeight / 2
  const valueY = nameY - textLineHeight
  const barTop = verticalMargin
  const barHeight = Math.floor(valueY - textLineHeight / 2 - barTop - 2)
  if (barHeight < 16) {
    throw new Error('所选标签高度不足，无法清晰显示条码和商品名称')
  }
  const barcodeWidth = moduleCount * moduleWidth
  let x = Math.floor((width - barcodeWidth) / 2)

  context.setFillStyle('#ffffff')
  context.fillRect(0, 0, width, height)
  context.setFillStyle('#111827')

  patterns.forEach((pattern) => {
    [...pattern].forEach((part, partIndex) => {
      const partWidth = Number(part) * moduleWidth
      if (partIndex % 2 === 0) {
        context.fillRect(x, barTop, partWidth, barHeight)
      }
      x += partWidth
    })
  })

  context.setFontSize(textFontSize)
  context.setTextAlign('center')
  context.setTextBaseline('middle')
  context.fillText(value, width / 2, valueY, width - quietZone * 2)
  context.setFontSize(textFontSize)
  context.fillText(name, width / 2, nameY, width - quietZone * 2)

  return new Promise((resolve, reject) => {
    context.draw(false, () => {
      uni.canvasToTempFilePath({
        canvasId: 'barcodePrintCanvas',
        width,
        height,
        destWidth: width,
        destHeight: height,
        fileType: 'png',
        success: ({ tempFilePath }) => resolve(tempFilePath),
        fail: (error) => reject(new Error(error.errMsg || '条码图片导出失败')),
      })
    })
  })
}

function previewImage() {
  if (barcodeImageUrl.value) {
    uni.previewImage({ urls: [barcodeImageUrl.value], current: barcodeImageUrl.value })
  }
}

function saveImage() {
  if (!barcodeImageUrl.value || generating.value || saving.value) return

  saving.value = true
  uni.saveImageToPhotosAlbum({
    filePath: barcodeImageUrl.value,
    success: () => {
      uni.showToast({ title: '已保存到相册', icon: 'success' })
    },
    fail: (error) => {
      const message = error.errMsg || ''
      if (/auth deny|authorize/i.test(message)) {
        uni.showModal({
          title: '需要相册权限',
          content: '请在设置中允许保存图片到相册。',
          confirmText: '去设置',
          success: (result) => {
            if (result.confirm) uni.openSetting({})
          },
        })
        return
      }
      uni.showToast({ title: message || '保存图片失败', icon: 'none' })
    },
    complete: () => {
      saving.value = false
    },
  })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 24rpx calc(40rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.product-card,
.preview-card,
.size-option {
  border: 1rpx solid #ebedf0;
  border-radius: 16rpx;
  background: #ffffff;
}

.product-card {
  padding: 24rpx;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.product-name,
.product-code,
.preview-state,
.size-name,
.size-pixels,
.print-note {
  display: block;
}

.product-name {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.product-code {
  color: #6b7280;
  font-size: 24rpx;
  word-break: break-all;
}

.preview-card {
  min-height: 220rpx;
  margin-top: 20rpx;
  padding: 20rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.barcode-image {
  display: block;
  width: 100%;
}

.preview-state {
  color: #6b7280;
  font-size: 26rpx;
  text-align: center;
}

.preview-error {
  color: #b42318;
}

.section-title {
  margin: 28rpx 4rpx 14rpx;
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
}

.size-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14rpx;
}

.size-option {
  min-height: 112rpx;
  padding: 18rpx;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8rpx;
  box-sizing: border-box;
}

.size-option--selected {
  border-color: #1f2937;
  box-shadow: inset 0 0 0 1rpx #1f2937;
}

.size-name {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
}

.size-pixels {
  color: #8b929c;
  font-size: 22rpx;
}

.print-note {
  margin-top: 18rpx;
  color: #6b7280;
  font-size: 22rpx;
  line-height: 1.6;
}

.save-button {
  height: 88rpx;
  margin-top: 28rpx;
  border-radius: 12rpx;
  background: #1f2937;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28rpx;
  font-weight: 600;
}

.save-button--disabled {
  opacity: 0.45;
}

.barcode-canvas {
  position: fixed;
  left: -1000px;
  top: -1000px;
  width: 640px;
  height: 200px;
  opacity: 0;
}
</style>
