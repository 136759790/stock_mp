export interface StockDocumentPrintData {
  title: string
  documentCode: string
  date: string
  metaRows: Array<{ label: string; value: string }>
  columns: Array<{ label: string; weight: number }>
  rows: string[][]
  notes: string
  signatures: string[]
  copies: number
}

interface StockDocumentPrintJob {
  document: StockDocumentPrintData
  miniCodeFileId: string
}

export function openStockDocumentPrint(
  document: StockDocumentPrintData,
  miniCodeFileId: string,
) {
  const key = `stock-document-print-${Date.now()}-${Math.random().toString(36).slice(2)}`
  const job: StockDocumentPrintJob = { document, miniCodeFileId }
  uni.setStorageSync(key, job)
  uni.navigateTo({
    url: `/pages/stock/document-print/index?key=${encodeURIComponent(key)}`,
  })
}
