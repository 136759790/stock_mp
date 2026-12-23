<template>
  <view class="select-page">
    <!-- 顶部搜索栏 -->
    <view class="top-bar">
      <van-search :value="keyword" shape="round" background="#ffffff" placeholder="搜索商品名称、编号或条码"
        @change="handleSearchChange" @clear="keyword = ''" />
    </view>

    <!-- 左右双栏选品区 -->
    <view class="select-body">
      <scroll-view scroll-y class="category-sidebar">
        <view class="category-item" :class="{ active: !selectedPrimaryId }" hover-class="category-item--hover"
          @click="selectPrimary('')">
          <text>全部分类</text>
        </view>
        <view v-for="primary in primaryGroups" :key="primary.groupId" class="category-item"
          :class="{ active: selectedPrimaryId === primary.groupId }" hover-class="category-item--hover"
          @click="selectPrimary(primary.groupId)">
          <text class="category-name">{{ primary.name }}</text>
        </view>
      </scroll-view>

      <scroll-view scroll-y class="product-list">
        <view v-if="secondaryGroups.length" class="secondary-list">
          <scroll-view scroll-x :show-scrollbar="false" class="secondary-scroll">
            <view class="secondary-inner">
              <view class="secondary-chip" :class="{ active: !selectedSecondaryId }" hover-class="secondary-chip--hover"
                @click="selectSecondary('')">
                <text>全部</text>
              </view>
              <view v-for="secondary in secondaryGroups" :key="secondary.groupId" class="secondary-chip"
                :class="{ active: selectedSecondaryId === secondary.groupId }" hover-class="secondary-chip--hover"
                @click="selectSecondary(secondary.groupId)">
                <text>{{ secondary.name }}</text>
              </view>
            </view>
          </scroll-view>
        </view>

        <view v-for="(item, index) in filteredItems" :key="item._id" class="product-group" :class="{
          'has-divider': index < filteredItems.length - 1,
        }">
          <view class="product-row" :class="{
            'is-selected': getProductSelectedQuantity(item) > 0,
          }" hover-class="product-row--hover" @click="isMultiSku(item) ? toggleExpand(item._id) : undefined">
            <view class="product-main" @click="!isMultiSku(item) ? openQuantitySheet(item, item.skus?.[0]) : undefined">
              <view class="product-title-row">
                <text class="product-name">{{ item.name }}</text>
                <text v-if="item.unit" class="product-unit">/{{ item.unit }}</text>
              </view>
              <text class="product-code">
                {{ isMultiSku(item) ? `${item.skus?.length} 个规格` : `编号：${item.code || '未设置'}` }}
              </text>
            </view>

            <view v-if="isMultiSku(item)" class="multi-sku-trigger">
              <text v-if="getProductSelectedQuantity(item) > 0" class="multi-selected-badge">
                已选 {{ getProductSelectedQuantity(item) }}
              </text>
              <text v-else class="multi-sku-hint">选规格</text>
              <van-icon :name="expandedProductIds[item._id] ? 'arrow-down' : 'arrow'" size="14px" color="#6b7280" />
            </view>

            <view v-else class="stepper">
              <view class="step-btn" :class="{ 'is-disabled': getEntryQuantity(item._id, item.skus?.[0]?.skuId) <= 0 }"
                hover-class="step-btn--hover" @click.stop="decrease(item, item.skus?.[0])">
                <text>−</text>
              </view>
              <text class="step-value" :class="{ 'is-active': getEntryQuantity(item._id, item.skus?.[0]?.skuId) > 0 }"
                @click.stop="openQuantitySheet(item, item.skus?.[0])">
                {{ getEntryQuantity(item._id, item.skus?.[0]?.skuId) }}
              </text>
              <view class="step-btn step-btn--add" hover-class="step-btn--add-hover" @click.stop="increase(item, item.skus?.[0])">
                <text>＋</text>
              </view>
            </view>
          </view>

          <view v-if="isMultiSku(item) && expandedProductIds[item._id]" class="sku-sub-list">
            <view v-for="sku in item.skus" :key="sku.skuId" class="sku-sub-row">
              <view class="sku-sub-main" @click="openQuantitySheet(item, sku)">
                <text class="sku-sub-name">{{ sku.name }}</text>
                <text class="sku-sub-code">{{ sku.code || sku.barcode || '' }}</text>
              </view>
              <view class="stepper">
                <view class="step-btn" :class="{ 'is-disabled': getEntryQuantity(item._id, sku.skuId) <= 0 }"
                  hover-class="step-btn--hover" @click.stop="decrease(item, sku)">
                  <text>−</text>
                </view>
                <text class="step-value" :class="{ 'is-active': getEntryQuantity(item._id, sku.skuId) > 0 }"
                  @click.stop="openQuantitySheet(item, sku)">
                  {{ getEntryQuantity(item._id, sku.skuId) }}
                </text>
                <view class="step-btn step-btn--add" hover-class="step-btn--add-hover" @click.stop="increase(item, sku)">
                  <text>＋</text>
                </view>
              </view>
            </view>
          </view>
        </view>

        <view v-if="filteredItems.length === 0" class="empty-state">
          <text class="empty-mark">∅</text>
          <text class="empty-title">暂无匹配商品</text>
          <text class="empty-sub">换个关键词或切换分类试试</text>
        </view>
      </scroll-view>
    </view>

    <!-- 底部已选汇总与完成胶囊按钮 -->
    <view class="bottom-bar">
      <view class="summary">
        <text class="summary-title">已选 {{ selectedCount }} 种商品</text>
        <text class="summary-sub">合计数量 {{ totalQuantity }}</text>
      </view>
      <view class="complete-button" hover-class="complete-button--hover" @click="completeSelection">
        <text>完成</text>
      </view>
    </view>

    <van-popup :show="showQuantitySheet" position="bottom" round safe-area-inset-bottom @close="closeQuantitySheet">
      <view class="quantity-sheet">
        <view class="sheet-grabber" />
        <view class="quantity-sheet-header">
          <view class="quantity-sheet-title-wrap">
            <text class="quantity-sheet-title">修改入库数量</text>
            <view class="quantity-sheet-meta">
              <text class="quantity-sheet-product">{{ activeQuantityProduct?.name || '' }}</text>
              <text v-if="activeQuantitySku && activeQuantitySku.name !== '默认'" class="quantity-sheet-sku">
                {{ activeQuantitySku.name }}
              </text>
              <text v-if="activeQuantityProduct" class="quantity-sheet-stock">
                当前库存 {{ activeQuantitySku ? activeQuantitySku.quantity : activeQuantityProduct.quantity }}{{ activeQuantityProduct.unit ? ` ${activeQuantityProduct.unit}` : '' }}
              </text>
            </view>
          </view>
          <view class="quantity-sheet-close" hover-class="quantity-sheet-close--hover" @click="closeQuantitySheet">
            <van-icon name="cross" size="16px" color="#6b7280" />
          </view>
        </view>

        <view class="quantity-card">
          <view class="quantity-card-head">
            <text class="quantity-card-label">入库数量</text>
            <text class="quantity-card-tip">输入 0 将移除该商品</text>
          </view>

          <view class="quantity-stepper">
            <view
              class="quantity-step-btn"
              :class="{ 'is-disabled': Number(quantityDraft) <= 0 }"
              hover-class="quantity-step-btn--hover"
              @click="adjustQuantityDraft(-1)"
            >
              <text>−</text>
            </view>
            <view class="quantity-input-wrap">
              <input
                class="quantity-input"
                type="number"
                :value="quantityDraft"
                maxlength="16"
                placeholder="0"
                @input="handleQuantityInput"
              />
              <text v-if="activeQuantityProduct?.unit" class="quantity-unit">{{ activeQuantityProduct.unit }}</text>
            </view>
            <view
              class="quantity-step-btn quantity-step-btn--add"
              hover-class="quantity-step-btn--add-hover"
              @click="adjustQuantityDraft(1)"
            >
              <text>＋</text>
            </view>
          </view>

          <view class="quantity-presets">
            <view
              v-for="delta in [5, 10, 50, 100]"
              :key="delta"
              class="quantity-preset-chip"
              hover-class="quantity-preset-chip--hover"
              @click="adjustQuantityDraft(delta)"
            >
              <text>+{{ delta }}</text>
            </view>
            <view
              v-if="Number(quantityDraft) > 0"
              class="quantity-preset-chip quantity-preset-chip--clear"
              hover-class="quantity-preset-chip--hover"
              @click="quantityDraft = '0'"
            >
              <text>清零</text>
            </view>
          </view>
        </view>

        <view class="quantity-sheet-actions">
          <view class="quantity-cancel" hover-class="quantity-cancel--hover" @click="closeQuantitySheet">取消</view>
          <view class="quantity-confirm" hover-class="quantity-confirm--hover" @click="confirmQuantity">
            {{ Number(quantityDraft) === 0 ? '移除商品' : '确定' }}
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
import { listInventory } from '@/services/inventory'
import { listStockProductGroups, type StockProductGroup } from '@/services/stock'
import type { InventoryItem, ProductSku } from '@/types/inventory'

