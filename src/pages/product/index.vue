<template>
  <view class="page">
    <!-- 顶部搜索栏 + 扫码按钮 + 更多按钮 -->
    <view class="toolbar">
      <view class="search-box">
        <van-search :value="keyword" placeholder="搜索名称、编码或条码" shape="round" background="transparent"
          @change="handleSearchChange" @search="triggerSearch" @clear="handleClearSearch" />
      </view>
      <view class="tool-btn" hover-class="tool-btn--hover" @click="scanBarcode">
        <van-icon name="scan" size="19px" color="#1f2937" />
      </view>
      <view class="tool-btn" hover-class="tool-btn--hover" @click="showMoreSheet = true">
        <van-icon name="ellipsis" size="20px" color="#1f2937" />
      </view>
    </view>

    <!-- 一级分类横向筛选 -->
    <view class="group-filter">
      <view class="group-chip group-chip--all" :class="{ 'group-chip--active': !selectedPrimaryGroupId }"
        hover-class="group-chip--hover" @click="selectPrimaryGroup('')">
        <text>全部</text>
      </view>
      <scroll-view class="group-scroll" scroll-x :show-scrollbar="false">
        <view class="group-scroll-inner">
          <view v-for="primary in primaryGroups" :key="primary.groupId" class="group-chip"
            :class="{ 'group-chip--active': selectedPrimaryGroupId === primary.groupId }"
            hover-class="group-chip--hover" @click="selectPrimaryGroup(primary.groupId)">
            <text>{{ primary.name }}</text>
          </view>
        </view>
      </scroll-view>
    </view>

    <!-- 选中一级分类后展示二级分类 -->
    <scroll-view v-if="secondaryGroups.length > 0" class="secondary-filter" scroll-x :show-scrollbar="false">
      <view class="secondary-filter-inner">
        <view class="secondary-chip"
          :class="{ 'secondary-chip--active': selectedPrimaryGroupId && !selectedSecondaryGroupId }"
          hover-class="secondary-chip--hover" @click="selectSecondaryGroup('')">
          <text>全部</text>
        </view>
        <view v-for="secondary in secondaryGroups" :key="secondary.groupId" class="secondary-chip"
          :class="{ 'secondary-chip--active': selectedSecondaryGroupId === secondary.groupId }"
          hover-class="secondary-chip--hover" @click="selectSecondaryGroup(secondary.groupId)">
          <text>{{ secondary.name }}</text>
        </view>
      </view>
    </scroll-view>

    <!-- 错误提示条 -->
    <view v-if="errorMessage" class="error-banner">
      <view class="error-left">
        <text class="error-dot">!</text>
        <text class="error-text">{{ errorMessage }}</text>
      </view>
      <view class="retry-btn" hover-class="retry-btn--hover" @click="loadInventory">
        <text>重试</text>
      </view>
    </view>

    <!-- 加载 / 空状态 / 通栏商品列表 -->
    <view v-if="loading && items.length === 0" class="state-box">
      <van-loading type="spinner" color="#1f2937" size="22px" />
      <text class="state-text">正在加载商品...</text>
    </view>

    <view v-else-if="filteredItems.length === 0" class="state-box">
      <text class="empty-mark">∅</text>
      <text class="state-title">
        {{
          appliedKeyword
            ? '没有匹配的商品'
            : selectedGroupId
              ? '该分组下暂无商品'
              : '还没有商品'
        }}
      </text>
      <text class="state-text">
        {{
          appliedKeyword
            ? '换个关键词试试'
            : selectedGroupId
              ? '选择其他分组查看'
              : '点击右下角按钮添加商品'
        }}
      </text>
    </view>

    <view v-else class="item-list">
      <view v-for="(item, index) in filteredItems" :key="item._id" class="item-row"
        :class="{ 'has-divider': index < filteredItems.length - 1 }" hover-class="item-row--hover"
        @click="openDetail(item)">
        <view class="item-avatar">
          <image v-if="itemImageUrls[item._id]" class="item-avatar-image" :src="itemImageUrls[item._id]"
            mode="aspectFill" />
          <van-icon v-else name="photo-o" size="22px" color="#a1a6ae" />
        </view>

        <view class="item-main">
          <text class="item-name">{{ item.name }}</text>
          <view class="item-meta-row">
            <text v-if="isListFieldVisible('code') && item.code" class="item-sub">
              编号：{{ item.code }}
            </text>
            <text v-if="isListFieldVisible('skuCount') && item.skus && item.skus.length > 1" class="sku-count-badge">
              {{ item.skus.length }} 个规格
            </text>
            <text v-if="isNearExpiry(item)" class="near-expiry-badge">临期</text>
          </view>
          <view v-if="extraListFields.length" class="item-extra-row">
            <text v-for="field in extraListFields" :key="field.key" class="item-extra-field">
              {{ field.label }}：{{ getListFieldValue(item, field.key) }}
            </text>
          </view>
        </view>

        <view class="item-stock">
          <text class="stock-label">库存</text>
          <text class="quantity" :class="{ 'quantity--low': item.quantity < 5 }">
            {{ item.quantity }}
          </text>
          <text v-if="item.unit" class="stock-unit">{{ item.unit }}</text>
        </view>
      </view>
    </view>

    <!-- 右下角新增 FAB 悬浮按钮 -->
    <view v-if="canManageProducts" class="fab-btn" hover-class="fab-btn--hover" @click="openCreatePage">
      <text class="fab-plus">＋</text>
    </view>

    <!-- 更多操作菜单 -->
    <van-action-sheet :show="showMoreSheet" :actions="moreActions" cancel-text="取消" close-on-click-action
      close-on-click-overlay @select="handleMoreSelect" @close="showMoreSheet = false"
      @cancel="showMoreSheet = false" />

    <van-popup :show="showFieldSettings" position="bottom" round safe-area-inset-bottom
      @close="showFieldSettings = false">
      <view class="field-settings-sheet">
        <view class="field-settings-header">
          <view>
            <text class="field-settings-title">列表显示字段</text>
            <text class="field-settings-hint">商品名称和库存固定显示</text>
          </view>
          <view class="field-settings-close" hover-class="field-settings-close--hover"
            @click="showFieldSettings = false">×</view>
        </view>
        <view v-for="field in listFieldOptions" :key="field.key" class="field-option"
          hover-class="field-option--hover" @click="toggleListField(field.key)">
          <text class="field-option-label">{{ field.label }}</text>
          <view class="field-option-check" :class="{ 'field-option-check--active': isDraftListFieldVisible(field.key) }">
            <van-icon v-if="isDraftListFieldVisible(field.key)" name="success" size="14px" color="#ffffff" />
          </view>
        </view>
        <view class="field-settings-done" :class="{ 'field-settings-done--disabled': savingFieldSettings }"
          hover-class="field-settings-done--hover" @click="saveFieldSettings">
          {{ savingFieldSettings ? '保存中...' : '保存设置' }}
        </view>
      </view>
    </van-popup>
  </view>
