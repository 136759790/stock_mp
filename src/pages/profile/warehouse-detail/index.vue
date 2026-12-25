<template>
  <view class="page">
    <view v-if="loadError" class="state-card">
      <text class="state-message">{{ loadError }}</text>
      <view class="retry-button" @click="loadPage">重试</view>
    </view>

    <template v-else-if="warehouse">
      <view class="info-card">
        <view class="warehouse-heading">
          <view class="warehouse-icon">
            <van-icon name="logistics" size="24px" color="#1f2937" />
          </view>
          <view class="warehouse-heading-copy">
            <text class="warehouse-name">{{ warehouse.name }}</text>
            <text class="warehouse-caption">仓库资料</text>
          </view>
          <view
            v-if="isAdmin"
            class="edit-warehouse-button"
            hover-class="edit-warehouse-button--hover"
            @click="openEditWarehouse"
          >
            <van-icon name="edit" size="16px" color="#374151" />
            <text>编辑</text>
          </view>
        </view>
        <view class="info-divider" />
        <view class="info-row">
          <text class="info-label">联系电话</text>
          <text class="info-value">{{ warehouse.phone || '未填写' }}</text>
        </view>
        <view class="info-row info-row--description">
          <text class="info-label">描述</text>
          <text class="info-value">{{ warehouse.address || '未填写' }}</text>
        </view>
      </view>

      <template v-if="locationManagementEnabled">
        <view class="section-row">
          <view class="section-heading">
            <text class="section-title">库位列表</text>
            <text class="section-count">{{ locations.length }}</text>
          </view>
          <view
            v-if="isAdmin"
            class="add-location"
            hover-class="add-location--hover"
            @click="openCreateLocation"
          >
            <van-icon name="plus" size="18px" color="#ffffff" />
          </view>
        </view>

        <view v-if="locationsError" class="state-card">
          <text class="state-message">{{ locationsError }}</text>
          <view class="retry-button" @click="loadLocations">重试</view>
        </view>
        <view v-else-if="locations.length" class="location-list">
          <view
            v-for="location in locations"
            :key="location.locationId"
            class="location-card"
          >
            <view class="location-copy">
              <view class="location-heading">
                <text class="location-name">{{ location.name }}</text>
                <text v-if="location.isDefault" class="default-tag">默认</text>
              </view>
              <text class="location-meta">编码：{{ location.code }}</text>
              <text v-if="location.description" class="location-description">
                {{ location.description }}
              </text>
            </view>
            <view class="location-actions" v-if="isAdmin">
              <text
                class="status-tag"
                :class="{ 'status-tag--inactive': location.status !== 'active' }"
              >
                {{ location.status === 'active' ? '启用' : '停用' }}
              </text>
              <text class="location-action" @click="openEditLocation(location)">编辑</text>
              <text
                class="location-action"
                :class="{ 'location-action--danger': location.status === 'active' }"
                @click="toggleLocationStatus(location)"
              >
                {{ location.status === 'active' ? '停用' : '启用' }}
              </text>
            </view>
            <text
              v-else
              class="status-tag"
              :class="{ 'status-tag--inactive': location.status !== 'active' }"
            >
              {{ location.status === 'active' ? '启用' : '停用' }}
            </text>
          </view>
        </view>
        <view v-else class="empty-card">
          <text class="empty-title">暂无库位</text>
          <text class="empty-description">点击右上角 + 为该仓库新增库位。</text>
        </view>
      </template>

      <view v-else class="feature-card" @click="openLocationSettings">
        <view class="feature-copy">
          <text class="feature-title">库位管理尚未启用</text>
          <text class="feature-description">启用后此处会显示该仓库的库位列表。</text>
        </view>
        <van-icon name="arrow" size="16px" color="#a1a7b0" />
      </view>
    </template>

    <view
      v-if="showEditWarehouse"
      class="modal-mask"
      :class="{ 'modal-mask--keyboard': dialogKeyboardOpen }"
      @click.self="closeEditWarehouse"
    >
      <view class="dialog" @click.stop>
        <view class="sheet-header">
          <text class="sheet-title">编辑仓库资料</text>
          <view class="sheet-close" @click="closeEditWarehouse">
            <van-icon name="cross" size="18px" color="#8a9099" />
          </view>
        </view>
        <view class="form-row">
          <text class="form-label">仓库名称</text>
          <text class="readonly-value">{{ warehouse?.name }}</text>
        </view>
        <text class="form-hint">仓库名称用于关联库存，暂不支持修改。</text>
        <view class="form-row">
          <text class="form-label">联系电话</text>
          <input
            v-model="editForm.contact"
            class="form-input"
            maxlength="40"
            placeholder="选填"
            @focus="handleDialogInputFocus"
            @blur="handleDialogInputBlur"
          />
        </view>
        <view class="form-row form-row--textarea">
          <text class="form-label">描述</text>
          <textarea
            v-model="editForm.description"
            class="form-textarea"
            maxlength="200"
            placeholder="选填，最多 200 个字符"
            @focus="handleDialogInputFocus"
            @blur="handleDialogInputBlur"
          />
        </view>
        <view
          class="submit-button"
          :class="{ 'button-disabled': updatingWarehouse }"
          @click="saveWarehouse"
        >
          {{ updatingWarehouse ? '保存中...' : '保存修改' }}
        </view>
      </view>
    </view>

    <view
      v-if="showLocationDialog"
      class="modal-mask"
      :class="{ 'modal-mask--keyboard': dialogKeyboardOpen }"
      @click.self="closeLocationDialog"
    >
      <view class="dialog" @click.stop>
        <view class="sheet-header">
          <text class="sheet-title">{{ editingLocationId ? '编辑库位' : '新增库位' }}</text>
          <view class="sheet-close" @click="closeLocationDialog">
            <van-icon name="cross" size="18px" color="#8a9099" />
          </view>
        </view>
        <view class="form-row">
          <text class="form-label">库位名称</text>
          <input
            v-model="form.name"
            class="form-input"
            maxlength="40"
            placeholder="例如：货架 A 区"
            @focus="handleDialogInputFocus"
            @blur="handleDialogInputBlur"
          />
        </view>
        <view class="form-row">
          <text class="form-label">库位编码</text>
          <input
            v-model="form.code"
            class="form-input"
            maxlength="40"
            placeholder="例如：A-01"
            @focus="handleDialogInputFocus"
            @blur="handleDialogInputBlur"
          />
        </view>
        <view class="form-row form-row--textarea">
          <text class="form-label">描述</text>
          <textarea
            v-model="form.description"
            class="form-textarea"
            maxlength="200"
            placeholder="选填，最多 200 个字符"
            @focus="handleDialogInputFocus"
            @blur="handleDialogInputBlur"
          />
        </view>
        <view
          class="submit-button"
          :class="{ 'button-disabled': saving }"
          @click="saveLocation"
        >
          {{ saving ? '保存中...' : editingLocationId ? '保存修改' : '新增库位' }}
        </view>
      </view>
    </view>

    <view v-if="blocking" class="loading-mask">
      <view class="loading-panel">
        <van-loading size="24px" vertical>正在加载仓库资料...</van-loading>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  createWarehouseLocation,
  getWarehouseLocationSettings,
  listStockOptions,
  listWarehouseLocations,
  updateWarehouseLocation,
  updateStockWarehouse,
  type StockOption,
  type StockWarehouseLocation,
} from '@/services/stock'

