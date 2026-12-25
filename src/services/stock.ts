import { cloudService } from '@/services/CloudService'
import type {
  InventoryItem,
  InventoryItemInput,
  InventoryItemUpdateInput,
  ProductSku,
  ProductSkuInput,
} from '@/types/inventory'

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
  locationManagementEnabled?: boolean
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

export type StockApprovalDocumentType =
  | 'inbound'
  | 'outbound'
  | 'transfer'
  | 'stockCheck'

export interface StockApprovalStage {
  role: string
  signMode: 'any' | 'all'
}

export interface StockApprovalFlow {
  enabled: boolean
  stages: StockApprovalStage[]
}

export type StockApprovalFlows = Record<
  StockApprovalDocumentType,
  StockApprovalFlow
>

export interface StockProductGroup {
  groupId: string
  name: string
  parentId?: string
  categoryType?: 'product' | 'package'
}

export interface StockOption {
  optionId: string
  name: string
  type: 'title' | 'supplier' | 'warehouse' | 'inboundType' | 'outboundType'
  phone?: string
  address?: string
}

export interface StockWarehouseLocation {
  locationId: string
  warehouseId: string
  name: string
  code: string
  isDefault: boolean
  status: 'active' | 'inactive'
  description: string
}

export interface StockContact {
  contactId: string
  type: 'customer' | 'supplier'
  name: string
  phone: string
  address: string
}

export type StockPrintPaperFormat = 'form-241x140' | 'receipt-58' | 'receipt-88'
export type StockPrintDocumentType = 'inbound' | 'outbound' | 'transfer' | 'stockCheck'

export interface StockPrintSettings {
  paperFormatByType: Record<StockPrintDocumentType, StockPrintPaperFormat>
  paperFormat?: StockPrintPaperFormat
}

export type StockProductListFieldKey =
  | 'code'
  | 'barcode'
  | 'skuCount'
  | 'brand'
  | 'groupName'
  | 'unit'
  | 'location'
  | 'costPrice'
  | 'suggestedRetailPrice'
  | 'notes'

export type StockProductVisibilityField =
  | 'costPrice'
  | 'suggestedRetailPrice'
  | 'brand'
  | 'location'
  | 'notes'
  | 'customFields'

export interface StockPackageComponentInput {
  productId: string
  skuId?: string
  quantity: number
}

export interface StockPackageComponent extends StockPackageComponentInput {
  productName: string
  skuName?: string
  code?: string
  unit?: string
}

export interface StockPackageTemplate {
  packageId: string
  packageCode: string
  name: string
  groupId?: string
  groupName?: string
  components: StockPackageComponent[]
  costPrice?: number
  retailPrice?: number
}

export interface StockPackageSelection {
  packageId: string
  quantity: number
}

export interface StockPackageRecordLine {
  packageId: string
  packageCode: string
  packageName: string
  groupName: string
  quantity: number
}

export interface StockPackageInput {
  name: string
  packageCode?: string
  groupId?: string
  groupName?: string
  components: StockPackageComponentInput[]
  costPrice: number
  retailPrice: number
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
  locationId?: string
  locationName?: string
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
  documentCode?: string
  miniCodeFileId?: string
  mode: 'all' | 'partial'
  status: 'active' | 'completed' | 'cancelled'
  approvalStatus?: 'pending' | 'approved' | 'rejected'
  source?: 'product-correction'
  warehouse: string
  selectedProductIds: string[]
  items: StockCheckItemSnapshot[]
  counts?: StockCheckCount[]
  legacyCounts?: StockCheckCount[]
  notes?: string
  evidenceFileIds?: string[]
  createdByName?: string
  createdAt: number
  completedAt?: number
}