</template>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { listInventory } from '@/services/inventory'
import { cloudService } from '@/services/CloudService'
import {
  getStockProductListFields,
  listStockProductGroups,
  listStockBatches,
  saveStockProductListFields,
  type StockProductGroup,
  type StockProductListFieldKey,
} from '@/services/stock'
import type { InventoryItem } from '@/types/inventory'

interface MoreAction {
  name: string
  key: 'add' | 'refresh' | 'resetSearch' | 'fieldSettings'
}

const DEFAULT_LIST_FIELDS: StockProductListFieldKey[] = ['code', 'skuCount']
const listFieldOptions: Array<{ key: StockProductListFieldKey; label: string }> = [
  { key: 'code', label: '商品编码' },
  { key: 'barcode', label: '商品条码' },
  { key: 'skuCount', label: '规格数量' },
  { key: 'brand', label: '品牌' },
  { key: 'groupName', label: '商品分类' },
  { key: 'unit', label: '计量单位' },
  { key: 'location', label: '存放位置' },
  { key: 'costPrice', label: '成本价' },
  { key: 'suggestedRetailPrice', label: '建议零售价' },
  { key: 'notes', label: '备注' },
]

const authStore = useAuthStore()
const items = ref<InventoryItem[]>([])
const itemImageUrls = ref<Record<string, string>>({})
const groups = ref<StockProductGroup[]>([])
const selectedGroupId = ref('')
const selectedPrimaryGroupId = ref('')
const selectedSecondaryGroupId = ref('')
const keyword = ref('')
const appliedKeyword = ref('')
const loading = ref(false)
const errorMessage = ref('')
const showMoreSheet = ref(false)
const showFieldSettings = ref(false)
const savingFieldSettings = ref(false)
const selectedListFields = ref<StockProductListFieldKey[]>([...DEFAULT_LIST_FIELDS])
const draftListFields = ref<StockProductListFieldKey[]>([...DEFAULT_LIST_FIELDS])
const nearExpiryProductIds = ref(new Set<string>())
let loadedTenantId = ''
let inventoryRequestId = 0

