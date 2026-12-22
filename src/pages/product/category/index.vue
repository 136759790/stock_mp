<template>
  <view class="category-page">
    <!-- 顶部搜索栏 -->
    <view class="top-bar">
      <van-search :value="keyword" shape="round" background="#ffffff"
        :placeholder="isManagementMode ? `搜索${categoryLabel}分组` : `搜索一级或二级${categoryLabel}`"
        @change="handleSearchChange" @clear="handleSearchClear" />
    </view>

    <!-- 列表标题行 -->
    <view class="list-header">
      <text class="list-title">{{ isManagementMode ? `${categoryLabel}分组` : categoryLabel }}</text>
      <view class="list-header-actions">
        <text class="list-count">
          {{ isManagementMode ? groups.length + ' 个分组' : filteredPrimaryCategories.length + ' 个一级分类' }}
        </text>
        <view class="mode-toggle" hover-class="mode-toggle--hover"
          @click="isManagementMode ? finishManagementMode() : enterManagementMode()">
          {{ isManagementMode ? '完成' : '管理' }}
        </view>
      </view>
    </view>

    <!-- 树形分类列表 -->
    <scroll-view scroll-y class="category-tree">
      <view v-if="filteredPrimaryCategories.length > 0" class="tree-panel">
        <view v-for="(primary, pIndex) in filteredPrimaryCategories" :key="primary.groupId" class="tree-node"
          :class="{ 'has-divider': pIndex < filteredPrimaryCategories.length - 1 }">
          <view class="tree-primary" :class="{
            'tree-primary--active': !isManagementMode &&
              selectedPrimaryId === primary.groupId && !selectedSecondaryId,
          }" :hover-class="isManagementMode ? '' : 'row-hover'">
            <view class="tree-primary-main" @click="selectPrimary(primary)">
              <text class="primary-name">{{ primary.name }}</text>
              <text class="secondary-count">
                {{ getSecondaryCategories(primary.groupId).length }} 个子分类
              </text>
            </view>
            <view v-if="isManagementMode" class="group-management-actions">
              <view class="group-action" hover-class="group-action--hover"
                @click.stop="openEditCategory(primary)">编辑</view>
              <view class="group-action group-action--delete" hover-class="group-action--hover"
                @click.stop="confirmDeleteCategory(primary)">删除</view>
              <view class="add-sub-button" hover-class="add-sub-button--hover"
                @click.stop="openAddCategory(primary.groupId)">＋子分组</view>
            </view>
            <van-icon v-else name="arrow" size="16px" color="#9ca3af" />
          </view>

          <view class="tree-children">
            <view v-for="secondary in getSecondaryCategories(primary.groupId)" :key="secondary.groupId"
              class="tree-secondary" :class="{
                'tree-secondary--active': !isManagementMode && selectedSecondaryId === secondary.groupId,
              }" :hover-class="isManagementMode ? '' : 'sub-row-hover'"
              @click="selectSecondary(primary, secondary)">
              <view class="secondary-left">
                <text class="branch-mark">└</text>
                <text class="secondary-name">{{ secondary.name }}</text>
              </view>
              <view v-if="isManagementMode" class="group-management-actions">
                <view class="group-action" hover-class="group-action--hover"
                  @click.stop="openEditCategory(secondary)">编辑</view>
                <view class="group-action group-action--delete" hover-class="group-action--hover"
                  @click.stop="confirmDeleteCategory(secondary)">删除</view>
              </view>
              <van-icon v-if="!isManagementMode" name="arrow" size="16px" color="#9ca3af" />
            </view>

            <view v-if="getSecondaryCategories(primary.groupId).length === 0" class="tree-child-empty">
              <text class="branch-mark">└</text>
              <text>暂无二级分类</text>
            </view>
          </view>
        </view>
      </view>

      <!-- 空状态 -->
      <view v-else class="category-empty">
        <text class="empty-title">
          {{ isManagementMode ? `暂无${categoryLabel}分组` : `暂无匹配的${categoryLabel}` }}
        </text>
        <text class="empty-sub">
          {{ isManagementMode ? `点击右下角新增${categoryLabel}分组` : `换个关键词搜索，或点击右下角新增${categoryLabel}` }}
        </text>
      </view>
    </scroll-view>

    <!-- 右下角新增分类按钮 -->
    <view class="category-fab" hover-class="category-fab--hover" @click="openAddCategory()">
      <text class="fab-plus">＋</text>
    </view>

    <!-- 新增一级 / 二级分类弹层 -->
    <van-popup :show="showAddSheet" position="bottom" round safe-area-inset-bottom @close="closeAddSheet">
      <view class="add-sheet">
        <view class="sheet-header">
          <text class="sheet-title">
            {{ isManagementMode
              ? (editingGroupId ? `编辑${categoryLabel}分组` : `新增${categoryLabel}分组`)
              : `新增${categoryLabel}` }}
          </text>
          <view class="close-button" hover-class="close-button--hover" @click="closeAddSheet">
            <text class="close-mark">×</text>
          </view>
        </view>

        <view class="sheet-field">
          <van-field :label="isManagementMode ? '分组名称' : '分类名称'" required :border="false" input-align="right"
            :value="newCategoryName" maxlength="40"
            :placeholder="isManagementMode ? `请输入${categoryLabel}分组名称` : `请输入${categoryLabel}名称`"
            @change="handleCategoryNameChange" />
        </view>

        <picker
          v-if="!editingGroupId"
          mode="selector"
          :range="parentCategoryOptions"
          :value="selectedParentIndex"
          @change="handleParentCategoryChange"
        >
          <view class="parent-picker">
            <text class="parent-label">父级分类</text>
            <text class="parent-value" :class="{ 'parent-placeholder': !selectedParentId }">
              {{ selectedParentName || '顶级分类（默认）' }}
            </text>
          </view>
        </picker>

        <view v-if="categoryError" class="sheet-error">
          <text class="error-dot">!</text>
          <text class="category-error">{{ categoryError }}</text>
        </view>

        <view class="sheet-actions">
          <view class="sheet-button sheet-cancel" hover-class="sheet-cancel--hover" @click="closeAddSheet">
            <text>取消</text>
          </view>
          <view class="sheet-button sheet-save" :class="{ 'is-disabled': saving }" hover-class="sheet-save--hover"
            @click="saveCategory">
            <text>{{ saving ? '保存中...' : (editingGroupId ? '保存修改' : (isManagementMode ? '保存分组' : '保存分类')) }}</text>
          </view>
        </view>
      </view>
    </van-popup>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  createStockProductGroup,
  deleteStockProductGroup,
  listStockProductGroups,
  updateStockProductGroup,
  type StockProductGroup,
} from '@/services/stock'

