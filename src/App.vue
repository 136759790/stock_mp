<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'
import { cloudService } from '@/services/CloudService'

onLaunch(() => {
  console.info('口袋库管大师 launched')
  void cloudService.initCloud().catch((error: unknown) => {
    console.error('CloudBase 共享环境初始化失败', error)
  })
})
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

