<template>
  <view class="staff-page">
    <view class="top-bar">
      <van-search
        :value="searchQuery"
        shape="square"
        background="#ffffff"
        placeholder="搜索员工姓名或手机号"
        @change="handleSearchChange"
        @clear="searchQuery = ''"
      />
    </view>

    <view class="list-header">
      <text class="list-title">{{ searchQuery.trim() ? '搜索结果' : '租户员工' }}</text>
      <text class="list-count">{{ filteredMembers.length }} 人</text>
    </view>

    <scroll-view scroll-y class="staff-list">
      <view v-if="filteredMembers.length" class="staff-panel">
        <view
          v-for="(member, index) in filteredMembers"
          :key="member.memberId"
          class="staff-row"
          :class="{ 'has-divider': index < filteredMembers.length - 1 }"
          hover-class="staff-row--hover"
          @click="openDetail(member)"
        >
          <view class="member-avatar">
            <image
              v-if="avatarUrls[member.userId]"
              class="avatar-image"
              :src="avatarUrls[member.userId]"
              mode="aspectFill"
            />
            <van-icon v-else name="friends-o" size="21px" color="#71717a" />
          </view>
          <view class="member-info">
            <view class="name-row">
              <text class="member-name">{{ member.name || '微信用户' }}</text>
              <text v-if="member.isSelf" class="self-tag">当前用户</text>
            </view>
            <text class="member-meta">{{ member.phone || '暂无手机号' }}</text>
            <text class="member-meta">加入时间：{{ formatJoinedAt(member.joinedAt) }}</text>
          </view>
          <view class="role-tag" :class="{ 'role-admin': member.role === 'admin' }">
          {{ getRoleLabel(member.role) }}
          </view>
          <van-icon name="arrow" size="16px" color="#a1a7b0" />
        </view>
      </view>
      <view v-else class="empty-state">
        <van-icon name="friends-o" size="28px" color="#a1a1aa" />
        <text class="empty-title">{{ searchQuery.trim() ? '未找到匹配员工' : '暂无员工' }}</text>
        <text class="empty-sub">{{ isAdmin ? '点击邀请用户加入租户' : '当前租户暂无其他员工' }}</text>
      </view>
    </scroll-view>

    <view v-if="isAdmin" class="footer-bar">
      <view class="invite-button" hover-class="invite-button--hover" @click="openInvite">
        <text>邀请用户加入租户</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  getStockTenantRoles,
  listStockTenantMembers,
  type StockTenantMember,
} from '@/services/stock'
import { cloudService } from '@/services/CloudService'

const authStore = useAuthStore()
const searchQuery = ref('')
const members = ref<StockTenantMember[]>([])
const loading = ref(false)
const avatarUrls = ref<Record<string, string>>({})
const roleLabels = ref<Record<string, string>>({
  admin: '管理员',
  user: '普通用户',
})
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')

const filteredMembers = computed(() => {
  const keyword = searchQuery.value.trim().toLowerCase()
  if (!keyword) return members.value
  return members.value.filter(
    (member) =>
      member.name.toLowerCase().includes(keyword) ||
      member.phone.includes(keyword),
  )
})

async function loadMembers() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    members.value = []
    return
  }
  if (loading.value) return
  loading.value = true
  try {
    const rolesResult = await getStockTenantRoles(tenantId)
    roleLabels.value = Object.fromEntries(
      rolesResult.roles.map((role) => [role.value, role.label]),
    )
    const result = await listStockTenantMembers(tenantId)
    members.value = result.members
    const selfUserId = authStore.user?.userId
    if (
      selfUserId &&
      !members.value.some((member) => member.userId === selfUserId)
    ) {
      members.value.unshift({
        memberId: `self_${selfUserId}`,
        userId: selfUserId,
        openid: authStore.user?.openid || '',
        name: authStore.profileName || '微信用户',
        avatarFileId: authStore.profileAvatarUrl || '',
        phone: authStore.profilePhone || '',
        role: authStore.currentTenant?.role === 'admin' ? 'admin' : 'user',
        joinedAt: 0,
        isSelf: true,
      })
    }
    await Promise.all(
      result.members.map(async (member) => {
        if (!member.avatarFileId) {
          avatarUrls.value[member.userId] = ''
          return
        }
        try {
          avatarUrls.value[member.userId] = await cloudService.getTempFileURL(
            member.avatarFileId,
          )
        } catch {
          avatarUrls.value[member.userId] = ''
        }
      }),
    )
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载员工失败',
      icon: 'none',
    })
  } finally {
    loading.value = false
  }
}

