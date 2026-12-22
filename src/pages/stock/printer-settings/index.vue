<template>
  <view class="printer-settings-page">
    <view class="intro-card">
      <text class="intro-title">蓝牙打印机</text>
      <text class="intro-description">搜索并保存常用的 BLE 热敏打印机。保存后打印单据时将优先连接该设备。</text>
    </view>

    <view class="section-card">
      <view class="section-header">
        <text class="section-title">已保存打印机</text>
        <text v-if="savedPrinter" class="saved-state">已保存</text>
      </view>
      <view v-if="savedPrinter" class="saved-printer">
        <view class="printer-main">
          <text class="printer-name">{{ savedPrinter.name }}</text>
          <text class="printer-id">{{ savedPrinter.deviceId }}</text>
        </view>
        <view class="clear-button" @click="clearPrinter">清除</view>
      </view>
      <view v-else class="empty-saved">尚未保存打印机</view>
    </view>

    <view class="section-card">
      <view class="section-header">
        <text class="section-title">附近设备</text>
        <text class="device-count">{{ scanning ? '搜索中' : `${devices.length} 台` }}</text>
      </view>

      <view v-if="devices.length" class="device-list">
        <view v-for="device in devices" :key="device.deviceId" class="device-row" @click="selectPrinter(device)">
          <view class="printer-main">
            <text class="printer-name">{{ device.name || device.localName || '未命名打印机' }}</text>
            <text class="printer-id">{{ device.deviceId }}</text>
          </view>
          <text class="select-label">选择</text>
        </view>
      </view>
      <view v-else class="empty-devices">
        {{ scanning ? '正在搜索附近的蓝牙设备...' : '点击下方按钮搜索打印机' }}
      </view>
    </view>

    <view class="actions">
      <view class="scan-button" :class="{ 'is-disabled': scanning }" @click="scanDevices">
        {{ scanning ? '搜索中...' : '搜索蓝牙打印机' }}
      </view>
      <view v-if="savedPrinter" class="test-button" :class="{ 'is-disabled': testing }" @click="testPrinter">
        {{ testing ? '正在测试...' : '测试已保存打印机' }}
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { onUnload } from '@dcloudio/uni-app'
import { ref } from 'vue'

const STORAGE_KEY = 'stock-printer-device'

interface ApiError {
  errMsg?: string
}

interface ApiCallbacks<TResult> {
  success?: (result: TResult) => void
  fail?: (error: ApiError) => void
}

interface PrinterDevice {
  deviceId: string
  name?: string
  localName?: string
}

interface BluetoothService {
  uuid: string
}

interface BluetoothCharacteristic {
  uuid: string
  properties: { write?: boolean; writeNoResponse?: boolean }
}

interface BluetoothRuntime {
  openBluetoothAdapter(callbacks: ApiCallbacks<{ errMsg?: string }>): void
  closeBluetoothAdapter(callbacks: ApiCallbacks<{ errMsg?: string }>): void
  startBluetoothDevicesDiscovery(callbacks: ApiCallbacks<{ errMsg?: string }> & { allowDuplicatesKey?: boolean }): void
  stopBluetoothDevicesDiscovery(callbacks: ApiCallbacks<{ errMsg?: string }>): void
  getBluetoothDevices(callbacks: ApiCallbacks<{ devices: PrinterDevice[] }>): void
  createBLEConnection(options: ApiCallbacks<{ errMsg?: string }> & { deviceId: string; timeout?: number }): void
  closeBLEConnection(options: ApiCallbacks<{ errMsg?: string }> & { deviceId: string }): void
  getBLEDeviceServices(options: ApiCallbacks<{ services: BluetoothService[] }> & { deviceId: string }): void
  getBLEDeviceCharacteristics(options: ApiCallbacks<{ characteristics: BluetoothCharacteristic[] }> & {
    deviceId: string
    serviceId: string
  }): void
}

type GlobalWithWechat = typeof globalThis & { wx?: BluetoothRuntime }

const scanning = ref(false)
const testing = ref(false)
const devices = ref<PrinterDevice[]>([])
const savedPrinter = ref<PrinterDevice | null>(loadSavedPrinter())

function loadSavedPrinter(): PrinterDevice | null {
  const stored = uni.getStorageSync(STORAGE_KEY) as unknown
  if (
    typeof stored === 'object'
    && stored !== null
    && typeof (stored as PrinterDevice).deviceId === 'string'
  ) {
    const printer = stored as PrinterDevice
    return printer.deviceId ? printer : null
  }
  return null
}

function callWechatApi<TResult>(invoke: (callbacks: ApiCallbacks<TResult>) => void): Promise<TResult> {
  return new Promise((resolve, reject) => {
    invoke({
      success: (result) => resolve(result),
      fail: (error) => reject(new Error(error.errMsg || '蓝牙操作失败')),
    })
  })
}

function getRuntime(): BluetoothRuntime {
  const runtime = (globalThis as GlobalWithWechat).wx
  if (!runtime) throw new Error('当前微信环境不支持蓝牙打印')
  return runtime
}