const authStore = useAuthStore()
const isPackageCategory = ref(false)
const isManagementMode = ref(false)
const returnToSelectionMode = ref(false)
const groups = ref<StockProductGroup[]>([])
const selectedPrimaryId = ref('')
const selectedSecondaryId = ref('')
const keyword = ref('')
const showAddSheet = ref(false)
const newCategoryName = ref('')
const editingGroupId = ref('')
const categoryError = ref('')
const saving = ref(false)
const deletingGroupId = ref('')
const selectedParentId = ref('')
const categoryType = computed(() => isPackageCategory.value ? 'package' : 'product')
const categoryLabel = computed(() => isPackageCategory.value ? '包裹分类' : '商品分类')
const categoryManagementTitle = computed(() =>
  isPackageCategory.value ? '包裹分类管理' : '商品分组',
)

const primaryCategories = computed(() =>
  groups.value.filter((category) => !category.parentId),
)

const parentCategoryOptions = computed(() =>
  ['顶级分类（默认）', ...primaryCategories.value.map((category) => category.name)],
)
const selectedParentName = computed(
  () =>
    primaryCategories.value.find(
      (category) => category.groupId === selectedParentId.value,
    )?.name || '',
)
const selectedParentIndex = computed(() => {
  if (!selectedParentId.value) return 0
  const index = primaryCategories.value.findIndex(
    (category) => category.groupId === selectedParentId.value,
  )
  return index >= 0 ? index + 1 : 0
})

