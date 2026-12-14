<template>
  <view class="page">
    <!-- 顶部沉浸式身份头区 -->
    <view class="hero-banner">
      <view class="top-actions">
        <text class="header-title">个人中心</text>
        <view
          v-if="!editing"
          class="edit-pill"
          @click="toggleEdit"
        >
          <van-icon
            name="edit"
            size="13px"
            color="#ffffff"
          />
          <text>编辑资料</text>
        </view>
      </view>

      <view class="avatar-block">
        <view class="avatar-ring" @click="previewAvatar">
          <image
            v-if="previewAvatarUrl"
            class="avatar-img"
            :src="previewAvatarUrl"
            mode="aspectFill"
          />
          <view v-else class="avatar-fallback">
            <text class="avatar-letter">{{ profileInitial }}</text>
          </view>
        </view>

        <button
          v-if="editing"
          class="avatar-cam-btn"
          open-type="chooseAvatar"
          @chooseavatar="handleWechatAvatar"
        >
          <van-icon name="photograph" size="14px" color="#0f172a" />
        </button>
      </view>

      <view class="identity-text">
        <view class="name-line">
          <text class="display-name">{{ editing ? editName || '未命名' : profileName }}</text>
          <view class="role-chip">
            <text>{{ profileRole }}</text>
          </view>
        </view>
        <text class="space-line">{{ profileTenantName }}</text>
        <text class="tip-line">
          {{ editing ? '点击头像预览大图，点击相机可更换头像' : '点击头像可查看大图' }}
        </text>
      </view>
    </view>

    <!-- 主体信息区 -->
    <view class="content-body">
      <view class="group-header">
        <text class="group-title">账户信息</text>
        <text v-if="editing" class="editing-badge">正在编辑</text>
      </view>

      <view class="panel-card">
        <van-cell-group :border="false">
          <van-cell
            icon="user-o"
            title="姓名"
            :border="true"
            :value="editing ? undefined : profileName"
          >
            <input
              v-if="editing"
              v-model="editName"
              class="field-input"
              type="nickname"
              maxlength="20"
              placeholder="请输入姓名"
              placeholder-class="field-placeholder"
              slot="right-icon"
            />
          </van-cell>

          <van-cell
            icon="phone-o"
            title="手机号"
            :border="true"
            :value="editing ? undefined : (profilePhone || '未绑定')"
          >
            <input
              v-if="editing"
              v-model="editPhone"
              class="field-input"
              type="number"
              maxlength="11"
              placeholder="请输入 11 位手机号"
              placeholder-class="field-placeholder"
              slot="right-icon"
            />
          </van-cell>

          <van-cell
            icon="shield-o"
            title="权限角色"
            :border="true"
            :value="profileRole"
          />

          <van-cell
            icon="shop-o"
            title="当前空间"
            :border="false"
            :value="profileTenantName"
          />
        </van-cell-group>
      </view>

      <view class="group-header">
        <text class="group-title">登录记录</text>
      </view>

      <view class="panel-card">
        <van-cell-group :border="false">
          <van-cell
            icon="clock-o"
            title="首次登录"
            :border="false"
            :value="firstLoginTime"
          />
        </van-cell-group>
      </view>
    </view>

    <!-- 编辑态底部操作栏 -->
    <view v-if="editing" class="bottom-bar">
      <view
        class="action-btn cancel-btn"
        hover-class="cancel-btn--hover"
        @click="cancelEdit"
      >
        <text>取消</text>
      </view>

      <view
        class="action-btn save-btn"
        :class="{ 'is-loading': saving }"
        hover-class="save-btn--hover"
        @click="saveProfile"
      >
        <van-loading
          v-if="saving"
          type="spinner"
          color="#ffffff"
          size="16px"
        />
        <text>{{ saving ? '保存中...' : '保存修改' }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const profileName = computed(() => authStore.profileName || '微信用户')
const profileAvatarUrl = computed(() => authStore.profileAvatarTempUrl)
const previewAvatarUrl = computed(
  () => pendingAvatarTempUrl.value || profileAvatarUrl.value,
)
const profileRole = computed(() =>
  authStore.currentTenant?.role === 'admin' ? '管理员' : '普通用户',
)
const profileTenantName = computed(
  () => authStore.currentTenant?.tenantName || '尚未选择租户',
)
const profilePhone = computed(() => authStore.profilePhone || '')
const profileInitial = computed(
  () => profileName.value.trim().charAt(0).toUpperCase() || '我',
)
const editing = ref(false)
const saving = ref(false)
const editName = ref(profileName.value)
const editPhone = ref(profilePhone.value)
const pendingAvatarTempUrl = ref('')

function formatTime(timestamp?: number): string {
  if (!timestamp) return '未记录'
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return '未记录'
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const firstLoginTime = computed(() => formatTime(authStore.user?.firstLoginAt))

function toggleEdit() {
  if (saving.value) return
  if (editing.value) {
    cancelEdit()
  } else {
    editName.value = profileName.value
    editPhone.value = profilePhone.value
    pendingAvatarTempUrl.value = ''
    editing.value = true
  }
}

function cancelEdit() {
  editName.value = profileName.value
  editPhone.value = profilePhone.value
  pendingAvatarTempUrl.value = ''
  editing.value = false
}

async function previewAvatar() {
  const url = previewAvatarUrl.value
  if (!url) {
    uni.showToast({ title: '当前没有可预览的头像', icon: 'none' })
    return
  }
  uni.previewImage({
    current: url,
    urls: [url],
  })
}

function handleWechatAvatar(event: { detail?: { avatarUrl?: string } }) {
  const avatarUrl = event.detail?.avatarUrl
  if (avatarUrl) {
    pendingAvatarTempUrl.value = avatarUrl
  }
}

async function saveProfile() {
  const name = editName.value.trim()
  const phone = editPhone.value.trim()
  if (!name || name.length > 20) {
    uni.showToast({ title: '请输入 1 至 20 个字符的姓名', icon: 'none' })
    return
  }
  if (phone && !/^1[3-9]\d{9}$/.test(phone)) {
    uni.showToast({ title: '手机号格式不正确', icon: 'none' })
    return
  }

  saving.value = true
  try {
    if (pendingAvatarTempUrl.value) {
      await authStore.syncWechatProfileFromLocal(
        name,
        pendingAvatarTempUrl.value,
        phone,
      )
    } else {
      await authStore.syncProfileName(name, phone)
    }
    uni.showToast({ title: '资料更新成功', icon: 'success' })
    pendingAvatarTempUrl.value = ''
    editName.value = profileName.value
    editPhone.value = profilePhone.value
    editing.value = false
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '资料更新失败，请重试',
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
  padding-bottom: calc(176rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f4f6f9;
}

/* 顶部沉浸式身份头区 */
.hero-banner {
  padding: 28rpx 32rpx 44rpx;
  border-bottom-left-radius: 36rpx;
  border-bottom-right-radius: 36rpx;
  background: linear-gradient(145deg, #1258b8 0%, #1684fc 58%, #3b9eff 100%);
  color: #ffffff;
  box-shadow: 0 12rpx 32rpx rgba(22, 132, 252, 0.22);
}

.top-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.header-title {
  font-size: 32rpx;
  font-weight: 700;
  color: #ffffff;
  letter-spacing: 0.5rpx;
}

.edit-pill {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding: 10rpx 22rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.18);
  border: 1rpx solid rgba(255, 255, 255, 0.32);
  color: #ffffff;
  font-size: 24rpx;
  font-weight: 600;
}

.edit-pill.is-editing {
  background: #ffffff;
  border-color: #ffffff;
  color: #0f172a;
}

/* 头像区域 */
.avatar-block {
  position: relative;
  width: 148rpx;
  height: 148rpx;
  margin: 22rpx auto 0;
}

.avatar-ring {
  width: 148rpx;
  height: 148rpx;
  border-radius: 36rpx;
  overflow: hidden;
  border: 4rpx solid rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.16);
  box-shadow: 0 10rpx 24rpx rgba(15, 23, 42, 0.18);
}

.avatar-img {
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
}

.avatar-letter {
  font-size: 56rpx;
  font-weight: 800;
  color: #ffffff;
}

.avatar-cam-btn {
  position: absolute;
  right: -8rpx;
  bottom: -8rpx;
  z-index: 2;
  width: 52rpx;
  height: 52rpx;
  margin: 0;
  padding: 0;
  border-radius: 16rpx;
  border: 3rpx solid #1684fc;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6rpx 14rpx rgba(15, 23, 42, 0.18);
}

/* 身份文案 */
.identity-text {
  margin-top: 18rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.name-line {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  max-width: 100%;
}

.display-name {
  font-size: 36rpx;
  font-weight: 700;
  color: #ffffff;
  max-width: 420rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.role-chip {
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.2);
  color: #ffffff;
  font-size: 21rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.space-line {
  margin-top: 8rpx;
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.9);
  font-weight: 500;
}

.tip-line {
  margin-top: 6rpx;
  font-size: 21rpx;
  color: rgba(255, 255, 255, 0.72);
}

/* 主体卡片区 */
.content-body {
  padding: 8rpx 28rpx 0;
}

.group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 26rpx 6rpx 12rpx;
}

.group-title {
  font-size: 26rpx;
  font-weight: 700;
  color: #475569;
}

.editing-badge {
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: #e0efff;
  color: #1684fc;
  font-size: 21rpx;
  font-weight: 600;
}

.panel-card {
  border-radius: 24rpx;
  overflow: hidden;
  background: #ffffff;
  box-shadow: 0 6rpx 22rpx rgba(15, 23, 42, 0.04);
}

.panel-card :deep(.van-cell) {
  min-height: 108rpx;
  padding: 24rpx 28rpx;
  align-items: center;
}

.panel-card :deep(.van-cell__left-icon) {
  color: #1684fc;
  margin-right: 12rpx;
  font-size: 18px;
}

.panel-card :deep(.van-cell__title) {
  color: #475569;
  font-size: 27rpx;
  font-weight: 500;
}

.panel-card :deep(.van-cell__value) {
  color: #0f172a;
  font-size: 27rpx;
  font-weight: 600;
}

.field-input {
  width: 340rpx;
  height: 64rpx;
  color: #0f172a;
  font-size: 27rpx;
  font-weight: 600;
  text-align: right;
  background: transparent;
}

.field-placeholder {
  color: #94a3b8;
  font-weight: 400;
}

/* 底部操作栏 */
.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 99;
  display: flex;
  align-items: center;
  gap: 20rpx;
  padding: 18rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  background: rgba(255, 255, 255, 0.96);
  border-top: 1rpx solid #e6ebf2;
  box-shadow: 0 -8rpx 24rpx rgba(15, 23, 42, 0.05);
}

.action-btn {
  height: 88rpx;
  border-radius: 999rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  font-size: 28rpx;
  font-weight: 600;
  box-sizing: border-box;
}

.cancel-btn {
  flex: 1;
  background: #f1f5f9;
  color: #475569;
  border: 1rpx solid #e2e8f0;
}

.cancel-btn--hover {
  background: #e2e8f0;
}

.save-btn {
  flex: 1.6;
  background: linear-gradient(135deg, #1684fc 0%, #3b9eff 100%);
  color: #ffffff;
  box-shadow: 0 8rpx 20rpx rgba(22, 132, 252, 0.26);
}

.save-btn--hover {
  opacity: 0.92;
}

.save-btn.is-loading {
  opacity: 0.75;
}
</style>