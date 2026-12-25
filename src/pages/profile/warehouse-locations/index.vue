<template>
  <view class="page">
    <view class="intro-card">
      <text class="intro-title">仓库库位管理</text>
      <text class="intro-description">
        启用后，每个现有仓库会创建独立的默认库位，并为可匹配的历史库存批次补充库位信息。
      </text>
    </view>

    <view v-if="loadError" class="state-card">
      <text class="state-message">{{ loadError }}</text>
      <view class="secondary-button" @click="loadPage">重试</view>
    </view>

    <template v-else-if="locationManagementEnabled">
      <view class="tip-card">
        <text class="tip-title">库位管理已启用</text>
        <text class="tip-copy">此功能只能启用一次，启用后不能关闭。</text>
        <text class="tip-copy">新建仓库时会自动创建默认库位；其他库位可在仓库详情中新增。</text>
      </view>

      <view class="section-title">选择仓库</view>
      <view v-if="warehouses.length" class="picker-card">
        <picker
          :range="warehouses"
          range-key="name"
          :value="selectedWarehouseIndex"
          @change="handleWarehouseChange"
        >
          <view class="picker-value">
            <text>{{ warehouses[selectedWarehouseIndex]?.name || '请选择仓库' }}</text>
            <van-icon name="arrow-down" size="15px" color="#8a9099" />
          </view>
        </picker>
      </view>
      <view v-else class="state-card">
        <text class="state-message">当前空间还没有仓库。</text>
      </view>

      <template v-if="selectedWarehouseId">
        <view class="section-row">
          <text class="section-title">库位列表</text>
          <text class="count-label">{{ locations.length }} 个</text>
        </view>

        <view v-if="locationsError" class="state-card">
          <text class="state-message">{{ locationsError }}</text>
          <view class="secondary-button" @click="loadLocations">重试</view>
        </view>
        <view v-else-if="locations.length" class="location-list">
          <view
            v-for="location in locations"
            :key="location.locationId"
            class="location-card"
          >
            <view class="location-main">
              <view class="location-title-row">
                <text class="location-name">{{ location.name }}</text>
                <text v-if="location.isDefault" class="default-tag">默认</text>
              </view>
              <text class="location-code">编码：{{ location.code }}</text>
              <text v-if="location.description" class="location-description">
                {{ location.description }}
              </text>
            </view>
            <text class="status-tag" :class="{ 'status-tag--inactive': location.status !== 'active' }">
              {{ location.status === 'active' ? '启用' : '停用' }}
            </text>
          </view>
        </view>
        <view v-else class="state-card">
          <text class="state-message">该仓库暂无库位，请新增库位。</text>
        </view>

        <view v-if="isAdmin" class="form-card">
          <text class="form-title">新增库位</text>
          <view class="form-row">
            <text class="form-label">库位名称</text>
            <input v-model="form.name" class="form-input" maxlength="40" placeholder="例如：货架 A 区" />
          </view>
          <view class="form-row">
            <text class="form-label">库位编码</text>
            <input v-model="form.code" class="form-input" maxlength="40" placeholder="例如：A-01" />
          </view>
          <view class="form-row form-row--textarea">
            <text class="form-label">描述</text>
            <textarea v-model="form.description" class="form-textarea" maxlength="200" placeholder="选填，最多 200 个字符" />
          </view>
          <view
            class="primary-button"
            :class="{ 'button-disabled': saving }"
            @click="createLocation"
          >
            {{ saving ? '保存中...' : '新增库位' }}
          </view>
        </view>
      </template>
    </template>

    <view v-else class="activation-card">
      <text class="activation-title">库位管理尚未启用</text>
      <text class="activation-copy">
        启用时会为当前空间的每个仓库创建默认库位，并将现有库存批次关联到对应仓库。若有正库存批次无法匹配仓库，启用会失败且不会开启此功能。
      </text>
      <text v-if="!isAdmin" class="activation-copy activation-copy--warning">
        仅租户管理员可以启用，请联系管理员操作。
      </text>
      <view
        v-if="isAdmin"
        class="primary-button activation-button"
        :class="{ 'button-disabled': activating }"
        @click="confirmEnable"
      >
        {{ activating ? '启用中...' : '启用库位管理' }}
      </view>
    </view>

    <view v-if="blocking" class="loading-mask">
      <view class="loading-panel">
        <van-loading size="24px" vertical>{{ loadingMessage }}</van-loading>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  createWarehouseLocation,
  enableWarehouseLocationManagement,
  getWarehouseLocationSettings,
  listStockOptions,
  listWarehouseLocations,
  type StockOption,
  type StockWarehouseLocation,
} from '@/services/stock'

