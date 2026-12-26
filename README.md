# 口袋库管大师

基于 uni-app、Vue 3、TypeScript 和 Vant Weapp 的微信库存管理小程序。后台复用其他项目已有的 CloudBase 环境，由云函数和文档型数据库提供服务。

## 开发

```sh
npm install
npm run wx
```

`npm run wx` 启动微信小程序开发编译模式。使用微信开发者工具打开 `dist/dev/mp-weixin`。项目已配置微信小程序 AppID `wx0237e111fe4b9779`；发布前运行 `npm run build:mp-weixin`。

注意：npm 自定义脚本需要通过 `npm run <脚本名>` 调用，因此应使用 `npm run wx`；`npm wx` 不是 npm 支持的脚本调用方式。

## 后端

本项目使用既有 CloudBase 项目作为后台，不单独创建 uniCloud 服务空间。库存业务通过 CloudBase 云函数访问文档型数据库；小程序客户端不直接读写数据库。开发或部署前，需配置对应的 CloudBase 环境，并确认云函数及数据库权限已允许当前小程序使用。CloudBase 环境、云函数和数据库结构由后台项目维护。

共享云环境通过 [CloudService.ts](./src/services/CloudService.ts) 初始化，业务服务使用 `cloudService.callFunction` 调用云函数。

云函数源码位于本项目的 `cloudfunctions/stock`，微信小程序编译时会复制到编译产物的 `cloudfunctions/stock`，并配置微信开发者工具的云函数根目录。导入编译产物后，可在微信开发者工具中手动部署 `stock` 到共享 CloudBase 环境 `cloud1-d8g211tvdcd31f789`。`cloudfunctions/stock/config.json` 声明了生成单据小程序码所需的 `wxacode.getUnlimited` 开放接口权限；部署 `stock` 时需一并上传该配置，否则打印三联单会报 `-604101` 权限错误。首次部署前需创建文档集合 `st_users`、`st_login_logs`、`st_tenants`、`st_members`、`st_products`、`st_groups`、`st_stock_records` 和 `st_stock_batches`，并设置为仅云函数访问。商品数据存储在 `st_products`，至少包含 `tenantId`、`name`、`createdBy`、`createdByName`、`quantity`、`createdAt` 和 `updatedAt` 字段；出入库单据统一存储在 `st_stock_records`，通过 `type` 字段区分入库和出库。所有包含 `createdBy` 的记录也保存 `createdByName`。所有时间戳字段使用 Unix 毫秒数；仅日期字段（如单据日期、生产日期、到期日期）使用 `YYYY-MM-DD` 格式。

## Vant

微信端使用官方 `@vant/weapp` 小程序组件，源码位于 `src/wxcomponents/vant`；页面通过 `pages.json` 的 `usingComponents` 引用。该组件库是微信原生自定义组件，不是仅用于 H5 的 `vant` Vue 组件。

