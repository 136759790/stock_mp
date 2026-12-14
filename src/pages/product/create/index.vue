<template>
  <view class="page">
    <!-- 基础信息 -->
    <view class="section-heading">
      <view class="section-title-group">
        <view class="section-bar" />
        <text class="section-title">基础信息</text>
      </view>
      <text class="section-hint">* 为必填项</text>
    </view>

    <view class="card-block">
      <van-cell-group :border="false">
        <van-field label="商品名称" required :border="true" :value="form.name" maxlength="40" placeholder="请输入商品名称"
          @change="updateField('name', $event)" />
        <van-field label="商品条码" :border="false" :value="form.barcode" maxlength="64" placeholder="可扫码，留空自动生成"
          @change="updateField('barcode', $event)">
          <template #button>
            <van-button size="small" plain type="primary" icon="scan" @click="scanBarcode">
              扫码
            </van-button>
          </template>
        </van-field>
      </van-cell-group>
    </view>

    <!-- 分类与仓储 -->
    <view class="section-heading">
      <view class="section-title-group">
        <view class="section-bar" />
        <text class="section-title">分类与仓储</text>
      </view>
    </view>

    <view class="card-block">
      <view class="group-row">
        <view class="group-label-wrap">
          <van-icon name="cluster-o" size="17px" color="#1684fc" />
          <text class="group-label">商品分组</text>
        </view>
        <view class="dropdown-wrap">
          <van-dropdown-menu active-color="#1684fc" :overlay="true">
            <van-dropdown-item :title="selectedGroupName || '选择分组（选填）'" :value="selectedGroupId || noGroupValue"
              :options="groupOptions" @change="handleGroupChange" />
          </van-dropdown-menu>
        </view>
      </view>

      <van-cell-group :border="false">
        <van-field label="规格" :border="true" :value="form.specification" maxlength="80" placeholder="例如：500ml / 箱"
          @change="updateField('specification', $event)" />
        <van-field label="存放位置" :border="true" :value="form.location" maxlength="100" placeholder="例如：A区-01货架"
          @change="updateField('location', $event)" />
        <van-field label="备注" type="textarea" :border="false" :value="form.notes" maxlength="500" autosize
          placeholder="补充商品说明" @change="updateField('notes', $event)" />
      </van-cell-group>
    </view>

    <!-- 到期管理 -->
    <view class="section-heading">
      <view class="section-title-group">
        <view class="section-bar" />
        <text class="section-title">到期管理</text>
      </view>
    </view>

    <view class="card-block expiry-setting">
      <view class="expiry-copy">
        <text class="expiry-title">管理到期日期</text>
        <text class="expiry-description">开启后，入库时必须为每个批次填写到期日期</text>
      </view>
      <van-switch :checked="form.requiresExpiry" size="24px" @change="handleExpiryToggle" />
    </view>

    <!-- 错误提示 -->
    <view v-if="formError" class="error-banner">
      <view class="error-left">
        <van-icon name="warning-o" size="18px" color="#d93025" />
        <text class="error-text">{{ formError }}</text>
      </view>
    </view>

    <view v-if="pageError" class="error-banner">
      <view class="error-left">
        <van-icon name="warning-o" size="18px" color="#d93025" />
        <text class="error-text">{{ pageError }}</text>
      </view>
      <view class="retry-btn" @click="loadGroups">重试</view>
    </view>

    <!-- 底部保存栏 -->
    <view class="submit-bar">
      <van-button block type="primary" icon="passed" :loading="saving" @click="submit">
        保存商品
      </van-button>
    </view>

    <!-- 新增分组弹窗 -->
    <van-popup :show="showGroupPopup" position="bottom" round safe-area-inset-bottom @close="showGroupPopup = false">
      <view class="group-popup">
        <view class="popup-header">
          <view class="section-title-group">
            <view class="section-bar" />
            <text class="popup-title">新增分组</text>
          </view>
          <view class="close-btn" @click="showGroupPopup = false">
            <van-icon name="cross" size="18px" color="#6b7280" />
          </view>
        </view>

        <view class="popup-field-box">
          <van-field label="分组名称" required :border="false" :value="newGroupName" maxlength="40" placeholder="请输入分组名称"
            @change="handleGroupNameChange" />
        </view>

        <view v-if="groupError" class="popup-error-box">
          <van-icon name="warning-o" size="15px" color="#d93025" />
          <text class="group-error">{{ groupError }}</text>
        </view>

        <view class="popup-actions">
          <van-button block @click="showGroupPopup = false">取消</van-button>
          <van-button block type="primary" :loading="creatingGroup" @click="createGroup">
            保存分组
          </van-button>
        </view>
      </view>
    </van-popup>

  </view>
