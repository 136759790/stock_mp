<template>
  <view class="page">
    <view v-if="loadError" class="state-card">
      <text class="state-message">{{ loadError }}</text>
      <view class="retry-button" @click="loadSettings">重试</view>
    </view>
    <template v-else>
      <view class="intro-card">
        <text class="intro-title">审批流程</text>
        <text class="intro-description">
          各类单据独立设置审批级别，按角色逐级审批。
        </text>
      </view>

      <view class="tip-card">
        <text class="tip-title">审批规则</text>
        <text class="tip-line">最终审批通过后才更新库存；驳回后库存不变。</text>
        <text class="tip-line">盘点送审期间继续锁定相关库存，避免实盘数据过期。</text>
        <text class="tip-line">提交人不能审批自己提交的单据；驳回后需重新新建单据。</text>
        <text class="tip-line">或签为该角色任一成员通过，会签为该角色所有成员通过。</text>
      </view>

      <view v-for="documentType in documentTypes" :key="documentType.key" class="flow-card">
        <view class="flow-header">
          <view class="flow-heading">
            <text class="flow-title">{{ documentType.label }}</text>
            <text class="flow-subtitle">
              {{ flowFor(documentType.key).enabled ? `${flowFor(documentType.key).stages.length} 级审批` : '无需审批' }}
            </text>
          </view>
          <van-switch
            :checked="flowFor(documentType.key).enabled"
            size="22px"
            @change="toggleFlow(documentType.key, $event)"
          />
        </view>

        <view v-if="flowFor(documentType.key).enabled" class="stage-list">
          <view
            v-for="(stage, stageIndex) in flowFor(documentType.key).stages"
            :key="`${documentType.key}-${stageIndex}`"
            class="stage-card"
          >
            <view class="stage-heading">
              <text class="stage-title">第 {{ stageIndex + 1 }} 级审批</text>
              <text
                v-if="flowFor(documentType.key).stages.length > 1"
                class="remove-stage"
                @click="removeStage(documentType.key, stageIndex)"
              >
                删除
              </text>
            </view>

            <view class="setting-row">
              <text class="setting-label">审批角色</text>
              <picker
                :range="roleOptions"
                range-key="label"
                :value="roleIndex(stage.role)"
                @change="updateStageRole(documentType.key, stageIndex, $event)"
              >
                <view class="picker-value">
                  <text>{{ roleLabel(stage.role) }}</text>
                  <van-icon name="arrow-down" size="14px" color="#8a9099" />
                </view>
              </picker>
            </view>

            <view class="setting-row">
              <text class="setting-label">通过方式</text>
              <picker
                :range="signModeOptions"
                range-key="label"
                :value="signModeIndex(stage.signMode)"
                @change="updateSignMode(documentType.key, stageIndex, $event)"
              >
                <view class="picker-value">
                  <text>{{ signModeLabel(stage.signMode) }}</text>
                  <van-icon name="arrow-down" size="14px" color="#8a9099" />
                </view>
              </picker>
            </view>
          </view>

          <view
            v-if="flowFor(documentType.key).stages.length < maxStages"
            class="add-stage"
            hover-class="add-stage--hover"
            @click="addStage(documentType.key)"
          >
            <text class="add-stage-mark">＋</text>
            <text>添加审批级别</text>
          </view>
          <text v-if="!hasEligibleRole" class="role-warning">
            当前没有已分配成员的角色，请先到员工管理中分配角色。
          </text>
        </view>
      </view>

      <view class="footer-spacer" />
      <view class="footer-bar">
        <view
          class="save-button"
          :class="{ 'is-disabled': saving || !isAdmin }"
          hover-class="save-button--hover"
          @click="saveSettings"
        >
          <text>{{ saving ? '保存中...' : '保存流程设置' }}</text>
        </view>
      </view>
    </template>

    <view v-if="loading" class="loading-mask">
      <view class="loading-panel">
        <van-loading size="24px" vertical>加载审批流程...</van-loading>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { useAuthStore } from '@/stores/auth'
import {
  getStockApprovalFlows,
  listStockTenantMembers,
  getStockTenantRoles,
  saveStockApprovalFlows,
  type StockApprovalDocumentType,
  type StockApprovalFlow,
  type StockApprovalFlows,
  type StockApprovalStage,
  type StockTenantMember,
  type StockTenantRole,
} from '@/services/stock'

const authStore = useAuthStore()
const loading = ref(true)
const saving = ref(false)
const loadError = ref('')
const flows = ref<StockApprovalFlows>(createDefaultFlows())
const roles = ref<StockTenantRole[]>([])
const members = ref<StockTenantMember[]>([])
const maxStages = 5

