<template>
  <view class="page">
    <view v-if="productLoading" class="load-mask">
      <view class="load-panel">
        <van-loading size="24px" vertical>正在加载商品...</van-loading>
      </view>
    </view>

    <view class="section-header">
      <text class="section-title">商品图片</text>
      <text class="section-hint">选填</text>
    </view>

    <view class="panel-card top-image-card">
      <view class="top-image-row">
        <view class="image-cell-left">
          <text class="cell-main-title">上传商品图片</text>
        </view>
        <view v-if="productImageTempUrl" class="image-preview-box">
          <image class="product-thumb" :src="productImageTempUrl" mode="aspectFill"
            @click="previewProductImage" />
          <view class="image-remove-badge" hover-class="image-remove-badge--hover" @click="removeProductImage">
            <text class="remove-cross">×</text>
          </view>
        </view>
        <view v-else class="square-upload-button" hover-class="square-upload-button--hover" @click="chooseProductImage">
          <van-icon name="photograph" size="22px" color="#4b5563" />
          <text>上传</text>
        </view>
      </view>
    </view>

    <!-- 基础信息 -->
    <view class="section-header">
      <text class="section-title">基础信息</text>
      <text class="section-hint">* 为必填项</text>
    </view>

    <view class="panel-card">
      <van-cell-group :border="false">
        <van-field label="商品名称" required :border="true" :value="form.name" maxlength="40" placeholder="请输入商品名称"
          @change="updateField('name', $event)" />
        <van-cell title="计量单位" is-link :border="true" :value="form.unit || '请选择计量单位'"
          :value-class="form.unit ? 'cell-value-active' : 'cell-value-placeholder'" @click="openUnitPopup" />
        <van-cell title="商品分类" is-link :border="true" :value="categoryDisplayText"
          :value-class="selectedGroupId || selectedPrimaryCategoryId ? 'cell-value-active' : 'cell-value-placeholder'"
          @click="openCategorySelectPage" />
        <van-field label="商品编码" :border="true" :value="form.code" maxlength="64" placeholder="留空自动生成，如 SP001"
          @change="updateField('code', $event)" />
      </van-cell-group>
      <view class="expiry-setting basic-expiry-setting">
        <view class="expiry-copy">
          <text class="expiry-title">是否管理到期日期</text>
          <text class="expiry-description">开启后，入库时填写批次到期日期</text>
        </view>
        <van-switch :checked="form.requiresExpiry" active-color="#1f2937" size="24px" @change="handleExpiryToggle" />
      </view>
      <view v-if="form.requiresExpiry" class="expiry-warning-setting">
        <van-cell-group :border="false">
          <van-field label="临期提醒天数" type="number" required :border="false"
            :value="form.expiryWarningDays" maxlength="4" placeholder="请输入 1 至 3650 天"
            @change="updateField('expiryWarningDays', $event)" />
        </van-cell-group>
        <text class="expiry-warning-help">批次到期前进入此天数范围时，在商品列表标记“临期”</text>
      </view>
      <van-cell-group :border="false">
        <van-field label="备注" type="textarea" :border="false" :value="form.notes" maxlength="500" autosize
          placeholder="补充商品说明" @change="updateField('notes', $event)" />
      </van-cell-group>
    </view>

    <!-- 规格 / SKU（轻量多规格） -->
    <view class="section-header">
      <text class="section-title">规格 / SKU</text>
      <view class="sku-add-btn" hover-class="sku-add-btn--hover" @click="addSkuDraft">
        <text>＋ 添加规格</text>
      </view>
    </view>

    <view class="sku-draft-list">
      <view v-for="(sku, index) in skuDrafts" :key="sku.localId" class="panel-card sku-draft-card">
        <view class="sku-draft-head">
          <text class="sku-draft-index">规格 {{ index + 1 }}</text>
          <view v-if="!sku.skuId && skuDrafts.length > 1" class="sku-remove-btn" hover-class="sku-remove-btn--hover"
            @click="removeSkuDraft(index)">
            <text>移除</text>
          </view>
        </view>
        <van-cell-group :border="false">
          <van-field label="规格名称" required :border="true" :value="sku.name" maxlength="40"
            placeholder="例如：默认规格、红色 / L、500ml" @change="updateSkuField(index, 'name', $event)" />
          <van-field label="成本价" type="digit" :border="true" :value="sku.costPrice" maxlength="12"
            placeholder="选填，最多两位小数" @change="updateSkuField(index, 'costPrice', $event)" />
          <van-field label="建议零售价" type="digit" :border="true" :value="sku.suggestedRetailPrice" maxlength="12"
            placeholder="选填，最多两位小数" @change="updateSkuField(index, 'suggestedRetailPrice', $event)" />
          <van-field label="规格条码" :border="true" :value="sku.barcode" maxlength="64"
            placeholder="可扫码，留空自动生成" @change="updateSkuField(index, 'barcode', $event)">
            <template #button>
              <view class="inline-pill" hover-class="inline-pill--hover" @click="scanSkuBarcode(index)">
                <text>扫码</text>
              </view>
            </template>
          </van-field>
          <van-field label="规格编码" :border="false" :value="sku.code" maxlength="64"
            placeholder="留空自动生成，如 SP001-01" @change="updateSkuField(index, 'code', $event)" />
        </van-cell-group>
      </view>
    </view>

    <!-- 辅助信息折叠区 -->
    <view class="section-header">
      <text class="section-title">辅助信息</text>
    </view>

    <view class="panel-card auxiliary-card">
      <view class="auxiliary-header" hover-class="auxiliary-header--hover" @click="toggleAuxiliary">
        <view class="auxiliary-copy">
          <text class="auxiliary-title">辅助信息</text>
          <text class="auxiliary-description">库存预警、单位换算、品牌与位置</text>
        </view>
        <van-icon :name="showAuxiliary ? 'arrow-down' : 'arrow'" size="16px" color="#9ca3af" />
      </view>

      <view v-if="showAuxiliary" class="auxiliary-body">
        <van-cell-group :border="false">
          <van-field label="最低预警" type="number" :border="true" :value="form.lowStockThreshold" maxlength="9"
            placeholder="默认 5" @change="updateField('lowStockThreshold', $event)" />
          <van-field label="最高预警" type="number" :border="true" :value="form.highStockThreshold" maxlength="9"
            placeholder="请输入最高预警（选填）" @change="updateField('highStockThreshold', $event)" />
          <van-cell title="父级单位" is-link :border="true" :value="form.parentUnit || '请选择父级单位（选填）'"
            :value-class="form.parentUnit ? 'cell-value-active' : 'cell-value-placeholder'"
            @click="openParentUnitPopup" />
          <van-field v-if="form.parentUnit" label="换算比率" type="digit" :border="true"
            :value="form.unitConversionRate" maxlength="12" placeholder="例如：1 当前单位 = ? 父级单位"
            @change="updateField('unitConversionRate', $event)" />
          <van-field label="品牌" :border="true" :value="form.brand" maxlength="80"
            placeholder="请输入品牌（选填）" @change="updateField('brand', $event)" />
          <van-field label="存放位置" :border="false" :value="form.location" maxlength="100"
            placeholder="例如：A区-01货架" @change="updateField('location', $event)" />
        </van-cell-group>
      </view>
    </view>

    <view class="section-header">
      <text class="section-title">自定义字段</text>
      <view v-if="customFields.length < 3" class="sku-add-btn" hover-class="sku-add-btn--hover"
        @click="addCustomField">
        <text>＋ 添加字段</text>
      </view>
    </view>
    <view v-if="customFields.length" class="panel-card custom-fields-card">
      <view v-for="(field, index) in customFields" :key="index" class="custom-field-row">
        <view class="custom-field-inputs">
          <van-field label="名称" :border="true" :value="field.key" maxlength="40"
            placeholder="例如：颜色、型号" @change="updateCustomField(index, 'key', $event)" />
          <van-field label="内容" :border="false" :value="field.value" maxlength="200"
            placeholder="请输入字段内容" @change="updateCustomField(index, 'value', $event)" />
        </view>
        <view class="custom-field-remove" hover-class="sku-remove-btn--hover" @click="removeCustomField(index)">
          <text>移除</text>
        </view>
      </view>
      <text class="custom-field-hint">最多添加 3 项，每项需填写名称和值</text>
    </view>

    <!-- 错误提示 -->
    <view v-if="formError" class="error-banner">
      <text class="error-dot">!</text>
      <text class="error-text">{{ formError }}</text>
    </view>

    <view v-if="pageError" class="error-banner">
      <text class="error-dot">!</text>
      <text class="error-text">{{ pageError }}</text>
      <view class="retry-btn" hover-class="retry-btn--hover" @click="loadPage">
        <text>重试</text>
      </view>
    </view>

    <!-- 底部保存栏 -->
    <view class="submit-bar">
      <view class="save-button" :class="{ 'is-disabled': saving }" hover-class="save-button--hover" @click="submit">
        <text>{{ saving ? '保存中...' : isEdit ? '保存修改' : '保存商品' }}</text>
      </view>
    </view>

    <!-- 计量单位选择弹层 -->
    <van-popup :show="showUnitPopup" position="bottom" round safe-area-inset-bottom @close="showUnitPopup = false">
      <view class="sheet-popup">
        <view class="popup-header">
          <text class="popup-title">选择计量单位</text>
          <view class="close-btn" hover-class="close-btn--hover" @click="showUnitPopup = false">
            <text class="close-mark">×</text>
          </view>
        </view>

        <view class="unit-preset-grid">
          <view v-for="item in presetUnits" :key="item" class="unit-chip"
            :class="{ 'unit-chip--active': customUnitInput === item }" @click="selectPresetUnit(item)">
            <text>{{ item }}</text>
          </view>
        </view>

        <view class="popup-field-box">
          <van-field label="自定义单位" :border="false" :value="customUnitInput" maxlength="20" placeholder="输入其他单位，如：瓶、包、套"
            @change="handleCustomUnitChange" />
        </view>

        <view class="popup-actions">
          <view class="sheet-btn sheet-cancel" hover-class="sheet-cancel--hover" @click="showUnitPopup = false">
            <text>取消</text>
          </view>
          <view class="sheet-btn sheet-confirm" hover-class="sheet-confirm--hover" @click="confirmUnit">
            <text>确定</text>
          </view>
        </view>
      </view>
    </van-popup>

    <!-- 父级单位选择弹层 -->
    <van-popup :show="showParentUnitPopup" position="bottom" round safe-area-inset-bottom @close="showParentUnitPopup = false">
      <view class="sheet-popup">
        <view class="popup-header">
          <text class="popup-title">选择父级单位</text>
          <view class="close-btn" hover-class="close-btn--hover" @click="showParentUnitPopup = false">
            <text class="close-mark">×</text>
          </view>
        </view>
        <view class="unit-preset-grid">
          <view v-for="item in presetUnits" :key="item" class="unit-chip"
            :class="{ 'unit-chip--active': customParentUnitInput === item }" @click="selectPresetParentUnit(item)">
            <text>{{ item }}</text>
          </view>
        </view>
        <view class="popup-field-box">
          <van-field label="父级单位" :border="false" :value="customParentUnitInput" maxlength="20"
            placeholder="输入父级单位，如：箱、套" @change="handleParentUnitChange" />
        </view>
        <view class="popup-actions">
          <view class="sheet-btn sheet-cancel" hover-class="sheet-cancel--hover" @click="showParentUnitPopup = false">
            <text>取消</text>
          </view>
          <view class="sheet-btn sheet-confirm" hover-class="sheet-confirm--hover" @click="confirmParentUnit">
            <text>确定</text>
          </view>
        </view>
      </view>
    </van-popup>
  </view>
