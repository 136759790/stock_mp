import type {
  InventoryItem,
  InventoryItemInput,
  InventoryItemUpdateInput,
} from '@/types/inventory'
import {
  adjustStockInventoryItem,
  createStockInventoryItem,
  getStockInventoryItem,
  listStockInventory,
  updateStockInventoryItem,
} from '@/services/stock'

export async function listInventory(
  tenantId: string,
  warehouse?: string,
  locationId?: string,
): Promise<InventoryItem[]> {
  const result = await listStockInventory(tenantId, warehouse, locationId)
  return result.items
}

export async function createInventoryItem(
  tenantId: string,
  item: InventoryItemInput,
): Promise<InventoryItem> {
  const result = await createStockInventoryItem(tenantId, item)
  return result.item
}

export async function getInventoryItem(
  tenantId: string,
  id: string,
): Promise<InventoryItem> {
  const result = await getStockInventoryItem(tenantId, id)
  return result.item
}

export async function updateInventoryItem(
  tenantId: string,
  id: string,
  item: InventoryItemUpdateInput,
): Promise<InventoryItem> {
  const result = await updateStockInventoryItem(tenantId, id, item)
  return result.item
}

export async function adjustInventoryItem(
  tenantId: string,
  id: string,
  delta: number,
): Promise<InventoryItem> {
  const result = await adjustStockInventoryItem(tenantId, id, delta)
  return result.item
}