const authStore = useAuthStore()
const warehouseId = ref('')
const warehouse = ref<StockOption | null>(null)
const locationManagementEnabled = ref(false)
const locations = ref<StockWarehouseLocation[]>([])
const loading = ref(false)
const hasLoaded = ref(false)
const loadError = ref('')
const locationsError = ref('')
const showLocationDialog = ref(false)
const showEditWarehouse = ref(false)
const saving = ref(false)
const updatingWarehouse = ref(false)
const updatingLocationId = ref('')
const editingLocationId = ref('')
const dialogKeyboardOpen = ref(false)
const form = reactive({ name: '', code: '', description: '' })
const editForm = reactive({ contact: '', description: '' })
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')
const blocking = computed(() => loading.value && !hasLoaded.value)

onLoad((options) => {
  warehouseId.value =
    typeof options?.warehouseId === 'string'
      ? decodeURIComponent(options.warehouseId)
      : ''
})

onShow(() => {
  void loadPage()
})

async function loadPage() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !warehouseId.value) {
    loadError.value = '仓库信息无效，请返回仓库列表重试'
    return
  }
  if (!hasLoaded.value) loading.value = true
  loadError.value = ''
  try {
    const [warehouseResult, settings] = await Promise.all([
      listStockOptions(tenantId, 'warehouse'),
      getWarehouseLocationSettings(tenantId),
    ])
    warehouse.value =
      warehouseResult.options.find((item) => item.optionId === warehouseId.value) || null
    if (!warehouse.value) {
      throw new Error('仓库不存在或已被移除')
    }
    locationManagementEnabled.value = settings.locationManagementEnabled
    if (locationManagementEnabled.value) {
      await loadLocations()
    } else {
      locations.value = []
    }
    hasLoaded.value = true
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '加载仓库资料失败'
  } finally {
    loading.value = false
  }
}

