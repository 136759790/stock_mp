<template>
  <view class="management-page">
    <view class="search-wrap">
      <van-search :value="keyword" shape="round" background="transparent"
        :placeholder="`搜索${contactTypeLabel}名称、电话或地址`"
        @change="handleSearchChange" @clear="keyword = ''" />
    </view>

    <view class="type-tabs">
      <view class="type-tab" :class="{ 'type-tab--active': contactType === 'customer' }"
        @click="selectType('customer')">
        客户
      </view>
      <view class="type-tab" :class="{ 'type-tab--active': contactType === 'supplier' }"
        @click="selectType('supplier')">
        供应商
      </view>
    </view>

    <view class="list-heading">
      <text class="list-title">{{ contactTypeLabel }}列表</text>
      <text class="list-count">{{ filteredContacts.length }} 项</text>
    </view>

    <scroll-view class="contact-list" scroll-y>
      <view v-if="loading" class="state-card">
        <van-loading size="20px" vertical>正在加载{{ contactTypeLabel }}...</van-loading>
      </view>
      <view v-else-if="loadError" class="state-card state-card--error">
        <text>{{ loadError }}</text>
        <view class="retry-button" @click="loadContacts">重试</view>
      </view>
      <view v-else-if="filteredContacts.length" class="contact-cards">
        <view v-for="contact in filteredContacts" :key="contact.contactId" class="contact-card"
          hover-class="contact-card--hover" @click="openContactDetail(contact)">
          <view class="contact-avatar">
            <van-icon :name="contactType === 'customer' ? 'contact' : 'friends-o'"
              size="22px" color="#52525b" />
          </view>
          <view class="contact-content">
            <text class="contact-name">{{ contact.name }}</text>
            <text class="contact-details">
              {{ contact.phone || '未填写电话' }}
              <text v-if="contact.address"> · {{ contact.address }}</text>
            </text>
          </view>
        </view>
      </view>
      <view v-else class="state-card">
        <text class="empty-title">{{ keyword.trim() ? '没有匹配的联系人' : `暂无${contactTypeLabel}` }}</text>
        <text class="empty-hint">{{ keyword.trim() ? '试试其他关键词' : '点击右下角新增档案' }}</text>
      </view>
    </scroll-view>

    <view class="fab-button" hover-class="fab-button--hover" @click="openAddDialog">
      <van-icon name="plus" size="24px" color="#ffffff" />
    </view>

    <van-popup :show="showAddDialog" position="center" round @close="closeAddDialog">
      <view class="add-dialog">
        <text class="dialog-title">新增{{ contactTypeLabel }}</text>
        <view class="dialog-fields">
          <van-field label="名称" required :border="true" :value="newName" maxlength="40"
            :placeholder="`请输入${contactTypeLabel}名称`" @change="handleNameChange" />
          <van-field label="手机号" :border="true" :value="phone" maxlength="20"
            placeholder="选填" @change="handlePhoneChange" />
          <van-field label="地址" :border="false" :value="address" maxlength="200"
            placeholder="选填" @change="handleAddressChange" />
        </view>
        <text v-if="formError" class="form-error">{{ formError }}</text>
        <view class="dialog-actions">
          <view class="dialog-button dialog-button--cancel" @click="closeAddDialog">取消</view>
          <view class="dialog-button dialog-button--save" :class="{ 'is-saving': saving }"
            @click="createContact">
            {{ saving ? '保存中...' : '保存' }}
          </view>
        </view>
      </view>
    </van-popup>

    <view v-if="loading && !hasLoaded" class="loading-mask">
      <view class="loading-panel">
        <van-loading size="24px" vertical>正在加载客户档案...</van-loading>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import {
  createStockContact,
  listStockContacts,
  type StockContact,
} from '@/services/stock'
import { useAuthStore } from '@/stores/auth'

type ContactType = 'customer' | 'supplier'