interface CartEntry {
  productId: string
  skuId?: string
  skuName?: string
  name: string
  code?: string
  unit?: string
  quantity: number
  requiresExpiry?: boolean
  expiryDate?: string
  productionDate?: string
  shelfLifeDays?: number
}

const authStore = useAuthStore()
const items = ref<InventoryItem[]>([])
const groups = ref<StockProductGroup[]>([])
const selectedPrimaryId = ref('')
const selectedSecondaryId = ref('')
const keyword = ref('')
const cart = ref<Record<string, CartEntry>>({})
const expandedProductIds = ref<Record<string, boolean>>({})
const focusProductId = ref('')
const showQuantitySheet = ref(false)
const activeQuantityProduct = ref<InventoryItem | null>(null)
const activeQuantitySku = ref<ProductSku | null>(null)
const quantityDraft = ref('')

const primaryGroups = computed(() => groups.value.filter((group) => !group.parentId))
const secondaryGroups = computed(() =>
  selectedPrimaryId.value
    ? groups.value.filter((group) => group.parentId === selectedPrimaryId.value)
    : [],
)
const filteredItems = computed(() => {
  const search = keyword.value.trim().toLocaleLowerCase()
  return items.value.filter((item) => {
    const matchesCategory =
      !selectedPrimaryId.value ||
      (selectedSecondaryId.value
        ? item.groupId === selectedSecondaryId.value
        : item.groupId === selectedPrimaryId.value ||
        groups.value.some(
          (group) =>
            group.groupId === item.groupId &&
            group.parentId === selectedPrimaryId.value,
        ))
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
    return matchesCategory && matchesSearch
  })
})
const selectedCount = computed(() => Object.keys(cart.value).length)
const totalQuantity = computed(() =>
  Object.values(cart.value).reduce((total, entry) => total + entry.quantity, 0),
)