</template>

<script setup lang="ts">
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { computed, reactive, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { createInventoryItem, getInventoryItem, updateInventoryItem } from '@/services/inventory'
import { cloudService } from '@/services/CloudService'
import {
  listStockProductGroups,
  updateStockInventoryItemImage,
  type StockProductGroup,
} from '@/services/stock'
import type { InventoryItemInput, InventoryItemUpdateInput } from '@/types/inventory'

interface ProductForm extends Omit<
  InventoryItemInput,
  'barcode' | 'price' | 'purchasePrice' | 'salePrice' | 'expiryWarningDays' | 'lowStockThreshold' | 'highStockThreshold' | 'unitConversionRate'
> {
  name: string
  code: string
  brand: string
  location: string
  notes: string
  requiresExpiry: boolean
  expiryWarningDays: string
  price: string
  unit: string
  lowStockThreshold: string
  highStockThreshold: string
  parentUnit: string
  unitConversionRate: string
}

type ProductTextField =
  | 'name'
  | 'code'
  | 'brand'
  | 'location'
  | 'notes'
  | 'price'
  | 'unit'
  | 'expiryWarningDays'
  | 'lowStockThreshold'
  | 'highStockThreshold'
  | 'unitConversionRate'

interface CategorySelectPayload {
  primaryCategoryId?: string
  primaryCategoryName?: string
  groupId?: string
  groupName?: string
}

const CATEGORY_SELECT_EVENT = 'product:category-selected'
const presetUnits = ['件', '个', '箱', '盒', '瓶', '袋', 'kg', 'L']

const authStore = useAuthStore()
const form = reactive<ProductForm>({
  name: '',
  code: '',
  groupId: '',
  brand: '',
  location: '',
  notes: '',
  requiresExpiry: false,
  expiryWarningDays: '15',
  price: '',
  unit: '件',
  lowStockThreshold: '1',
  highStockThreshold: '9999',
  parentUnit: '',
  unitConversionRate: '',
})

const groups = ref<StockProductGroup[]>([])
const selectedPrimaryCategoryId = ref('')
const selectedPrimaryCategoryLabel = ref('')
const selectedGroupId = ref('')
const selectedGroupLabel = ref('')

const formError = ref('')
const pageError = ref('')
const saving = ref(false)
const productImageTempUrl = ref('')

const showUnitPopup = ref(false)
const customUnitInput = ref('件')
const showAuxiliary = ref(false)
const showParentUnitPopup = ref(false)
const customParentUnitInput = ref('')
const customFields = ref<Array<{ key: string; value: string }>>([])

interface SkuDraft {
  localId: number
  skuId?: string
  name: string
  barcode: string
  code: string
  costPrice: string
  suggestedRetailPrice: string
}
let nextSkuLocalId = 1
const skuDrafts = ref<SkuDraft[]>([
  {
    localId: nextSkuLocalId++,
    name: '默认规格',
    barcode: '',
    code: '',
    costPrice: '',
    suggestedRetailPrice: '',
  },
])
const productId = ref('')
const productLoading = ref(false)
const imageChanged = ref(false)
const isEdit = computed(() => !!productId.value)

const selectedPrimaryCategoryName = computed(
  () =>
    selectedPrimaryCategoryLabel.value ||
    groups.value.find((group) => group.groupId === selectedPrimaryCategoryId.value)?.name ||
    '',
)

const selectedGroupName = computed(
  () =>
    selectedGroupLabel.value ||
    groups.value.find((group) => group.groupId === selectedGroupId.value)?.name ||
    '',
)

const categoryDisplayText = computed(() => {
  if (selectedPrimaryCategoryName.value && selectedGroupName.value) {
    return `${selectedPrimaryCategoryName.value} / ${selectedGroupName.value}`
  }
  if (selectedGroupName.value) {
    return selectedGroupName.value
  }
  if (selectedPrimaryCategoryName.value) {
    return selectedPrimaryCategoryName.value
  }
  return '请选择商品分类（选填）'
})

onLoad((options) => {
  if (!authStore.isAuthenticated || !authStore.currentTenant) {
    uni.switchTab({ url: '/pages/home/index' })
    return
  }
  if (!['admin', 'user'].includes(authStore.currentTenant.role)) {
    uni.showToast({ title: '当前角色没有创建或编辑商品的权限', icon: 'none' })
    setTimeout(() => {
      uni.navigateBack({
        fail: () => uni.switchTab({ url: '/pages/product/index' }),
      })
    }, 350)
    return
  }
  productId.value =
    typeof options?.id === 'string' ? decodeURIComponent(options.id) : ''
  if (productId.value) {
    uni.setNavigationBarTitle({ title: '商品编辑' })
  }
  uni.$on(CATEGORY_SELECT_EVENT, handleCategorySelected)
  void loadPage()
})

onUnload(() => {
  uni.$off(CATEGORY_SELECT_EVENT, handleCategorySelected)
})

async function loadGroups() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    pageError.value = '请先选择租户'
    return
  }

  pageError.value = ''
  try {
    const result = await listStockProductGroups(tenantId)
    groups.value = result.groups
  } catch (error) {
    pageError.value = getErrorMessage(error)
  }
}