const authStore = useAuthStore()
const contactType = ref<ContactType>('customer')
const contacts = ref<StockContact[]>([])
const keyword = ref('')
const loading = ref(false)
const hasLoaded = ref(false)
const loadError = ref('')
const showAddDialog = ref(false)
const saving = ref(false)
const newName = ref('')
const phone = ref('')
const address = ref('')
const formError = ref('')
let loadRequestId = 0

const contactTypeLabel = computed(() =>
  contactType.value === 'customer' ? '客户' : '供应商',
)
const filteredContacts = computed(() => {
  const search = keyword.value.trim().toLocaleLowerCase()
  if (!search) return contacts.value
  return contacts.value.filter((contact) =>
    [contact.name, contact.phone, contact.address]
      .some((value) => value.toLocaleLowerCase().includes(search)),
  )
})

onShow(() => {
  void loadContacts()
})

async function loadContacts() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    loadError.value = '请先选择工作空间'
    return
  }

  const requestId = ++loadRequestId
  loading.value = true
  loadError.value = ''
  try {
    const result = await listStockContacts(tenantId, contactType.value)
    if (requestId === loadRequestId) {
      contacts.value = result.contacts
    }
  } catch (error) {
    if (requestId === loadRequestId) {
      loadError.value = error instanceof Error ? error.message : '加载联系人失败，请重试'
    }
  } finally {
    if (requestId === loadRequestId) {
      loading.value = false
      hasLoaded.value = true
    }
  }
}

function selectType(type: ContactType) {
  if (contactType.value === type) return
  contactType.value = type
  contacts.value = []
  keyword.value = ''
  void loadContacts()
}