const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')
const canManageProducts = computed(() =>
  authStore.currentTenant?.role === 'admin' ||
  authStore.currentTenant?.role === 'user',
)
const moreActions = computed<MoreAction[]>(() => [
  ...(canManageProducts.value ? [{ name: '新增商品', key: 'add' as const }] : []),
  { name: '刷新商品列表', key: 'refresh' },
  { name: '重置搜索条件', key: 'resetSearch' },
  ...(isAdmin.value
    ? [{ name: '设置列表显示字段', key: 'fieldSettings' as const }]
    : []),
])

const extraListFields = computed(() =>
  listFieldOptions.filter(
    (field) =>
      field.key !== 'code' &&
      field.key !== 'skuCount' &&
      selectedListFields.value.includes(field.key),
  ),
)

const primaryGroups = computed(() =>
  groups.value.filter((group) => !group.parentId),
)

const secondaryGroups = computed(() =>
  selectedPrimaryGroupId.value
    ? groups.value.filter(
      (group) => group.parentId === selectedPrimaryGroupId.value,
    )
    : [],
)

const filteredItems = computed(() => {
  const search = appliedKeyword.value.trim().toLocaleLowerCase()
  return items.value.filter((item) => {
    const matchesGroup =
      !selectedGroupId.value || matchesSelectedGroup(item.groupId)
    const matchesSearch =
      !search ||
      item.name.toLocaleLowerCase().includes(search) ||
      (item.code?.toLocaleLowerCase().includes(search) ?? false) ||
      (item.barcode?.toLocaleLowerCase().includes(search) ?? false) ||
      (item.skus?.some(
        (sku) =>
          sku.name.toLocaleLowerCase().includes(search) ||
          (sku.code?.toLocaleLowerCase().includes(search) ?? false) ||
          (sku.barcode?.toLocaleLowerCase().includes(search) ?? false),
      ) ?? false)
    return matchesGroup && matchesSearch
  })
})

onShow(() => {
  void loadInventory()
})

async function loadInventory() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!authStore.isAuthenticated || !tenantId) {
    uni.switchTab({ url: '/pages/home/index' })
    return
  }

  if (loadedTenantId && loadedTenantId !== tenantId) {
    selectedGroupId.value = ''
    selectedPrimaryGroupId.value = ''
    selectedSecondaryGroupId.value = ''
    items.value = []
    itemImageUrls.value = {}
    groups.value = []
    selectedListFields.value = [...DEFAULT_LIST_FIELDS]
    nearExpiryProductIds.value = new Set()
  }
  loadedTenantId = tenantId
  const requestId = ++inventoryRequestId
  loading.value = true
  errorMessage.value = ''
  nearExpiryProductIds.value = new Set()
  const [inventoryResult, groupsResult, fieldsResult] = await Promise.allSettled([
    listInventory(tenantId),
    listStockProductGroups(tenantId),
    getStockProductListFields(tenantId),
  ])
  if (requestId !== inventoryRequestId) {
    return
  }
  const errors: string[] = []

  if (inventoryResult.status === 'fulfilled') {
    items.value = inventoryResult.value
    void resolveItemImageUrls(inventoryResult.value, requestId)
    try {
      await loadNearExpiryProducts(inventoryResult.value, tenantId, requestId)
    } catch (error) {
      errors.push(`临期状态加载失败：${getErrorMessage(error)}`)
    }
  } else {
    errors.push(getErrorMessage(inventoryResult.reason))
  }
  if (requestId !== inventoryRequestId) return

  if (groupsResult.status === 'fulfilled') {
    groups.value = groupsResult.value.groups
  } else {
    errors.push(getErrorMessage(groupsResult.reason))
  }
  if (fieldsResult.status === 'fulfilled') {
    selectedListFields.value = fieldsResult.value.fields
  } else {
    errors.push(getErrorMessage(fieldsResult.reason))
  }
  errorMessage.value = errors.join('；')
  loading.value = false
}

