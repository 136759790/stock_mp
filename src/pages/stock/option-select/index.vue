<template>
  <view class="option-page">
    <view class="top-bar">
      <van-search :value="keyword" shape="round" background="#ffffff" :placeholder="searchPlaceholder"
        @change="handleSearchChange" @clear="keyword = ''" />
    </view>

    <view class="list-header">
      <text class="list-title">{{ title }}</text>
      <text class="list-count">{{ filteredOptions.length }} 项</text>
    </view>

    <scroll-view scroll-y class="option-list">
      <view v-if="filteredOptions.length" class="option-panel">
        <view v-for="(option, index) in filteredOptions" :key="option.optionId" class="option-row"
          :class="{ 'has-divider': index < filteredOptions.length - 1 }" hover-class="option-row--hover"
          @click="selectOption(option)">
          <text class="option-name">{{ option.name }}</text>
          <van-icon name="arrow" size="16px" color="#9ca3af" />
        </view>
      </view>
      <view v-else class="empty-state">
        <text class="empty-title">暂无{{ title }}</text>
        <text v-if="supportsAdd" class="empty-sub">点击右下角新增</text>
      </view>
    </scroll-view>

    <view v-if="supportsAdd" class="fab-btn" hover-class="fab-btn--hover" @click="openAdd">
      <text class="fab-plus">＋</text>
    </view>

    <van-popup :show="showAdd" :position="mode === 'customer' ? 'center' : 'bottom'" round
      :safe-area-inset-bottom="mode !== 'customer'" @close="showAdd = false">
      <view class="add-sheet" :class="{ 'add-dialog': mode === 'customer' }">
        <view class="sheet-header">
          <text class="sheet-title">新增{{ title }}</text>
          <view class="close-button" @click="showAdd = false">×</view>
        </view>
        <view class="sheet-field">
          <van-field :label="title" required :border="false" :value="newName" maxlength="40"
            :placeholder="`请输入${title}`" @change="handleNameChange" />
        </view>
        <view v-if="mode === 'supplier' || mode === 'customer'" class="sheet-field supplier-fields">
          <van-field label="手机号" :border="true" :value="supplierPhone" maxlength="20"
            placeholder="请输入手机号（选填）" @change="handleSupplierPhoneChange" />
          <van-field label="地址" :border="false" :value="supplierAddress" maxlength="200"
            placeholder="请输入地址（选填）" @change="handleSupplierAddressChange" />
        </view>
        <view v-if="mode === 'warehouse'" class="sheet-field supplier-fields">
          <van-field label="联系人" :border="true" :value="warehouseContact" maxlength="40"
            placeholder="请输入联系人（选填）" @change="handleWarehouseContactChange" />
          <van-field label="联系电话" :border="true" :value="warehousePhone" maxlength="20"
            placeholder="请输入联系电话（选填）" @change="handleWarehousePhoneChange" />
          <van-field label="描述" :border="false" :value="warehouseDescription" maxlength="200"
            placeholder="请输入仓库描述（选填）" @change="handleWarehouseDescriptionChange" />
        </view>
        <text v-if="formError" class="sheet-error">{{ formError }}</text>
        <view class="sheet-actions">
          <view class="sheet-button sheet-cancel" @click="showAdd = false"><text>取消</text></view>
          <view class="sheet-button sheet-save" @click="createOption"><text>{{ saving ? '保存中...' : '保存' }}</text></view>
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
  createStockOption,
  createStockContact,
  listStockContacts,
  listStockOptions,
  listStockTenantMembers,
  type StockOption,
  type StockTenantMember,
} from '@/services/stock'

type OptionType = 'title' | 'supplier' | 'customer' | 'warehouse' | 'recorder' | 'inboundType' | 'outboundType'
interface SelectOption {
  optionId: string
  name: string
  recorderId?: string
  [key: string]: unknown
}

const authStore = useAuthStore()
const mode = ref<OptionType>('title')
const keyword = ref('')
const options = ref<SelectOption[]>([])
const showAdd = ref(false)
const newName = ref('')
const supplierPhone = ref('')
const supplierAddress = ref('')
const warehouseContact = ref('')
const warehousePhone = ref('')
const warehouseDescription = ref('')
const formError = ref('')
const saving = ref(false)

const title = computed(() => ({
  title: '入库标题',
  inboundType: '入库类型',
  outboundType: '出库类型',
  supplier: '供应商',
  customer: '客户',
  warehouse: '存储仓库',
  recorder: '记录人',
}[mode.value]))