async function loadPage() {
  pageError.value = ''
  await loadGroups()
  if (productId.value) {
    await loadProduct()
  }
}

async function loadProduct() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId || !productId.value) return

  productLoading.value = true
  pageError.value = ''
  try {
    const item = await getInventoryItem(tenantId, productId.value)
    form.name = item.name || ''
    form.code = item.code || ''
    form.groupId = item.groupId || ''
    form.brand = item.brand || item.specification || ''
    form.location = item.location || ''
    form.notes = item.notes || ''
    form.requiresExpiry = item.requiresExpiry === true
    form.expiryWarningDays = String(item.expiryWarningDays ?? 15)
    form.price = item.price === undefined ? '' : String(item.price)
    form.unit = item.unit || '件'
    form.lowStockThreshold = String(item.lowStockThreshold ?? 1)
    form.highStockThreshold =
      item.highStockThreshold === undefined ? '' : String(item.highStockThreshold)
    form.parentUnit = item.parentUnit || ''
    form.unitConversionRate =
      item.unitConversionRate === undefined ? '' : String(item.unitConversionRate)
    customFields.value = (item.customFields || []).map((field) => ({
      key: field.key,
      value: field.value,
    }))

    const selectedGroup = groups.value.find((group) => group.groupId === item.groupId)
    const parentGroup = selectedGroup?.parentId
      ? groups.value.find((group) => group.groupId === selectedGroup.parentId)
      : undefined
    selectedPrimaryCategoryId.value = parentGroup
      ? parentGroup.groupId
      : selectedGroup?.groupId || ''
    selectedPrimaryCategoryLabel.value = parentGroup?.name || selectedGroup?.name || ''
    selectedGroupId.value = parentGroup ? selectedGroup?.groupId || '' : ''
    selectedGroupLabel.value = parentGroup ? selectedGroup?.name || '' : ''

    skuDrafts.value = (item.skus || []).map((sku) => ({
      localId: nextSkuLocalId++,
      skuId: sku.skuId,
      name: sku.name || '',
      barcode: sku.barcode || '',
      code: sku.code || '',
      costPrice: sku.costPrice === undefined ? '' : String(sku.costPrice),
      suggestedRetailPrice:
        sku.suggestedRetailPrice === undefined ? '' : String(sku.suggestedRetailPrice),
    }))
    if (skuDrafts.value.length === 0) {
      skuDrafts.value = [{
        localId: nextSkuLocalId++,
        name: '默认规格',
        barcode: '',
        code: '',
        costPrice: '',
        suggestedRetailPrice: '',
      }]
    }
    if (item.imageFileId) {
      productImageTempUrl.value = await cloudService.getTempFileURL(item.imageFileId)
    } else {
      productImageTempUrl.value = ''
    }
    imageChanged.value = false
  } catch (error) {
    pageError.value = getErrorMessage(error)
  } finally {
    productLoading.value = false
  }
}