async function loadNearExpiryProducts(
  inventory: InventoryItem[],
  tenantId: string,
  requestId: number,
) {
  const expiryManagedProducts = inventory.filter((item) => item.requiresExpiry === true)
  if (!expiryManagedProducts.length) {
    nearExpiryProductIds.value = new Set()
    return
  }

  const warningDaysByProduct = new Map(
    expiryManagedProducts.map((item) => [
      item._id,
      Number.isSafeInteger(item.expiryWarningDays) &&
      Number(item.expiryWarningDays) >= 1 &&
      Number(item.expiryWarningDays) <= 3650
        ? Number(item.expiryWarningDays)
        : 15,
    ]),
  )
  const maxWarningDays = Math.max(...warningDaysByProduct.values())
  const today = getLocalDateString()
  const lastExpiryDate = getLocalDateString(maxWarningDays)
  const result = await listStockBatches(tenantId, {
    expiryDateFrom: today,
    expiryDateTo: lastExpiryDate,
  })
  if (requestId !== inventoryRequestId) return

  const nearExpiryIds = new Set<string>()
  for (const batch of result.batches) {
    const warningDays = warningDaysByProduct.get(batch.productId)
    if (
      warningDays !== undefined &&
      batch.status === 'active' &&
      batch.remainingQuantity > 0 &&
      batch.expiryDate >= today &&
      batch.expiryDate <= getLocalDateString(warningDays)
    ) {
      nearExpiryIds.add(batch.productId)
    }
  }
  nearExpiryProductIds.value = nearExpiryIds
}

function getLocalDateString(daysFromToday = 0): string {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + daysFromToday)
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isNearExpiry(item: InventoryItem): boolean {
  return nearExpiryProductIds.value.has(item._id)
}

function selectPrimaryGroup(groupId: string) {
  selectedPrimaryGroupId.value = groupId
  selectedSecondaryGroupId.value = ''
  selectedGroupId.value = groupId
}

function selectSecondaryGroup(groupId: string) {
  selectedSecondaryGroupId.value = groupId
  selectedGroupId.value = groupId || selectedPrimaryGroupId.value
}

function matchesSelectedGroup(itemGroupId?: string) {
  if (!itemGroupId) return false
  if (itemGroupId === selectedGroupId.value) return true

  const selectedGroup = groups.value.find(
    (group) => group.groupId === selectedGroupId.value,
  )
  if (!selectedGroup || selectedGroup.parentId) return false

  return groups.value.some(
    (group) =>
      group.groupId === itemGroupId &&
      group.parentId === selectedGroupId.value,
  )
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  const val =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  keyword.value = val
  if (!val) {
    appliedKeyword.value = ''
  }
}

function triggerSearch() {
  appliedKeyword.value = keyword.value.trim()
}

function handleClearSearch() {
  keyword.value = ''
  appliedKeyword.value = ''
}

async function resolveItemImageUrls(itemList: InventoryItem[], requestId: number) {
  const nextUrls: Record<string, string> = {}
  await Promise.all(
    itemList.map(async (item) => {
      if (!item.imageFileId) {
        nextUrls[item._id] = ''
        return
      }
      try {
        nextUrls[item._id] = await cloudService.getTempFileURL(item.imageFileId)
      } catch {
        nextUrls[item._id] = ''
      }
    }),
  )
  if (requestId === inventoryRequestId) {
    itemImageUrls.value = nextUrls
  }
}

function scanBarcode() {
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['barCode', 'qrCode'],
    success(result) {
      keyword.value = result.result.trim()
      appliedKeyword.value = keyword.value
    },
    fail(result) {
      if (!result.errMsg?.includes('cancel')) {
        uni.showToast({ title: '扫码失败，请重试', icon: 'none' })
      }
    },
  })
}

function handleMoreSelect(event: { detail?: MoreAction }) {
  const key = event.detail?.key
  showMoreSheet.value = false
  if (key === 'add') {
    openCreatePage()
  } else if (key === 'refresh') {
    void loadInventory()
  } else if (key === 'resetSearch') {
    handleClearSearch()
  } else if (key === 'fieldSettings') {
    openFieldSettings()
  }
}

function isListFieldVisible(key: StockProductListFieldKey) {
  return selectedListFields.value.includes(key)
}

function isDraftListFieldVisible(key: StockProductListFieldKey) {
  return draftListFields.value.includes(key)
}

function openFieldSettings() {
  if (!isAdmin.value) return
  draftListFields.value = [...selectedListFields.value]
  showFieldSettings.value = true
}

function toggleListField(key: StockProductListFieldKey) {
  const nextFields = isDraftListFieldVisible(key)
    ? draftListFields.value.filter((field) => field !== key)
    : [...draftListFields.value, key]
  draftListFields.value = nextFields
}

