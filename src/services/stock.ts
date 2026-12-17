import { cloudService } from '@/services/CloudService'
import type { InventoryItem, InventoryItemInput, ProductSku, ProductSkuInput } from '@/types/inventory'

export interface StockUser {
  userId: string
  openid: string
  firstLoginAt: number
  lastLoginAt: number
  profileName?: string
  profileAvatarFileId?: string
  profilePhone?: string
}

export interface StockTenant {
  tenantId: string
  tenantName: string
  role: string
  tenantAvatarFileId?: string
}

export interface StockTenantMember {
  memberId: string
  userId: string
  openid: string
  name: string
  avatarFileId: string
  phone: string
  role: string
  joinedAt: number
  isSelf: boolean
}

export interface StockTenantRole {
  value: string
  label: string
  fixed: boolean
}

export interface StockProductGroup {
  groupId: string
  name: string
  parentId?: string
}

export interface StockOption {
  optionId: string
  name: string
  type: 'title' | 'supplier' | 'warehouse' | 'inboundType' | 'outboundType'
  phone?: string
  address?: string
}

export interface StockContact {
  contactId: string
  type: 'customer' | 'supplier'
  name: string
  phone: string
  address: string
}

export interface StockCheckSkuSnapshot {
  skuId: string
  name: string
  code?: string
  barcode?: string
  quantity: number
}

export interface StockCheckBatchSnapshot {
  batchId: string
  skuId: string
  skuName: string
  batchNo: string
  warehouse: string
  quantity: number
  expiryDate: string
}

export interface StockCheckUnbatchedSnapshot {
  skuId: string
  skuName: string
  quantity: number
}

export interface StockCheckItemSnapshot {
  productId: string
  name: string
  unit: string
  quantity: number
  skus: StockCheckSkuSnapshot[]
  batches?: StockCheckBatchSnapshot[]
  unbatched?: StockCheckUnbatchedSnapshot[]
  requiresExpiry?: boolean
}

export interface StockCheck {
  checkId: string
  mode: 'all' | 'partial'
  status: 'active' | 'completed' | 'cancelled'
  warehouse: string
  selectedProductIds: string[]
  items: StockCheckItemSnapshot[]
  counts?: StockCheckCount[]
  legacyCounts?: StockCheckCount[]
  createdAt: number
  completedAt?: number
}

export interface StockCheckCount {
  productId: string
  skuId?: string
  actualQuantity: number
  batchId?: string
  adjustBatchId?: string
  batchQuantities?: StockCheckBatchCount[]
  draftId?: string
  newBatch?: boolean
  unbatched?: boolean
  batchNo?: string
  warehouse?: string
  expiryDate?: string
}

export interface StockCheckBatchCount {
  batchId: string
  actualQuantity: number
}

export function listStockContacts(
  tenantId: string,
  type: 'customer' | 'supplier',
): Promise<{ contacts: StockContact[] }> {
  return callStock('listStockContacts', { type }, tenantId)
}

export function createStockContact(
  tenantId: string,
  type: 'customer' | 'supplier',
  name: string,
  phone = '',
  address = '',
): Promise<{ contact: StockContact }> {
  return callStock('createStockContact', { type, name, phone, address }, tenantId)
}

interface StockFunctionResponse<TResult> {
  code: number
  msg: string
  data: TResult
}

async function callStock<TResult>(
  action: string,
  data: Record<string, unknown> = {},
  tenantId?: string,
): Promise<TResult> {
  const response = await cloudService.callFunction<StockFunctionResponse<TResult>>(
    'stock',
    {
      action,
      data,
      ...(tenantId ? { tenantId } : {}),
    },
  )

  if (response.code !== 200) {
    throw new Error(response.msg || `CloudBase action "${action}" failed`)
  }
  if (response.data === undefined || response.data === null) {
    throw new Error(`CloudBase action "${action}" returned no data`)
  }

  return response.data
}

export interface StockLoginData {
  user: StockUser
  tenants: StockTenant[]
}

export function loginStockUser(): Promise<StockLoginData> {
  return callStock<StockLoginData>('login')
}

export function syncStockProfile(
  profileName: string,
  profileAvatarFileId?: string,
  profilePhone?: string,
): Promise<StockLoginData> {
  return callStock<StockLoginData>('syncProfile', {
    profileName,
    ...(profileAvatarFileId ? { profileAvatarFileId } : {}),
    ...(profilePhone !== undefined ? { profilePhone } : {}),
  })
}

export function createStockTenant(
  name: string,
): Promise<{ tenant: StockTenant }> {
  return callStock<{ tenant: StockTenant }>('createTenant', { name })
}