function updateField(
  field: ProductTextField,
  event: { detail?: string | { value?: string } },
) {
  const value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  form[field] = value
}

function openCategorySelectPage() {
  const query = [
    selectedPrimaryCategoryId.value
      ? `primaryId=${encodeURIComponent(selectedPrimaryCategoryId.value)}`
      : '',
    selectedGroupId.value ? `groupId=${encodeURIComponent(selectedGroupId.value)}` : '',
  ]
    .filter(Boolean)
    .join('&')

  uni.navigateTo({
    url: `/pages/product/category/index${query ? `?${query}` : ''}`,
  })
}

function handleCategorySelected(payload: CategorySelectPayload) {
  selectedPrimaryCategoryId.value = payload.primaryCategoryId || ''
  selectedPrimaryCategoryLabel.value = payload.primaryCategoryName || ''
  selectedGroupId.value = payload.groupId || ''
  selectedGroupLabel.value = payload.groupName || ''
  form.groupId = selectedGroupId.value || selectedPrimaryCategoryId.value
}

function openUnitPopup() {
  customUnitInput.value = form.unit || '件'
  showUnitPopup.value = true
}

function selectPresetUnit(unit: string) {
  customUnitInput.value = unit
}

function handleCustomUnitChange(event: { detail?: string | { value?: string } }) {
  customUnitInput.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function confirmUnit() {
  const unit = customUnitInput.value.trim()
  if (unit.length > 20) {
    uni.showToast({ title: '计量单位最多 20 个字符', icon: 'none' })
    return
  }
  form.unit = unit || '件'
  showUnitPopup.value = false
}

function toggleAuxiliary() {
  showAuxiliary.value = !showAuxiliary.value
}

function openParentUnitPopup() {
  customParentUnitInput.value = form.parentUnit
  showParentUnitPopup.value = true
}

function selectPresetParentUnit(unit: string) {
  customParentUnitInput.value = unit
}

function handleParentUnitChange(event: { detail?: string | { value?: string } }) {
  customParentUnitInput.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function confirmParentUnit() {
  const parentUnit = customParentUnitInput.value.trim()
  if (parentUnit.length > 20) {
    uni.showToast({ title: '父级单位最多 20 个字符', icon: 'none' })
    return
  }
  form.parentUnit = parentUnit
  if (!parentUnit) {
    form.unitConversionRate = ''
  }
  showParentUnitPopup.value = false
}

function addSkuDraft() {
  if (skuDrafts.value.length >= 50) {
    uni.showToast({ title: '最多添加 50 个规格', icon: 'none' })
    return
  }
  skuDrafts.value.push({
    localId: nextSkuLocalId++,
    name: '',
    barcode: '',
    code: '',
    costPrice: '',
    suggestedRetailPrice: '',
  })
}

function removeSkuDraft(index: number) {
  if (skuDrafts.value.length <= 1) return
  skuDrafts.value.splice(index, 1)
}

function updateSkuField(
  index: number,
  field: 'name' | 'barcode' | 'code' | 'costPrice' | 'suggestedRetailPrice',
  event: { detail?: string | { value?: string } },
) {
  const target = skuDrafts.value[index]
  if (!target) return
  const value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  target[field] = value
}

function addCustomField() {
  if (customFields.value.length >= 3) return
  customFields.value.push({ key: '', value: '' })
}

function removeCustomField(index: number) {
  customFields.value.splice(index, 1)
}

function updateCustomField(
  index: number,
  field: 'key' | 'value',
  event: { detail?: string | { value?: string } },
) {
  const target = customFields.value[index]
  if (!target) return
  target[field] =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function scanSkuBarcode(index: number) {
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['barCode', 'qrCode'],
    success(result) {
      const target = skuDrafts.value[index]
      if (target) target.barcode = result.result.trim()
    },
    fail(result) {
      if (!result.errMsg?.includes('cancel')) {
        uni.showToast({ title: '扫码失败，请重试', icon: 'none' })
      }
    },
  })
}

function handleExpiryToggle(event: { detail?: unknown }) {
  const value = event.detail
  if (typeof value === 'boolean') {
    form.requiresExpiry = value
  }
}

function chooseProductImage() {
  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['album', 'camera'],
    success(result) {
      productImageTempUrl.value = result.tempFilePaths[0] || ''
      imageChanged.value = true
    },
    fail(result) {
      if (!result.errMsg?.includes('cancel')) {
        uni.showToast({ title: '选择图片失败，请重试', icon: 'none' })
      }
    },
  })
}

