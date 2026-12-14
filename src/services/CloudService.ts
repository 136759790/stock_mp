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
  uploadFile(options: {
    cloudPath: string
    filePath: string
  }): Promise<{ fileID: string }>
  getTempFileURL(options: {
    fileList: string[]
  }): Promise<{ fileList: Array<{ fileID: string; tempFileURL: string }> }>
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
    await this.withTimeout(this.getSharedCloud(), 10000, 'CloudBase 初始化超时')
  }

  async callFunction<TResult, TData extends Record<string, unknown> = Record<string, unknown>>(
    name: string,
    data: TData,
  ): Promise<TResult> {
    if (!name.trim()) {
      throw new Error('云函数名称不能为空')
    }

    const cloud = await this.getSharedCloud()
    const response = await this.withTimeout(
      cloud.callFunction<TData, TResult>({ name, data }),
      15000,
      `云函数 ${name} 请求超时`,
    )
    return response.result
  }

  async uploadFile(cloudPath: string, filePath: string): Promise<string> {
    if (!cloudPath.trim() || !filePath.trim()) {
      throw new Error('头像云存储参数无效')
    }

    const cloud = await this.getSharedCloud()
    if (typeof cloud.uploadFile !== 'function') {
      throw new Error('当前微信运行环境不支持云存储上传')
    }
    const response = await this.withTimeout(
      cloud.uploadFile({ cloudPath, filePath }),
      30000,
      '头像上传超时',
    )
    if (!response.fileID) {
      throw new Error('头像上传后未返回文件 ID')
    }
    return response.fileID
  }

  async getTempFileURL(fileID: string): Promise<string> {
    if (!fileID.startsWith('cloud://')) {
      return fileID
    }
    const cloud = await this.getSharedCloud()
    if (typeof cloud.getTempFileURL !== 'function') {
      throw new Error('当前微信运行环境不支持云存储头像读取')
    }
    const response = await this.withTimeout(
      cloud.getTempFileURL({ fileList: [fileID] }),
      15000,
      '头像读取超时',
    )
    return response.fileList[0]?.tempFileURL || ''
  }

  private withTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    timeoutMessage: string,
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs)
    })

    return Promise.race([promise, timeout]).finally(() => {
      if (timer !== undefined) {
        clearTimeout(timer)
      }
    })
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