export function updateStockTenant(
  tenantId: string,
  name: string,
  tenantAvatarFileId?: string,
): Promise<{ tenant: StockTenant }> {
  return callStock<{ tenant: StockTenant }>(
    'updateTenant',
    { name, ...(tenantAvatarFileId ? { tenantAvatarFileId } : {}) },
    tenantId,
  )
}

export function listStockTenantMembers(
  tenantId: string,
): Promise<{ members: StockTenantMember[] }> {
  return callStock('listTenantMembers', {}, tenantId)
}

export function updateStockTenantMemberRole(
  tenantId: string,
  memberUserId: string,
  role: string,
): Promise<{ member: StockTenantMember }> {
  return callStock(
    'updateTenantMemberRole',
    { memberUserId, role },
    tenantId,
  )
}

export function removeStockTenantMember(
  tenantId: string,
  memberUserId: string,
): Promise<{ memberUserId: string }> {
  return callStock(
    'removeTenantMember',
    { memberUserId },
    tenantId,
  )
}

export function getStockTenantRoles(
  tenantId: string,
): Promise<{ roles: StockTenantRole[] }> {
  return callStock('getTenantRoles', {}, tenantId)
}

export function saveStockTenantRoles(
  tenantId: string,
  roles: StockTenantRole[],
): Promise<{ roles: StockTenantRole[] }> {
  return callStock('saveTenantRoles', { roles }, tenantId)
}

export function createStockTenantInvite(
  tenantId: string,
): Promise<{ code: string; expiresAt: number }> {
  return callStock('createTenantInvite', {}, tenantId)
}

export function joinStockTenantByInvite(
  code: string,
): Promise<{ tenant: StockTenant }> {
  return callStock('joinTenantByInvite', { code })
}

export function listStockInventory(
  tenantId: string,
  warehouse?: string,
): Promise<{ items: InventoryItem[] }> {
  return callStock('listInventory', warehouse ? { warehouse } : {}, tenantId)
}

export function createStockInventoryItem(
  tenantId: string,
  item: InventoryItemInput,
): Promise<{ item: InventoryItem }> {
  return callStock('createInventoryItem', { ...item }, tenantId)
}

export function addStockProductSku(
  tenantId: string,
  productId: string,
  sku: ProductSkuInput,
): Promise<{ item: InventoryItem; sku: ProductSku }> {
  return callStock('addProductSku', { productId, sku }, tenantId)
}

export function updateStockInventoryItemImage(
  tenantId: string,
  productId: string,
  imageFileId: string,
): Promise<{ item: InventoryItem }> {
  return callStock(
    'updateInventoryItemImage',
    { productId, imageFileId },
    tenantId,
  )
}

export function listStockProductGroups(
  tenantId: string,
): Promise<{ groups: StockProductGroup[] }> {
  return callStock('listProductGroups', {}, tenantId)
}

export function createStockProductGroup(
  tenantId: string,
  name: string,
  parentId = '',
): Promise<{ group: StockProductGroup }> {
  return callStock('createProductGroup', { name, parentId }, tenantId)
}

export function updateStockProductGroup(
  tenantId: string,
  groupId: string,
  name: string,
): Promise<{ group: StockProductGroup }> {
  return callStock('updateProductGroup', { groupId, name }, tenantId)
}

export function deleteStockProductGroup(
  tenantId: string,
  groupId: string,
): Promise<{ deleted: boolean }> {
  return callStock('deleteProductGroup', { groupId }, tenantId)
}

export function adjustStockInventoryItem(
  tenantId: string,
  id: string,
  delta: number,
): Promise<{ item: InventoryItem }> {
  return callStock('adjustInventoryItem', { id, delta }, tenantId)
}

export function getStockCheckStatus(
  tenantId: string,
): Promise<{ check: StockCheck | null }> {
  return callStock('getStockCheckStatus', {}, tenantId)
}

export function listStockChecks(
  tenantId: string,
): Promise<{ checks: StockCheck[] }> {
  return callStock('listStockChecks', {}, tenantId)
}

export function startStockCheck(
  tenantId: string,
  warehouse: string,
  mode: 'all' | 'partial',
  productIds: string[] = [],
): Promise<{ check: StockCheck }> {
  return callStock('startStockCheck', { warehouse, mode, productIds }, tenantId)
}

export function saveStockCheckDraft(
  tenantId: string,
  checkId: string,
  counts: StockCheckCount[],
): Promise<{ counts: StockCheckCount[]; savedAt: number }> {
  return callStock('saveStockCheckDraft', { checkId, counts }, tenantId)
}

export function completeStockCheck(
  tenantId: string,
  checkId: string,
  counts: StockCheckCount[],
): Promise<{ check: null }> {
  return callStock('completeStockCheck', { checkId, counts }, tenantId)
}