function previewProductImage() {
  if (!productImageTempUrl.value) return
  uni.previewImage({
    current: productImageTempUrl.value,
    urls: [productImageTempUrl.value],
  })
}

function removeProductImage() {
  productImageTempUrl.value = ''
  imageChanged.value = true
}

async function submit() {
  if (saving.value || productLoading.value) return
  const name = form.name.trim()
  if (!name || name.length > 40) {
    formError.value = '请输入 1 至 40 个字符的商品名称'
    return
  }
  const unit = form.unit.trim() || '件'
  if (unit.length > 20) {
    formError.value = '计量单位最多可输入 20 个字符'
    return
  }
  const expiryWarningDaysText = form.expiryWarningDays.trim()
  let expiryWarningDays = 15
  if (form.requiresExpiry && !expiryWarningDaysText) {
    formError.value = '请填写临期提醒天数'
    return
  }
  if (expiryWarningDaysText) {
    if (!/^\d+$/.test(expiryWarningDaysText)) {
      formError.value = '临期提醒天数请输入正整数'
      return
    }
    expiryWarningDays = Number(expiryWarningDaysText)
    if (!Number.isSafeInteger(expiryWarningDays) || expiryWarningDays < 1 || expiryWarningDays > 3650) {
      formError.value = '临期提醒天数须在 1 至 3650 天之间'
      return
    }
  }
  const thresholdText = form.lowStockThreshold.trim()
  if (!/^\d+$/.test(thresholdText)) {
    formError.value = '最低库存预警数量请输入非负整数'
    return
  }
  const lowStockThreshold = Number(thresholdText)
  if (!Number.isSafeInteger(lowStockThreshold) || lowStockThreshold > 999999999) {
    formError.value = '最低库存预警数量超出范围'
    return
  }
  let highStockThreshold: number | undefined
  if (form.highStockThreshold.trim()) {
    if (!/^\d+$/.test(form.highStockThreshold.trim())) {
      formError.value = '最高库存预警数量请输入非负整数'
      return
    }
    highStockThreshold = Number(form.highStockThreshold)
    if (!Number.isSafeInteger(highStockThreshold) || highStockThreshold > 999999999) {
      formError.value = '最高库存预警数量超出范围'
      return
    }
    if (highStockThreshold < lowStockThreshold) {
      formError.value = '最高预警不能小于最低预警'
      return
    }
  }
  let unitConversionRate: number | undefined
  if (form.parentUnit) {
    if (!form.unitConversionRate.trim()) {
      formError.value = '请选择父级单位后请输入换算比率'
      return
    }
    unitConversionRate = Number(form.unitConversionRate)
    if (!Number.isFinite(unitConversionRate) || unitConversionRate <= 0) {
      formError.value = '换算比率请输入大于 0 的数字'
      return
    }
  }

  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    formError.value = '请先选择租户'
    return
  }

  const normalizedSkus: {
    skuId?: string
    name: string
    barcode?: string
    code?: string
    costPrice: number | null
    suggestedRetailPrice: number | null
  }[] = []
  if (skuDrafts.value.length > 0) {
    const seenNames = new Set<string>()
    for (let i = 0; i < skuDrafts.value.length; i += 1) {
      const draft = skuDrafts.value[i]
      const skuName = draft.name.trim()
      if (!skuName || skuName.length > 40) {
        formError.value = `请填写第 ${i + 1} 个规格的名称（1 至 40 个字符）`
        return
      }
      const key = skuName.toLocaleLowerCase()
      if (seenNames.has(key)) {
        formError.value = `规格名称重复：${skuName}`
        return
      }
      seenNames.add(key)
      const skuPrices: { costPrice: number | null; suggestedRetailPrice: number | null } = {
        costPrice: null,
        suggestedRetailPrice: null,
      }
      for (const [field, label] of [
        ['costPrice', '成本价'],
        ['suggestedRetailPrice', '建议零售价'],
      ] as const) {
        const priceText = draft[field].trim()
        if (!priceText) continue
        if (!/^\d+(?:\.\d{1,2})?$/.test(priceText)) {
          formError.value = `第 ${i + 1} 个规格的${label}最多保留两位小数`
          return
        }
        const value = Number(priceText)
        if (!Number.isFinite(value) || value < 0 || value > 999999999.99) {
          formError.value = `请输入有效的第 ${i + 1} 个规格${label}`
          return
        }
        skuPrices[field] = value
      }
      normalizedSkus.push({
        ...(draft.skuId ? { skuId: draft.skuId } : {}),
        name: skuName,
        ...(draft.barcode.trim() ? { barcode: draft.barcode.trim() } : {}),
        ...(draft.code.trim() ? { code: draft.code.trim() } : {}),
        ...skuPrices,
      })
    }
  }

  const normalizedCustomFields: Array<{ key: string; value: string }> = []
  for (let index = 0; index < customFields.value.length; index += 1) {
    const key = customFields.value[index].key.trim()
    const value = customFields.value[index].value.trim()
    if (!key && !value) continue
    if (!key || !value) {
      formError.value = `请完整填写第 ${index + 1} 个自定义字段的名称和值`
      return
    }
    if (key.length > 40 || value.length > 200) {
      formError.value = '自定义字段名称最多 40 个字符，值最多 200 个字符'
      return
    }
    normalizedCustomFields.push({ key, value })
  }

  saving.value = true
  formError.value = ''
  try {
    const {
      price: _priceInput,
      unit: _unitInput,
      code: _codeInput,
      lowStockThreshold: _thresholdInput,
      highStockThreshold: _highThresholdInput,
      parentUnit: _parentUnitInput,
      unitConversionRate: _unitConversionRateInput,
      ...itemFields
    } = form
    const itemInput: InventoryItemUpdateInput = {
      ...itemFields,
      name,
      barcode:
        isEdit.value && skuDrafts.value.length === 1
          ? skuDrafts.value[0].barcode.trim()
          : '',
      code: form.code.trim(),
      groupId: selectedGroupId.value || selectedPrimaryCategoryId.value || undefined,
      brand: form.brand.trim(),
      location: form.location.trim(),
      notes: form.notes.trim(),
      requiresExpiry: form.requiresExpiry,
      expiryWarningDays,
      lowStockThreshold,
      highStockThreshold: highStockThreshold ?? '',
      parentUnit: form.parentUnit.trim(),
      ...(unitConversionRate !== undefined ? { unitConversionRate } : {}),
      unit,
      ...(normalizedSkus.length > 0 ? { skus: normalizedSkus } : {}),
      customFields: normalizedCustomFields,
    }
    let savedItem
    if (isEdit.value) {
      savedItem = await updateInventoryItem(tenantId, productId.value, itemInput)
    } else {
      const {
        highStockThreshold: _highStockThresholdInput,
        skus: _skuInputs,
        ...createFields
      } = itemInput
      const createInput: InventoryItemInput = {
        ...createFields,
        ...(highStockThreshold !== undefined ? { highStockThreshold } : {}),
        ...(normalizedSkus.length
          ? {
              skus: normalizedSkus.map(({ skuId: _skuId, ...sku }) => sku),
            }
          : {}),
      }
      savedItem = await createInventoryItem(tenantId, createInput)
    }

    if (imageChanged.value && productImageTempUrl.value) {
      const compressed = await new Promise<{ tempFilePath: string }>((resolve, reject) => {
        uni.compressImage({
          src: productImageTempUrl.value,
          quality: 80,
          format: 'png',
          success: resolve,
          fail: (result) => reject(new Error(result.errMsg || '图片压缩失败')),
        })
      })
      const imageFileId = await cloudService.uploadFile(
        `st/product/${tenantId}/${savedItem._id}.png`,
        compressed.tempFilePath,
      )
      await updateStockInventoryItemImage(tenantId, savedItem._id, imageFileId)
    } else if (isEdit.value && imageChanged.value) {
      await updateStockInventoryItemImage(tenantId, savedItem._id, '')
    }
    uni.showToast({ title: isEdit.value ? '商品已更新' : '商品已保存', icon: 'success' })
    uni.navigateBack()
  } catch (error) {
    formError.value = getErrorMessage(error)
  } finally {
    saving.value = false
  }
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 20rpx 28rpx calc(170rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  background: #f5f6f8;
}