async function saveFieldSettings() {
  if (savingFieldSettings.value || !isAdmin.value) return
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  savingFieldSettings.value = true
  try {
    const result = await saveStockProductListFields(tenantId, draftListFields.value)
    selectedListFields.value = result.fields
    showFieldSettings.value = false
    uni.showToast({ title: '列表显示设置已保存', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: getErrorMessage(error),
      icon: 'none',
    })
  } finally {
    savingFieldSettings.value = false
  }
}

function getListFieldValue(item: InventoryItem, key: StockProductListFieldKey): string {
  if (key === 'brand') return item.brand || item.specification || ''
  if (key === 'groupName') return item.groupName || ''
  if (key === 'unit') return item.unit || ''
  if (key === 'location') return item.location || ''
  if (key === 'notes') return item.notes || ''
  if (key === 'costPrice' || key === 'suggestedRetailPrice') {
    const skus = item.skus || []
    if (!skus.length) return ''
    if (key === 'suggestedRetailPrice') {
      const price = skus[0].suggestedRetailPrice
      if (price === undefined) return ''
      return skus.every((sku) => sku.suggestedRetailPrice === price)
        ? `${price} 元`
        : '多规格'
    }
    if (skus.length > 1) return '多规格'
    const price = skus[0][key]
    return price === undefined ? '' : `${price} 元`
  }
  if (key === 'barcode') return item.barcode || ''
  return ''
}

function openCreatePage() {
  if (!canManageProducts.value) {
    uni.showToast({ title: '当前角色没有创建商品的权限', icon: 'none' })
    return
  }
  uni.navigateTo({ url: '/pages/product/create/index' })
}

