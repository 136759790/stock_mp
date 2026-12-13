const { defineConfig } = require('vite')
const fs = require('node:fs')
const path = require('node:path')
const uni = require('@dcloudio/vite-plugin-uni').default

const stockFunctionSource = path.resolve(__dirname, 'cloudfunctions/stock')

const copyStockFunction = {
  name: 'copy-stock-cloud-function',
  apply: 'build',
  writeBundle(outputOptions) {
    if (!outputOptions.dir) {
      return
    }

    const outputDir = path.resolve(outputOptions.dir)
    const functionOutput = path.join(outputDir, 'cloudfunctions', 'stock')
    fs.cpSync(stockFunctionSource, functionOutput, { recursive: true })

    const projectConfigPath = path.join(outputDir, 'project.config.json')
    if (fs.existsSync(projectConfigPath)) {
      const projectConfig = JSON.parse(fs.readFileSync(projectConfigPath, 'utf8'))
      projectConfig.cloudfunctionRoot = 'cloudfunctions/'
      fs.writeFileSync(projectConfigPath, `${JSON.stringify(projectConfig, null, 2)}\n`)
    }
  },
}

module.exports = defineConfig({
  plugins: [uni(), copyStockFunction],
})