onLoad((pageOptions) => {
  focusProductId.value =
    typeof pageOptions?.focusProductId === 'string' ? pageOptions.focusProductId : ''
  try {
    const selected = typeof pageOptions?.selected === 'string'
      ? JSON.parse(decodeURIComponent(pageOptions.selected))
      : []
    if (Array.isArray(selected)) {
      cart.value = {}
      for (const entry of selected) {
        if (
          entry &&
          typeof entry.productId === 'string' &&
          typeof entry.name === 'string' &&
          Number.isSafeInteger(entry.quantity) &&
          entry.quantity > 0
        ) {
          const skuId = typeof entry.skuId === 'string' ? entry.skuId : undefined
          const key = getCartKey(entry.productId, skuId)
          cart.value[key] = {
            productId: entry.productId,
            ...(skuId ? { skuId } : {}),
            ...(typeof entry.skuName === 'string' ? { skuName: entry.skuName } : {}),
            name: entry.name,
            code: typeof entry.code === 'string' ? entry.code : undefined,
            unit: typeof entry.unit === 'string' ? entry.unit : undefined,
            quantity: entry.quantity,
            requiresExpiry: entry.requiresExpiry === true,
            expiryDate: typeof entry.expiryDate === 'string' ? entry.expiryDate : undefined,
            productionDate: typeof entry.productionDate === 'string' ? entry.productionDate : undefined,
            shelfLifeDays: Number.isSafeInteger(entry.shelfLifeDays) ? entry.shelfLifeDays : undefined,
          }
          if (skuId) {
            expandedProductIds.value[entry.productId] = true
          }
        }
      }
    }
  } catch (error) {
    console.error('恢复已选商品失败', error)
  }
  void loadData()
})