</template>

<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { computed, reactive, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { createInventoryItem } from '@/services/inventory'
import {
  createStockProductGroup,
  listStockProductGroups,
  type StockProductGroup,
} from '@/services/stock'
import type { InventoryItemInput } from '@/types/inventory'

interface ProductForm extends InventoryItemInput {
  name: string
  barcode: string
  specification: string
  location: string
  notes: string
  requiresExpiry: boolean
}

type ProductTextField = 'name' | 'barcode' | 'specification' | 'location' | 'notes'

interface GroupOption {
  text: string
  value: string
}

const noGroupValue = '__no_group__'
const addGroupValue = '__add_group__'
const authStore = useAuthStore()
const form = reactive<ProductForm>({
  name: '',
  barcode: '',
  groupId: '',
  specification: '',
  location: '',
  notes: '',
  requiresExpiry: false,
})
const groups = ref<StockProductGroup[]>([])
const selectedGroupId = ref('')
const newGroupName = ref('')
const formError = ref('')
const pageError = ref('')
const groupError = ref('')
const saving = ref(false)
const creatingGroup = ref(false)
const showGroupPopup = ref(false)

const selectedGroupName = computed(
  () => groups.value.find((group) => group.groupId === selectedGroupId.value)?.name ?? '',
)
const groupOptions = computed<GroupOption[]>(() => [
  { text: '不分组', value: noGroupValue },
  ...groups.value.map((group) => ({ text: group.name, value: group.groupId })),
  { text: '＋ 新增分组', value: addGroupValue },
])

onLoad(() => {
  if (!authStore.isAuthenticated || !authStore.currentTenant) {
    uni.switchTab({ url: '/pages/home/index' })
    return
  }
  void loadGroups()
})

async function loadGroups() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    pageError.value = '请先选择租户'
    return
  }

  pageError.value = ''
  try {
    const result = await listStockProductGroups(tenantId)
    groups.value = result.groups
  } catch (error) {
    pageError.value = getErrorMessage(error)
  }
}

function updateField(
  field: ProductTextField,
  event: { detail?: string | { value?: string } },
) {
  const value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  form[field] = value
}

function handleGroupChange(event: { detail?: string | { value?: string } }) {
  const value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  if (value === addGroupValue) {
    newGroupName.value = ''
    groupError.value = ''
    showGroupPopup.value = true
    return
  }
  selectedGroupId.value = value === noGroupValue ? '' : value
  form.groupId = selectedGroupId.value
}

function handleGroupNameChange(event: { detail?: string | { value?: string } }) {
  newGroupName.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

async function createGroup() {
  const name = newGroupName.value.trim()
  if (!name || name.length > 40) {
    groupError.value = '请输入 1 至 40 个字符的分组名称'
    return
  }

  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    groupError.value = '请先选择租户'
    return
  }

  creatingGroup.value = true
  groupError.value = ''
  try {
    const result = await createStockProductGroup(tenantId, name)
    groups.value = [...groups.value, result.group]
    selectedGroupId.value = result.group.groupId
    form.groupId = result.group.groupId
    showGroupPopup.value = false
  } catch (error) {
    groupError.value = getErrorMessage(error)
  } finally {
    creatingGroup.value = false
  }
}

function scanBarcode() {
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['barCode', 'qrCode'],
    success(result) {
      form.barcode = result.result.trim()
    },
    fail(result) {
      if (!result.errMsg?.includes('cancel')) {
        uni.showToast({ title: '扫码失败，请重试', icon: 'none' })
      }
    },
  })
}

function handleExpiryToggle(event: { detail?: unknown }) {
  const value = event.detail
  if (typeof value === 'boolean') {
    form.requiresExpiry = value
  }
}