function getRoleLabel(role: string) {
  return roleLabels.value[role] || '普通用户'
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  searchQuery.value =
    typeof event.detail === 'string'
      ? event.detail
      : event.detail?.value ?? ''
}

function formatJoinedAt(timestamp: number) {
  if (!timestamp) return '未知'
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return '未知'
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function openDetail(member: StockTenantMember) {
  uni.navigateTo({
    url: `/pages/tenant/staff/detail/index?userId=${encodeURIComponent(member.userId)}&name=${encodeURIComponent(member.name)}&role=${encodeURIComponent(member.role)}&phone=${encodeURIComponent(member.phone)}&joinedAt=${member.joinedAt}&isSelf=${member.isSelf ? '1' : '0'}`,
  })
}

function openInvite() {
  uni.navigateTo({ url: '/pages/tenant/staff/invite/index' })
}

onShow(loadMembers)
</script>

<style scoped>
.staff-page {
  display: flex;
  height: 100vh;
  box-sizing: border-box;
  flex-direction: column;
  background: #f5f6f8;
}

.top-bar {
  padding: 14rpx 24rpx 16rpx;
  background: #ffffff;
  border-bottom: 1rpx solid #eceef2;
  flex-shrink: 0;
}

.top-bar :deep(.van-search) {
  padding: 0;
}

.top-bar :deep(.van-search__content) {
  background: #f3f4f6;
}

.list-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 26rpx 36rpx 12rpx;
  flex-shrink: 0;
}

.list-title {
  color: #6e7781;
  font-size: 24rpx;
  font-weight: 500;
}

.list-count {
  color: #8c959f;
  font-size: 23rpx;
}

.staff-list {
  flex: 1;
  min-height: 0;
  padding: 0 28rpx 24rpx;
  box-sizing: border-box;
}

.staff-panel {
  overflow: hidden;
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #ffffff;
}

.staff-row {
  display: flex;
  align-items: center;
  padding: 24rpx 26rpx;
  background: #ffffff;
}

.staff-row.has-divider {
  border-bottom: 1rpx solid #f2f3f5;
}

.staff-row--hover {
  background: #f8f9fa;
}

.member-avatar {
  width: 84rpx;
  height: 84rpx;
  margin-right: 20rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 16rpx;
  background: #f4f4f5;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}

.avatar-image {
  width: 100%;
  height: 100%;
  display: block;
}

.member-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  margin-right: 16rpx;
}

.name-row {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 10rpx;
}

.member-name {
  max-width: 260rpx;
  overflow: hidden;
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.self-tag {
  flex-shrink: 0;
  color: #1684fc;
  font-size: 20rpx;
}

.member-meta {
  color: #8b929c;
  font-size: 22rpx;
}

.role-tag {
  margin-right: 12rpx;
  padding: 6rpx 12rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 10rpx;
  background: #f4f4f5;
  color: #52525b;
  font-size: 20rpx;
  flex-shrink: 0;
}

.role-tag.role-admin {
  border-color: #18181b;
  background: #18181b;
  color: #ffffff;
}

.empty-state {
  padding: 72rpx 24rpx;
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  flex-direction: column;
  text-align: center;
}

.empty-title {
  margin-top: 12rpx;
  color: #374151;
  font-size: 27rpx;
  font-weight: 600;
}

.empty-sub {
  margin-top: 8rpx;
  color: #8b929c;
  font-size: 23rpx;
}

.footer-bar {
  padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #ffffff;
  flex-shrink: 0;
}

.invite-button {
  height: 88rpx;
  border: 1rpx solid #18181b;
  border-radius: 12rpx;
  background: #18181b;
  color: #ffffff;
  font-size: 28rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}

.invite-button--hover {
  opacity: 0.9;
}
</style>