const documentTypes: { key: StockApprovalDocumentType; label: string }[] = [
  { key: 'inbound', label: '入库' },
  { key: 'outbound', label: '出库' },
  { key: 'transfer', label: '调拨' },
  { key: 'stockCheck', label: '盘点' },
]
const signModeOptions = [
  { value: 'any', label: '或签（任一成员通过）' },
  { value: 'all', label: '会签（全部成员通过）' },
]
const isAdmin = computed(() => authStore.currentTenant?.role === 'admin')
const roleOptions = computed(() =>
  roles.value.map((role) => ({
    ...role,
    label: `${role.label}（${memberCount(role.value)}人）`,
  })),
)
const hasEligibleRole = computed(() =>
  roles.value.some((role) => memberCount(role.value) > 0),
)

onShow(() => {
  void loadSettings()
})

function createDefaultFlows(): StockApprovalFlows {
  return {
    inbound: { enabled: false, stages: [] },
    outbound: { enabled: false, stages: [] },
    transfer: { enabled: false, stages: [] },
    stockCheck: { enabled: false, stages: [] },
  }
}

function normalizeFlows(value: unknown): StockApprovalFlows {
  const defaults = createDefaultFlows()
  if (!value || typeof value !== 'object') return defaults
  for (const type of documentTypes) {
    const raw = (value as Record<string, unknown>)[type.key]
    if (!raw || typeof raw !== 'object') continue
    const flow = raw as Partial<StockApprovalFlow>
    defaults[type.key] = {
      enabled: flow.enabled === true,
      stages: Array.isArray(flow.stages)
        ? flow.stages
            .filter(
              (stage): stage is StockApprovalStage =>
                Boolean(stage) &&
                typeof stage.role === 'string' &&
                (stage.signMode === 'any' || stage.signMode === 'all'),
            )
            .slice(0, maxStages)
            .map((stage) => ({ role: stage.role, signMode: stage.signMode }))
        : [],
    }
  }
  return defaults
}

async function loadSettings() {
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) {
    loadError.value = '请先选择工作空间'
    loading.value = false
    return
  }
  loading.value = true
  loadError.value = ''
  try {
    const [flowResult, roleResult, memberResult] = await Promise.all([
      getStockApprovalFlows(tenantId),
      getStockTenantRoles(tenantId),
      listStockTenantMembers(tenantId),
    ])
    flows.value = normalizeFlows(flowResult.flows)
    roles.value = roleResult.roles
    members.value = memberResult.members
    if (!isAdmin.value) {
      loadError.value = '仅空间管理员可以设置审批流程'
    }
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '加载审批流程失败'
  } finally {
    loading.value = false
  }
}

function flowFor(type: StockApprovalDocumentType) {
  return flows.value[type]
}

function memberCount(role: string) {
  return members.value.filter((member) => member.role === role).length
}

function roleIndex(role: string) {
  const index = roleOptions.value.findIndex((option) => option.value === role)
  return Math.max(index, 0)
}

function roleLabel(role: string) {
  return roleOptions.value.find((option) => option.value === role)?.label || '请选择角色'
}

function signModeIndex(mode: StockApprovalStage['signMode']) {
  return signModeOptions.findIndex((option) => option.value === mode)
}

function signModeLabel(mode: StockApprovalStage['signMode']) {
  return signModeOptions[signModeIndex(mode)]?.label || signModeOptions[0].label
}

function stageFor(type: StockApprovalDocumentType, stageIndex: number) {
  return flows.value[type].stages[stageIndex]
}

function toggleFlow(type: StockApprovalDocumentType, event: { detail?: unknown }) {
  const enabled =
    typeof event.detail === 'boolean'
      ? event.detail
      : Boolean((event.detail as { value?: boolean } | undefined)?.value)
  const flow = flows.value[type]
  flow.enabled = enabled
  if (enabled && flow.stages.length === 0) {
    flow.stages.push({
      role: roles.value.find((role) => role.value === 'admin')?.value || roles.value[0]?.value || '',
      signMode: 'any',
    })
  }
}

function updateStageRole(
  type: StockApprovalDocumentType,
  stageIndex: number,
  event: { detail?: { value?: number } },
) {
  const index = Number(event.detail?.value)
  const role = roleOptions.value[index]
  const stage = stageFor(type, stageIndex)
  if (role && stage) stage.role = role.value
}

function updateSignMode(
  type: StockApprovalDocumentType,
  stageIndex: number,
  event: { detail?: { value?: number } },
) {
  const option = signModeOptions[Number(event.detail?.value)]
  const stage = stageFor(type, stageIndex)
  if (option && stage) stage.signMode = option.value as StockApprovalStage['signMode']
}

function addStage(type: StockApprovalDocumentType) {
  const flow = flows.value[type]
  if (flow.stages.length >= maxStages) return
  flow.stages.push({
    role: roles.value.find((role) => role.value === 'admin')?.value || roles.value[0]?.value || '',
    signMode: 'any',
  })
}

