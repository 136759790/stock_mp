import { cloudService } from '@/services/CloudService'
import type { InventoryItem, InventoryItemInput } from '@/types/inventory'

export interface StockUser {
  userId: string
  openid: string
  firstLoginAt: number
  lastLoginAt: number
}

export interface StockTenant {
  tenantId: string
  tenantName: string
  role: string
}

export interface StockProductGroup {
  groupId: string
  name: string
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

export function createStockTenant(
  name: string,
): Promise<{ tenant: StockTenant }> {
  return callStock<{ tenant: StockTenant }>('createTenant', { name })
}

export function listStockInventory(
  tenantId: string,
): Promise<{ items: InventoryItem[] }> {
  return callStock('listInventory', {}, tenantId)
}

export function createStockInventoryItem(
  tenantId: string,
  item: InventoryItemInput,
): Promise<{ item: InventoryItem }> {
  return callStock('createInventoryItem', { ...item }, tenantId)
}

export function listStockProductGroups(
  tenantId: string,
): Promise<{ groups: StockProductGroup[] }> {
  return callStock('listProductGroups', {}, tenantId)
}

export function createStockProductGroup(
  tenantId: string,
  name: string,
): Promise<{ group: StockProductGroup }> {
  return callStock('createProductGroup', { name }, tenantId)
}

export function adjustStockInventoryItem(
  tenantId: string,
  id: string,
  delta: number,
): Promise<{ item: InventoryItem }> {
  return callStock('adjustInventoryItem', { id, delta }, tenantId)
}
