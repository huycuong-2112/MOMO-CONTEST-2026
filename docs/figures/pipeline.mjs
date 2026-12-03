// Xuất system-pipeline.html thành docs/images/fig-system-architecture.png.
// Chạy từ gốc repo: node docs/figures/pipeline.mjs
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(join(here, '../../frontend/package.json'))
const { chromium } = require('@playwright/test')

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, deviceScaleFactor: 1.5 })
  await page.goto(pathToFileURL(join(here, 'system-pipeline.html')).href)
  await page.evaluate(() => document.fonts.ready)
  await page.locator('#canvas').screenshot({ path: join(here, '../images/fig-system-architecture.png') })
  console.log('Đã tạo fig-system-architecture.png')
} finally {
  await browser.close()
}