export function cancelStockCheck(
  tenantId: string,
  checkId: string,
): Promise<{ check: null }> {
  return callStock('cancelStockCheck', { checkId }, tenantId)
}

export function listStockOptions(
  tenantId: string,
  type: 'title' | 'supplier' | 'warehouse' | 'inboundType' | 'outboundType',
): Promise<{ options: StockOption[] }> {
  return callStock('listStockOptions', { type }, tenantId)
}

export function createStockOption(
  tenantId: string,
  type: 'title' | 'supplier' | 'warehouse' | 'inboundType' | 'outboundType',
  name: string,
  details?: { phone?: string; address?: string; contact?: string; description?: string },
): Promise<{ option: StockOption }> {
  return callStock('createStockOption', { type, name, ...details }, tenantId)
}

export interface InboundRecordItem {
  productId: string
  skuId?: string
  skuName?: string
  name: string
  code?: string
  unit?: string
  quantity: number
  batchNo?: string
  expiryDate?: string
  requiresExpiry?: boolean
  productionDate?: string
  shelfLifeDays?: number
}

export interface StockBatchAllocation {
  batchId: string
  batchNo: string
  quantity: number
}

export type OutboundStrategy = 'fifo' | 'expiry' | 'manual'

export interface OutboundRecordItem extends Omit<
  InboundRecordItem,
  'batchNo' | 'expiryDate' | 'requiresExpiry' | 'productionDate' | 'shelfLifeDays'
> {
  outboundStrategy?: OutboundStrategy
  batchAllocations?: StockBatchAllocation[]
}

export function createInboundRecord(
  tenantId: string,
  record: {
    date: string
    title: string
    supplier: string
    warehouse: string
    recorder: string
    recorderId: string
    items: InboundRecordItem[]
    imageFileIds: string[]
    notes: string
  },
): Promise<{ record: Record<string, unknown> }> {
  return callStock('createInboundRecord', record, tenantId)
}

export function createOutboundRecord(
  tenantId: string,
  record: {
    date: string
    title: string
    supplier: string
    warehouse: string
    recorder: string
    recorderId: string
    items: OutboundRecordItem[]
    imageFileIds: string[]
    notes: string
  },
): Promise<{ record: Record<string, unknown> }> {
  return callStock('createOutboundRecord', record, tenantId)
}

interface StockRecordBase {
  recordId: string
  date: string
  title: string
  supplier: string
  warehouse: string
  recorder: string
  recorderId?: string
  totalQuantity: number
  status: string
  createdAt: number
  imageFileIds?: string[]
  notes?: string
}

export type StockRecord =
  | (StockRecordBase & {
    type: 'inbound'
    items: InboundRecordItem[]
  })
  | (StockRecordBase & {
    type: 'outbound'
    items: OutboundRecordItem[]
  })

export type StockScanTarget =
  | { kind: 'record'; recordId: string }
  | { kind: 'product'; productId: string }
  | { kind: 'ambiguous' }
  | { kind: 'notFound' }

export function resolveStockScan(
  tenantId: string,
  code: string,
): Promise<StockScanTarget> {
  return callStock('resolveStockScan', { code }, tenantId)
}

export function listStockRecords(
  tenantId: string,
): Promise<{ records: StockRecord[] }> {
  return callStock('listStockRecords', {}, tenantId)
}

export function createStockRecordShare(
  tenantId: string,
  recordId: string,
): Promise<{ shareToken: string }> {
  return callStock('createStockRecordShare', { recordId }, tenantId)
}

export function revokeStockRecordShare(
  tenantId: string,
  recordId: string,
): Promise<{ shareToken: string }> {
  return callStock('revokeStockRecordShare', { recordId }, tenantId)
}

export function getSharedStockRecord(
  recordId: string,
  shareToken: string,
): Promise<{ record: StockRecord }> {
  return callStock('getSharedStockRecord', { recordId, shareToken })
}

export interface StockBatch {
  batchId: string
  productId: string
  skuId?: string
  skuName?: string
  productName: string
  productCode: string
  batchNo: string
  warehouse: string
  inboundDate: string
  productionDate: string
  shelfLifeDays: number
  expiryDate: string
  initialQuantity: number
  remainingQuantity: number
  inboundRecordId: string
  status: 'active' | 'depleted'
  createdAt: number
  updatedAt: number
}

export function listStockBatches(
  tenantId: string,
  filters?: { productId?: string; skuId?: string; warehouse?: string },
): Promise<{ batches: StockBatch[] }> {
  return callStock('listStockBatches', filters || {}, tenantId)
}
