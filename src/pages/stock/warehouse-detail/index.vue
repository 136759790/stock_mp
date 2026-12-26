<template>
  <view class="detail-page">
    <view v-if="!loading && errorMessage" class="state-card">
      <text class="state-title">仓库加载失败</text>
      <text class="state-message">{{ errorMessage }}</text>
      <view class="retry-button" @click="loadWarehouse">重试</view>
    </view>

    <template v-else-if="warehouse">
      <view class="profile-card">
        <view class="profile-avatar">仓</view>
        <text class="profile-name">{{ warehouse.name }}</text>
        <text class="profile-type">仓库档案</text>
      </view>

      <view class="info-card">
        <view class="info-row">
          <text class="info-label">联系人</text>
          <text class="info-value">{{ warehouse.contact || '未填写' }}</text>
        </view>
        <view class="info-row">
          <text class="info-label">联系电话</text>
          <text v-if="warehouse.phone" class="info-value info-value--phone"
            @click="callPhone(warehouse.phone)">{{ warehouse.phone }}</text>
          <text v-else class="info-value">未填写</text>
        </view>
        <view class="info-row">
          <text class="info-label">描述</text>
          <text class="info-value">{{ warehouse.address || '未填写' }}</text>
        </view>
      </view>
      <view class="edit-button" hover-class="edit-button--hover" @click="openEditDialog">
        编辑档案
      </view>
    </template>

    <van-popup :show="showEditDialog" position="center" round @close="closeEditDialog">
      <view class="edit-dialog">
        <text class="dialog-title">编辑仓库</text>
        <view class="dialog-fields">
          <van-field label="名称" required :border="true" :value="editName" maxlength="40"
            placeholder="请输入仓库名称" @change="handleNameChange" />
          <van-field label="联系人" :border="true" :value="editContact" maxlength="40"
            placeholder="选填" @change="handleContactChange" />
          <van-field label="联系电话" :border="true" :value="editPhone" maxlength="20"
            placeholder="选填" @change="handlePhoneChange" />
          <van-field label="描述" :border="false" :value="editDescription" maxlength="200"
            placeholder="选填" @change="handleDescriptionChange" />
        </view>
        <text v-if="formError" class="form-error">{{ formError }}</text>
        <view class="dialog-actions">
          <view class="dialog-button dialog-button--cancel" @click="closeEditDialog">取消</view>
          <view class="dialog-button dialog-button--save" :class="{ 'is-saving': saving }"
            @click="saveWarehouse">
            {{ saving ? '保存中...' : '保存' }}
          </view>
        </view>
      </view>
    </van-popup>

    <view v-if="loading" class="loading-mask">
      <view class="loading-panel">
        <van-loading size="24px" vertical>正在加载仓库详情...</van-loading>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import {
  listStockOptions,
  updateStockWarehouse,
  type StockOption,
} from '@/services/stock'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const warehouseId = ref('')
const warehouse = ref<StockOption | null>(null)
const loading = ref(false)
const errorMessage = ref('')
const showEditDialog = ref(false)
const saving = ref(false)
const editName = ref('')
const editContact = ref('')
const editPhone = ref('')
const editDescription = ref('')
const formError = ref('')

onLoad((options) => {
  warehouseId.value = decode(options?.id)
  if (!warehouseId.value) {
    errorMessage.value = '仓库信息无效'
    return
  }
  void loadWarehouse()
})

function decode(value: unknown) {
  if (typeof value !== 'string') return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

async function loadWarehouse() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !warehouseId.value) {
    errorMessage.value = tenantId ? '仓库信息无效' : '请先选择工作空间'
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const result = await listStockOptions(tenantId, 'warehouse')
    warehouse.value = result.options.find((item) => item.optionId === warehouseId.value) || null
    if (!warehouse.value) errorMessage.value = '仓库不存在或已移除'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载仓库失败，请重试'
  } finally {
    loading.value = false
  }
}

function openEditDialog() {
  if (!warehouse.value) return
  editName.value = warehouse.value.name
  editContact.value = warehouse.value.contact || ''
  editPhone.value = warehouse.value.phone || ''
  editDescription.value = warehouse.value.address || ''
  formError.value = ''
  showEditDialog.value = true
}

function closeEditDialog() {
  if (!saving.value) showEditDialog.value = false
}