function getSecondaryCategories(primaryId: string) {
  const search = keyword.value.trim().toLocaleLowerCase()
  const categories = groups.value.filter(
    (category) => category.parentId === primaryId,
  )
  if (!search) return categories
  const primary = primaryCategories.value.find(
    (category) => category.groupId === primaryId,
  )
  if (primary?.name.toLocaleLowerCase().includes(search)) return categories
  return categories.filter((category) =>
    category.name.toLocaleLowerCase().includes(search),
  )
}

const filteredPrimaryCategories = computed(() => {
  const search = keyword.value.trim().toLocaleLowerCase()
  if (!search) return primaryCategories.value
  return primaryCategories.value.filter((primary) => {
    if (primary.name.toLocaleLowerCase().includes(search)) return true
    return getSecondaryCategories(primary.groupId).length > 0
  })
})

onLoad((options) => {
  if (!authStore.isAuthenticated || !authStore.currentTenant) {
    uni.switchTab({ url: '/pages/home/index' })
    return
  }
  isPackageCategory.value = options?.type === 'package'
  isManagementMode.value = options?.mode === 'manage'
  uni.setNavigationBarTitle({
    title: isManagementMode.value
      ? categoryManagementTitle.value
      : categoryLabel.value,
  })
  selectedPrimaryId.value =
    !isManagementMode.value && typeof options?.primaryId === 'string'
      ? options.primaryId
      : ''
  selectedSecondaryId.value =
    !isManagementMode.value && typeof options?.groupId === 'string'
      ? options.groupId
      : ''
  void loadCategories()
})

async function loadCategories() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    const result = await listStockProductGroups(tenantId, categoryType.value)
    groups.value = result.groups
    reconcileSelection()
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载分类失败',
      icon: 'none',
    })
  }
}

function selectPrimary(category: StockProductGroup) {
  if (isManagementMode.value) return
  selectedPrimaryId.value = category.groupId
  selectedSecondaryId.value = ''
  confirmSelection()
}

function enterManagementMode() {
  returnToSelectionMode.value = true
  isManagementMode.value = true
  uni.setNavigationBarTitle({ title: categoryManagementTitle.value })
}

function finishManagementMode() {
  if (!returnToSelectionMode.value) {
    uni.navigateBack()
    return
  }
  returnToSelectionMode.value = false
  isManagementMode.value = false
  uni.setNavigationBarTitle({ title: categoryLabel.value })
  reconcileSelection()
}

