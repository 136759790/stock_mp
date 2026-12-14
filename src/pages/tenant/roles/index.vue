<template>
  <view class="role-page">
    <view class="section-title">固定角色</view>
    <view class="role-panel">
      <view class="role-row">
        <text class="role-name">管理员</text>
        <view class="fixed-tag">固定</view>
      </view>
      <view class="role-row role-row-last">
        <text class="role-name">普通用户</text>
        <view class="fixed-tag">固定</view>
      </view>
    </view>

    <view class="section-title section-title-custom">自定义角色</view>
    <view class="role-panel">
      <view
        v-for="(role, index) in customRoles"
        :key="role.value"
        class="role-row custom-row"
        :class="{ 'role-row-last': index === customRoles.length - 1 }"
      >
        <input
          class="role-input"
          :value="role.label"
          maxlength="20"
          placeholder="请输入角色名称"
          @input="updateCustomRole(index, $event)"
        />
        <view class="delete-button" @click="removeCustomRole(index)">
          <text>删除</text>
        </view>
      </view>
      <view v-if="customRoles.length === 0" class="empty-role">
        <text>暂无自定义角色</text>
      </view>
    </view>

    <view class="add-button" hover-class="add-button--hover" @click="addCustomRole">
      <van-icon name="plus" size="16px" color="#18181b" />
      <text>新增自定义角色</text>
    </view>

    <view class="footer-bar">
      <view class="save-button" :class="{ 'is-disabled': saving }" @click="saveRoles">
        <text>{{ saving ? '保存中...' : '保存角色设置' }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  getStockTenantRoles,
  saveStockTenantRoles,
  type StockTenantRole,
} from '@/services/stock'

const authStore = useAuthStore()
const customRoles = ref<StockTenantRole[]>([])
const saving = ref(false)

async function loadRoles() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  if (authStore.currentTenant?.role !== 'admin') {
    uni.showToast({ title: '仅管理员可以设置角色', icon: 'none' })
    return
  }
  try {
    const result = await getStockTenantRoles(tenantId)
    customRoles.value = result.roles
      .filter((role) => !role.fixed)
      .map((role) => ({ ...role }))
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载角色失败',
      icon: 'none',
    })
  }
}

function addCustomRole() {
  customRoles.value.push({
    value: `custom_${Date.now()}`,
    label: '',
    fixed: false,
  })
}

function updateCustomRole(
  index: number,
  event: Event & { detail?: { value?: string } },
) {
  customRoles.value[index].label = event.detail?.value ?? ''
}

function removeCustomRole(index: number) {
  customRoles.value.splice(index, 1)
}

async function saveRoles() {
  if (saving.value) return
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  for (const role of customRoles.value) {
    if (!role.label.trim()) {
      uni.showToast({ title: '请填写自定义角色名称', icon: 'none' })
      return
    }
  }
  const labels = customRoles.value.map((role) => role.label.trim())
  if (new Set(labels).size !== labels.length) {
    uni.showToast({ title: '自定义角色名称不能重复', icon: 'none' })
    return
  }

  saving.value = true
  try {
    const result = await saveStockTenantRoles(tenantId, [
      { value: 'admin', label: '管理员', fixed: true },
      { value: 'user', label: '普通用户', fixed: true },
      ...customRoles.value.map((role) => ({
        ...role,
        label: role.label.trim(),
        fixed: false,
      })),
    ])
    customRoles.value = result.roles
      .filter((role) => !role.fixed)
      .map((role) => ({ ...role }))
    uni.showToast({ title: '角色设置已保存', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '保存角色失败',
      icon: 'none',
    })
  } finally {
    saving.value = false
  }
}

onShow(loadRoles)
</script>

<style scoped>
.role-page {
  display: flex;
  min-height: 100vh;
  box-sizing: border-box;
  flex-direction: column;
  background: #f5f6f8;
  padding-bottom: 140rpx;
}

.section-title {
  padding: 24rpx 36rpx 12rpx;
  color: #6e7781;
  font-size: 24rpx;
  font-weight: 500;
}

.section-title-custom {
  padding-top: 28rpx;
}

.role-panel {
  margin: 0 28rpx;
  overflow: hidden;
  border: 1rpx solid #e4e4e7;
  border-radius: 12rpx;
  background: #ffffff;
}

.role-row {
  min-height: 104rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18rpx 20rpx;
  box-sizing: border-box;
  border-bottom: 1rpx solid #f0f1f3;
}

.role-row-last {
  border-bottom: 0;
}

.role-name {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}

.fixed-tag {
  padding: 6rpx 12rpx;
  border: 1rpx solid #d4d4d8;
  border-radius: 10rpx;
  background: #f4f4f5;
  color: #71717a;
  font-size: 20rpx;
}

.custom-row {
  gap: 12rpx;
}

.role-input {
  flex: 1;
  height: 68rpx;
  padding: 0 18rpx;
  border: 1rpx solid #d4d4d8;
  border-radius: 10rpx;
  color: #1f2937;
  font-size: 27rpx;
  box-sizing: border-box;
}

.delete-button {
  width: 100rpx;
  height: 68rpx;
  border: 1rpx solid #fecaca;
  border-radius: 10rpx;
  color: #dc2626;
  font-size: 23rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

.empty-role {
  height: 104rpx;
  color: #8b929c;
  font-size: 24rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

.add-button {
  height: 88rpx;
  margin: 20rpx 28rpx 0;
  border: 1rpx dashed #d4d4d8;
  border-radius: 12rpx;
  background: #ffffff;
  color: #18181b;
  font-size: 27rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
}

.add-button--hover {
  background: #fafafa;
}

.footer-bar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #ffffff;
}

.save-button {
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

.is-disabled {
  opacity: 0.55;
}
</style>
