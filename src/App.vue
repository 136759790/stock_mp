<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'
import { cloudService } from '@/services/CloudService'

onLaunch(() => {
  console.info('口袋库管大师 launched')
  void cloudService.initCloud().catch((error: unknown) => {
    console.error('CloudBase 共享环境初始化失败', error)
  })
  autoConnectSavedPrinter()
})

interface PrinterBluetoothRuntime {
  openBluetoothAdapter(callbacks: PrinterApiCallbacks): void
  createBLEConnection(options: PrinterApiCallbacks & { deviceId: string; timeout?: number }): void
}

interface PrinterApiCallbacks {
  success?: (result: unknown) => void
  fail?: (error: { errMsg?: string }) => void
}

type GlobalWithWechat = typeof globalThis & { wx?: PrinterBluetoothRuntime }

function autoConnectSavedPrinter() {
  const stored = uni.getStorageSync('stock-printer-device') as unknown
  if (
    typeof stored !== 'object'
    || stored === null
    || typeof (stored as { deviceId?: unknown }).deviceId !== 'string'
  ) return
  const deviceId = (stored as { deviceId: string }).deviceId
  if (!deviceId) return
  const runtime = (globalThis as GlobalWithWechat).wx
  if (!runtime) return
  runtime.openBluetoothAdapter({
    success: () => {
      runtime.createBLEConnection({
        deviceId,
        timeout: 10000,
        success: () => console.info('已自动连接保存的蓝牙打印机'),
        fail: (error) => console.warn('保存的蓝牙打印机自动连接失败', error.errMsg),
      })
    },
    fail: (error) => console.warn('蓝牙适配器打开失败', error.errMsg),
  })
}
</script>

<style>
page {
  min-height: 100%;
  background: #f5f6f8;
  color: #1f2329;
  font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif;
}

button::after {
  border: 0;
}
</style>