function handleSearchChange(event: { detail?: string | { value?: string } }) {
  keyword.value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function openContactDetail(contact: StockContact) {
  uni.navigateTo({
    url: `/pages/stock/contact-detail/index?id=${encodeURIComponent(contact.contactId)}&type=${contact.type}`,
  })
}

function openAddDialog() {
  newName.value = ''
  phone.value = ''
  address.value = ''
  formError.value = ''
  showAddDialog.value = true
}

function closeAddDialog() {
  if (!saving.value) showAddDialog.value = false
}

function handleNameChange(event: { detail?: string | { value?: string } }) {
  newName.value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
  formError.value = ''
}

function handlePhoneChange(event: { detail?: string | { value?: string } }) {
  phone.value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

function handleAddressChange(event: { detail?: string | { value?: string } }) {
  address.value = typeof event.detail === 'string' ? event.detail : event.detail?.value ?? ''
}

async function createContact() {
  if (saving.value) return
  const name = newName.value.trim()
  if (!name || name.length > 40) {
    formError.value = '名称须为 1 至 40 个字符'
    return
  }
  if (phone.value.trim().length > 20) {
    formError.value = '手机号最多可输入 20 个字符'
    return
  }
  if (address.value.trim().length > 200) {
    formError.value = '地址最多可输入 200 个字符'
    return
  }

  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    formError.value = '请先选择工作空间'
    return
  }

  saving.value = true
  formError.value = ''
  try {
    const result = await createStockContact(
      tenantId,
      contactType.value,
      name,
      phone.value.trim(),
      address.value.trim(),
    )
    contacts.value = [result.contact, ...contacts.value]
      .sort((left, right) => left.name.localeCompare(right.name))
    keyword.value = ''
    showAddDialog.value = false
    uni.showToast({ title: `${contactTypeLabel.value}已新增`, icon: 'success' })
  } catch (error) {
    formError.value = error instanceof Error ? error.message : '新增失败，请重试'
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.management-page {
  display: flex;
  height: 100vh;
  flex-direction: column;
  background: #f4f4f5;
}

.search-wrap {
  padding: 16rpx 24rpx 8rpx;
  background: #ffffff;
}

.search-wrap :deep(.van-search) {
  padding: 0;
}

.type-tabs {
  display: flex;
  margin: 20rpx 28rpx;
  padding: 6rpx;
  border-radius: 14rpx;
  background: #e4e4e7;
}

.type-tab {
  flex: 1;
  padding: 16rpx 0;
  border-radius: 10rpx;
  color: #71717a;
  font-size: 26rpx;
  text-align: center;
}

.type-tab--active {
  background: #ffffff;
  color: #18181b;
  font-weight: 600;
  box-shadow: 0 1rpx 4rpx rgba(0, 0, 0, 0.08);
}

.list-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8rpx 36rpx 16rpx;
}

.list-title {
  color: #18181b;
  font-size: 28rpx;
  font-weight: 600;
}

.list-count {
  color: #71717a;
  font-size: 23rpx;
}

.contact-list {
  flex: 1;
  min-height: 0;
  padding: 0 28rpx calc(160rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

.contact-card {
  display: flex;
  align-items: center;
  gap: 20rpx;
  margin-bottom: 14rpx;
  padding: 24rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 16rpx;
  background: #ffffff;
}

.contact-card--hover {
  background: #fafafa;
}

.contact-avatar {
  display: flex;
  width: 76rpx;
  height: 76rpx;
  flex: 0 0 76rpx;
  align-items: center;
  justify-content: center;
  border-radius: 14rpx;
  background: #f4f4f5;
}

.contact-content {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 8rpx;
}

.contact-name {
  overflow: hidden;
  color: #18181b;
  font-size: 28rpx;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.contact-details {
  overflow: hidden;
  color: #71717a;
  font-size: 23rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.state-card {
  display: flex;
  min-height: 240rpx;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  padding: 32rpx;
  border: 1rpx solid #e4e4e7;
  border-radius: 16rpx;
  background: #ffffff;
  color: #71717a;
  font-size: 24rpx;
  text-align: center;
}

.state-card--error {
  color: #b91c1c;
}

.empty-title {
  color: #3f3f46;
  font-size: 26rpx;
  font-weight: 600;
}

.empty-hint {
  color: #71717a;
  font-size: 23rpx;
}

.retry-button {
  margin-top: 8rpx;
  padding: 12rpx 24rpx;
  border-radius: 10rpx;
  background: #18181b;
  color: #ffffff;
}

.fab-button {
  position: fixed;
  right: 32rpx;
  bottom: calc(40rpx + env(safe-area-inset-bottom));
  display: flex;
  width: 100rpx;
  height: 100rpx;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  background: #18181b;
  box-shadow: 0 8rpx 20rpx rgba(24, 24, 27, 0.2);
}

.fab-button--hover {
  opacity: 0.86;
}

.add-dialog {
  width: 640rpx;
  max-width: calc(100vw - 80rpx);
  padding: 28rpx;
  box-sizing: border-box;
}

.dialog-title {
  display: block;
  margin-bottom: 24rpx;
  color: #18181b;
  font-size: 32rpx;
  font-weight: 700;
}

.dialog-fields {
  overflow: hidden;
  border: 1rpx solid #e4e4e7;
  border-radius: 12rpx;
}

.form-error {
  display: block;
  margin-top: 14rpx;
  color: #b91c1c;
  font-size: 23rpx;
}

.dialog-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16rpx;
  margin-top: 24rpx;
}

.dialog-button {
  display: flex;
  height: 80rpx;
  align-items: center;
  justify-content: center;
  border-radius: 12rpx;
  font-size: 26rpx;
  font-weight: 600;
}

.dialog-button--cancel {
  border: 1rpx solid #e4e4e7;
  color: #3f3f46;
}

.dialog-button--save {
  background: #18181b;
  color: #ffffff;
}

.dialog-button--save.is-saving {
  opacity: 0.6;
}

.loading-mask {
  position: fixed;
  z-index: 20;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(24, 24, 27, 0.3);
}

.loading-panel {
  padding: 32rpx 44rpx;
  border-radius: 16rpx;
  background: #ffffff;
  color: #3f3f46;
  font-size: 24rpx;
}
</style>
