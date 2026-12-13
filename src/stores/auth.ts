import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  createStockTenant,
  loginStockUser,
  type StockTenant,
  type StockUser,
} from '@/services/stock'

type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'error'

let loginRequest: Promise<void> | null = null

export const useAuthStore = defineStore('auth', () => {
  const status = ref<AuthStatus>('idle')
  const user = ref<StockUser | null>(null)
  const tenants = ref<StockTenant[]>([])
  const currentTenant = ref<StockTenant | null>(null)
  const isAuthenticated = computed(
    () => status.value === 'authenticated' && !!user.value,
  )

  async function silentLogin(): Promise<void> {
    if (isAuthenticated.value) {
      return
    }
    if (loginRequest) {
      return loginRequest
    }

    status.value = 'loading'
    loginRequest = (async () => {
      const result = await loginStockUser()
      if (!result.user?.openid || !Array.isArray(result.tenants)) {
        throw new Error('登录响应数据格式无效')
      }

      user.value = result.user
      tenants.value = result.tenants
      currentTenant.value = result.tenants[0] ?? null
      status.value = 'authenticated'
    })()

    try {
      await loginRequest
    } catch (error) {
      status.value = 'error'
      throw error
    } finally {
      loginRequest = null
    }
  }

  async function createTenant(name: string): Promise<StockTenant> {
    if (!isAuthenticated.value) {
      throw new Error('请先完成登录')
    }

    const result = await createStockTenant(name)
    if (!result.tenant?.tenantId) {
      throw new Error('创建租户响应数据格式无效')
    }

    tenants.value = [...tenants.value, result.tenant]
    currentTenant.value = result.tenant
    return result.tenant
  }

  function switchTenant(tenantId: string): void {
    const tenant = tenants.value.find((item) => item.tenantId === tenantId)
    if (!tenant) {
      throw new Error('租户不存在或当前账号无访问权限')
    }
    currentTenant.value = tenant
  }

  return {
    status,
    user,
    tenants,
    currentTenant,
    isAuthenticated,
    silentLogin,
    createTenant,
    switchTenant,
  }
})