function removeStage(type: StockApprovalDocumentType, stageIndex: number) {
  flows.value[type].stages.splice(stageIndex, 1)
  if (flows.value[type].stages.length === 0) {
    flows.value[type].enabled = false
  }
}

async function saveSettings() {
  if (saving.value || !isAdmin.value) return
  const tenantId = authStore.currentTenant?.tenantId
  if (!tenantId) return

  for (const documentType of documentTypes) {
    const flow = flows.value[documentType.key]
    if (!flow.enabled) continue
    if (flow.stages.length === 0 || flow.stages.length > maxStages) {
      uni.showToast({ title: `${documentType.label}审批级别无效`, icon: 'none' })
      return
    }
    if (flow.stages.some((stage) => !stage.role || memberCount(stage.role) === 0)) {
      uni.showToast({ title: `${documentType.label}审批角色没有成员`, icon: 'none' })
      return
    }
  }

  saving.value = true
  try {
    const result = await saveStockApprovalFlows(tenantId, flows.value)
    flows.value = normalizeFlows(result.flows)
    uni.showToast({ title: '审批流程已保存', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '保存审批流程失败',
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
  padding: 24rpx 28rpx 40rpx;
  box-sizing: border-box;
  background: #f5f7fa;
}

.intro-card,
.tip-card,
.flow-card,
.state-card {
  border: 1rpx solid #edf0f5;
  border-radius: 18rpx;
  background: #ffffff;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.04);
}

.intro-card {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 26rpx;
}

.intro-title,
.flow-title {
  color: #1f2937;
  font-size: 30rpx;
  font-weight: 700;
}

.intro-description,
.flow-subtitle {
  color: #8a9099;
  font-size: 23rpx;
}

.tip-card {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  margin-top: 16rpx;
  padding: 22rpx 24rpx;
  background: #f0f7ff;
  border-color: #dcecff;
}

.tip-title {
  color: #1d4ed8;
  font-size: 25rpx;
  font-weight: 700;
}

.tip-line {
  color: #52657d;
  font-size: 22rpx;
  line-height: 1.5;
}

.flow-card {
  margin-top: 16rpx;
  padding: 22rpx 24rpx;
}

.flow-header,
.stage-heading,
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.flow-heading {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.flow-title {
  font-size: 28rpx;
}

.stage-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  margin-top: 20rpx;
}

.stage-card {
  padding: 18rpx;
  border: 1rpx solid #edf0f5;
  border-radius: 14rpx;
  background: #fafbfc;
}

.stage-heading {
  margin-bottom: 12rpx;
}

.stage-title {
  color: #374151;
  font-size: 24rpx;
  font-weight: 650;
}

.remove-stage {
  padding: 4rpx 8rpx;
  color: #dc2626;
  font-size: 22rpx;
}

.setting-row {
  min-height: 66rpx;
  border-top: 1rpx solid #edf0f5;
}

.setting-label {
  color: #6b7280;
  font-size: 23rpx;
}

.picker-value {
  display: flex;
  align-items: center;
  gap: 10rpx;
  color: #1f2937;
  font-size: 23rpx;
}

.add-stage {
  display: flex;
  min-height: 72rpx;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  border: 1rpx dashed #cbd5e1;
  border-radius: 12rpx;
  color: #2563eb;
  font-size: 24rpx;
}

.add-stage--hover {
  background: #f0f7ff;
}

.add-stage-mark {
  font-size: 30rpx;
}

.role-warning,
.state-message {
  color: #b45309;
  font-size: 23rpx;
  line-height: 1.5;
}

.state-card {
  display: flex;
  min-height: 250rpx;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 18rpx;
  padding: 24rpx;
}

.retry-button {
  padding: 12rpx 22rpx;
  border-radius: 12rpx;
  background: #2563eb;
  color: #ffffff;
  font-size: 23rpx;
}

.footer-spacer {
  height: 110rpx;
}

.footer-bar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  padding: 18rpx 28rpx calc(18rpx + env(safe-area-inset-bottom));
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 -4rpx 18rpx rgba(15, 23, 42, 0.06);
}

.save-button {
  display: flex;
  height: 88rpx;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  background: #2563eb;
  color: #ffffff;
  font-size: 28rpx;
  font-weight: 650;
}

.save-button--hover {
  background: #1d4ed8;
}

.save-button.is-disabled {
  opacity: 0.55;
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
  background: rgba(15, 23, 42, 0.28);
}

.loading-panel {
  display: flex;
  min-width: 250rpx;
  min-height: 180rpx;
  align-items: center;
  justify-content: center;
  border-radius: 18rpx;
  background: #ffffff;
}
</style>