.load-mask {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(245, 246, 248, 0.88);
}

.load-panel {
  min-width: 220rpx;
  padding: 32rpx;
  border-radius: 16rpx;
  background: #ffffff;
  text-align: center;
}

/* 顶部图片 Cell 卡片 */
.top-image-card {
  margin-bottom: 8rpx;
}

.top-image-row {
  min-height: 112rpx;
  padding: 22rpx 26rpx;
  box-sizing: border-box;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.sku-add-btn {
  padding: 8rpx 18rpx;
  border-radius: 12rpx;
  border: 1rpx solid #d1d5db;
  background: #ffffff;
  color: #1f2937;
  font-size: 23rpx;
  font-weight: 600;
}
.sku-add-btn--hover {
  background: #f3f4f6;
}
.sku-empty-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24rpx 26rpx;
  margin-bottom: 16rpx;
  box-sizing: border-box;
}
.sku-empty-copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  flex: 1;
  min-width: 0;
  padding-right: 16rpx;
}
.sku-empty-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}
.sku-empty-desc {
  color: #8b929c;
  font-size: 22rpx;
}
.sku-draft-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin-bottom: 16rpx;
}
.sku-draft-card {
  overflow: hidden;
}
.sku-draft-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16rpx 26rpx;
  border-bottom: 1rpx solid #f0f1f3;
  background: #fafafa;
}
.sku-draft-index {
  color: #374151;
  font-size: 24rpx;
  font-weight: 600;
}
.sku-remove-btn {
  padding: 6rpx 16rpx;
  border-radius: 12rpx;
  color: #b91c1c;
  font-size: 22rpx;
  font-weight: 600;
}
.sku-remove-btn--hover {
  background: #fee2e2;
}

