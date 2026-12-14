<template>
  <view class="detail-page">
    <view class="header-card">
      <view class="member-avatar">
        <image
          v-if="avatarUrl"
          class="avatar-image"
          :src="avatarUrl"
          mode="aspectFill"
        />
        <van-icon v-else name="friends-o" size="26px" color="#71717a" />
      </view>
      <view class="member-copy">
        <text class="member-name">{{ name || '微信用户' }}</text>
        <text class="member-role">{{ roleLabel }}</text>
      </view>
    </view>

    <view class="section-title">员工信息</view>
    <view class="form-panel">
      <view class="form-row">
        <text class="form-label">姓名</text>
        <text class="form-value">{{ name || '微信用户' }}</text>
      </view>
      <view class="form-row">
        <text class="form-label">手机号</text>
        <text class="form-value">{{ phone || '未绑定' }}</text>
      </view>
      <view class="form-row form-row-last">
        <text class="form-label">加入时间</text>
        <text class="form-value">{{ formatJoinedAt(joinedAt) }}</text>
      </view>
    </view>

    <view v-if="isAdmin && !isSelf" class="permission-section">
      <view class="section-title">权限设置</view>
      <view class="form-panel">
        <view class="form-row form-row-last role-row">
          <text class="form-label">员工角色</text>
          <picker
            :range="roleLabels"
            :value="roleIndex"
            @change="handleRoleChange"
          >
            <view class="role-picker">
              <text>{{ roleLabels[roleIndex] }}</text>
              <van-icon name="arrow-down" size="14px" color="#71717a" />
            </view>
          </picker>
        </view>
      </view>
    </view>

    <view v-if="isAdmin && !isSelf" class="footer-bar">
      <view class="footer-button remove-button" @click="removeMember">
        <text>移除员工</text>
      </view>
      <view class="footer-button save-button" @click="saveRole">
        <text>{{ saving ? '保存中...' : '保存修改' }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  getStockTenantRoles,
  listStockTenantMembers,
  removeStockTenantMember,
  updateStockTenantMemberRole,
} from '@/services/stock'
import { cloudService } from '@/services/CloudService'

const authStore = useAuthStore()
const userId = ref('')
const name = ref('')
const phone = ref('')
const role = ref<string>('user')
const joinedAt = ref(0)
const isSelf = ref(false)
const saving = ref(false)
const avatarUrl = ref('')
const roleOptions = ref([
  { value: 'user', label: '普通用户' },
  { value: 'admin', label: '管理员' },
])
const roleLabels = computed(() => roleOptions.value.map((item) => item.label))
const roleIndex = computed(() => {
  const index = roleOptions.value.findIndex((item) => item.value === role.value)
  return index >= 0 ? index : 0
})
const roleLabel = computed(
  () =>
    roleOptions.value.find((item) => item.value === role.value)?.label ||
    '普通用户',
)
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')

onLoad(async (options) => {
  userId.value = options?.userId || ''
  name.value = decodeURIComponent(options?.name || '') || '微信用户'
  phone.value = decodeURIComponent(options?.phone || '')
  role.value =
    typeof options?.role === 'string' && options.role
      ? options.role
      : 'user'
  joinedAt.value = Number(options?.joinedAt || 0)
  isSelf.value = options?.isSelf === '1'
  uni.setNavigationBarTitle({ title: '员工详情' })

  if (authStore.currentTenant) {
    try {
      const rolesResult = await getStockTenantRoles(
        authStore.currentTenant.tenantId,
      )
      roleOptions.value = rolesResult.roles.map((item) => ({
        value: item.value,
        label: item.label,
      }))
      const result = await listStockTenantMembers(
        authStore.currentTenant.tenantId,
      )
      const member = result.members.find((item) => item.userId === userId.value)
      if (member?.avatarFileId) {
        avatarUrl.value = await cloudService.getTempFileURL(member.avatarFileId)
      }
    } catch {
      avatarUrl.value = ''
    }
  }
})

function handleRoleChange(event: { detail?: { value?: number } }) {
  const index = event.detail?.value ?? 0
  role.value = roleOptions.value[index]?.value || 'user'
}

function formatJoinedAt(timestamp: number) {
  if (!timestamp) return '未知'
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return '未知'
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

async function saveRole() {
  if (saving.value) return
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !userId.value) return
  saving.value = true
  try {
    await updateStockTenantMemberRole(tenantId, userId.value, role.value)
    uni.showToast({ title: '角色已保存', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '保存角色失败',
      icon: 'none',
    })
  } finally {
    saving.value = false
  }
}

function removeMember() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !userId.value) return
  uni.showModal({
    title: '确认移除',
    content: `确定将「${name.value}」移除当前租户吗？`,
    confirmText: '确认移除',
    confirmColor: '#ef4444',
    success: async (result) => {
      if (!result.confirm) return
      try {
        await removeStockTenantMember(tenantId, userId.value)
        uni.showToast({ title: '员工已移除', icon: 'success' })
        setTimeout(() => uni.navigateBack(), 500)
      } catch (error) {
        uni.showToast({
          title: error instanceof Error ? error.message : '移除员工失败',
          icon: 'none',
        })
      }
    },
  })
}
</script>

<style scoped>
.detail-page {
  display: flex;
  height: 100vh;
  box-sizing: border-box;
  flex-direction: column;
  background: #f5f6f8;
}

.header-card {
  margin: 24rpx 28rpx 16rpx;
  padding: 34rpx 28rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 18rpx;
  background: #18181b;
  display: flex;
  align-items: center;
}

.member-avatar {
  width: 84rpx;
  height: 84rpx;
  margin-right: 22rpx;
  overflow: hidden;
  border: 1rpx solid #e4e4e7;
  border-radius: 16rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.avatar-image {
  width: 100%;
  height: 100%;
  display: block;
}

.member-copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  min-width: 0;
}

.member-name {
  overflow: hidden;
  color: #ffffff;
  font-size: 32rpx;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.member-role {
  color: #a1a1aa;
  font-size: 22rpx;
}

.section-title {
  padding: 12rpx 36rpx;
  color: #6e7781;
  font-size: 24rpx;
  font-weight: 500;
}

.form-panel {
  margin: 0 28rpx;
  overflow: hidden;
  border: 1rpx solid #e4e4e7;
  border-radius: 12rpx;
  background: #ffffff;
}

.form-row {
  min-height: 104rpx;
  display: flex;
  align-items: center;
  padding: 18rpx 20rpx;
  box-sizing: border-box;
  border-bottom: 1rpx solid #f0f1f3;
}

.form-row-last {
  border-bottom: 0;
}

.form-label {
  width: 180rpx;
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.form-value {
  flex: 1;
  min-width: 0;
  color: #1f2937;
  font-size: 27rpx;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.permission-section {
  margin-top: 18rpx;
}

.role-row {
  justify-content: space-between;
}

.role-picker {
  min-width: 180rpx;
  height: 68rpx;
  padding: 0 18rpx;
  border: 1rpx solid #d4d4d8;
  border-radius: 10rpx;
  color: #1f2937;
  font-size: 27rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  box-sizing: border-box;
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

.remove-button {
  flex: 1;
  border: 1rpx solid #fecaca;
  background: #ffffff;
  color: #dc2626;
}

.save-button {
  flex: 2;
  border: 1rpx solid #18181b;
  background: #18181b;
  color: #ffffff;
}
</style>