export interface StockCheckListItem {
  checkId: string
  mode: 'all' | 'partial'
  status: 'active' | 'completed' | 'cancelled'
  approvalStatus?: 'pending' | 'approved' | 'rejected'
  warehouse: string
  itemCount: number
  notes?: string
  createdByName?: string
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
  locationId?: string
  locationName?: string
  expiryDate?: string
  notes?: string
  evidenceFileIds?: string[]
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
  locationManagementEnabled = false,
): Promise<{ tenant: StockTenant }> {
  return callStock<{ tenant: StockTenant }>('createTenant', {
    name,
    locationManagementEnabled,
  })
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

export function getStockApprovalFlows(
  tenantId: string,
): Promise<{ flows: StockApprovalFlows }> {
  return callStock('getTenantApprovalFlows', {}, tenantId)
}

export function saveStockApprovalFlows(
  tenantId: string,
  flows: StockApprovalFlows,
): Promise<{ flows: StockApprovalFlows }> {
  return callStock('saveTenantApprovalFlows', { flows }, tenantId)
}

export interface StockApprovalTask {
  taskId: string
  type: StockApprovalDocumentType
  typeLabel: string
  title: string
  payload: Record<string, unknown>
  createdBy: string
  createdByName: string
  createdAt: number
  currentStage: number
  stageCount: number
  roleLabel: string
  signMode: 'any' | 'all'
  approvedCount: number
  requiredCount: number
  lastError?: string
}

export interface StockApprovalSubmittedTask {
  taskId: string
  type?: StockApprovalDocumentType
  typeLabel: string
  title: string
  payload?: Record<string, unknown>
  status: string
  createdAt: number
  currentStage: number
  stageCount: number
  lastError?: string
}

export interface StockApprovalSubmission {
  taskId: string
  status: 'pending'
  pendingApproval: true
}

export function listStockApprovalTasks(
  tenantId: string,
  includeSubmittedPayload = false,
): Promise<{
  tasks: StockApprovalTask[]
  submittedTasks: StockApprovalSubmittedTask[]
}> {
  return callStock(
    'listStockApprovalTasks',
    includeSubmittedPayload ? { includeSubmittedPayload: true } : {},
    tenantId,
  )
}

export function approveStockApprovalTask(
  tenantId: string,
  taskId: string,
): Promise<{ taskId: string; status: string; currentStage?: number }> {
  return callStock('approveStockApprovalTask', { taskId }, tenantId)
}

export function rejectStockApprovalTask(
  tenantId: string,
  taskId: string,
  comment = '',
): Promise<{ taskId: string; status: string }> {
  return callStock('rejectStockApprovalTask', { taskId, comment }, tenantId)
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
  locationId?: string,
): Promise<{ items: InventoryItem[] }> {
  return callStock(
    'listInventory',
    {
      ...(warehouse ? { warehouse } : {}),
      ...(locationId ? { locationId } : {}),
    },
    tenantId,
  )
}

export function getStockInventorySummary(tenantId: string): Promise<{
  itemCount: number
  totalQuantity: number
  lowStockCount: number
}> {
  return callStock('getInventorySummary', {}, tenantId)
}

export function createStockInventoryItem(
  tenantId: string,
  item: InventoryItemInput,
): Promise<{ item: InventoryItem }> {
  return callStock('createInventoryItem', { ...item }, tenantId)
}

export function getStockInventoryItem(
  tenantId: string,
  productId: string,
): Promise<{ item: InventoryItem }> {
  return callStock('getInventoryItem', { productId }, tenantId)
}

export function updateStockInventoryItem(
  tenantId: string,
  productId: string,
  item: InventoryItemUpdateInput,
): Promise<{ item: InventoryItem }> {
  return callStock('updateInventoryItem', { productId, ...item }, tenantId)
}

export function delistStockInventoryItem(
  tenantId: string,
  productId: string,
): Promise<{ item: InventoryItem }> {
  return callStock('delistInventoryItem', { productId, confirmed: true }, tenantId)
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
  categoryType: 'product' | 'package' = 'product',
): Promise<{ groups: StockProductGroup[] }> {
  return callStock('listProductGroups', { categoryType }, tenantId)
}

export function createStockProductGroup(
  tenantId: string,
  name: string,
  parentId = '',
  categoryType: 'product' | 'package' = 'product',
): Promise<{ group: StockProductGroup }> {
  return callStock('createProductGroup', { name, parentId, categoryType }, tenantId)
}

export function updateStockProductGroup(
  tenantId: string,
  groupId: string,
  name: string,
  categoryType: 'product' | 'package' = 'product',
): Promise<{ group: StockProductGroup }> {
  return callStock('updateProductGroup', { groupId, name, categoryType }, tenantId)
}

export function deleteStockProductGroup(
  tenantId: string,
  groupId: string,
  categoryType: 'product' | 'package' = 'product',
): Promise<{ deleted: boolean }> {
  return callStock('deleteProductGroup', { groupId, categoryType }, tenantId)
}

export function listStockPackages(
  tenantId: string,
): Promise<{ packages: StockPackageTemplate[] }> {
  return callStock('listStockPackages', {}, tenantId)
}

export function getStockPackage(
  tenantId: string,
  packageId: string,
): Promise<{ item: StockPackageTemplate }> {
  return callStock('getStockPackage', { packageId }, tenantId)
}

export function createStockPackage(
  tenantId: string,
  item: StockPackageInput,
): Promise<{ item: StockPackageTemplate }> {
  return callStock('createStockPackage', { ...item }, tenantId)
}

export function updateStockPackage(
  tenantId: string,
  packageId: string,
  item: StockPackageInput,
): Promise<{ item: StockPackageTemplate }> {
  return callStock('updateStockPackage', { packageId, ...item }, tenantId)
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
  filters: { warehouse?: string; productIds?: string[]; checkId?: string } = {},
): Promise<{ check: StockCheck | null; checks: StockCheck[] }> {
  return callStock('getStockCheckStatus', filters, tenantId)
}

export function listStockChecks(
  tenantId: string,
  page = 1,
  keyword = '',
): Promise<{ checks: StockCheckListItem[]; total: number; page: number; pageSize: number }> {
  return callStock('listStockChecks', { page, keyword }, tenantId)
}

export function getStockCheck(
  tenantId: string,
  checkId: string,
): Promise<{ check: StockCheck | null }> {
  return callStock('getStockCheck', { checkId }, tenantId)
}

export function startStockCheck(
  tenantId: string,
  warehouse: string,
  mode: 'all' | 'partial',
  productIds: string[] = [],
  source?: 'product-correction',
): Promise<{ check: StockCheck }> {
  return callStock(
    'startStockCheck',
    { warehouse, mode, productIds, ...(source ? { source } : {}) },
    tenantId,
  )
}

export function saveStockCheckDraft(
  tenantId: string,
  checkId: string,
  counts: StockCheckCount[],
  details?: { notes: string; evidenceFileIds: string[] },
): Promise<{ counts: StockCheckCount[]; savedAt: number }> {
  return callStock('saveStockCheckDraft', { checkId, counts, ...details }, tenantId)
}

export function completeStockCheck(
  tenantId: string,
  checkId: string,
  counts: StockCheckCount[],
): Promise<{ check: null } | StockApprovalSubmission> {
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

export function updateStockWarehouse(
  tenantId: string,
  warehouseId: string,
  details: { name: string; contact?: string; description?: string },
): Promise<{ option: StockOption }> {
  return callStock(
    'updateStockOption',
    { type: 'warehouse', warehouseId, ...details },
    tenantId,
  )
}

export function getWarehouseLocationSettings(
  tenantId: string,
): Promise<{ locationManagementEnabled: boolean }> {
  return callStock('getWarehouseLocationSettings', {}, tenantId)
}

export function enableWarehouseLocationManagement(
  tenantId: string,
): Promise<{ locationManagementEnabled: boolean }> {
  return callStock('enableWarehouseLocationManagement', {}, tenantId)
}

export function listWarehouseLocations(
  tenantId: string,
  warehouseId: string,
): Promise<{ locations: StockWarehouseLocation[] }> {
  return callStock('listWarehouseLocations', { warehouseId }, tenantId)
}

export function createWarehouseLocation(
  tenantId: string,
  warehouseId: string,
  input: { name: string; code: string; description?: string },
): Promise<{ location: StockWarehouseLocation }> {
  return callStock('createWarehouseLocation', { warehouseId, ...input }, tenantId)
}

export function updateWarehouseLocation(
  tenantId: string,
  warehouseId: string,
  locationId: string,
  input: {
    name: string
    code: string
    description?: string
    status?: 'active' | 'inactive'
  },
): Promise<{ location: StockWarehouseLocation }> {
  return callStock(
    'updateWarehouseLocation',
    { warehouseId, locationId, ...input },
    tenantId,
  )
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
  locationId?: string
  locationName?: string
  expiryDate?: string
  requiresExpiry?: boolean
  productionDate?: string
  shelfLifeDays?: number
}

export interface StockBatchAllocation {
  batchId: string
  batchNo: string
  quantity: number
  destinationBatchId?: string
  locationId?: string
  locationName?: string
  sourceLocationId?: string
  sourceLocationName?: string
  destinationLocationId?: string
  destinationLocationName?: string
}

export type OutboundStrategy = 'fifo' | 'expiry' | 'manual'

export interface OutboundRecordItem extends Omit<
  InboundRecordItem,
  'batchNo' | 'expiryDate' | 'requiresExpiry' | 'productionDate' | 'shelfLifeDays'
> {
  outboundStrategy?: OutboundStrategy
  locationId?: string
  locationName?: string
  sourceLocationId?: string
  sourceLocationName?: string
  destinationLocationId?: string
  destinationLocationName?: string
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
): Promise<{ record: Record<string, unknown> } | StockApprovalSubmission> {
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
    trackingNumber?: string
    packages?: StockPackageSelection[]
    imageFileIds: string[]
    notes: string
  },
): Promise<{ record: Record<string, unknown> } | StockApprovalSubmission> {
  return callStock('createOutboundRecord', record, tenantId)
}

export function createStockTransferRecord(
  tenantId: string,
  record: {
    date: string
    sourceWarehouse: string
    destinationWarehouse: string
    items: Array<
      OutboundRecordItem & {
        sourceLocationId?: string
        sourceLocationName?: string
        destinationLocationId?: string
        destinationLocationName?: string
      }
    >
    imageFileIds: string[]
    notes: string
  },
): Promise<{ record: Record<string, unknown> } | StockApprovalSubmission> {
  return callStock('createTransferRecord', record, tenantId)
}

interface StockRecordBase {
  recordId: string
  documentCode?: string
  miniCodeFileId?: string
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
  packages?: StockPackageRecordLine[]
}

export type StockRecord =
  | (StockRecordBase & {
    type: 'inbound'
    items: InboundRecordItem[]
  })
  | (StockRecordBase & {
    type: 'outbound'
    trackingNumber?: string
    items: OutboundRecordItem[]
  })
  | (StockRecordBase & {
    type: 'transfer'
    sourceWarehouse: string
    destinationWarehouse: string
    items: OutboundRecordItem[]
  })

export interface TransferRecord extends StockRecordBase {
  type: 'transfer'
  sourceWarehouse: string
  destinationWarehouse: string
  items: OutboundRecordItem[]
}

export interface ProductStockMovement {
  movementId: string
  recordId: string
  productId: string
  productName: string
  skuId: string
  skuName: string
  type: 'inbound' | 'outbound' | 'stock-check' | 'manual-adjustment' | 'transfer-in' | 'transfer-out'
  title: string
  warehouse: string
  date: string
  createdAt: number
  quantity: number
  beforeQuantity?: number
  afterQuantity?: number
  unit: string
  recorder: string
  batchId?: string
  batchNo?: string
  batchDetails?: string[]
  notes?: string
}

export interface ProductStockMovementSku {
  skuId: string
  name: string
}

export type StockScanTarget =
  | { kind: 'record'; recordId: string }
  | { kind: 'stock-check'; checkId: string }
  | { kind: 'product'; productId: string }
  | { kind: 'ambiguous' }
  | { kind: 'notFound' }

export type PublicStockDocument =
  | { kind: 'record'; record: StockRecord }
  | { kind: 'stock-check'; check: StockCheck }

export function resolveStockScan(
  tenantId: string,
  code: string,
): Promise<StockScanTarget> {
  return callStock('resolveStockScan', { code }, tenantId)
}

export function getPublicStockDocument(
  code: string,
): Promise<PublicStockDocument> {
  return callStock('getPublicStockDocument', { code })
}

export function listStockRecords(
  tenantId: string,
): Promise<{ records: StockRecord[] }> {
  return callStock('listStockRecords', {}, tenantId)
}

export function getStockRecord(
  tenantId: string,
  recordId: string,
): Promise<{ record: StockRecord }> {
  return callStock('getStockRecord', { recordId }, tenantId)
}

export function getStockDocumentMiniCode(
  tenantId: string,
  kind: 'stock-record' | 'stock-check',
  documentId: string,
): Promise<{ documentCode: string; fileId: string }> {
  return callStock('getStockMiniCode', { kind, documentId }, tenantId)
}

export function getStockPrintSettings(
  tenantId: string,
): Promise<{ settings: StockPrintSettings | null }> {
  return callStock('getStockPrintSettings', {}, tenantId)
}

export function saveStockPrintSettings(
  tenantId: string,
  settings: StockPrintSettings,
): Promise<{ settings: StockPrintSettings }> {
  return callStock('saveStockPrintSettings', { settings }, tenantId)
}

export function getStockProductListFields(
  tenantId: string,
): Promise<{ fields: StockProductListFieldKey[] }> {
  return callStock('getStockProductListFields', {}, tenantId)
}

export function saveStockProductListFields(
  tenantId: string,
  fields: StockProductListFieldKey[],
): Promise<{ fields: StockProductListFieldKey[] }> {
  return callStock('saveStockProductListFields', { fields }, tenantId)
}

export function getStockProductVisibilitySettings(
  tenantId: string,
): Promise<{ hiddenFields: StockProductVisibilityField[] }> {
  return callStock('getStockProductVisibilitySettings', {}, tenantId)
}

export function saveStockProductVisibilitySettings(
  tenantId: string,
  hiddenFields: StockProductVisibilityField[],
): Promise<{ hiddenFields: StockProductVisibilityField[] }> {
  return callStock(
    'saveStockProductVisibilitySettings',
    { hiddenFields },
    tenantId,
  )
}

export function listStockTransferRecords(
  tenantId: string,
  page = 1,
  warehouse?: string,
): Promise<{
  records: TransferRecord[]
  total: number
  page: number
  pageSize: number
}> {
  return callStock(
    'listTransferRecords',
    { page, ...(warehouse ? { warehouse } : {}) },
    tenantId,
  )
}

export function listProductStockMovements(
  tenantId: string,
  productId: string,
  page = 1,
  batchId = '',
  skuId?: string,
  warehouse?: string,
): Promise<{ movements: ProductStockMovement[]; skus: ProductStockMovementSku[]; total: number; page: number; pageSize: number }> {
  return callStock(
    'listProductStockMovements',
    {
      productId,
      page,
      ...(batchId ? { batchId } : {}),
      ...(skuId !== undefined ? { skuId } : {}),
      ...(warehouse ? { warehouse } : {}),
    },
    tenantId,
  )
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
  warehouseId?: string
  locationId?: string
  locationName?: string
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
  filters?: {
    productId?: string
    skuId?: string
    warehouse?: string
    locationId?: string
    expiryDateFrom?: string
    expiryDateTo?: string
  },
): Promise<{ batches: StockBatch[] }> {
  return callStock('listStockBatches', filters || {}, tenantId)
}