const authStore = useAuthStore()
const loading = ref(false)
const hasLoaded = ref(false)
const activating = ref(false)
const saving = ref(false)
const locationManagementEnabled = ref(false)
const loadError = ref('')
const locationsError = ref('')
const warehouses = ref<StockOption[]>([])
const selectedWarehouseIndex = ref(0)
const selectedWarehouseId = ref('')
const locations = ref<StockWarehouseLocation[]>([])
const form = reactive({ name: '', code: '', description: '' })
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')
const blocking = computed(() => loading.value || activating.value)
const loadingMessage = computed(() =>
  activating.value ? '正在启用库位管理...' : '正在加载库位信息...',
)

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
    const [settings, warehouseResult] = await Promise.all([
      getWarehouseLocationSettings(tenantId),
      listStockOptions(tenantId, 'warehouse'),
    ])
    locationManagementEnabled.value = settings.locationManagementEnabled
    warehouses.value = warehouseResult.options
    if (!warehouses.value.some((warehouse) => warehouse.optionId === selectedWarehouseId.value)) {
      selectedWarehouseIndex.value = 0
      selectedWarehouseId.value = warehouses.value[0]?.optionId || ''
    } else {
      selectedWarehouseIndex.value = warehouses.value.findIndex(
        (warehouse) => warehouse.optionId === selectedWarehouseId.value,
      )
    }
    if (locationManagementEnabled.value && selectedWarehouseId.value) {
      await loadLocations()
    } else {
      locations.value = []
    }
    hasLoaded.value = true
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '加载库位设置失败'
  } finally {
    loading.value = false
  }
}

async function loadLocations() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !selectedWarehouseId.value) return
  locationsError.value = ''
  try {
    const result = await listWarehouseLocations(tenantId, selectedWarehouseId.value)
    locations.value = result.locations
  } catch (error) {
    locationsError.value = error instanceof Error ? error.message : '加载库位失败'
  }
}

function handleWarehouseChange(event: { detail: { value: string } }) {
  const index = Number(event.detail.value)
  if (!Number.isInteger(index) || !warehouses.value[index]) return
  selectedWarehouseIndex.value = index
  selectedWarehouseId.value = warehouses.value[index].optionId
  void loadLocations()
}

function confirmEnable() {
  if (!isAdmin.value || activating.value) return
  uni.showModal({
    title: '启用库位管理',
    content: '启用后不能关闭。系统会为现有仓库建立默认库位，并关联可匹配的历史库存批次。确认继续？',
    confirmText: '确认启用',
    success: (result) => {
      if (result.confirm) void enableLocations()
    },
  })
}

async function enableLocations() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || activating.value) return
  activating.value = true
  try {
    const result = await enableWarehouseLocationManagement(tenantId)
    locationManagementEnabled.value = result.locationManagementEnabled
    try {
      await authStore.refreshSession()
      locationManagementEnabled.value =
        authStore.currentTenant?.locationManagementEnabled === true
    } catch (error) {
      console.warn('刷新空间库位状态失败', error)
    }
    await loadPage()
    uni.showToast({ title: '库位管理已启用', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '启用库位管理失败',
      icon: 'none',
      duration: 3000,
    })
  } finally {
    activating.value = false
  }
}

