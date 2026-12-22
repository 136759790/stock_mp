<template>
  <view class="page">
    <view v-if="loading" class="loading-mask">
      <view class="loading-panel">
        <van-loading size="24px" color="#2563eb">正在加载设置</van-loading>
      </view>
    </view>

    <view v-else-if="loadError" class="error-card">
      <text class="error-text">{{ loadError }}</text>
      <button v-if="isAdmin" class="retry-button" @click="loadSettings">重试</button>
    </view>

    <template v-else>
      <view class="intro-card">
        <text class="intro-title">员工商品信息可见范围</text>
        <text class="intro-description">
          设置对整个工作空间生效，仅影响商品资料页面，不改变历史单据。管理员始终可以查看全部信息。
        </text>
      </view>

      <view class="notice-card">
        <text class="notice-title">默认保护字段</text>
        <text class="notice-description">成本价默认对非管理员隐藏，也会隐藏旧数据中的入库参考价。</text>
      </view>

      <view class="field-card">
        <view
          v-for="field in fieldOptions"
          :key="field.key"
          class="field-row"
          hover-class="field-row--hover"
          @click="toggleField(field.key)"
        >
          <view class="field-copy">
            <text class="field-title">{{ field.label }}</text>
            <text class="field-description">{{ field.description }}</text>
          </view>
          <view class="checkbox" :class="{ 'checkbox--checked': hiddenFields.includes(field.key) }">
            <text v-if="hiddenFields.includes(field.key)" class="checkbox-check">✓</text>
          </view>
        </view>
      </view>

      <text class="footnote">商品名称、商品编号、条码和库存等业务必要信息始终可见。</text>
      <button class="save-button" :loading="saving" :disabled="saving" @click="saveSettings">
        保存设置
      </button>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  getStockProductVisibilitySettings,
  saveStockProductVisibilitySettings,
} from '@/services/stock'
import type { StockProductVisibilityField } from '@/services/stock'

const authStore = useAuthStore()
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')
const loading = ref(true)
const saving = ref(false)
const loadError = ref('')
const hiddenFields = ref<StockProductVisibilityField[]>(['costPrice'])

const fieldOptions: Array<{
  key: StockProductVisibilityField
  label: string
  description: string
}> = [
  {
    key: 'costPrice',
    label: '成本价',
    description: '同时隐藏旧版商品及规格入库参考价',
  },
  {
    key: 'suggestedRetailPrice',
    label: '建议零售价',
    description: '同时隐藏旧版建议售价字段',
  },
  { key: 'brand', label: '品牌 / 规格信息', description: '隐藏商品品牌和旧版规格描述' },
  { key: 'location', label: '存放位置', description: '隐藏商品资料中的存放位置' },
  { key: 'notes', label: '备注', description: '隐藏商品备注信息' },
  { key: 'customFields', label: '自定义字段', description: '隐藏全部自定义商品字段' },
]

onShow(() => {
  void loadSettings()
})

async function loadSettings() {
  if (!isAdmin.value) {
    loading.value = false
    loadError.value = '仅管理员可以设置员工商品信息的可见范围'
    return
  }
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    loading.value = false
    loadError.value = '请先选择工作空间'
    return
  }

  loading.value = true
  loadError.value = ''
  try {
    const result = await getStockProductVisibilitySettings(tenantId)
    hiddenFields.value = result.hiddenFields
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '设置加载失败，请重试'
  } finally {
    loading.value = false
  }
}

function toggleField(field: StockProductVisibilityField) {
  hiddenFields.value = hiddenFields.value.includes(field)
    ? hiddenFields.value.filter((value) => value !== field)
    : [...hiddenFields.value, field]
}

async function saveSettings() {
  if (!isAdmin.value || saving.value) return
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    uni.showToast({ title: '请先选择工作空间', icon: 'none' })
    return
  }

  saving.value = true
  try {
    const result = await saveStockProductVisibilitySettings(tenantId, hiddenFields.value)
    hiddenFields.value = result.hiddenFields
    uni.showToast({ title: '设置已保存', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '保存设置失败，请重试',
      icon: 'none',
    })
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 32rpx 48rpx;
  box-sizing: border-box;
  background: #f5f7fa;
}

.intro-card,
.notice-card,
.field-card,
.error-card {
  border: 1rpx solid #edf0f5;
  border-radius: 20rpx;
  background: #ffffff;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
}

.intro-card {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  padding: 28rpx;
}

.intro-title {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.intro-description,
.notice-description,
.field-description,
.footnote {
  color: #858c97;
  font-size: 23rpx;
  line-height: 1.6;
}

.notice-card {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  margin-top: 20rpx;
  padding: 22rpx 26rpx;
  background: #eff6ff;
  border-color: #dbeafe;
}

.notice-title {
  color: #1d4ed8;
  font-size: 25rpx;
  font-weight: 650;
}

.notice-description {
  color: #4b6b9b;
}

.field-card {
  margin-top: 20rpx;
  padding: 0 24rpx;
}

.field-row {
  display: flex;
  min-height: 116rpx;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  border-bottom: 1rpx solid #f1f3f6;
}

.field-row:last-child {
  border-bottom: 0;
}

.field-row--hover {
  opacity: 0.72;
}

.field-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 7rpx;
}

.field-title {
  color: #273244;
  font-size: 27rpx;
  font-weight: 600;
}

.checkbox {
  display: flex;
  width: 40rpx;
  height: 40rpx;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: 2rpx solid #cbd2dc;
  border-radius: 8rpx;
  box-sizing: border-box;
}

.checkbox--checked {
  border-color: #2563eb;
  background: #2563eb;
}

.checkbox-check {
  color: #ffffff;
  font-size: 28rpx;
  line-height: 1;
}

.footnote {
  display: block;
  margin: 18rpx 6rpx 24rpx;
}

.save-button,
.retry-button {
  height: 88rpx;
  border: 0;
  border-radius: 16rpx;
  background: #2563eb;
  color: #ffffff;
  font-size: 28rpx;
  line-height: 88rpx;
}

.save-button[disabled] {
  opacity: 0.65;
}

.error-card {
  display: flex;
  min-height: 220rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 24rpx;
  padding: 28rpx;
}

.error-text {
  color: #647084;
  font-size: 26rpx;
  text-align: center;
}

.retry-button {
  width: 220rpx;
  height: 72rpx;
  font-size: 25rpx;
  line-height: 72rpx;
}

.loading-mask {
  position: fixed;
  z-index: 10;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.24);
}

.loading-panel {
  padding: 32rpx;
  border-radius: 16rpx;
  background: #ffffff;
}
</style>
