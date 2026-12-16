import type { InventoryItem, InventoryItemInput } from '@/types/inventory'
import {
  adjustStockInventoryItem,
  createStockInventoryItem,
  listStockInventory,
} from '@/services/stock'

export async function listInventory(
  tenantId: string,
  warehouse?: string,
): Promise<InventoryItem[]> {
  const result = await listStockInventory(tenantId, warehouse)
  return result.items
}

export async function createInventoryItem(
  tenantId: string,
  item: InventoryItemInput,
): Promise<InventoryItem> {
  const result = await createStockInventoryItem(tenantId, item)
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