function reconcileSelection() {
  if (!primaryCategories.value.some((group) => group.groupId === selectedPrimaryId.value)) {
    selectedPrimaryId.value = ''
    selectedSecondaryId.value = ''
    return
  }
  if (
    selectedSecondaryId.value &&
    !groups.value.some(
      (group) =>
        group.groupId === selectedSecondaryId.value &&
        group.parentId === selectedPrimaryId.value,
    )
  ) {
    selectedSecondaryId.value = ''
  }
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  keyword.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function handleSearchClear() {
  keyword.value = ''
}

function selectSecondary(primary: StockProductGroup, secondary: StockProductGroup) {
  if (isManagementMode.value) return
  selectedPrimaryId.value = primary.groupId
  selectedSecondaryId.value = secondary.groupId
  confirmSelection()
}

function openAddCategory(parentId = '') {
  editingGroupId.value = ''
  newCategoryName.value = ''
  categoryError.value = ''
  selectedParentId.value = parentId
  showAddSheet.value = true
}

function openEditCategory(group: StockProductGroup) {
  editingGroupId.value = group.groupId
  newCategoryName.value = group.name
  categoryError.value = ''
  selectedParentId.value = ''
  showAddSheet.value = true
}

function closeAddSheet() {
  showAddSheet.value = false
  newCategoryName.value = ''
  editingGroupId.value = ''
  categoryError.value = ''
  selectedParentId.value = ''
}

function handleParentCategoryChange(event: { detail?: { value?: number } }) {
  const index = event.detail?.value ?? 0
  selectedParentId.value =
    index > 0 ? primaryCategories.value[index - 1]?.groupId || '' : ''
}

function handleCategoryNameChange(event: { detail?: string | { value?: string } }) {
  newCategoryName.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  categoryError.value = ''
}

async function saveCategory() {
  if (saving.value) return
  const name = newCategoryName.value.trim()
  if (!name || name.length > 40) {
    categoryError.value = `请输入 1 至 40 个字符的${isManagementMode.value ? '分组' : categoryLabel.value}名称`
    return
  }
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return

  saving.value = true
  categoryError.value = ''
  try {
    if (editingGroupId.value) {
      await updateStockProductGroup(
        tenantId,
        editingGroupId.value,
        name,
        categoryType.value,
      )
      await loadCategories()
      closeAddSheet()
      uni.showToast({ title: `${categoryLabel.value}已更新`, icon: 'success' })
      return
    }

    const parentId = selectedParentId.value
    const result = await createStockProductGroup(
      tenantId,
      name,
      parentId,
      categoryType.value,
    )
    await loadCategories()
    if (!isManagementMode.value) {
      if (parentId) {
        selectedSecondaryId.value = result.group.groupId
      } else {
        selectedPrimaryId.value = result.group.groupId
        selectedSecondaryId.value = ''
      }
    }
    closeAddSheet()
  } catch (error) {
    categoryError.value =
      error instanceof Error ? error.message : `新增${categoryLabel.value}失败，请重试`
  } finally {
    saving.value = false
  }
}

function confirmDeleteCategory(group: StockProductGroup) {
  if (deletingGroupId.value) return
  uni.showModal({
    title: `删除${categoryLabel.value}分组`,
    content: `确定删除“${group.name}”吗？如果商品正在引用或仍有子分组，系统会阻止删除。`,
    confirmText: '删除',
    confirmColor: '#dc2626',
    success: async ({ confirm }) => {
      if (!confirm) return
      const tenantId = authStore.currentTenant?.tenantId
      if (!tenantId) {
        uni.showToast({ title: '请先选择空间', icon: 'none' })
        return
      }

      deletingGroupId.value = group.groupId
      try {
        await deleteStockProductGroup(
          tenantId,
          group.groupId,
          categoryType.value,
        )
        await loadCategories()
        uni.showToast({ title: `${categoryLabel.value}已删除`, icon: 'success' })
      } catch (error) {
        uni.showModal({
          title: `无法删除${categoryLabel.value}分组`,
          content: error instanceof Error ? error.message : '删除失败，请重试',
          showCancel: false,
        })
      } finally {
        deletingGroupId.value = ''
      }
    },
  })
}

function confirmSelection() {
  if (isManagementMode.value) return
  const primary = primaryCategories.value.find(
    (category) => category.groupId === selectedPrimaryId.value,
  )
  const secondary = selectedSecondaryId.value
    ? groups.value.find(
      (category) =>
        category.groupId === selectedSecondaryId.value &&
        category.parentId === selectedPrimaryId.value,
    )
    : undefined
  uni.$emit(
    isPackageCategory.value
      ? 'stock:package-category-selected'
      : 'product:category-selected',
    {
    primaryCategoryId: primary?.groupId || '',
    primaryCategoryName: primary?.name || '',
    groupId: secondary?.groupId || '',
    groupName: secondary?.name || '',
    },
  )
  uni.navigateBack()
}
</script>

<style scoped>
.category-page {
  display: flex;
  height: 100vh;
  flex-direction: column;
  box-sizing: border-box;
  background: #f5f6f8;
}

/* 顶部搜索栏 */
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

/* 列表标题行 */
.list-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24rpx 36rpx 12rpx;
  flex-shrink: 0;
}

.list-header-actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.mode-toggle {
  min-width: 76rpx;
  height: 52rpx;
  padding: 0 16rpx;
  box-sizing: border-box;
  border: 1rpx solid #e5e7eb;
  border-radius: 12rpx;
  background: #ffffff;
  color: #374151;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22rpx;
}