function readFieldValue(event: { detail?: string | { value?: string } }) {
  return typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function handleNameChange(event: { detail?: string | { value?: string } }) {
  editName.value = readFieldValue(event)
  formError.value = ''
}

function handleContactChange(event: { detail?: string | { value?: string } }) {
  editContact.value = readFieldValue(event)
}

function handlePhoneChange(event: { detail?: string | { value?: string } }) {
  editPhone.value = readFieldValue(event)
}

function handleDescriptionChange(event: { detail?: string | { value?: string } }) {
  editDescription.value = readFieldValue(event)
}

async function saveWarehouse() {
  if (saving.value) return
  const currentWarehouse = warehouse.value
  const name = editName.value.trim()
  if (!currentWarehouse || !name || name.length > 40) {
    formError.value = '请输入 1 至 40 个字符的仓库名称'
    return
  }
  if (editContact.value.trim().length > 40) {
    formError.value = '联系人最多可输入 40 个字符'
    return
  }
  if (editPhone.value.trim().length > 20) {
    formError.value = '联系电话最多可输入 20 个字符'
    return
  }
  if (editDescription.value.trim().length > 200) {
    formError.value = '描述最多可输入 200 个字符'
    return
  }
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    formError.value = '请先选择工作空间'
    return
  }

  saving.value = true
  formError.value = ''
  try {
    const result = await updateStockWarehouse(
      tenantId,
      currentWarehouse.optionId,
      name,
      editContact.value.trim(),
      editDescription.value.trim(),
      editPhone.value.trim(),
    )
    warehouse.value = result.option
    showEditDialog.value = false
    uni.showToast({ title: '仓库已更新', icon: 'success' })
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '保存失败，请重试'
  } finally {
    saving.value = false
  }
}

function callPhone(phone: string) {
  const phoneNumber = phone.trim()
  if (!phoneNumber) return
  uni.makePhoneCall({
    phoneNumber,
    fail: (error) => {
      if (!error.errMsg?.toLowerCase().includes('cancel')) {
        uni.showToast({ title: '无法拨打该号码', icon: 'none' })
      }
    },
  })
}
</script>

<style scoped>
.detail-page {
  min-height: 100vh;
  padding: 32rpx 28rpx;
  box-sizing: border-box;
  background: #f4f4f5;
}

.profile-card,
.info-card,
.state-card {
  border: 1rpx solid #e4e4e7;
  border-radius: 16rpx;
  background: #ffffff;
}

.profile-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 40rpx 28rpx;
}

.profile-avatar {
  display: flex;
  width: 104rpx;
  height: 104rpx;
  align-items: center;
  justify-content: center;
  border-radius: 24rpx;
  background: #f4f4f5;
  color: #3f3f46;
  font-size: 40rpx;
  font-weight: 700;
}

.profile-name {
  max-width: 100%;
  margin-top: 20rpx;
  color: #18181b;
  font-size: 34rpx;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.profile-type {
  margin-top: 10rpx;
  color: #71717a;
  font-size: 24rpx;
}

.info-card {
  margin-top: 20rpx;
  padding: 0 24rpx;
}

.info-row {
  display: flex;
  min-height: 92rpx;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  border-bottom: 1rpx solid #e4e4e7;
}

.info-row:last-child {
  border-bottom: 0;
}

.info-label {
  flex: 0 0 120rpx;
  color: #71717a;
  font-size: 25rpx;
}

.info-value {
  flex: 1;
  color: #18181b;
  font-size: 25rpx;
  text-align: right;
  overflow-wrap: anywhere;
}

.info-value--phone {
  color: #16a34a;
  text-decoration: underline;
}

.edit-button {
  display: flex;
  height: 88rpx;
  align-items: center;
  justify-content: center;
  margin-top: 24rpx;
  border-radius: 14rpx;
  background: #18181b;
  color: #ffffff;
  font-size: 27rpx;
  font-weight: 600;
}

.edit-button--hover {
  opacity: 0.86;
}

.edit-dialog {
  width: 640rpx;
  max-width: calc(100vw - 80rpx);
  padding: 28rpx;
  box-sizing: border-box;
}

.dialog-title {
  display: block;
  margin-bottom: 24rpx;
  color: #18181b;
  font-size: 32rpx;
  font-weight: 700;
}

.dialog-fields {
  overflow: hidden;
  border: 1rpx solid #e4e4e7;
  border-radius: 12rpx;
}

.form-error {
  display: block;
  margin-top: 14rpx;
  color: #b91c1c;
  font-size: 23rpx;
}

.dialog-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16rpx;
  margin-top: 24rpx;
}

.dialog-button {
  display: flex;
  height: 80rpx;
  align-items: center;
  justify-content: center;
  border-radius: 12rpx;
  font-size: 26rpx;
  font-weight: 600;
}

.dialog-button--cancel {
  border: 1rpx solid #e4e4e7;
  color: #3f3f46;
}

.dialog-button--save {
  background: #18181b;
  color: #ffffff;
}

.dialog-button--save.is-saving {
  opacity: 0.6;
}

.state-card {
  display: flex;
  min-height: 260rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  padding: 32rpx;
  color: #71717a;
  text-align: center;
}

.state-title {
  color: #18181b;
  font-size: 28rpx;
  font-weight: 600;
}

.state-message {
  font-size: 24rpx;
}

.retry-button {
  margin-top: 8rpx;
  padding: 12rpx 24rpx;
  border-radius: 10rpx;
  background: #18181b;
  color: #ffffff;
}

.loading-mask {
  position: fixed;
  z-index: 20;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(24, 24, 27, 0.3);
}

.loading-panel {
  padding: 32rpx 44rpx;
  border-radius: 16rpx;
  background: #ffffff;
  color: #3f3f46;
  font-size: 24rpx;
}
</style>
