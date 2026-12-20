<template>
  <view class="page">
    <view v-if="loading && !errorMessage" class="loading-mask">
      <view class="loading-card">
        <van-loading size="24px" />
        <text>正在读取打印设置...</text>
      </view>
    </view>
    <view class="intro-card">
      <text class="intro-title">{{ hasSavedSettings ? '打印设置' : '首次打印设置' }}</text>
      <text class="intro-description">按当前用户和单据类型保存纸张规格。打印份数请在打印机上设置。</text>
    </view>

    <view class="section-card">
      <text class="section-title">单据类型打印方案</text>
      <text class="section-description">每种单据可独立选择纸张规格。</text>
      <view class="tip-box">
        <text class="tip-title">提示</text>
        <text class="tip-content">三联复写单据请选择 241 × 140 mm；热敏打印机按纸宽选择 58/88 mm。PDF 每次生成一页，打印份数请在打印机设置，多份内容相同。</text>
      </view>
      <view v-for="template in templateOptions" :key="template.type" class="template-row">
        <view class="template-heading">
          <text class="template-title">{{ template.label }}</text>
          <text class="template-description">{{ template.description }}</text>
        </view>
        <view class="paper-choice-group">
          <text class="paper-group-title">三联单据纸</text>
          <view class="choice-row paper-choice-row">
            <view
              class="choice paper-choice"
              :class="{ 'choice--selected': settings.paperFormatByType[template.type] === formPaperOption.value }"
              @click="setPaperFormat(template.type, formPaperOption.value)"
            >
              {{ formPaperOption.label }}
            </view>
          </view>
        </view>
        <view class="paper-choice-group">
          <text class="paper-group-title">热敏打印机</text>
          <view class="choice-row paper-choice-row">
          <view
            v-for="paper in thermalPaperOptions"
            :key="paper.value"
            class="choice paper-choice"
            :class="{ 'choice--selected': settings.paperFormatByType[template.type] === paper.value }"
            @click="setPaperFormat(template.type, paper.value)"
          >
            {{ paper.label }}
          </view>
          </view>
        </view>
        <text class="template-description">
          {{ getPaperDescription(settings.paperFormatByType[template.type]) }}
        </text>
      </view>
    </view>

    <view v-if="errorMessage" class="error-message">{{ errorMessage }}</view>
    <view class="save-button" :class="{ 'save-button--disabled': loading || saving }" @click="save">
      {{ saving ? '保存中...' : '保存设置' }}
    </view>
  </view>
</template>

<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import {
  getStockPrintSettings,
  saveStockPrintSettings,
  type StockPrintDocumentType,
  type StockPrintPaperFormat,
  type StockPrintSettings,
} from '@/services/stock'

const authStore = useAuthStore()
const tenantId = ref('')
const loading = ref(true)
const saving = ref(false)
const hasSavedSettings = ref(false)
const errorMessage = ref('')

const defaultSettings: StockPrintSettings = {
  paperFormatByType: {
    inbound: 'form-241x140',
    outbound: 'form-241x140',
    transfer: 'form-241x140',
    stockCheck: 'form-241x140',
  },
}

const settings = ref<StockPrintSettings>(cloneSettings(defaultSettings))
const formPaperOption = {
  value: 'form-241x140' as StockPrintPaperFormat,
  label: '241 × 140 mm',
  description: '固定尺寸，适合三联复写单据',
}
const thermalPaperOptions: Array<{
  value: StockPrintPaperFormat
  label: string
  description: string
}> = [
  { value: 'receipt-58', label: '58 mm 小票', description: '热敏纸，长度随内容适配' },
  { value: 'receipt-88', label: '88 mm 小票', description: '热敏纸，长度随内容适配' },
]
const paperOptions = [formPaperOption, ...thermalPaperOptions]
const templateOptions: Array<{
  type: StockPrintDocumentType
  label: string
  description: string
}> = [
  { type: 'inbound', label: '入库单', description: '入库记录' },
  { type: 'outbound', label: '出库单', description: '出库记录' },
  { type: 'transfer', label: '调拨单', description: '内部仓库调拨' },
  { type: 'stockCheck', label: '盘点单', description: '库存盘点记录' },
]
onLoad(() => {
  const activeTenantId = authStore.currentTenant?.tenantId
  if (!activeTenantId) {
    loading.value = false
    errorMessage.value = '请先登录并选择工作空间'
    return
  }
  tenantId.value = activeTenantId
  void loadSettings()
})

async function loadSettings() {
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await getStockPrintSettings(tenantId.value)
    if (result.settings) {
      settings.value = mergeSettings(result.settings)
      hasSavedSettings.value = true
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '读取打印设置失败'
  } finally {
    loading.value = false
  }
}