async function loadData() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    const [inventory, groupResult] = await Promise.all([
      listInventory(tenantId),
      listStockProductGroups(tenantId),
    ])
    items.value = inventory
    groups.value = groupResult.groups
    if (focusProductId.value) {
      const focusedProduct = inventory.find((item) => item._id === focusProductId.value)
      if (focusedProduct) {
        expandedProductIds.value[focusedProduct._id] = true
        keyword.value = focusedProduct.name
      }
    }
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '加载失败',
      icon: 'none',
    })
  }
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  keyword.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function selectPrimary(groupId: string) {
  selectedPrimaryId.value = groupId
  selectedSecondaryId.value = ''
}

function selectSecondary(groupId: string) {
  selectedSecondaryId.value = groupId
}

function getCartKey(productId: string, skuId?: string) {
  return skuId ? `${productId}::${skuId}` : productId
}

function isMultiSku(item: InventoryItem) {
  return Array.isArray(item.skus) && item.skus.length > 1
}

function toggleExpand(productId: string) {
  expandedProductIds.value[productId] = !expandedProductIds.value[productId]
}

function getEntryQuantity(productId: string, skuId?: string) {
  return cart.value[getCartKey(productId, skuId)]?.quantity || 0
}

function getProductSelectedQuantity(item: InventoryItem) {
  return Object.values(cart.value)
    .filter((entry) => entry.productId === item._id)
    .reduce((total, entry) => total + entry.quantity, 0)
}

function increase(item: InventoryItem, sku?: ProductSku) {
  const key = getCartKey(item._id, sku?.skuId)
  const current = cart.value[key]?.quantity || 0
  const existing = cart.value[key]
  cart.value[key] = {
    ...existing,
    productId: item._id,
    ...(sku?.skuId ? { skuId: sku.skuId, skuName: sku.name } : {}),
    name: item.name,
    code: sku?.code || item.code,
    unit: item.unit,
    quantity: current + 1,
    requiresExpiry: item.requiresExpiry === true,
  }
}

function decrease(item: InventoryItem, sku?: ProductSku) {
  const key = getCartKey(item._id, sku?.skuId)
  const current = cart.value[key]?.quantity || 0
  if (current <= 1) {
    delete cart.value[key]
  } else {
    cart.value[key] = { ...cart.value[key], quantity: current - 1 }
  }
}

function openQuantitySheet(item: InventoryItem, sku?: ProductSku) {
  activeQuantityProduct.value = item
  activeQuantitySku.value = sku ?? null
  quantityDraft.value = String(getEntryQuantity(item._id, sku?.skuId))
  showQuantitySheet.value = true
}

function handleQuantityInput(event: Event & { detail?: { value?: string } }) {
  quantityDraft.value =
    event.detail?.value ?? (event.target as HTMLInputElement | null)?.value ?? ''
}

function adjustQuantityDraft(delta: number) {
  const current = Number(quantityDraft.value)
  const base = Number.isSafeInteger(current) && current >= 0 ? current : 0
  quantityDraft.value = String(Math.max(0, base + delta))
}

function closeQuantitySheet() {
  showQuantitySheet.value = false
}

function confirmQuantity() {
  const item = activeQuantityProduct.value
  if (!item) return

  const quantity = Number(quantityDraft.value)
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    uni.showToast({ title: '请输入有效的非负整数', icon: 'none' })
    return
  }

  const sku = activeQuantitySku.value
  const key = getCartKey(item._id, sku?.skuId)
  if (quantity === 0) {
    delete cart.value[key]
  } else {
    const existing = cart.value[key]
    cart.value[key] = {
      ...existing,
      productId: item._id,
      ...(sku ? { skuId: sku.skuId, skuName: sku.name } : {}),
      name: item.name,
      code: sku?.code || item.code,
      unit: item.unit,
      quantity,
      requiresExpiry: item.requiresExpiry === true,
    }
  }
  closeQuantitySheet()
}

function completeSelection() {
  uni.$emit('stock:products-selected', Object.values(cart.value))
  uni.navigateBack()
}
</script>

<style scoped>
.select-page {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: #f5f6f8;
  box-sizing: border-box;
}

