<template>
  <view class="page">
    <view class="intro-card">
      <text class="eyebrow">WELCOME</text>
      <text class="title">创建你的租户</text>
      <text class="description">
        租户用于隔离不同组织的成员、物品和库存数据。创建后你将成为该租户的管理员。
      </text>
    </view>

    <view class="form-card">
      <text class="field-label">租户名称</text>
      <input
        v-model="tenantName"
        class="text-input"
        maxlength="40"
        placeholder="例如：我的仓库"
        placeholder-class="input-placeholder"
      />
      <text v-if="errorMessage" class="form-error">{{ errorMessage }}</text>
      <button
        class="submit-button"
        :loading="creating"
        :disabled="creating"
        @click="submit"
      >
        创建并进入
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const tenantName = ref('')
const creating = ref(false)
const errorMessage = ref('')

async function submit() {
  const name = tenantName.value.trim()
  if (!name || name.length > 40) {
    errorMessage.value = '请输入 1 至 40 个字符的租户名称'
    return
  }

  creating.value = true
  errorMessage.value = ''
  try {
    await authStore.createTenant(name)
    uni.showToast({ title: '租户创建成功', icon: 'success' })
    uni.switchTab({ url: '/pages/home/index' })
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : '创建租户失败，请稍后重试'
  } finally {
    creating.value = false
  }
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 36rpx 32rpx;
  box-sizing: border-box;
}

.intro-card,
.form-card {
  border-radius: 22rpx;
  background: #fff;
}

.intro-card {
  display: flex;
  flex-direction: column;
  padding: 32rpx;
}

.eyebrow,
.title,
.description,
.field-label {
  display: block;
}

.eyebrow {
  color: #1684fc;
  font-size: 20rpx;
  font-weight: 700;
  letter-spacing: 3rpx;
}

.title {
  margin-top: 16rpx;
  font-size: 38rpx;
  font-weight: 700;
}

.description {
  margin-top: 14rpx;
  color: #8a9099;
  font-size: 24rpx;
  line-height: 1.6;
}

.form-card {
  margin-top: 24rpx;
  padding: 28rpx;
}

.field-label {
  margin-bottom: 14rpx;
  font-size: 25rpx;
  font-weight: 600;
}

.text-input {
  height: 84rpx;
  padding: 0 20rpx;
  border: 1rpx solid #e6e8eb;
  border-radius: 12rpx;
  font-size: 26rpx;
}

.input-placeholder {
  color: #a4a9b0;
}

.form-error {
  display: block;
  margin-top: 14rpx;
  color: #c62828;
  font-size: 22rpx;
}

.submit-button {
  height: 86rpx;
  margin-top: 28rpx;
  border-radius: 12rpx;
  background: #1684fc;
  color: #fff;
  font-size: 28rpx;
  line-height: 86rpx;
}

.submit-button[disabled] {
  opacity: 0.65;
}
</style>