const searchPlaceholder = computed(() => `搜索${title.value}`)
const supportsAdd = computed(() =>
  mode.value !== 'recorder' &&
  mode.value !== 'inboundType' &&
  mode.value !== 'outboundType',
)
const filteredOptions = computed(() => {
  const search = keyword.value.trim().toLocaleLowerCase()
  if (!search) return options.value
  return options.value.filter((option) =>
    option.name.toLocaleLowerCase().includes(search),
  )
})

const FIXED_STOCK_OPTIONS: Record<'inboundType' | 'outboundType', string[]> = {
  inboundType: ['采购入库', '退货入库', '调拨入库', '盘点入库'],
  outboundType: ['销售出库', '采购退货', '调拨出库', '盘点出库'],
}

onLoad((pageOptions) => {
  const value = typeof pageOptions?.mode === 'string' ? pageOptions.mode : 'title'
  mode.value = ['title', 'supplier', 'customer', 'warehouse', 'recorder', 'inboundType', 'outboundType'].includes(value)
    ? value as OptionType
    : 'title'
  uni.setNavigationBarTitle({ title: `选择${title.value}` })
  void loadOptions()
})

async function loadOptions() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  try {
    if (mode.value === 'inboundType' || mode.value === 'outboundType') {
      options.value = FIXED_STOCK_OPTIONS[mode.value].map((name, index) => ({
        optionId: `${mode.value}-${index + 1}`,
        name,
      }))
    } else if (mode.value === 'supplier' || mode.value === 'customer') {
      const result = await listStockContacts(tenantId, mode.value)
      options.value = result.contacts.map((contact) => ({
        optionId: contact.contactId,
        name: contact.name,
        phone: contact.phone,
        address: contact.address,
      }))
    } else if (mode.value === 'recorder') {
      const result = await listStockTenantMembers(tenantId)
      options.value = result.members.map((member: StockTenantMember) => ({
        optionId: member.userId,
        recorderId: member.userId,
        name: member.name || '微信用户',
      }))
      if (authStore.user?.userId && !options.value.some((item) => item.optionId === authStore.user?.userId)) {
        options.value.unshift({
          optionId: authStore.user.userId,
          recorderId: authStore.user.userId,
          name: authStore.profileName || '微信用户',
        })
      }
    } else {
      const result = await listStockOptions(
        tenantId,
        mode.value as 'title' | 'supplier' | 'warehouse' | 'inboundType' | 'outboundType',
      )
      options.value = result.options.map((option: StockOption) => ({
        optionId: option.optionId,
        name: option.name,
      }))
    }
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '加载失败', icon: 'none' })
  }
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  keyword.value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function selectOption(option: SelectOption) {
  uni.$emit('stock:option-selected', {
    mode: mode.value,
    optionId: option.optionId,
    recorderId: option.recorderId,
    name: option.name,
  })
  uni.navigateBack()
}

function openAdd() {
  newName.value = ''
  supplierPhone.value = ''
  supplierAddress.value = ''
  warehouseContact.value = ''
  warehousePhone.value = ''
  warehouseDescription.value = ''
  formError.value = ''
  showAdd.value = true
}

function handleNameChange(event: { detail?: string | { value?: string } }) {
  newName.value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  formError.value = ''
}

