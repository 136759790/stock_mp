<template>
  <view class="tenant-form-page">
    <view class="header-card">
      <text class="header-label">{{ isEdit ? '编辑工作空间' : '新建工作空间' }}</text>
      <text class="header-title">{{ isEdit ? '修改空间资料' : '创建独立工作空间' }}</text>
    </view>

    <view class="avatar-section">
      <view class="avatar-ring" @click="previewAvatar">
        <image
          v-if="previewAvatarUrl"
          class="avatar-image"
          :src="previewAvatarUrl"
          mode="aspectFill"
        />
        <view v-else class="avatar-fallback">
          <van-icon name="shop-o" size="72rpx" color="#71717a" />
        </view>
      </view>
      <button
        class="avatar-camera"
        open-type="chooseAvatar"
        @chooseavatar="handleWechatAvatar"
      >
        +
      </button>
      <text class="avatar-tip">点击头像可预览，点击相机可更换</text>
    </view>

    <view class="form-panel">
      <view class="form-row">
        <text class="form-label">空间名称</text>
        <input
          class="form-input"
          :value="spaceName"
          maxlength="40"
          placeholder="例如：我的仓库"
          @input="handleNameInput"
        />
      </view>
    </view>

    <view v-if="!isEdit" class="location-option-card">
      <van-checkbox
        :value="locationManagementEnabled"
        shape="square"
        checked-color="#18181b"
        @change="handleLocationManagementChange"
      >
        开启库位管理
      </van-checkbox>
      <text class="location-option-description">
        开启后可在仓库下维护库位：入库选择存放库位，出库按批次库位扣减，调拨选择调入库位，盘点按库位核对和调整。开启后不能关闭；不勾选则继续使用仓库级库存方式。
      </text>
    </view>

    <text v-if="errorMessage" class="form-error">{{ errorMessage }}</text>

    <view class="footer-bar">
      <view
        class="footer-button cancel-button"
        :class="{ 'is-disabled': saving }"
        @click="cancel"
      >
        <text>取消</text>
      </view>
      <view
        class="footer-button save-button"
        :class="{ 'is-disabled': saving }"
        @click="submit"
      >
        <text>{{ saving ? '保存中...' : (isEdit ? '保存修改' : '创建空间') }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import { cloudService } from '@/services/CloudService'

const authStore = useAuthStore()
const isEdit = ref(false)
const spaceName = ref('')
const locationManagementEnabled = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const pendingAvatarTempUrl = ref('')

const previewAvatarUrl = computed(
  () => {
    if (pendingAvatarTempUrl.value) return pendingAvatarTempUrl.value
    if (!isEdit.value || !authStore.currentTenant) return ''
    return authStore.tenantAvatarTempUrls[authStore.currentTenant.tenantId] || ''
  },
)

onLoad((options) => {
  isEdit.value = options?.mode === 'edit'
  spaceName.value = isEdit.value
    ? authStore.currentTenant?.tenantName || ''
    : ''
  locationManagementEnabled.value = false
  pendingAvatarTempUrl.value = ''
  errorMessage.value = ''
  if (isEdit.value) {
    uni.setNavigationBarTitle({ title: '编辑空间资料' })
  } else {
    uni.setNavigationBarTitle({ title: '创建空间' })
  }
  void authStore.resolveTenantAvatarTempUrls()
})

function handleNameInput(event: Event & { detail?: { value?: string } }) {
  spaceName.value = event.detail?.value ?? ''
  errorMessage.value = ''
}

function handleLocationManagementChange(event: unknown) {
  const detail =
    typeof event === 'object' && event !== null && 'detail' in event
      ? event.detail
      : event
  if (typeof detail === 'boolean') {
    locationManagementEnabled.value = detail
    return
  }
  if (
    typeof detail === 'object' &&
    detail !== null &&
    'value' in detail &&
    typeof detail.value === 'boolean'
  ) {
    locationManagementEnabled.value = detail.value
  }
}

function handleWechatAvatar(event: { detail?: { avatarUrl?: string } }) {
  const avatarUrl = event.detail?.avatarUrl
  if (avatarUrl) {
    pendingAvatarTempUrl.value = avatarUrl
  }
}

function previewAvatar() {
  const url = previewAvatarUrl.value
  if (!url) {
    uni.showToast({ title: '当前没有可预览的头像', icon: 'none' })
    return
  }
  uni.previewImage({ current: url, urls: [url] })
}

async function submit() {
  if (saving.value) return
  const name = spaceName.value.trim()
  if (!name || name.length > 40) {
    errorMessage.value = '请输入 1 至 40 个字符的空间名称'
    return
  }

  saving.value = true
  errorMessage.value = ''
  try {
    if (isEdit.value) {
      const tenantId = authStore.currentTenant?.tenantId
      if (!tenantId) throw new Error('请先选择租户')

      let tenantAvatarFileId: string | undefined
      if (pendingAvatarTempUrl.value) {
        tenantAvatarFileId = await cloudService.uploadFile(
          `st/tenant/avatar/${tenantId}.png`,
          pendingAvatarTempUrl.value,
        )
      }
      await authStore.updateTenant(name, tenantAvatarFileId)
      uni.showToast({ title: '空间资料已保存', icon: 'success' })
    } else {
      const tenant = await authStore.createTenant(name, locationManagementEnabled.value)
      if (pendingAvatarTempUrl.value) {
        const tenantAvatarFileId = await cloudService.uploadFile(
          `st/tenant/avatar/${tenant.tenantId}.png`,
          pendingAvatarTempUrl.value,
        )
        await authStore.updateTenant(name, tenantAvatarFileId)
      }
      uni.showToast({ title: '空间创建成功', icon: 'success' })
    }
    returnFromPage()
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '保存空间资料失败，请稍后重试'
  } finally {
    saving.value = false
  }
}

function cancel() {
  if (!saving.value) returnFromPage()
}

function returnFromPage() {
  if (getCurrentPages().length > 1) {
    uni.navigateBack()
    return
  }
  if (authStore.currentTenant) {
    uni.reLaunch({ url: '/pages/home/index' })
    return
  }
  uni.showToast({ title: '请先创建工作空间', icon: 'none' })
}
</script>

<style scoped>
.tenant-form-page {
  display: flex;
  height: 100vh;
  box-sizing: border-box;
  flex-direction: column;
  background: #f5f6f8;
}

.header-card {
  margin: 24rpx 28rpx 16rpx;
  padding: 34rpx 28rpx;
  border-radius: 18rpx;
  background: #18181b;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.header-label {
  color: #a1a1aa;
  font-size: 22rpx;
}

.header-title {
  color: #ffffff;
  font-size: 34rpx;
  font-weight: 700;
}

.avatar-section {
  position: relative;
  width: 148rpx;
  margin: 18rpx auto 16rpx;
  display: flex;
  align-items: center;
  flex-direction: column;
}

.avatar-ring {
  width: 148rpx;
  height: 148rpx;
  overflow: hidden;
  border: 4rpx solid #ffffff;
  border-radius: 36rpx;
  background: #e4e4e7;
  box-shadow: 0 10rpx 24rpx rgba(15, 23, 42, 0.12);
}

.avatar-image {
  width: 100%;
  height: 100%;
  display: block;
}

.avatar-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #18181b;
  font-size: 56rpx;
  font-weight: 800;
}