async function submit() {
  const name = form.name.trim()
  if (!name || name.length > 40) {
    formError.value = '请输入 1 至 40 个字符的商品名称'
    return
  }

  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    formError.value = '请先选择租户'
    return
  }

  saving.value = true
  formError.value = ''
  try {
    await createInventoryItem(tenantId, {
      ...form,
      name,
      barcode: form.barcode.trim(),
      groupId: selectedGroupId.value || undefined,
      specification: form.specification.trim(),
      location: form.location.trim(),
      notes: form.notes.trim(),
      requiresExpiry: form.requiresExpiry,
    })
    uni.showToast({ title: '商品已保存', icon: 'success' })
    uni.navigateBack()
  } catch (error) {
    formError.value = getErrorMessage(error)
  } finally {
    saving.value = false
  }
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 28rpx 170rpx;
  box-sizing: border-box;
  background: linear-gradient(180deg, #eef5ff 0%, #f5f7fa 260rpx, #f5f7fa 100%);
}

/* 分区标题 */
.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 28rpx 4rpx 14rpx;
}

.section-title-group {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.section-bar {
  width: 8rpx;
  height: 28rpx;
  border-radius: 999rpx;
  background: linear-gradient(180deg, #1684fc 0%, #4da3ff 100%);
}

.section-title {
  font-size: 29rpx;
  font-weight: 700;
  color: #1a2233;
}

.expiry-setting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  padding: 24rpx;
}

.expiry-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
}

.expiry-title {
  color: #20252b;
  font-size: 26rpx;
  font-weight: 600;
}

.expiry-description {
  margin-top: 8rpx;
  color: #8a9099;
  font-size: 21rpx;
  line-height: 1.5;
}

.section-hint {
  font-size: 21rpx;
  color: #8a92a0;
}

/* 表单卡片容器 */
.card-block {
  border-radius: 20rpx;
  background: #ffffff;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
  border: 1rpx solid #edf0f5;
  overflow: hidden;
}

/* 分组下拉行 */
.group-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6rpx 20rpx 6rpx 28rpx;
  border-bottom: 1rpx solid #f1f3f7;
}

.group-label-wrap {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex-shrink: 0;
}

.group-label {
  font-size: 26rpx;
  font-weight: 500;
  color: #323233;
}

.dropdown-wrap {
  flex: 1;
  max-width: 360rpx;
}

.dropdown-wrap :deep(.van-dropdown-menu) {
  height: 80rpx;
  background-color: transparent;
  box-shadow: none;
}

.dropdown-wrap :deep(.van-dropdown-menu__title) {
  font-size: 25rpx;
  font-weight: 600;
  color: #1f2937;
}

/* 错误提示 */
.error-banner {
  margin-top: 18rpx;
  padding: 18rpx 22rpx;
  border-radius: 16rpx;
  background: #fef2f2;
  border: 1rpx solid #fecaca;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
}

.error-left {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex: 1;
}

.error-text {
  color: #b91c1c;
  font-size: 23rpx;
  line-height: 1.4;
}

.retry-btn {
  padding: 8rpx 20rpx;
  border-radius: 12rpx;
  background: #dc2626;
  color: #ffffff;
  font-size: 22rpx;
  font-weight: 600;
  flex-shrink: 0;
}

/* 底部固定操作栏 */
.submit-bar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 10;
  padding: 18rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  background: rgba(255, 255, 255, 0.96);
  border-top: 1rpx solid #edf0f5;
  box-shadow: 0 -8rpx 24rpx rgba(15, 23, 42, 0.05);
}

/* 新增分组底部弹窗 */
.group-popup {
  padding: 28rpx 24rpx calc(28rpx + env(safe-area-inset-bottom));
  background: #ffffff;
}

.popup-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20rpx;
  padding: 0 4rpx;
}

.popup-title {
  color: #111827;
  font-size: 31rpx;
  font-weight: 700;
}

.close-btn {
  width: 56rpx;
  height: 56rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
  display: flex;
  align-items: center;
  justify-content: center;
}

.popup-field-box {
  border-radius: 16rpx;
  background: #f5f7fa;
  border: 1rpx solid #e5e7eb;
  overflow: hidden;
}

.popup-field-box :deep(.van-field) {
  background-color: transparent;
}

.popup-error-box {
  margin-top: 14rpx;
  padding: 12rpx 16rpx;
  border-radius: 12rpx;
  background: #fef2f2;
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.group-error {
  color: #c62828;
  font-size: 22rpx;
}

.popup-actions {
  display: flex;
  gap: 18rpx;
  margin-top: 26rpx;
}

.popup-actions :deep(.van-button) {
  flex: 1;
  border-radius: 12rpx;
}

.submit-bar :deep(.van-button),
.popup-actions :deep(.van-button),
.card-block :deep(.van-button) {
  border-radius: 12rpx;
}
</style>