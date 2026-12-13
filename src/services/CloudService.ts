interface CloudServiceOptions {
  resourceAppId: string
  resourceEnv: string
}

interface CloudFunctionResponse<TResult> {
  result: TResult
}

interface SharedCloudInstance {
  init(): Promise<void>
  callFunction<TData extends Record<string, unknown>, TResult>(options: {
    name: string
    data: TData
  }): Promise<CloudFunctionResponse<TResult>>
}

interface WechatCloudApi {
  Cloud?: new (options: {
    resourceAppid: string
    resourceEnv: string
  }) => SharedCloudInstance
}

interface WechatRuntime {
  cloud?: WechatCloudApi
}

type RuntimeWithWechat = typeof globalThis & {
  wx?: WechatRuntime
}

export class CloudService {
  private sharedCloud: SharedCloudInstance | null = null
  private initialization: Promise<SharedCloudInstance> | null = null

  constructor(private readonly options: CloudServiceOptions) {
    if (!options.resourceAppId || !options.resourceEnv) {
      throw new Error('CloudBase 共享云环境配置不完整')
    }
  }

  async initCloud(): Promise<void> {
    await this.getSharedCloud()
  }

  async callFunction<TResult, TData extends Record<string, unknown> = Record<string, unknown>>(
    name: string,
    data: TData,
  ): Promise<TResult> {
    if (!name.trim()) {
      throw new Error('云函数名称不能为空')
    }

    const cloud = await this.getSharedCloud()
    const response = await cloud.callFunction<TData, TResult>({ name, data })
    return response.result
  }

  private async getSharedCloud(): Promise<SharedCloudInstance> {
    if (this.sharedCloud) {
      return this.sharedCloud
    }

    if (!this.initialization) {
      this.initialization = this.createSharedCloud()
    }

    try {
      const cloud = await this.initialization
      this.sharedCloud = cloud
      return cloud
    } catch (error) {
      this.initialization = null
      throw error
    }
  }

  private async createSharedCloud(): Promise<SharedCloudInstance> {
    const runtime = (globalThis as RuntimeWithWechat).wx
    const Cloud = runtime?.cloud?.Cloud
    if (!Cloud) {
      throw new Error('当前运行环境不支持微信共享云环境 API wx.cloud.Cloud')
    }

    const cloud = new Cloud({
      resourceAppid: this.options.resourceAppId,
      resourceEnv: this.options.resourceEnv,
    })
    await cloud.init()
    return cloud
  }
}

export const cloudService = new CloudService({
  resourceAppId: 'wx1ba1ac66347135d6',
  resourceEnv: 'cloud1-d8g211tvdcd31f789',
})
