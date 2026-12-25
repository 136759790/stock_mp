<template>
  <view class="page">
    <view class="intro-card">
      <view class="intro-copy">
        <text class="page-title">仓库管理</text>
        <text class="page-description">维护仓库资料，进入仓库查看库位</text>
      </view>
      <text class="warehouse-count">{{ warehouses.length }} 个仓库</text>
    </view>

    <view v-if="loadError" class="state-card">
      <text class="state-message">{{ loadError }}</text>
      <view class="retry-button" @click="loadPage">重试</view>
    </view>
    <view v-else-if="!loading && !warehouses.length" class="empty-card">
      <van-icon name="logistics" size="52px" color="#a1a7b0" />
      <text class="empty-title">还没有仓库</text>
      <text class="empty-description">新增仓库后，可在仓库详情中查看和维护资料。</text>
    </view>
    <view v-else class="warehouse-list">
      <view
        v-for="warehouse in warehouses"
        :key="warehouse.optionId"
        class="warehouse-card"
        hover-class="warehouse-card--hover"
        @click="openWarehouse(warehouse)"
      >
        <view class="warehouse-icon">
          <van-icon name="logistics" size="22px" color="#1f2937" />
        </view>
        <view class="warehouse-copy">
          <text class="warehouse-name">{{ warehouse.name }}</text>
          <text class="warehouse-meta">
            {{ warehouse.phone ? `联系电话：${warehouse.phone}` : '暂无联系电话' }}
          </text>
        </view>
        <van-icon name="arrow" size="16px" color="#a1a7b0" />
      </view>
    </view>

    <view
      v-if="!locationManagementEnabled"
      class="feature-card"
      @click="openLocationSettings"
    >
      <view class="feature-copy">
        <text class="feature-title">库位管理尚未启用</text>
        <text class="feature-description">启用后可在仓库内细分存放位置，开启后不能关闭。</text>
      </view>
      <van-icon name="arrow" size="16px" color="#a1a7b0" />
    </view>

    <view v-if="isAdmin" class="fab" hover-class="fab--hover" @click="openCreate">
      <van-icon name="plus" size="20px" color="#ffffff" />
      <text>新增仓库</text>
    </view>

    <view v-if="showCreate" class="modal-mask" @click.self="closeCreate">
      <view class="create-sheet">
        <view class="sheet-header">
          <text class="sheet-title">新增仓库</text>
          <view class="sheet-close" @click="closeCreate">
            <van-icon name="cross" size="18px" color="#8a9099" />
          </view>
        </view>
        <view class="form-row">
          <text class="form-label">仓库名称</text>
          <input
            v-model="form.name"
            class="form-input"
            maxlength="40"
            placeholder="请输入仓库名称"
          />
        </view>
        <view class="form-row">
          <text class="form-label">联系电话</text>
          <input
            v-model="form.contact"
            class="form-input"
            maxlength="40"
            placeholder="选填，请输入联系电话"
          />
        </view>
        <view class="form-row form-row--textarea">
          <text class="form-label">描述</text>
          <textarea
            v-model="form.description"
            class="form-textarea"
            maxlength="200"
            placeholder="选填，最多 200 个字符"
          />
        </view>
        <view
          class="submit-button"
          :class="{ 'button-disabled': saving }"
          @click="createWarehouse"
        >
          {{ saving ? '保存中...' : '创建仓库' }}
        </view>
      </view>
    </view>

    <view v-if="blocking" class="loading-mask">
      <view class="loading-panel">
        <van-loading size="24px" vertical>正在加载仓库...</van-loading>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  createStockOption,
  getWarehouseLocationSettings,
  listStockOptions,
  type StockOption,
} from '@/services/stock'

const authStore = useAuthStore()
const warehouses = ref<StockOption[]>([])
const locationManagementEnabled = ref(false)
const loading = ref(false)
const hasLoaded = ref(false)
const loadError = ref('')
const showCreate = ref(false)
const saving = ref(false)
const form = reactive({ name: '', contact: '', description: '' })
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')
const blocking = computed(() => loading.value && !hasLoaded.value)

onShow(() => {
  void loadPage()
})

async function loadPage() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    loadError.value = '请先选择空间'
    return
  }
  if (!hasLoaded.value) loading.value = true
  loadError.value = ''
  try {
    const [warehouseResult, settings] = await Promise.all([
      listStockOptions(tenantId, 'warehouse'),
      getWarehouseLocationSettings(tenantId),
    ])
    warehouses.value = warehouseResult.options
    locationManagementEnabled.value = settings.locationManagementEnabled
    hasLoaded.value = true
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '加载仓库列表失败'
  } finally {
    loading.value = false
  }
}

function openWarehouse(warehouse: StockOption) {
  uni.navigateTo({
    url: `/pages/profile/warehouse-detail/index?warehouseId=${encodeURIComponent(warehouse.optionId)}`,
  })
}

