<template>
  <view class="role-page">
    <!-- 固定角色 -->
    <view class="section-header">
      <text class="section-title">固定角色</text>
      <text class="section-count">2</text>
    </view>

    <view class="role-panel">
      <view class="role-row">
        <view class="role-main">
          <text class="role-name">管理员</text>
          <text class="role-desc">拥有空间设置与成员管理权限</text>
        </view>
        <text class="fixed-tag">固定</text>
      </view>
      <view class="role-row role-row-last">
        <view class="role-main">
          <text class="role-name">普通用户</text>
          <text class="role-desc">日常库存与单据操作权限</text>
        </view>
        <text class="fixed-tag">固定</text>
      </view>
    </view>

    <!-- 自定义角色 -->
    <view class="section-header section-header-custom">
      <text class="section-title">自定义角色</text>
      <text class="section-count">{{ customRoles.length }}</text>
    </view>

    <view class="role-panel">
      <view v-for="(role, index) in customRoles" :key="role.value" class="role-row"
        :class="{ 'role-row-last': index === customRoles.length - 1 }">
        <view class="role-main">
          <text class="role-name">{{ role.label }}</text>
          <text class="role-desc">自定义空间角色</text>
        </view>

        <view class="row-actions">
          <view class="edit-button" hover-class="edit-button--hover" @click="openEditRoleSheet(index)">
            <text>编辑</text>
          </view>
          <view class="delete-button" hover-class="delete-button--hover" @click="removeCustomRole(index)">
            <text>删除</text>
          </view>
        </view>
      </view>

      <view v-if="customRoles.length === 0" class="empty-role">
        <text>暂无自定义角色</text>
      </view>
    </view>

    <!-- 新增自定义角色入口 -->
    <view class="add-button" hover-class="add-button--hover" @click="openAddRoleSheet">
      <text class="add-plus">＋</text>
      <text>新增自定义角色</text>
    </view>

    <!-- 底部保存栏 -->
    <view class="footer-bar">
      <view class="save-button" :class="{ 'is-disabled': saving }" hover-class="save-button--hover" @click="saveRoles">
        <text>{{ saving ? '保存中...' : '保存角色设置' }}</text>
      </view>
    </view>

    <!-- 新增 / 编辑自定义角色底部弹层 -->
    <van-popup :show="showRoleSheet" position="bottom" round safe-area-inset-bottom @close="closeRoleSheet">
      <view class="role-bottom-sheet">
        <view class="sheet-header">
          <text class="sheet-title">
            {{ editingIndex === null ? '新增自定义角色' : '编辑自定义角色' }}
          </text>
          <view class="close-button" hover-class="close-button--hover" @click="closeRoleSheet">
            <text class="close-mark">×</text>
          </view>
        </view>

        <view class="sheet-field">
          <van-field label="角色名称" required :border="false" :value="roleNameInput" maxlength="20" placeholder="请输入角色名称"
            @change="updateRoleNameInput" />
        </view>

        <view v-if="roleError" class="sheet-error">
          <text class="error-dot">!</text>
          <text>{{ roleError }}</text>
        </view>

        <view class="sheet-actions">
          <view class="sheet-btn sheet-cancel" hover-class="sheet-cancel--hover" @click="closeRoleSheet">
            <text>取消</text>
          </view>
          <view class="sheet-btn sheet-confirm" hover-class="sheet-confirm--hover" @click="confirmRoleSheet">
            <text>{{ editingIndex === null ? '确认新增' : '确认修改' }}</text>
          </view>
        </view>
      </view>
    </van-popup>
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
const showRoleSheet = ref(false)
const editingIndex = ref<number | null>(null)
const roleNameInput = ref('')
const roleError = ref('')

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

function openAddRoleSheet() {
  editingIndex.value = null
  roleNameInput.value = ''
  roleError.value = ''
  showRoleSheet.value = true
}

function openEditRoleSheet(index: number) {
  editingIndex.value = index
  roleNameInput.value = customRoles.value[index]?.label || ''
  roleError.value = ''
  showRoleSheet.value = true
}

function closeRoleSheet() {
  showRoleSheet.value = false
  editingIndex.value = null
  roleNameInput.value = ''
  roleError.value = ''
}

function updateRoleNameInput(event: { detail?: string | { value?: string } }) {
  roleNameInput.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  roleError.value = ''
}

function confirmRoleSheet() {
  const name = roleNameInput.value.trim()
  if (!name || name.length > 20) {
    roleError.value = '请输入 1 至 20 个字符的角色名称'
    return
  }

  const otherLabels = customRoles.value
    .filter((_, idx) => idx !== editingIndex.value)
    .map((role) => role.label.trim())
  const allExistingLabels = ['管理员', '普通用户', ...otherLabels]

  if (allExistingLabels.includes(name)) {
    roleError.value = '角色名称不能重复'
    return
  }

  if (editingIndex.value === null) {
    customRoles.value.push({
      value: `custom_${Date.now()}`,
      label: name,
      fixed: false,
    })
  } else {
    customRoles.value[editingIndex.value].label = name
  }

  closeRoleSheet()
}