async function loadLocations() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !warehouseId.value) return
  locationsError.value = ''
  try {
    const result = await listWarehouseLocations(tenantId, warehouseId.value)
    locations.value = [...result.locations].sort((a, b) => {
      const activeDifference =
        Number(b.status === 'active') - Number(a.status === 'active')
      if (activeDifference) return activeDifference
      return Number(b.isDefault) - Number(a.isDefault)
    })
  } catch (error) {
    locationsError.value = error instanceof Error ? error.message : '加载库位列表失败'
  }
}

function openLocationSettings() {
  uni.navigateTo({ url: '/pages/profile/warehouse-locations/index' })
}

function openCreateLocation() {
  if (!isAdmin.value || saving.value) return
  form.name = ''
  form.code = ''
  form.description = ''
  editingLocationId.value = ''
  dialogKeyboardOpen.value = false
  showLocationDialog.value = true
}

function openEditLocation(location: StockWarehouseLocation) {
  if (!isAdmin.value || saving.value || updatingLocationId.value) return
  form.name = location.name
  form.code = location.code
  form.description = location.description || ''
  editingLocationId.value = location.locationId
  dialogKeyboardOpen.value = false
  showLocationDialog.value = true
}

function openEditWarehouse() {
  if (!isAdmin.value || !warehouse.value || updatingWarehouse.value) return
  editForm.contact = warehouse.value.phone || ''
  editForm.description = warehouse.value.address || ''
  dialogKeyboardOpen.value = false
  showEditWarehouse.value = true
}

function closeEditWarehouse() {
  if (!updatingWarehouse.value) {
    showEditWarehouse.value = false
    dialogKeyboardOpen.value = false
  }
}

function handleDialogInputFocus() {
  dialogKeyboardOpen.value = true
}

function handleDialogInputBlur() {
  dialogKeyboardOpen.value = false
}

async function saveWarehouse() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !warehouse.value || !isAdmin.value || updatingWarehouse.value) return
  if (editForm.contact.trim().length > 40) {
    uni.showToast({ title: '联系电话最多可输入 40 个字符', icon: 'none' })
    return
  }
  if (editForm.description.trim().length > 200) {
    uni.showToast({ title: '描述最多可输入 200 个字符', icon: 'none' })
    return
  }
  updatingWarehouse.value = true
  try {
    const result = await updateStockWarehouse(tenantId, warehouseId.value, {
      name: warehouse.value.name,
      contact: editForm.contact.trim(),
      description: editForm.description.trim(),
    })
    warehouse.value = result.option
    showEditWarehouse.value = false
    dialogKeyboardOpen.value = false
    uni.showToast({ title: '仓库资料已更新', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '保存仓库资料失败',
      icon: 'none',
    })
  } finally {
    updatingWarehouse.value = false
  }
}

function closeLocationDialog() {
  if (!saving.value) {
    showLocationDialog.value = false
    dialogKeyboardOpen.value = false
  }
}

async function saveLocation() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !warehouseId.value || !isAdmin.value || saving.value) return
  const name = form.name.trim()
  const code = form.code.trim()
  if (!name || name.length > 40) {
    uni.showToast({ title: '请输入 1 至 40 个字符的库位名称', icon: 'none' })
    return
  }
  if (!code || code.length > 40) {
    uni.showToast({ title: '请输入 1 至 40 个字符的库位编码', icon: 'none' })
    return
  }
  saving.value = true
  try {
    if (editingLocationId.value) {
      await updateWarehouseLocation(
        tenantId,
        warehouseId.value,
        editingLocationId.value,
        { name, code, description: form.description.trim() },
      )
    } else {
      await createWarehouseLocation(tenantId, warehouseId.value, {
        name,
        code,
        description: form.description.trim(),
      })
    }
    showLocationDialog.value = false
    dialogKeyboardOpen.value = false
    await loadLocations()
    if (locationsError.value) throw new Error(locationsError.value)
    uni.showToast({
      title: editingLocationId.value ? '库位资料已更新' : '库位新增成功',
      icon: 'success',
    })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '保存库位失败',
      icon: 'none',
    })
  } finally {
    saving.value = false
  }
}