function openLocationSettings() {
  uni.navigateTo({ url: '/pages/profile/warehouse-locations/index' })
}

function openCreate() {
  if (!isAdmin.value || saving.value) return
  form.name = ''
  form.contact = ''
  form.description = ''
  showCreate.value = true
}

function closeCreate() {
  if (!saving.value) showCreate.value = false
}

async function createWarehouse() {
  const tenantId = authStore.currentTenant?.tenantId
  const name = form.name.trim()
  if (!tenantId || !isAdmin.value || saving.value) return
  if (!name || name.length > 40) {
    uni.showToast({ title: '请输入 1 至 40 个字符的仓库名称', icon: 'none' })
    return
  }
  saving.value = true
  try {
    await createStockOption(tenantId, 'warehouse', name, {
      contact: form.contact.trim(),
      description: form.description.trim(),
    })
    showCreate.value = false
    await loadPage()
    uni.showToast({ title: '仓库创建成功', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '创建仓库失败',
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
  padding: 24rpx 28rpx 160rpx;
  box-sizing: border-box;
  background: #f5f7fa;
}

.intro-card,
.warehouse-card,
.feature-card,
.empty-card,
.state-card {
  border: 1rpx solid #edf0f5;
  border-radius: 18rpx;
  background: #ffffff;
}

.intro-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 26rpx 24rpx;
}

.intro-copy,
.warehouse-copy,
.feature-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 8rpx;
}

.page-title,
.warehouse-name,
.feature-title,
.empty-title {
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
}

.page-description,
.warehouse-meta,
.feature-description,
.empty-description,
.state-message {
  color: #8a9099;
  font-size: 22rpx;
  line-height: 1.5;
}

.warehouse-count {
  color: #71717a;
  font-size: 22rpx;
  flex-shrink: 0;
}

.warehouse-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin-top: 20rpx;
}

.warehouse-card {
  display: flex;
  min-height: 112rpx;
  align-items: center;
  gap: 18rpx;
  padding: 18rpx 20rpx;
}

.warehouse-card--hover,
.fab--hover {
  opacity: 0.78;
}

.warehouse-icon {
  display: flex;
  width: 68rpx;
  height: 68rpx;
  align-items: center;
  justify-content: center;
  border: 1rpx solid #e1e5eb;
  border-radius: 14rpx;
  background: #f8fafc;
  flex-shrink: 0;
}

.warehouse-copy {
  flex: 1;
}

.feature-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  margin-top: 20rpx;
  padding: 22rpx 24rpx;
}

.empty-card,
.state-card {
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 14rpx;
  margin-top: 20rpx;
  padding: 48rpx 30rpx;
  text-align: center;
}

.empty-description {
  max-width: 520rpx;
}

.retry-button {
  padding: 12rpx 24rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
  color: #374151;
  font-size: 23rpx;
}

.fab {
  position: fixed;
  right: 32rpx;
  bottom: calc(36rpx + env(safe-area-inset-bottom));
  z-index: 5;
  display: flex;
  height: 88rpx;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  padding: 0 26rpx;
  border-radius: 16rpx;
  background: #18181b;
  color: #ffffff;
  font-size: 25rpx;
  font-weight: 600;
  box-shadow: 0 8rpx 22rpx rgba(15, 23, 42, 0.2);
}

.modal-mask,
.loading-mask {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(15, 23, 42, 0.38);
}

.create-sheet {
  width: 100%;
  padding: 28rpx 28rpx calc(28rpx + env(safe-area-inset-bottom));
  border-radius: 24rpx 24rpx 0 0;
  background: #ffffff;
  box-sizing: border-box;
}

.sheet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20rpx;
}

.sheet-title {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.sheet-close {
  display: flex;
  width: 56rpx;
  height: 56rpx;
  align-items: center;
  justify-content: center;
}

.form-row {
  display: flex;
  min-height: 88rpx;
  align-items: center;
  gap: 18rpx;
  border-bottom: 1rpx solid #f1f3f6;
}

.form-row--textarea {
  align-items: flex-start;
  padding-top: 22rpx;
}

.form-label {
  width: 130rpx;
  color: #374151;
  font-size: 24rpx;
  flex-shrink: 0;
}

.form-input,
.form-textarea {
  flex: 1;
  color: #1f2937;
  font-size: 24rpx;
}

.form-input {
  height: 78rpx;
}

.form-textarea {
  min-height: 110rpx;
}

.submit-button {
  display: flex;
  height: 84rpx;
  align-items: center;
  justify-content: center;
  margin-top: 26rpx;
  border-radius: 14rpx;
  background: #18181b;
  color: #ffffff;
  font-size: 27rpx;
  font-weight: 600;
}

.button-disabled {
  opacity: 0.55;
}

.loading-mask {
  align-items: center;
}

.loading-panel {
  padding: 34rpx 48rpx;
  border-radius: 18rpx;
  background: #ffffff;
}
</style>