.image-cell-left {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.image-placeholder {
  width: 112rpx;
  height: 112rpx;
  border-radius: 16rpx;
  border: 2rpx dashed #d1d5db;
  background: #f9fafb;
  color: #71717a;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  font-size: 20rpx;
}

.cell-main-title {
  color: #374151;
  font-size: 27rpx;
  font-weight: 500;
}

.cell-optional {
  margin-left: 8rpx;
  color: #8c959f;
  font-size: 22rpx;
  font-weight: 400;
}

.cell-sub-desc {
  color: #8b929c;
  font-size: 22rpx;
}

.image-upload-box {
  width: 112rpx;
  height: 112rpx;
  border-radius: 16rpx;
  border: 2rpx dashed #d1d5db;
  background: #f9fafb;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  flex-shrink: 0;
}

.image-upload-box--hover {
  background: #f3f4f6;
}

.image-upload-button {
  height: 64rpx;
  padding: 0 20rpx;
  border-radius: 12rpx;
  border: 1rpx solid #e5e7eb;
  background: #f9fafb;
  color: #4b5563;
  font-size: 23rpx;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.image-upload-button--hover {
  background: #f3f4f6;
}

.square-upload-button {
  width: 112rpx;
  height: 112rpx;
  border-radius: 16rpx;
  border: 2rpx dashed #d1d5db;
  background: #f9fafb;
  color: #4b5563;
  font-size: 20rpx;
  font-weight: 500;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  flex-shrink: 0;
  box-sizing: border-box;
}

.square-upload-button--hover {
  background: #f3f4f6;
}

.upload-box-text {
  color: #4b5563;
  font-size: 20rpx;
  font-weight: 500;
}

.image-preview-box {
  position: relative;
  width: 112rpx;
  height: 112rpx;
  flex-shrink: 0;
}

.product-thumb {
  width: 112rpx;
  height: 112rpx;
  border-radius: 16rpx;
  border: 1rpx solid #e5e7eb;
  background: #f3f4f6;
}

.image-remove-badge {
  position: absolute;
  top: -8rpx;
  right: -8rpx;
  width: 36rpx;
  height: 36rpx;
  border-radius: 50%;
  background: rgba(17, 24, 39, 0.78);
  display: flex;
  align-items: center;
  justify-content: center;
}

.image-remove-badge--hover {
  background: #dc2626;
}

.remove-cross {
  color: #ffffff;
  font-size: 24rpx;
  line-height: 1;
}

/* 分区标题 */
.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 24rpx 8rpx 12rpx;
}

.section-title {
  font-size: 24rpx;
  font-weight: 500;
  color: #6e7781;
}

.section-hint {
  font-size: 22rpx;
  color: #8c959f;
}

/* 极简白底卡片容器 */
.panel-card {
  border-radius: 18rpx;
  background: #ffffff;
  border: 1rpx solid #ebedf0;
  overflow: hidden;
}

.panel-card :deep(.van-cell) {
  padding: 24rpx 26rpx;
  background: #ffffff;
}

.panel-card :deep(.van-cell__title) {
  color: #374151;
  font-size: 27rpx;
  font-weight: 500;
}

.panel-card :deep(.van-field__control) {
  color: #1f2937;
  font-size: 27rpx;
  text-align: right;
}

.panel-card :deep(.cell-value-active) {
  color: #1f2937;
  font-size: 26rpx;
  font-weight: 500;
}

.panel-card :deep(.cell-value-placeholder) {
  color: #9ca3af;
  font-size: 26rpx;
}

.threshold-card {
  margin-top: 12rpx;
}

.auxiliary-card {
  overflow: hidden;
}

.auxiliary-header {
  min-height: 112rpx;
  padding: 18rpx 26rpx;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.auxiliary-header--hover {
  background: #fafafa;
}

.auxiliary-copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.auxiliary-title {
  color: #374151;
  font-size: 27rpx;
  font-weight: 500;
}

.auxiliary-description {
  color: #8c959f;
  font-size: 22rpx;
}

.auxiliary-body {
  border-top: 1rpx solid #f2f3f5;
}

/* 扫码内联胶囊按钮 */
.inline-pill {
  height: 54rpx;
  padding: 0 20rpx;
  border-radius: 999rpx;
  background: #f3f4f6;
  border: 1rpx solid #e5e7eb;
  color: #1f2937;
  font-size: 23rpx;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
}

.inline-pill--hover {
  background: #e5e7eb;
}

/* 到期管理开关行 */
.expiry-setting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  padding: 24rpx 26rpx;
}

.basic-expiry-setting {
  border-top: 1rpx solid #f2f3f5;
  border-bottom: 1rpx solid #f2f3f5;
}

.expiry-warning-setting {
  padding: 8rpx 0 16rpx;
  border-bottom: 1rpx solid #f2f3f5;
}

.expiry-warning-help {
  display: block;
  padding: 0 26rpx;
  color: #8b929c;
  font-size: 21rpx;
  line-height: 1.5;
}

.expiry-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6rpx;
}

