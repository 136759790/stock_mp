export interface ProductSku {
  skuId: string
  name: string
  code?: string
  barcode?: string
  costPrice?: number
  suggestedRetailPrice?: number
  purchasePrice?: number
  salePrice?: number
  lowStockThreshold?: number
  highStockThreshold?: number
  quantity: number
}

export interface ProductSkuInput {
  name: string
  code?: string
  barcode?: string
  costPrice?: number | null
  suggestedRetailPrice?: number | null
  purchasePrice?: number
  salePrice?: number
  lowStockThreshold?: number
  highStockThreshold?: number
}

export interface InventoryItemCustomField {
  key: string
  value: string
}

export interface InventoryItem {
  _id: string
  tenantId: string
  name: string
  barcode?: string
  code?: string
  groupId?: string
  categoryId?: string
  groupName?: string
  brand?: string
  specification?: string
  location?: string
  notes?: string
  requiresExpiry?: boolean
  expiryWarningDays?: number
  lowStockThreshold?: number
  highStockThreshold?: number
  price?: number
  purchasePrice?: number
  salePrice?: number
  unit?: string
  parentUnit?: string
  unitConversionRate?: number
  imageFileId?: string
  skus?: ProductSku[]
  customFields?: InventoryItemCustomField[]
  isDelisted?: boolean
  delistedAt?: number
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
  brand?: string
  specification?: string
  location: string
  notes: string
  requiresExpiry: boolean
  expiryWarningDays?: number
  lowStockThreshold?: number
  highStockThreshold?: number
  price?: number
  purchasePrice?: number
  salePrice?: number
  unit?: string
  parentUnit?: string
  unitConversionRate?: number
  imageFileId?: string
  skus?: ProductSkuInput[]
  customFields?: InventoryItemCustomField[]
}

export type InventoryItemUpdateInput = Omit<
  InventoryItemInput,
  'skus' | 'highStockThreshold'
> & {
  highStockThreshold?: number | string
  skus?: Array<ProductSkuInput & { skuId?: string }>
}

