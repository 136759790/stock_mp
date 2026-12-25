import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  createStockTenant,
  loginStockUser,
  syncStockProfile,
  updateStockTenant,
  type StockTenant,
  type StockUser,
} from '@/services/stock'
import { cloudService } from '@/services/CloudService'

type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'error'

let loginRequest: Promise<void> | null = null
const AUTH_CACHE_KEY = 'stock_auth_cache'

interface AuthCache {
  user: StockUser
  tenants: StockTenant[]
  currentTenantId: string
  profileName: string
  profileAvatarUrl: string
  profilePhone: string
}

function loadAuthCache(): AuthCache | null {
  try {
    const cached = uni.getStorageSync(AUTH_CACHE_KEY) as Partial<AuthCache> | null
    if (
      !cached?.user?.openid ||
      !Array.isArray(cached.tenants)
    ) {
      return null
    }
    return cached as AuthCache
  } catch {
    return null
  }
}

export const useAuthStore = defineStore('auth', () => {
  const cachedAuth = loadAuthCache()
  const status = ref<AuthStatus>('idle')
  const user = ref<StockUser | null>(cachedAuth?.user ?? null)
  const tenants = ref<StockTenant[]>(cachedAuth?.tenants ?? [])
  const profileName = ref(cachedAuth?.profileName ?? '')
  const profileAvatarUrl = ref(cachedAuth?.profileAvatarUrl ?? '')
  const profileAvatarTempUrl = ref('')
  const profilePhone = ref(cachedAuth?.profilePhone ?? '')
  const tenantAvatarTempUrls = ref<Record<string, string>>({})
  const currentTenant = ref<StockTenant | null>(
    cachedAuth?.tenants.find(
      (tenant) => tenant.tenantId === cachedAuth.currentTenantId,
    ) ?? cachedAuth?.tenants[0] ?? null,
  )
  if (cachedAuth) {
    status.value = 'authenticated'
  }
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
      const cachedTenantId = loadAuthCache()?.currentTenantId
      currentTenant.value =
        result.tenants.find(
          (tenant) => tenant.tenantId === cachedTenantId,
        ) ??
        result.tenants[0] ??
        null
      profileName.value = result.user.profileName || profileName.value
      profileAvatarUrl.value =
        result.user.profileAvatarFileId || profileAvatarUrl.value
      profilePhone.value = result.user.profilePhone || profilePhone.value
      status.value = 'authenticated'
      saveAuthCache()
      void resolveProfileAvatarTempUrl()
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

  async function refreshSession(): Promise<void> {
    if (loginRequest) {
      await loginRequest
      return
    }

    loginRequest = (async () => {
      const result = await loginStockUser()
      if (!result.user?.openid || !Array.isArray(result.tenants)) {
        throw new Error('登录响应数据格式无效')
      }

      const selectedTenantId =
        currentTenant.value?.tenantId ||
        loadAuthCache()?.currentTenantId ||
        ''
      user.value = result.user
      tenants.value = result.tenants
      currentTenant.value =
        result.tenants.find(
          (tenant) => tenant.tenantId === selectedTenantId,
        ) ?? result.tenants[0] ?? null
      profileName.value = result.user.profileName || profileName.value
      profileAvatarUrl.value =
        result.user.profileAvatarFileId || profileAvatarUrl.value
      profilePhone.value = result.user.profilePhone || profilePhone.value
      status.value = 'authenticated'
      saveAuthCache()
      void resolveProfileAvatarTempUrl()
    })()

    try {
      await loginRequest
    } finally {
      loginRequest = null
    }
  }

  function saveAuthCache(): void {
    if (!user.value) {
      return
    }
    uni.setStorageSync(AUTH_CACHE_KEY, {
      user: user.value,
      tenants: tenants.value,
      currentTenantId: currentTenant.value?.tenantId ?? '',
      profileName: profileName.value,
      profileAvatarUrl: profileAvatarUrl.value,
      profilePhone: profilePhone.value,
    } satisfies AuthCache)
  }

  function syncWechatProfile(name: string, avatarUrl: string): void {
    profileName.value = name.trim() || '微信用户'
    profileAvatarUrl.value = avatarUrl
    saveAuthCache()
  }

  async function syncWechatProfileFromWechat(
    name: string,
    avatarUrl: string,
  ): Promise<void> {
    const nickName = name.trim()
    if (!nickName || !avatarUrl) {
      throw new Error('微信头像或昵称获取失败')
    }

    if (!isAuthenticated.value) {
      await silentLogin()
    }
    if (!user.value?.userId) {
      throw new Error('登录状态无效，请重试')
    }

    const download = await uni.downloadFile({
      url: avatarUrl,
      timeout: 15000,
    })
    if (download.statusCode !== 200) {
      throw new Error('微信头像下载失败')
    }

    const avatarFileId = await cloudService.uploadFile(
      `st/avatar/${user.value.userId}.png`,
      download.tempFilePath,
    )
    const result = await syncStockProfile(nickName, avatarFileId)

    user.value = result.user
    tenants.value = result.tenants
    const selectedTenantId =
      currentTenant.value?.tenantId ||
      loadAuthCache()?.currentTenantId ||
      ''
    currentTenant.value =
      result.tenants.find((tenant) => tenant.tenantId === selectedTenantId) ??
      result.tenants[0] ??
      null
    status.value = 'authenticated'
    profileName.value = nickName
    profilePhone.value = result.user.profilePhone || profilePhone.value
    profileAvatarUrl.value = avatarFileId
    saveAuthCache()
    await resolveProfileAvatarTempUrl()
  }

  async function syncWechatProfileFromLocal(
    name: string,
    avatarTempPath: string,
    phone?: string,
  ): Promise<void> {
    const nickName = name.trim()
    if (!nickName || !avatarTempPath) {
      throw new Error('微信头像或昵称获取失败')
    }

    if (!isAuthenticated.value) {
      await silentLogin()
    }
    if (!user.value?.userId) {
      throw new Error('登录状态无效，请重试')
    }

    const avatarFileId = avatarTempPath.startsWith('cloud://')
      ? avatarTempPath
      : await cloudService.uploadFile(
          `st/avatar/${user.value.userId}.png`,
          avatarTempPath,
        )
    const result = await syncStockProfile(nickName, avatarFileId, phone)

    user.value = result.user
    tenants.value = result.tenants
    const selectedTenantId =
      currentTenant.value?.tenantId ||
      loadAuthCache()?.currentTenantId ||
      ''
    currentTenant.value =
      result.tenants.find((tenant) => tenant.tenantId === selectedTenantId) ??
      result.tenants[0] ??
      null
    status.value = 'authenticated'
    profileName.value = nickName
    profileAvatarUrl.value = avatarFileId
    profilePhone.value = result.user.profilePhone ?? phone ?? profilePhone.value
    profileAvatarTempUrl.value = avatarTempPath
    saveAuthCache()
  }

  async function resolveProfileAvatarTempUrl(): Promise<void> {
    if (!profileAvatarUrl.value) {
      profileAvatarTempUrl.value = ''
      return
    }
    try {
      profileAvatarTempUrl.value = await cloudService.getTempFileURL(
        profileAvatarUrl.value,
      )
    } catch (error) {
      console.warn('解析个人头像临时地址失败', error)
    }
  }

  async function resolveTenantAvatarTempUrls(): Promise<void> {
    await Promise.all(
      tenants.value.map(async (tenant) => {
        const fileId = tenant.tenantAvatarFileId
        if (!fileId) {
          tenantAvatarTempUrls.value[tenant.tenantId] = ''
          return
        }
        try {
          tenantAvatarTempUrls.value[tenant.tenantId] =
            await cloudService.getTempFileURL(fileId)
        } catch (error) {
          console.warn('解析空间头像临时地址失败', error)
          tenantAvatarTempUrls.value[tenant.tenantId] = ''
        }
      }),
    )
  }

  if (profileAvatarUrl.value) {
    void resolveProfileAvatarTempUrl()
  }

  async function syncProfileName(name: string, phone?: string): Promise<void> {
    const nickName = name.trim()
    if (!nickName || nickName.length > 20) {
      throw new Error('请输入 1 至 20 个字符的姓名')
    }
    if (!isAuthenticated.value) {
      await silentLogin()
    }
    if (!user.value?.userId) {
      throw new Error('登录状态无效，请重试')
    }

    const result = await syncStockProfile(nickName, undefined, phone)
    user.value = result.user
    tenants.value = result.tenants
    profileName.value = nickName
    profilePhone.value = result.user.profilePhone ?? phone ?? profilePhone.value
    saveAuthCache()
  }

  async function createTenant(
    name: string,
    locationManagementEnabled = false,
  ): Promise<StockTenant> {
    if (!isAuthenticated.value) {
      throw new Error('请先完成登录')
    }

    const result = await createStockTenant(name, locationManagementEnabled)
    if (!result.tenant?.tenantId) {
      throw new Error('创建租户响应数据格式无效')
    }

    tenants.value = [...tenants.value, result.tenant]
    currentTenant.value = result.tenant
    saveAuthCache()
    await resolveTenantAvatarTempUrls()
    return result.tenant
  }

  async function updateTenant(
    name: string,
    tenantAvatarFileId?: string,
  ): Promise<StockTenant> {
    if (!isAuthenticated.value) {
      throw new Error('请先完成登录')
    }
    const tenantId = currentTenant.value?.tenantId
    if (!tenantId) {
      throw new Error('请先选择租户')
    }

    const result = await updateStockTenant(tenantId, name, tenantAvatarFileId)
    if (!result.tenant?.tenantId) {
      throw new Error('更新租户响应数据格式无效')
    }

    tenants.value = tenants.value.map((tenant) =>
      tenant.tenantId === tenantId ? result.tenant : tenant,
    )
    currentTenant.value = result.tenant
    saveAuthCache()
    await resolveTenantAvatarTempUrls()
    return result.tenant
  }

  function switchTenant(tenantId: string): void {
    const tenant = tenants.value.find((item) => item.tenantId === tenantId)
    if (!tenant) {
      throw new Error('租户不存在或当前账号无访问权限')
    }
    currentTenant.value = tenant
    saveAuthCache()
  }

  return {
    status,
    user,
    tenants,
    currentTenant,
    isAuthenticated,
    silentLogin,
    refreshSession,
    profileName,
    profileAvatarUrl,
    profileAvatarTempUrl,
    tenantAvatarTempUrls,
    profilePhone,
    syncWechatProfile,
    syncWechatProfileFromWechat,
    syncWechatProfileFromLocal,
    syncProfileName,
    resolveTenantAvatarTempUrls,
    createTenant,
    updateTenant,
    switchTenant,
  }
})
