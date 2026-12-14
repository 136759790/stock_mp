<template>
  <view class="invite-page">
    <view class="welcome-card">
      <van-icon name="friends-o" size="30px" color="#ffffff" />
      <text class="welcome-title">{{ tenantName }}</text>
      <text class="welcome-subtitle">邀请您加入工作空间，共同管理库存与商品</text>
    </view>

    <view v-if="!isInvitee" class="share-panel">
      <text class="panel-title">邀请新用户加入</text>
      <text class="panel-desc">分享邀请卡片给微信好友，对方打开后可加入当前租户。</text>
      <view class="code-box">
        <text class="code-label">邀请状态</text>
        <text class="code-value">{{ inviteReady ? '邀请已准备好' : '点击下方按钮生成邀请' }}</text>
      </view>
    </view>

    <view v-else class="join-panel">
      <text class="panel-title">收到加入邀请</text>
      <text class="panel-desc">确认加入「{{ tenantName }}」吗？加入后可访问该租户的数据。</text>
    </view>

    <view class="footer-bar">
      <button
        v-if="isInvitee"
        class="join-button"
        :disabled="joining"
        @click="joinTenant"
      >
        {{ joining ? '正在加入...' : '确认加入' }}
      </button>
      <button
        v-else
        class="share-button"
        open-type="share"
        @click="prepareInvite"
      >
        分享邀请给好友
      </button>
      <view v-if="isInvitee" class="cancel-button" @click="cancelJoin">
        <text>暂不加入</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  createStockTenantInvite,
  joinStockTenantByInvite,
} from '@/services/stock'

const authStore = useAuthStore()
const inviteCode = ref('')
const receivedInviteCode = ref('')
const inviteReady = ref(false)
const joining = ref(false)
const tenantName = ref(authStore.currentTenant?.tenantName || '工作空间')
const isInvitee = computed(() => !!receivedInviteCode.value)

onLoad((options) => {
  receivedInviteCode.value =
    typeof options?.inviteCode === 'string'
      ? options.inviteCode.trim()
      : ''
  if (typeof options?.tenantName === 'string' && options.tenantName.trim()) {
    tenantName.value = decodeURIComponent(options.tenantName)
  }
  if (receivedInviteCode.value) {
    uni.setNavigationBarTitle({ title: '加入工作空间' })
  } else {
    uni.setNavigationBarTitle({ title: '邀请员工' })
  }
})

async function ensureInviteCode() {
  if (inviteCode.value) return inviteCode.value
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    uni.showToast({ title: '请先选择租户', icon: 'none' })
    return ''
  }
  try {
    uni.showLoading({ title: '生成邀请中...', mask: true })
    const result = await createStockTenantInvite(tenantId)
    inviteCode.value = result.code
    inviteReady.value = true
    uni.hideLoading()
    return result.code
  } catch (error) {
    uni.hideLoading()
    uni.showToast({
      title: error instanceof Error ? error.message : '生成邀请失败',
      icon: 'none',
    })
    return ''
  }
}

async function prepareInvite() {
  await ensureInviteCode()
}

onShareAppMessage(async () => {
  const code = await ensureInviteCode()
  return {
    title: `邀请您加入「${tenantName.value}」`,
    path: code
      ? `/pages/tenant/staff/invite/index?inviteCode=${encodeURIComponent(code)}&tenantName=${encodeURIComponent(tenantName.value)}`
      : '/pages/tenant/staff/invite/index',
  }
})

async function joinTenant() {
  if (!receivedInviteCode.value || joining.value) return
  joining.value = true
  uni.showLoading({ title: '正在加入...', mask: true })
  try {
    const result = await joinStockTenantByInvite(receivedInviteCode.value)
    tenantName.value = result.tenant.tenantName
    await authStore.refreshSession()
    uni.hideLoading()
    uni.showToast({ title: '加入空间成功', icon: 'success' })
    setTimeout(() => uni.reLaunch({ url: '/pages/profile/index' }), 500)
  } catch (error) {
    uni.hideLoading()
    uni.showToast({
      title: error instanceof Error ? error.message : '加入空间失败',
      icon: 'none',
    })
  } finally {
    joining.value = false
  }
}

function cancelJoin() {
  uni.navigateBack()
}
</script>

<style scoped>
.invite-page {
  display: flex;
  height: 100vh;
  box-sizing: border-box;
  flex-direction: column;
  background: #f5f6f8;
}

.welcome-card {
  margin: 24rpx 28rpx 16rpx;
  padding: 38rpx 28rpx;
  border-radius: 18rpx;
  background: #18181b;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.welcome-title {
  margin-top: 18rpx;
  color: #ffffff;
  font-size: 34rpx;
  font-weight: 700;
}

.welcome-subtitle {
  margin-top: 10rpx;
  color: #d4d4d8;
  font-size: 24rpx;
  line-height: 1.5;
}

.share-panel,
.join-panel {
  margin: 8rpx 28rpx 0;
  padding: 28rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 12rpx;
  background: #ffffff;
  display: flex;
  flex-direction: column;
}

.panel-title {
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
}

.panel-desc {
  margin-top: 10rpx;
  color: #71717a;
  font-size: 24rpx;
  line-height: 1.5;
}

.code-box {
  margin-top: 24rpx;
  min-height: 88rpx;
  padding: 16rpx 20rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 10rpx;
  background: #fafafa;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 6rpx;
}

.code-label {
  color: #8b929c;
  font-size: 22rpx;
}

.code-value {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
}

.footer-bar {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  margin-top: auto;
  padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #ffffff;
  flex-shrink: 0;
}

.share-button,
.join-button {
  width: 100%;
  height: 88rpx;
  margin: 0;
  border: 1rpx solid #18181b;
  border-radius: 12rpx;
  background: #18181b;
  color: #ffffff;
  font-size: 28rpx;
  font-weight: 600;
  line-height: 88rpx;
  text-align: center;
}

.share-button::after,
.join-button::after {
  border: none;
}

.cancel-button {
  height: 88rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 12rpx;
  background: #ffffff;
  color: #09090b;
  font-size: 28rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