function handleSupplierPhoneChange(event: { detail?: string | { value?: string } }) {
  supplierPhone.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function handleSupplierAddressChange(event: { detail?: string | { value?: string } }) {
  supplierAddress.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function handleWarehouseContactChange(event: { detail?: string | { value?: string } }) {
  warehouseContact.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function handleWarehousePhoneChange(event: { detail?: string | { value?: string } }) {
  warehousePhone.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function handleWarehouseDescriptionChange(event: { detail?: string | { value?: string } }) {
  warehouseDescription.value =
    typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

async function createOption() {
  if (saving.value) return
  const name = newName.value.trim()
  if (!name || name.length > 40) {
    formError.value = '请输入 1 至 40 个字符'
    return
  }
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return
  saving.value = true
  try {
    if (mode.value === 'supplier' || mode.value === 'customer') {
      const result = await createStockContact(
        tenantId,
        mode.value,
        name,
        supplierPhone.value.trim(),
        supplierAddress.value.trim(),
      )
      uni.$emit('stock:option-selected', {
        mode: mode.value,
        optionId: result.contact.contactId,
        name: result.contact.name,
      })
      showAdd.value = false
      uni.navigateBack()
      return
    }
    if (mode.value === 'warehouse') {
      if (warehouseContact.value.trim().length > 40) {
        formError.value = '联系人最多可输入 40 个字符'
        return
      }
      if (warehousePhone.value.trim().length > 20) {
        formError.value = '联系电话最多可输入 20 个字符'
        return
      }
      if (warehouseDescription.value.trim().length > 200) {
        formError.value = '描述最多可输入 200 个字符'
        return
      }
      const result = await createStockOption(
        tenantId,
        'warehouse',
        name,
        {
          contact: warehouseContact.value.trim(),
          phone: warehousePhone.value.trim(),
          description: warehouseDescription.value.trim(),
        },
      )
      uni.$emit('stock:option-selected', {
        mode: mode.value,
        optionId: result.option.optionId,
        name: result.option.name,
      })
      showAdd.value = false
      uni.navigateBack()
      return
    }
    const result = await createStockOption(
      tenantId,
      mode.value as 'title' | 'supplier' | 'warehouse',
      name,
    )
    uni.$emit('stock:option-selected', {
      mode: mode.value,
      optionId: result.option.optionId,
      name: result.option.name,
    })
    showAdd.value = false
    uni.navigateBack()
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '新增失败'
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.option-page {
  display: flex;
  height: 100vh;
  flex-direction: column;
  background: #f5f6f8;
  box-sizing: border-box;
}

.top-bar {
  padding: 14rpx 24rpx 16rpx;
  background: #fff;
  border-bottom: 1rpx solid #eceef2;
}

.top-bar :deep(.van-search) {
  padding: 0;
}

.list-header {
  display: flex;
  justify-content: space-between;
  padding: 24rpx 36rpx 12rpx;
  color: #6e7781;
  font-size: 24rpx;
}

.list-count {
  color: #8c959f;
}

.option-list {
  flex: 1;
  min-height: 0;
  padding: 0 28rpx calc(160rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

.option-panel,
.empty-state {
  overflow: hidden;
  border: 1rpx solid #ebedf0;
  border-radius: 18rpx;
  background: #fff;
}

.option-row {
  min-height: 100rpx;
  padding: 20rpx 24rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  box-sizing: border-box;
}

.option-row.has-divider {
  border-bottom: 1rpx solid #f0f1f3;
}

.option-row--hover {
  background: #f9fafb;
}

.option-name {
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 600;
}

.empty-state {
  min-height: 260rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #6b7280;
  font-size: 24rpx;
}

.empty-sub {
  margin-top: 8rpx;
  color: #9ca3af;
  font-size: 22rpx;
}

.fab-btn {
  position: fixed;
  right: 32rpx;
  bottom: calc(44rpx + env(safe-area-inset-bottom));
  width: 100rpx;
  height: 100rpx;
  border-radius: 16rpx;
  background: #1f2937;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 10rpx 24rpx rgba(31, 41, 55, 0.22);
  z-index: 10;
}

.fab-btn--hover {
  opacity: 0.9;
}

.fab-plus {
  font-size: 40rpx;
  line-height: 1;
}

.add-sheet {
  padding: 24rpx;
  box-sizing: border-box;
}

.add-dialog {
  width: 640rpx;
  max-width: calc(100vw - 80rpx);
  max-height: 80vh;
  overflow-y: auto;
}

.sheet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12rpx;
}

.sheet-title {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.close-button {
  width: 56rpx;
  height: 56rpx;
  border-radius: 12rpx;
  background: #f3f4f6;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #6b7280;
  font-size: 30rpx;
}

.sheet-field {
  border: 1rpx solid #eceef2;
  border-radius: 12rpx;
  overflow: hidden;
}

.supplier-fields {
  margin-top: 12rpx;
}

.sheet-error {
  display: block;
  margin: 12rpx 4rpx 0;
  color: #dc2626;
  font-size: 22rpx;
}

.sheet-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16rpx;
  margin-top: 24rpx;
}

.sheet-button {
  height: 78rpx;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 26rpx;
  font-weight: 600;
}

.sheet-cancel {
  border: 1rpx solid #dfe3e8;
  color: #374151;
}

.sheet-save {
  background: #1f2937;
  color: #fff;
}
</style>