function removeCustomRole(index: number) {
  const role = customRoles.value[index]
  if (!role) return

  uni.showModal({
    title: '删除自定义角色',
    content: `确定删除“${role.label}”角色吗？删除后需保存角色设置才能生效。`,
    confirmText: '删除',
    cancelText: '取消',
    confirmColor: '#dc2626',
    success: (result) => {
      if (result.confirm) {
        customRoles.value.splice(index, 1)
      }
    },
  })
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
  padding-bottom: calc(160rpx + env(safe-area-inset-bottom));
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24rpx 36rpx 12rpx;
}

.section-header-custom {
  padding-top: 28rpx;
}

.section-title {
  color: #6e7781;
  font-size: 24rpx;
  font-weight: 500;
}

.section-count {
  color: #8c959f;
  font-size: 23rpx;
}

.role-panel {
  margin: 0 28rpx;
  overflow: hidden;
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #ffffff;
}

.role-row {
  min-height: 112rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 20rpx 24rpx;
  box-sizing: border-box;
  border-bottom: 1rpx solid #f2f3f5;
}

.role-row-last {
  border-bottom: 0;
}

.role-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.role-name {
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.role-desc {
  color: #8b929c;
  font-size: 22rpx;
}

.fixed-tag {
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: #f3f4f6;
  color: #6b7280;
  font-size: 21rpx;
  font-weight: 500;
  flex-shrink: 0;
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
}

.edit-button {
  height: 60rpx;
  padding: 0 20rpx;
  border-radius: 999rpx;
  background: #f3f4f6;
  color: #374151;
  font-size: 23rpx;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
}

.edit-button--hover {
  background: #e5e7eb;
}

.delete-button {
  height: 60rpx;
  padding: 0 20rpx;
  border-radius: 999rpx;
  background: #fef2f2;
  color: #dc2626;
  font-size: 23rpx;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
}

.delete-button--hover {
  background: #fee2e2;
}

.empty-role {
  height: 120rpx;
  color: #8b929c;
  font-size: 24rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

.add-button {
  height: 92rpx;
  margin: 20rpx 28rpx 0;
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #ffffff;
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
}

.add-button--hover {
  background: #f8f9fa;
}

.add-plus {
  font-size: 28rpx;
  color: #374151;
  line-height: 1;
}

.footer-bar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 20;
  padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eceef2;
  background: #ffffff;
}

.save-button {
  height: 88rpx;
  border-radius: 999rpx;
  background: #1f2937;
  color: #ffffff;
  font-size: 28rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}

.save-button--hover {
  opacity: 0.9;
}

.is-disabled {
  opacity: 0.55;
}

.role-bottom-sheet {
  padding: 28rpx 28rpx calc(24rpx + env(safe-area-inset-bottom));
  background: #ffffff;
}

.sheet-header {
  min-height: 68rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sheet-title {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.close-button {
  width: 60rpx;
  height: 60rpx;
  border-radius: 50%;
  background: #f3f4f6;
  display: flex;
  align-items: center;
  justify-content: center;
}

.close-button--hover {
  background: #e5e7eb;
}

.close-mark {
  color: #4b5563;
  font-size: 32rpx;
  line-height: 1;
}

.sheet-field {
  margin-top: 18rpx;
  overflow: hidden;
  border: 1rpx solid #e5e7eb;
  border-radius: 14rpx;
  background: #f9fafb;
}

.sheet-field :deep(.van-field) {
  padding: 16rpx 20rpx;
  background: transparent;
}

.sheet-error {
  min-height: 56rpx;
  margin-top: 8rpx;
  display: flex;
  align-items: center;
  gap: 8rpx;
  color: #dc2626;
  font-size: 23rpx;
}

.error-dot {
  width: 28rpx;
  height: 28rpx;
  border-radius: 50%;
  background: #fee2e2;
  color: #dc2626;
  font-size: 20rpx;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.sheet-actions {
  display: flex;
  gap: 18rpx;
  margin-top: 20rpx;
}

.sheet-btn {
  flex: 1;
  height: 86rpx;
  border-radius: 999rpx;
  font-size: 27rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}

.sheet-cancel {
  background: #f3f4f6;
  color: #374151;
}

.sheet-cancel--hover {
  background: #e5e7eb;
}

.sheet-confirm {
  background: #1f2937;
  color: #ffffff;
}

.sheet-confirm--hover {
  opacity: 0.9;
}
</style>