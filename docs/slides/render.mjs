// Xuất slides-5-10.html thành slide-5.png … slide-10.png và một file PDF.
// Chạy từ gốc repo: node docs/slides/render.mjs
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(join(here, '../../frontend/package.json'))
const { chromium } = require('@playwright/test')

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 })
  await page.goto(pathToFileURL(join(here, 'slides-5-10.html')).href)
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]))
  for (const slide of await page.locator('.slide').all()) {
    const id = await slide.getAttribute('id')
    await slide.screenshot({ path: join(here, id + '.png') })
    console.log('Đã tạo', id + '.png')
  }
  await page.addStyleTag({ content: '@page { size: 1920px 1080px; margin: 0 } body { background: none } .slide { margin: 0; break-after: page }' })
  await page.pdf({ path: join(here, 'MOCARE-SLIDES-5-10.pdf'), width: '1920px', height: '1080px', printBackground: true })
  console.log('Đã tạo MOCARE-SLIDES-5-10.pdf')
} finally {
  await browser.close()
}