async function toggleLocationStatus(location: StockWarehouseLocation) {
  const tenantId = authStore.currentTenant?.tenantId
  if (
    !tenantId ||
    !isAdmin.value ||
    saving.value ||
    updatingLocationId.value
  ) return
  const nextStatus = location.status === 'active' ? 'inactive' : 'active'
  if (nextStatus === 'inactive') {
    const confirmed = await new Promise<boolean>((resolve) => {
      uni.showModal({
        title: '停用库位',
        content: location.isDefault
          ? '停用后会自动将其他启用库位设为默认库位，是否继续？'
          : '停用后不能作为新的入库或调拨目标，已有库存仍会保留。是否继续？',
        success: ({ confirm }) => resolve(confirm),
        fail: () => resolve(false),
      })
    })
    if (!confirmed) return
  }
  updatingLocationId.value = location.locationId
  try {
    await updateWarehouseLocation(tenantId, warehouseId.value, location.locationId, {
      name: location.name,
      code: location.code,
      description: location.description,
      status: nextStatus,
    })
    await loadLocations()
    if (locationsError.value) throw new Error(locationsError.value)
    uni.showToast({ title: nextStatus === 'active' ? '库位已启用' : '库位已停用', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '更新库位状态失败',
      icon: 'none',
    })
  } finally {
    updatingLocationId.value = ''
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

.info-card,
.location-card,
.feature-card,
.empty-card,
.state-card {
  border: 1rpx solid #edf0f5;
  border-radius: 18rpx;
  background: #ffffff;
}

.info-card {
  padding: 24rpx;
}

.warehouse-heading,
.section-row,
.location-heading,
.info-row {
  display: flex;
  align-items: center;
}

.warehouse-heading {
  gap: 18rpx;
}

.edit-warehouse-button {
  display: flex;
  min-width: 88rpx;
  height: 56rpx;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  padding: 0 12rpx;
  border: 1rpx solid #e1e5eb;
  border-radius: 12rpx;
  color: #374151;
  font-size: 22rpx;
  flex-shrink: 0;
}

.edit-warehouse-button--hover {
  background: #f3f4f6;
}

.warehouse-icon {
  display: flex;
  width: 76rpx;
  height: 76rpx;
  align-items: center;
  justify-content: center;
  border: 1rpx solid #e1e5eb;
  border-radius: 16rpx;
  background: #f8fafc;
  flex-shrink: 0;
}

.warehouse-heading-copy,
.location-copy,
.feature-copy {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 8rpx;
}

.warehouse-name,
.section-title,
.location-name,
.feature-title,
.empty-title {
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 700;
}

.warehouse-caption,
.info-label,
.info-value,
.location-meta,
.location-description,
.feature-description,
.empty-description,
.state-message {
  color: #8a9099;
  font-size: 22rpx;
  line-height: 1.55;
}

.info-divider {
  height: 1rpx;
  margin: 22rpx 0 8rpx;
  background: #f1f3f6;
}

.info-row {
  min-height: 58rpx;
  gap: 18rpx;
}

.info-row--description {
  align-items: flex-start;
  padding-top: 12rpx;
}

.info-label {
  width: 100rpx;
  flex-shrink: 0;
}

.info-value {
  flex: 1;
  color: #374151;
  word-break: break-all;
}

.section-row {
  justify-content: space-between;
  margin: 30rpx 4rpx 16rpx;
}

.section-heading {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.section-count {
  color: #969ba3;
  font-size: 22rpx;
}

.add-location {
  display: flex;
  width: 58rpx;
  height: 58rpx;
  align-items: center;
  justify-content: center;
  border-radius: 12rpx;
  background: #18181b;
}

.add-location--hover {
  opacity: 0.75;
}

.location-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.location-card {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 22rpx;
}

.location-actions {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex-shrink: 0;
}

.location-action {
  color: #315eb8;
  font-size: 21rpx;
}

.location-action--danger {
  color: #c2413b;
}

.location-heading {
  gap: 12rpx;
}

.location-name {
  font-size: 25rpx;
}

.location-meta,
.location-description {
  font-size: 21rpx;
}

.default-tag,
.status-tag {
  padding: 4rpx 10rpx;
  border-radius: 8rpx;
  background: #eef4ff;
  color: #315eb8;
  font-size: 19rpx;
  flex-shrink: 0;
}

.status-tag {
  background: #ecfdf3;
  color: #16804a;
}

.status-tag--inactive {
  background: #f3f4f6;
  color: #8a9099;
}

.feature-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  margin-top: 24rpx;
  padding: 22rpx 24rpx;
}

.empty-card,
.state-card {
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 14rpx;
  padding: 40rpx 24rpx;
  text-align: center;
}

.retry-button {
  padding: 12rpx 24rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
  color: #374151;
  font-size: 23rpx;
}

.modal-mask,
.loading-mask {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.38);
}

.modal-mask--keyboard {
  align-items: flex-start;
  padding-top: 48rpx;
  overflow-y: auto;
  box-sizing: border-box;
}

.dialog {
  width: calc(100% - 56rpx);
  max-height: 82vh;
  overflow-y: auto;
  padding: 28rpx;
  border-radius: 20rpx;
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

.readonly-value {
  flex: 1;
  color: #8a9099;
  font-size: 24rpx;
}

.form-hint {
  display: block;
  margin: 8rpx 0 12rpx 148rpx;
  color: #969ba3;
  font-size: 20rpx;
  line-height: 1.5;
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
  z-index: 20;
}

.loading-panel {
  padding: 34rpx 48rpx;
  border-radius: 18rpx;
  background: #ffffff;
}
</style>