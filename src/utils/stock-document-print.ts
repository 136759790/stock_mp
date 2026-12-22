import type { StockPrintPaperFormat } from '@/services/stock'

export interface StockDocumentPrintData {
  title: string
  companyName?: string
  documentCode: string
  date: string
  paperFormat: StockPrintPaperFormat
  metaRows: Array<{ label: string; value: string }>
  columns: Array<{ label: string; weight: number }>
  rows: string[][]
  notes: string
  signatures: string[]
}

interface StockDocumentPrintJob {
  document: StockDocumentPrintData
  miniCodeFileId: string
}

export function openStockDocumentPrint(
  document: StockDocumentPrintData,
  miniCodeFileId = '',
) {
  const key = `stock-document-print-${Date.now()}-${Math.random().toString(36).slice(2)}`
  const job: StockDocumentPrintJob = { document, miniCodeFileId }
  uni.setStorageSync(key, job)
  uni.navigateTo({
    url: `/pages/stock/document-print/index?key=${encodeURIComponent(key)}`,
  })
}

export function guideToStockPrintSettings() {
  uni.showModal({
    title: '首次打印设置',
    content: '请先选择此类单据的打印纸张规格。',
    confirmText: '去设置',
    success: (result) => {
      if (result.confirm) {
        uni.navigateTo({ url: '/pages/stock/print-settings/index' })
      }
    },
  })
}