function setPaperFormat(type: StockPrintDocumentType, paperFormat: StockPrintPaperFormat) {
  settings.value = {
    ...settings.value,
    paperFormatByType: { ...settings.value.paperFormatByType, [type]: paperFormat },
  }
}

async function save() {
  if (!tenantId.value || saving.value || loading.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    const result = await saveStockPrintSettings(tenantId.value, settings.value)
    settings.value = result.settings
    hasSavedSettings.value = true
    uni.showModal({
      title: '保存成功',
      content: '打印设置已保存，后续打印将按单据类型应用对应纸张。',
      showCancel: false,
      confirmText: '知道了',
      success: () => uni.navigateBack(),
    })
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '保存打印设置失败'
  } finally {
    saving.value = false
  }
}

function cloneSettings(value: StockPrintSettings): StockPrintSettings {
  return {
    ...value,
    paperFormatByType: { ...value.paperFormatByType },
  }
}

function mergeSettings(value: StockPrintSettings): StockPrintSettings {
  const legacyPaperFormat = isPaperFormat(value.paperFormat) ? value.paperFormat : undefined
  const paperFormatByType = {} as StockPrintSettings['paperFormatByType']
  for (const type of Object.keys(defaultSettings.paperFormatByType) as StockPrintDocumentType[]) {
    const savedPaperFormat = value.paperFormatByType?.[type]
    paperFormatByType[type] = isPaperFormat(savedPaperFormat)
      ? savedPaperFormat
      : legacyPaperFormat || defaultSettings.paperFormatByType[type]
  }
  return {
    paperFormatByType,
  }
}

function isPaperFormat(value: unknown): value is StockPrintPaperFormat {
  return paperOptions.some((paper) => paper.value === value)
}

function getPaperDescription(paperFormat: StockPrintPaperFormat) {
  return paperOptions.find((paper) => paper.value === paperFormat)?.description || ''
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 28rpx 56rpx;
  box-sizing: border-box;
  background: #f5f7fa;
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

.loading-card {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 28rpx 36rpx;
  border-radius: 16rpx;
  background: #ffffff;
  color: #4b5563;
  font-size: 23rpx;
}

.intro-card,
.section-card {
  margin-bottom: 20rpx;
  padding: 26rpx;
  border: 1rpx solid #edf0f5;
  border-radius: 16rpx;
  background: #ffffff;
}

.intro-card {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.intro-title,
.section-title {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.intro-description,
.section-description,
.option-description,
.template-description,
.hint {
  color: #858b95;
  font-size: 22rpx;
  line-height: 1.5;
}

.section-title {
  display: block;
  margin-bottom: 18rpx;
  font-size: 27rpx;
}

.template-heading {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.template-title {
  color: #20252b;
  font-size: 24rpx;
  font-weight: 600;
}

.section-description {
  display: block;
  margin-top: -6rpx;
  margin-bottom: 16rpx;
}

.template-row {
  padding: 18rpx 0;
  border-bottom: 1rpx solid #f0f1f3;
}

.template-row:last-of-type {
  border-bottom: 0;
}

.choice-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 14rpx;
}

.paper-choice-row {
  margin-bottom: 8rpx;
}

.paper-choice-group {
  margin-top: 16rpx;
}

.paper-group-title {
  display: block;
  color: #4b5563;
  font-size: 22rpx;
  font-weight: 600;
}

.choice {
  min-width: 104rpx;
  padding: 12rpx 20rpx;
  border: 1rpx solid #dfe3e9;
  border-radius: 12rpx;
  color: #4b5563;
  font-size: 23rpx;
  text-align: center;
}

.choice--selected {
  border-color: #2563eb;
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 600;
}

.paper-choice {
  flex: 1;
  min-width: 180rpx;
}

.tip-box {
  display: block;
  margin: 18rpx 0 4rpx;
  padding: 18rpx;
  border-radius: 12rpx;
  background: #f0f6ff;
}

.tip-title {
  display: block;
  margin-bottom: 6rpx;
  color: #1d4ed8;
  font-size: 22rpx;
  font-weight: 600;
}

.tip-content {
  color: #4b5563;
  font-size: 21rpx;
  line-height: 1.5;
}

.error-message {
  margin: 12rpx 4rpx;
  color: #b91c1c;
  font-size: 22rpx;
}

.save-button {
  padding: 24rpx;
  border-radius: 16rpx;
  background: #2563eb;
  color: #ffffff;
  font-size: 26rpx;
  font-weight: 600;
  text-align: center;
}

.save-button--disabled {
  opacity: 0.55;
}
</style>
