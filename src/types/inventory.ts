export interface InventoryItem {
  _id: string
  tenantId: string
  name: string
  barcode?: string
  groupId?: string
  groupName?: string
  specification?: string
  location?: string
  notes?: string
  requiresExpiry?: boolean
  quantity: number
  createdBy: string
  createdAt: number
  updatedAt: number
}

export interface InventoryItemInput {
  name: string
  barcode: string
  groupId?: string
  specification: string
  location: string
  notes: string
  requiresExpiry: boolean
}