.expiry-title {
  color: #1f2937;
  font-size: 27rpx;
  font-weight: 600;
}

.expiry-description {
  color: #8b929c;
  font-size: 22rpx;
  line-height: 1.45;
}

/* 错误提示条 */
.error-banner {
  margin-top: 18rpx;
  padding: 18rpx 22rpx;
  border-radius: 16rpx;
  background: #fef2f2;
  border: 1rpx solid #fecaca;
  display: flex;
  align-items: center;
  gap: 12rpx;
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
  flex: 1;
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

/* 底部固定保存栏 */
.submit-bar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 20;
  padding: 16rpx 28rpx calc(20rpx + env(safe-area-inset-bottom));
  background: #ffffff;
  border-top: 1rpx solid #eceef2;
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

/* 计量单位底部弹层 */
.sheet-popup {
  padding: 28rpx 28rpx calc(24rpx + env(safe-area-inset-bottom));
  background: #ffffff;
}

.popup-header {
  min-height: 68rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18rpx;
}

.popup-title {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.close-btn {
  width: 60rpx;
  height: 60rpx;
  border-radius: 50%;
  background: #f3f4f6;
  display: flex;
  align-items: center;
  justify-content: center;
}

.close-btn--hover {
  background: #e5e7eb;
}

.close-mark {
  color: #4b5563;
  font-size: 32rpx;
  line-height: 1;
}

.unit-preset-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14rpx;
  margin-bottom: 20rpx;
}

.unit-chip {
  height: 70rpx;
  border-radius: 14rpx;
  border: 1rpx solid #e5e7eb;
  background: #f9fafb;
  color: #374151;
  font-size: 26rpx;
  font-weight: 500;
  display: flex;
  align-items: center;
  justify-content: center;
}

.unit-chip--active {
  border-color: #1f2937;
  background: #1f2937;
  color: #ffffff;
  font-weight: 600;
}

.popup-field-box {
  overflow: hidden;
  border: 1rpx solid #e5e7eb;
  border-radius: 14rpx;
  background: #f9fafb;
}

.popup-field-box :deep(.van-field) {
  padding: 16rpx 20rpx;
  background: transparent;
}

.popup-field-box :deep(.van-field__control) {
  text-align: right;
}

.popup-actions {
  display: flex;
  gap: 18rpx;
  margin-top: 22rpx;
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

.custom-fields-card {
  padding: 8rpx 0 18rpx;
}

.custom-field-row {
  display: flex;
  align-items: center;
  padding-right: 22rpx;
  border-bottom: 1rpx solid #f2f3f5;
}

.custom-field-inputs {
  flex: 1;
  min-width: 0;
}

.custom-field-remove {
  padding: 12rpx;
  color: #dc2626;
  font-size: 23rpx;
  flex-shrink: 0;
}

.custom-field-hint {
  display: block;
  padding: 18rpx 26rpx 0;
  color: #8c959f;
  font-size: 21rpx;
}
</style>