.mode-toggle--hover {
  background: #f3f4f6;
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

/* 树形分类列表 */
.category-tree {
  flex: 1;
  min-height: 0;
  padding: 0 28rpx calc(160rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

.tree-panel {
  overflow: hidden;
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #ffffff;
}

.tree-node.has-divider {
  border-bottom: 1rpx solid #f0f1f3;
}

.tree-primary {
  min-height: 100rpx;
  padding: 20rpx 22rpx;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.tree-primary--active {
  background: #f8f9fa;
}

.row-hover {
  background: #f9fafb;
}

.tree-primary-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.primary-name {
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.secondary-count {
  color: #8b929c;
  font-size: 22rpx;
  flex-shrink: 0;
}

.group-management-actions {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.group-action,
.add-sub-button {
  min-width: 64rpx;
  height: 52rpx;
  padding: 0 12rpx;
  box-sizing: border-box;
  border-radius: 12rpx;
  border: 1rpx solid #e5e7eb;
  background: #ffffff;
  color: #374151;
  font-size: 22rpx;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
}

.group-action--delete {
  border-color: #fee2e2;
  color: #dc2626;
}

.add-sub-button {
  background: #f3f4f6;
}

.group-action--hover,
.add-sub-button--hover {
  opacity: 0.72;
}

.tree-children {
  padding: 4rpx 22rpx 18rpx 34rpx;
  background: #fafafa;
  border-top: 1rpx solid #f4f5f7;
}

.tree-secondary {
  min-height: 82rpx;
  padding: 12rpx 14rpx;
  margin-top: 8rpx;
  box-sizing: border-box;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.tree-secondary--active {
  background: #eef0f4;
}

.sub-row-hover {
  background: #f2f4f7;
}

.secondary-left {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-width: 0;
}

.branch-mark {
  color: #9ca3af;
  font-size: 24rpx;
  line-height: 1;
}

.secondary-name {
  color: #374151;
  font-size: 26rpx;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-secondary--active .secondary-name {
  color: #111827;
  font-weight: 600;
}

.tree-child-empty {
  min-height: 72rpx;
  padding-left: 14rpx;
  color: #9ca3af;
  font-size: 23rpx;
  display: flex;
  align-items: center;
  gap: 12rpx;
}

/* 空状态 */
.category-empty {
  padding: 72rpx 24rpx;
  border-radius: 18rpx;
  background: #ffffff;
  border: 1rpx solid #ebedf0;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.empty-title {
  color: #374151;
  font-size: 27rpx;
  font-weight: 500;
}

.empty-sub {
  margin-top: 8rpx;
  color: #8b929c;
  font-size: 23rpx;
}

/* 右下角悬浮按钮 */
.category-fab {
  position: fixed;
  right: 32rpx;
  bottom: calc(44rpx + env(safe-area-inset-bottom));
  z-index: 30;
  width: 100rpx;
  height: 100rpx;
  border-radius: 16rpx;
  background: #1f2937;
  box-shadow: 0 10rpx 24rpx rgba(31, 41, 55, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
}

.category-fab--hover {
  opacity: 0.9;
}

.fab-plus {
  color: #ffffff;
  font-size: 40rpx;
  line-height: 1;
}

.is-disabled {
  opacity: 0.55;
}

/* 新增分类底部弹层 */
.add-sheet {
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

.sheet-field :deep(.van-cell--required::before) {
  left: 0;
}

.parent-picker {
  min-height: 92rpx;
  margin-top: 14rpx;
  padding: 0 20rpx;
  box-sizing: border-box;
  border: 1rpx solid #e5e7eb;
  border-radius: 14rpx;
  background: #f9fafb;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  color: #374151;
  font-size: 26rpx;
}

.parent-label {
  font-weight: 500;
  flex-shrink: 0;
}

.parent-value {
  flex: 1;
  min-width: 0;
  text-align: right;
}

.parent-placeholder {
  color: #9ca3af;
}

.sheet-error {
  min-height: 56rpx;
  margin-top: 10rpx;
  display: flex;
  align-items: center;
  gap: 8rpx;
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

.category-error {
  color: #dc2626;
  font-size: 23rpx;
}

.sheet-actions {
  display: flex;
  gap: 18rpx;
  margin-top: 22rpx;
}

.sheet-button {
  flex: 1;
  height: 86rpx;
  border-radius: 999rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 27rpx;
  font-weight: 600;
}

.sheet-cancel {
  background: #f3f4f6;
  color: #374151;
}

.sheet-cancel--hover {
  background: #e5e7eb;
}

.sheet-save {
  background: #1f2937;
  color: #ffffff;
}

.sheet-save--hover {
  opacity: 0.9;
}
</style>