async function scanDevices() {
  if (scanning.value) return
  scanning.value = true
  devices.value = []
  try {
    const runtime = getRuntime()
    await callWechatApi((callbacks) => runtime.openBluetoothAdapter(callbacks))
    await callWechatApi((callbacks) =>
      runtime.startBluetoothDevicesDiscovery({
        allowDuplicatesKey: false,
        ...callbacks,
      }),
    )
    await new Promise((resolve) => setTimeout(resolve, 4000))
    const result = await callWechatApi<{ devices: PrinterDevice[] }>((callbacks) =>
      runtime.getBluetoothDevices(callbacks),
    )
    const unique = new Map<string, PrinterDevice>()
    for (const device of result.devices || []) {
      if (device.deviceId) unique.set(device.deviceId, device)
    }
    devices.value = Array.from(unique.values())
    if (!devices.value.length) uni.showToast({ title: '未发现蓝牙设备', icon: 'none' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '搜索蓝牙打印机失败',
      icon: 'none',
    })
  } finally {
    try {
      const runtime = getRuntime()
      await callWechatApi((callbacks) => runtime.stopBluetoothDevicesDiscovery(callbacks))
    } catch (error) {
      console.warn('停止蓝牙设备搜索失败', error)
    }
    scanning.value = false
  }
}

function selectPrinter(device: PrinterDevice) {
  const printer = {
    deviceId: device.deviceId,
    name: device.name || device.localName || '未命名打印机',
  }
  uni.setStorageSync(STORAGE_KEY, printer)
  savedPrinter.value = printer
  uni.showToast({ title: '打印机已保存', icon: 'success' })
}

function clearPrinter() {
  uni.removeStorageSync(STORAGE_KEY)
  savedPrinter.value = null
  uni.showToast({ title: '已清除保存的打印机', icon: 'none' })
}

async function testPrinter() {
  if (!savedPrinter.value || testing.value) return
  testing.value = true
  let connected = false
  const runtime = getRuntime()
  const deviceId = savedPrinter.value.deviceId
  try {
    await callWechatApi((callbacks) => runtime.openBluetoothAdapter(callbacks))
    await callWechatApi((callbacks) =>
      runtime.createBLEConnection({ deviceId, timeout: 10000, ...callbacks }),
    )
    connected = true
    const services = await callWechatApi<{ services: BluetoothService[] }>((callbacks) =>
      runtime.getBLEDeviceServices({ deviceId, ...callbacks }),
    )
    for (const service of services.services || []) {
      const characteristics = await callWechatApi<{ characteristics: BluetoothCharacteristic[] }>((callbacks) =>
        runtime.getBLEDeviceCharacteristics({ deviceId, serviceId: service.uuid, ...callbacks }),
      )
      if (characteristics.characteristics?.some((item) =>
        item.properties.write || item.properties.writeNoResponse,
      )) {
        uni.showToast({ title: '打印机连接正常', icon: 'success' })
        return
      }
    }
    throw new Error('未找到可写入的打印服务')
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '打印机连接失败',
      icon: 'none',
    })
  } finally {
    if (connected) {
      try {
        await callWechatApi((callbacks) => runtime.closeBLEConnection({ deviceId, ...callbacks }))
      } catch (error) {
        console.warn('关闭打印机连接失败', error)
      }
    }
    testing.value = false
  }
}

onUnload(() => {
  try {
    const runtime = getRuntime()
    callWechatApi((callbacks) => runtime.stopBluetoothDevicesDiscovery(callbacks)).catch(() => {})
  } catch (error) {
    console.warn('页面退出时停止蓝牙搜索失败', error)
  }
})
</script>

<style scoped>
.printer-settings-page {
  min-height: 100vh;
  padding: 24rpx;
  box-sizing: border-box;
  background: #f5f6f8;
}

.intro-card,
.section-card {
  padding: 28rpx;
  margin-bottom: 24rpx;
  border-radius: 20rpx;
  background: #fff;
  box-sizing: border-box;
}

.intro-title,
.intro-description,
.section-title,
.saved-state,
.device-count,
.printer-name,
.printer-id,
.select-label,
.empty-saved,
.empty-devices {
  display: block;
}

.intro-title,
.section-title {
  color: #1f2937;
  font-size: 32rpx;
  font-weight: 600;
}

.intro-description {
  margin-top: 12rpx;
  color: #6b7280;
  font-size: 26rpx;
  line-height: 1.6;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18rpx;
}

.saved-state,
.device-count {
  color: #2563eb;
  font-size: 24rpx;
}

.saved-printer,
.device-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 22rpx 0;
  border-top: 1rpx solid #eef0f3;
}

.printer-main {
  min-width: 0;
  flex: 1;
}

.printer-name {
  color: #1f2937;
  font-size: 28rpx;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.printer-id {
  margin-top: 8rpx;
  color: #9ca3af;
  font-size: 22rpx;
  word-break: break-all;
}

.clear-button,
.select-label {
  margin-left: 20rpx;
  color: #2563eb;
  font-size: 26rpx;
}

.empty-saved,
.empty-devices {
  padding: 28rpx 0 8rpx;
  color: #9ca3af;
  font-size: 26rpx;
  text-align: center;
  border-top: 1rpx solid #eef0f3;
}

.actions {
  padding-bottom: 30rpx;
}

.scan-button,
.test-button {
  height: 88rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 44rpx;
  font-size: 30rpx;
  font-weight: 500;
}

.scan-button {
  color: #fff;
  background: #2563eb;
}

.test-button {
  margin-top: 20rpx;
  color: #2563eb;
  background: #fff;
  border: 1rpx solid #2563eb;
}

.is-disabled {
  opacity: 0.55;
}
</style>