/* 顶部搜索栏 */
.top-bar {
  padding: 14rpx 24rpx;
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

/* 双栏容器 */
.select-body {
  flex: 1;
  min-height: 0;
  display: flex;
  padding-bottom: calc(120rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

/* 左侧一级分类栏 */
.category-sidebar {
  width: 204rpx;
  flex-shrink: 0;
  background: #eef0f4;
  border-right: 1rpx solid #e5e7eb;
}

.category-item {
  min-height: 104rpx;
  padding: 20rpx 18rpx;
  color: #6b7280;
  font-size: 25rpx;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  box-sizing: border-box;
}

.category-item--hover {
  background: #e5e7eb;
}

.category-item.active {
  background: #ffffff;
  color: #1f2937;
  font-weight: 700;
  box-shadow: inset 6rpx 0 0 #1f2937;
}

.category-name {
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  line-height: 1.35;
}

/* 右侧商品列表区 */
.product-list {
  flex: 1;
  min-width: 0;
  background: #ffffff;
  box-sizing: border-box;
}

.product-group.has-divider {
  border-bottom: 1rpx solid #f0f1f3;
}

.multi-sku-trigger {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.multi-sku-hint {
  color: #6b7280;
  font-size: 24rpx;
}

.multi-selected-badge {
  padding: 4rpx 12rpx;
  border-radius: 10rpx;
  background: #eff6ff;
  color: #1684fc;
  font-size: 22rpx;
  font-weight: 600;
}

.sku-sub-list {
  background: #f9fafb;
  padding: 4rpx 24rpx 12rpx 36rpx;
  border-top: 1rpx solid #f0f1f3;
}

.sku-sub-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 14rpx 0;
}

.sku-sub-row + .sku-sub-row {
  border-top: 1rpx solid #eef0f3;
}

.sku-sub-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.sku-sub-name {
  color: #1f2937;
  font-size: 25rpx;
  font-weight: 600;
}

.sku-sub-code {
  color: #8b929c;
  font-size: 21rpx;
}

.secondary-list {
  padding: 16rpx 16rpx 14rpx;
  background: #ffffff;
  border-bottom: 1rpx solid #f2f3f5;
}

.secondary-scroll {
  white-space: nowrap;
}

.secondary-inner {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
}

.secondary-chip {
  height: 54rpx;
  padding: 0 20rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 999rpx;
  background: #f9fafb;
  color: #4b5563;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 22rpx;
  font-weight: 500;
  box-sizing: border-box;
}

.secondary-chip--hover {
  background: #f3f4f6;
}

.secondary-chip.active {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
  font-weight: 600;
}

/* 商品行 */
.product-row {
  min-height: 132rpx;
  padding: 20rpx 20rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  box-sizing: border-box;
}

.product-row.has-divider {
  border-bottom: 1rpx solid #f2f3f5;
}

.product-row.is-selected {
  background: #fafafa;
}

.product-row--hover {
  background: #f9fafb;
}

.product-main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.product-title-row {
  display: flex;
  align-items: baseline;
  gap: 6rpx;
  min-width: 0;
}

.product-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}

.product-unit {
  color: #8b929c;
  font-size: 21rpx;
  flex-shrink: 0;
}

.product-code {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #8b929c;
  font-size: 21rpx;
}

/* 步进器 */
.stepper {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.step-btn {
  width: 52rpx;
  height: 52rpx;
  border-radius: 50%;
  border: 1rpx solid #d1d5db;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #1f2937;
  font-size: 28rpx;
  line-height: 1;
  box-sizing: border-box;
}

.step-btn--hover {
  background: #f3f4f6;
}

.step-btn.is-disabled {
  opacity: 0.35;
}

.step-value {
  min-width: 44rpx;
  text-align: center;
  color: #6b7280;
  font-size: 25rpx;
  font-weight: 500;
}

.step-value.is-active {
  color: #1f2937;
  font-weight: 700;
}

.quantity-sheet {
  padding: 16rpx 28rpx calc(28rpx + env(safe-area-inset-bottom));
  background: #ffffff;
  box-sizing: border-box;
}

.sheet-grabber {
  width: 64rpx;
  height: 8rpx;
  margin: 0 auto 20rpx;
  border-radius: 999rpx;
  background: #e5e7eb;
}

.quantity-sheet-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
}

.quantity-sheet-title-wrap {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.quantity-sheet-title {
  color: #111827;
  font-size: 32rpx;
  font-weight: 700;
  line-height: 1.3;
}

.quantity-sheet-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10rpx;
}

.quantity-sheet-product {
  color: #374151;
  font-size: 24rpx;
  font-weight: 600;
}

.quantity-sheet-sku {
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  background: #eef2ff;
  color: #4f46e5;
  font-size: 21rpx;
  font-weight: 500;
}

.quantity-sheet-stock {
  color: #8b929c;
  font-size: 22rpx;
}

.quantity-sheet-close {
  width: 56rpx;
  height: 56rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.quantity-sheet-close--hover {
  background: #e5e7eb;
}

.quantity-card {
  margin-top: 26rpx;
  padding: 24rpx;
  border-radius: 16rpx;
  background: #f8fafc;
  border: 1rpx solid #eef0f4;
  box-sizing: border-box;
}

.quantity-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.quantity-card-label {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 600;
}

.quantity-card-tip {
  color: #9ca3af;
  font-size: 22rpx;
}

.quantity-stepper {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  margin-top: 24rpx;
}

.quantity-step-btn {
  width: 84rpx;
  height: 84rpx;
  border-radius: 14rpx;
  border: 1rpx solid #d1d5db;
  background: #ffffff;
  color: #1f2937;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 36rpx;
  font-weight: 500;
  line-height: 1;
  box-sizing: border-box;
  flex-shrink: 0;
}

.quantity-step-btn--hover {
  background: #f3f4f6;
}

.quantity-step-btn.is-disabled {
  opacity: 0.38;
}

.quantity-step-btn--add {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
}

.quantity-step-btn--add-hover {
  opacity: 0.88;
}

.quantity-input-wrap {
  flex: 1;
  min-width: 0;
  height: 84rpx;
  padding: 0 20rpx;
  border: 1rpx solid #d1d5db;
  border-radius: 14rpx;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  box-sizing: border-box;
}

.quantity-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  color: #111827;
  text-align: center;
  font-size: 38rpx;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.quantity-unit {
  color: #6b7280;
  font-size: 24rpx;
  font-weight: 500;
  flex-shrink: 0;
}

.quantity-presets {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 22rpx;
}

.quantity-preset-chip {
  height: 54rpx;
  padding: 0 22rpx;
  border-radius: 12rpx;
  border: 1rpx solid #e5e7eb;
  background: #ffffff;
  color: #374151;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 23rpx;
  font-weight: 600;
  box-sizing: border-box;
}

.quantity-preset-chip--hover {
  background: #f3f4f6;
}

.quantity-preset-chip--clear {
  margin-left: auto;
  border-color: #fee2e2;
  background: #fef2f2;
  color: #dc2626;
}

.quantity-sheet-actions {
  display: flex;
  gap: 16rpx;
  margin-top: 28rpx;
}

.quantity-cancel,
.quantity-confirm {
  min-height: 86rpx;
  border-radius: 16rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28rpx;
  font-weight: 600;
}

.quantity-cancel {
  width: 200rpx;
  border: 1rpx solid #e5e7eb;
  background: #ffffff;
  color: #4b5563;
}

.quantity-cancel--hover {
  background: #f9fafb;
}

.quantity-confirm {
  flex: 1;
  background: #1f2937;
  color: #ffffff;
}

.quantity-confirm--hover {
  opacity: 0.9;
}

.step-btn--add {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
}

.step-btn--add-hover {
  opacity: 0.88;
}

/* 空状态 */
.empty-state {
  min-height: 320rpx;
  padding: 48rpx 24rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.empty-mark {
  color: #9ca3af;
  font-size: 40rpx;
  line-height: 1.2;
}

.empty-title {
  margin-top: 10rpx;
  color: #374151;
  font-size: 26rpx;
  font-weight: 500;
}

.empty-sub {
  margin-top: 6rpx;
  color: #8b929c;
  font-size: 22rpx;
}

/* 底部汇总与完成栏 */
.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  min-height: calc(116rpx + env(safe-area-inset-bottom));
  padding: 16rpx 24rpx calc(18rpx + env(safe-area-inset-bottom));
  background: #ffffff;
  border-top: 1rpx solid #eceef2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  box-sizing: border-box;
}

.summary {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.summary-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 700;
}

.summary-sub {
  color: #8b929c;
  font-size: 22rpx;
}

.complete-button {
  min-width: 210rpx;
  height: 82rpx;
  padding: 0 36rpx;
  border-radius: 999rpx;
  background: #1f2937;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 27rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.complete-button--hover {
  opacity: 0.9;
}
</style>