async function createLocation() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !selectedWarehouseId.value || !isAdmin.value || saving.value) return
  saving.value = true
  try {
    await createWarehouseLocation(tenantId, selectedWarehouseId.value, {
      name: form.name,
      code: form.code,
      description: form.description,
    })
    form.name = ''
    form.code = ''
    form.description = ''
    await loadLocations()
    uni.showToast({ title: '库位新增成功', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '新增库位失败',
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
  padding: 24rpx 28rpx 48rpx;
  box-sizing: border-box;
  background: #f5f7fa;
}

.intro-card,
.activation-card,
.tip-card,
.picker-card,
.location-card,
.form-card,
.state-card {
  border: 1rpx solid #edf0f5;
  border-radius: 18rpx;
  background: #fff;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
}

.intro-card,
.activation-card,
.tip-card,
.form-card {
  display: flex;
  flex-direction: column;
}

.intro-card {
  gap: 10rpx;
  padding: 26rpx;
}

.intro-title,
.activation-title,
.form-title {
  color: #1f2937;
  font-size: 29rpx;
  font-weight: 700;
}

.intro-description,
.activation-copy,
.tip-copy,
.location-code,
.location-description,
.state-message {
  color: #7d8590;
  font-size: 22rpx;
  line-height: 1.55;
}

.activation-card {
  gap: 16rpx;
  margin-top: 20rpx;
  padding: 26rpx;
}

.activation-copy--warning {
  color: #b45309;
}

.activation-button {
  margin-top: 6rpx;
}

.tip-card {
  gap: 8rpx;
  margin-top: 18rpx;
  padding: 20rpx 22rpx;
  background: #f0f7ff;
  border-color: #dcecff;
}

.tip-title {
  color: #1d4ed8;
  font-size: 24rpx;
  font-weight: 700;
}

.section-title {
  margin: 28rpx 4rpx 14rpx;
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 700;
}

.picker-card {
  padding: 0 22rpx;
}

.picker-value {
  display: flex;
  min-height: 92rpx;
  align-items: center;
  justify-content: space-between;
  color: #20252b;
  font-size: 25rpx;
}

.section-row,
.location-card,
.location-title-row {
  display: flex;
  align-items: center;
}

.section-row {
  justify-content: space-between;
}

.count-label {
  margin-top: 28rpx;
  color: #8a9099;
  font-size: 22rpx;
}

.location-list {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.location-card {
  justify-content: space-between;
  gap: 14rpx;
  padding: 20rpx 22rpx;
}

.location-main {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 7rpx;
}

.location-title-row {
  gap: 10rpx;
}

.location-name {
  color: #20252b;
  font-size: 25rpx;
  font-weight: 700;
}

.default-tag,
.status-tag {
  padding: 4rpx 10rpx;
  border-radius: 8rpx;
  background: #eaf3ff;
  color: #2563eb;
  font-size: 19rpx;
}

.status-tag {
  flex-shrink: 0;
  background: #ecfdf3;
  color: #15803d;
}

.status-tag--inactive {
  background: #f3f4f6;
  color: #6b7280;
}

.form-card {
  gap: 20rpx;
  margin-top: 20rpx;
  padding: 24rpx;
}

.form-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  min-height: 68rpx;
  border-bottom: 1rpx solid #f1f3f6;
}

.form-row--textarea {
  align-items: flex-start;
  padding-top: 14rpx;
}

.form-label {
  width: 130rpx;
  flex-shrink: 0;
  color: #5b6470;
  font-size: 23rpx;
}

.form-input {
  flex: 1;
  min-width: 0;
  color: #20252b;
  font-size: 24rpx;
}

.form-textarea {
  flex: 1;
  min-height: 110rpx;
  color: #20252b;
  font-size: 24rpx;
}

.primary-button,
.secondary-button {
  display: flex;
  min-height: 82rpx;
  align-items: center;
  justify-content: center;
  border-radius: 12rpx;
  background: #2563eb;
  color: #fff;
  font-size: 25rpx;
  font-weight: 600;
}

.secondary-button {
  min-height: 64rpx;
  margin-top: 16rpx;
  padding: 0 24rpx;
  align-self: flex-start;
  background: #eef4ff;
  color: #2563eb;
  font-size: 22rpx;
}

.button-disabled {
  opacity: 0.55;
}

.state-card {
  margin-top: 18rpx;
  padding: 22rpx;
}

.loading-mask {
  position: fixed;
  z-index: 20;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.24);
}

.loading-panel {
  min-width: 280rpx;
  padding: 30rpx 36rpx;
  border-radius: 16rpx;
  background: #fff;
}
</style>