.avatar-camera {
  position: absolute;
  right: -14rpx;
  bottom: 36rpx;
  width: 52rpx;
  height: 52rpx;
  margin: 0;
  padding: 0;
  border: 3rpx solid #ffffff;
  border-radius: 16rpx;
  background: #ffffff;
  color: #18181b;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 34rpx;
  line-height: 1;
  box-shadow: 0 6rpx 14rpx rgba(15, 23, 42, 0.18);
}

.avatar-tip {
  width: 360rpx;
  margin-top: 12rpx;
  color: #8b929c;
  font-size: 22rpx;
  text-align: center;
}

.form-panel {
  margin: 8rpx 28rpx 0;
  overflow: hidden;
  border: 1rpx solid #e4e4e7;
  border-radius: 12rpx;
  background: #ffffff;
}

.location-option-card {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin: 20rpx 28rpx 0;
  padding: 22rpx 24rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 12rpx;
  background: #ffffff;
}

.location-option-description {
  padding-left: 52rpx;
  color: #71717a;
  font-size: 22rpx;
  line-height: 1.6;
}

.form-row {
  min-height: 104rpx;
  display: flex;
  align-items: center;
  padding: 18rpx 20rpx;
  box-sizing: border-box;
}

.form-label {
  width: 180rpx;
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.form-input {
  flex: 1;
  height: 68rpx;
  padding: 0 18rpx;
  border: 1rpx solid #d4d4d8;
  border-radius: 10rpx;
  background: #ffffff;
  color: #1f2937;
  font-size: 27rpx;
  box-sizing: border-box;
}

.form-error {
  margin: 18rpx 32rpx 0;
  padding: 18rpx 20rpx;
  border: 1rpx solid #fecaca;
  border-radius: 12rpx;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 23rpx;
}

.footer-bar {
  display: flex;
  gap: 12rpx;
  margin-top: auto;
  padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #ffffff;
  flex-shrink: 0;
}

.footer-button {
  height: 88rpx;
  border-radius: 12rpx;
  font-size: 28rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.cancel-button {
  flex: 1;
  border: 1rpx solid #e4e4e7;
  background: #ffffff;
  color: #09090b;
}

.save-button {
  flex: 2;
  border: 1rpx solid #18181b;
  background: #18181b;
  color: #ffffff;
}

.is-disabled {
  opacity: 0.55;
}
</style>