function openDetail(item: InventoryItem) {
  uni.navigateTo({
    url: `/pages/product/detail/index?id=${encodeURIComponent(item._id)}`,
  })
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '云端请求失败，请检查云函数配置后重试'
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 20rpx 24rpx calc(160rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

/* 顶部搜索栏 + 扫码按钮 + 更多按钮 */
.toolbar {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.search-box {
  flex: 1;
  min-width: 0;
  border-radius: 999rpx;
  background: #ffffff;
  border: 1rpx solid #e5e7eb;
  overflow: hidden;
}

.search-box :deep(.van-search) {
  padding: 6rpx 10rpx;
}

.tool-btn {
  width: 68rpx;
  height: 68rpx;
  border-radius: 50%;
  background: #ffffff;
  border: 1rpx solid #e5e7eb;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.near-expiry-badge {
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  background: #fff7ed;
  color: #c2410c;
  font-size: 20rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.tool-btn--hover {
  background: #f3f4f6;
}

/* 商品分组筛选 */
.group-filter {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin: 18rpx 0 12rpx;
}

.group-scroll {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
}

.group-scroll-inner {
  display: inline-flex;
  align-items: center;
}

.group-chip {
  display: inline-flex;
  height: 58rpx;
  align-items: center;
  justify-content: center;
  margin-right: 12rpx;
  padding: 0 24rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 12rpx;
  background: #ffffff;
  color: #4b5563;
  font-size: 23rpx;
  font-weight: 500;
  white-space: nowrap;
  box-sizing: border-box;
}

.group-chip--all {
  flex-shrink: 0;
  margin-right: 0;
}

.group-chip--hover {
  background: #f9fafb;
}

.group-chip--active {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
  font-weight: 600;
}

.secondary-filter {
  width: 100%;
  margin: 0 0 16rpx;
  white-space: nowrap;
}

.secondary-filter-inner {
  display: inline-flex;
  align-items: center;
}

.secondary-chip {
  height: 52rpx;
  margin-right: 10rpx;
  padding: 0 20rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 10rpx;
  background: #ffffff;
  color: #6b7280;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 22rpx;
  font-weight: 500;
  box-sizing: border-box;
}

.secondary-chip--hover {
  background: #f9fafb;
}

.secondary-chip--active {
  border-color: #d1d5db;
  background: #e9ecef;
  color: #1f2937;
  font-weight: 600;
}

/* 通栏列表项 */
.item-list {
  border-radius: 18rpx;
  background: #ffffff;
  border: 1rpx solid #ebedf0;
  overflow: hidden;
}

.item-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  padding: 24rpx;
  background: #ffffff;
}

.item-row.has-divider {
  border-bottom: 1rpx solid #f2f3f5;
}

.item-row--hover {
  background: #f9fafb;
}

.item-avatar {
  width: 88rpx;
  height: 88rpx;
  border-radius: 14rpx;
  background: #f3f4f6;
  border: 1rpx solid #eceef1;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
}

.item-avatar-image {
  width: 100%;
  height: 100%;
  display: block;
}

.item-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.item-name {
  overflow: hidden;
  font-size: 28rpx;
  font-weight: 600;
  color: #1f2937;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-meta-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
}

.item-sub {
  overflow: hidden;
  font-size: 22rpx;
  color: #8b929c;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sku-count-badge {
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  background: #eff6ff;
  color: #1684fc;
  font-size: 20rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.item-stock {
  display: flex;
  align-items: baseline;
  gap: 8rpx;
  flex-shrink: 0;
}

.stock-label {
  color: #8b929c;
  font-size: 22rpx;
}

.quantity {
  min-width: 40rpx;
  text-align: right;
  font-size: 30rpx;
  font-weight: 700;
  color: #1f2937;
}

.quantity--low {
  color: #c2410c;
}

.stock-unit {
  color: #6b7280;
  font-size: 22rpx;
}

/* 右下角 FAB 悬浮按钮 */
.fab-btn {
  position: fixed;
  right: 32rpx;
  bottom: calc(44rpx + env(safe-area-inset-bottom));
  z-index: 15;
  width: 100rpx;
  height: 100rpx;
  border-radius: 16rpx;
  background: #1f2937;
  box-shadow: 0 10rpx 24rpx rgba(31, 41, 55, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
}

.fab-btn--hover {
  opacity: 0.9;
}

.fab-plus {
  color: #ffffff;
  font-size: 40rpx;
  font-weight: 400;
  line-height: 1;
}

/* 加载 / 空状态 */
.state-box {
  display: flex;
  min-height: 360rpx;
  padding: 40rpx 24rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 18rpx;
  background: #ffffff;
  border: 1rpx solid #ebedf0;
  text-align: center;
}

.empty-mark {
  color: #9ca3af;
  font-size: 44rpx;
  line-height: 1.2;
}

.state-title {
  margin-top: 12rpx;
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 600;
}

.state-text {
  margin-top: 8rpx;
  color: #6b7280;
  font-size: 23rpx;
}

/* 错误提示 */
.error-banner {
  margin-bottom: 16rpx;
  padding: 18rpx 20rpx;
  border-radius: 16rpx;
  background: #fef2f2;
  border: 1rpx solid #fecaca;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
}

.error-left {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex: 1;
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

.error-text {
  color: #b91c1c;
  font-size: 23rpx;
  line-height: 1.4;
}

.retry-btn {
  height: 54rpx;
  padding: 0 20rpx;
  border-radius: 999rpx;
  background: #dc2626;
  color: #ffffff;
  font-size: 22rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.retry-btn--hover {
  opacity: 0.9;
}

.item-extra-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6rpx 14rpx;
}

.item-extra-field {
  color: #8b929c;
  font-size: 21rpx;
  line-height: 1.4;
}

.field-settings-sheet {
  padding: 28rpx 28rpx calc(28rpx + env(safe-area-inset-bottom));
  background: #ffffff;
}

.field-settings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18rpx;
}

.field-settings-header > view:first-child {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.field-settings-title {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.field-settings-hint {
  color: #8b929c;
  font-size: 22rpx;
}

.field-settings-close {
  width: 56rpx;
  height: 56rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
  color: #4b5563;
  font-size: 34rpx;
  line-height: 56rpx;
  text-align: center;
}

.field-settings-close--hover,
.field-option--hover {
  background: #f3f4f6;
}

.field-option {
  min-height: 84rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1rpx solid #f2f3f5;
}

.field-option-label {
  color: #374151;
  font-size: 26rpx;
}

.field-option-check {
  width: 36rpx;
  height: 36rpx;
  border: 2rpx solid #d1d5db;
  border-radius: 8rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.field-option-check--active {
  border-color: #1f2937;
  background: #1f2937;
}

.field-settings-done {
  height: 82rpx;
  margin-top: 24rpx;
  border-radius: 16rpx;
  background: #1f2937;
  color: #ffffff;
  font-size: 27rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}

.field-settings-done--hover {
  opacity: 0.9;
}

.field-settings-done--disabled {
  opacity: 0.55;
}
</style>