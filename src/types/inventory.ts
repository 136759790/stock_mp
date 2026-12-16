export interface InventoryItem {
  _id: string
  tenantId: string
  name: string
  barcode?: string
  code?: string
  groupId?: string
  categoryId?: string
  groupName?: string
  specification?: string
  location?: string
  notes?: string
  requiresExpiry?: boolean
  lowStockThreshold?: number
  highStockThreshold?: number
  price?: number
  purchasePrice?: number
  salePrice?: number
  unit?: string
  parentUnit?: string
  unitConversionRate?: number
  imageFileId?: string
  quantity: number
  createdBy: string
  createdByName?: string
  createdAt: number
  updatedAt: number
}

export interface InventoryItemInput {
  name: string
  barcode: string
  code?: string
  groupId?: string
  specification: string
  location: string
  notes: string
  requiresExpiry: boolean
  lowStockThreshold?: number
  highStockThreshold?: number
  price?: number
  purchasePrice?: number
  salePrice?: number
  unit?: string
  parentUnit?: string
  unitConversionRate?: number
  imageFileId?: string
}

