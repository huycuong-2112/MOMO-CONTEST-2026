// Tạo docs/HUONG-DAN-SU-DUNG.pdf (đúng 1 trang A4) từ HUONG-DAN-SU-DUNG.html.
// Chạy từ gốc repo, sau khi đã "npm ci" trong frontend/ và cài Chromium của Playwright:
//   node docs/guide/make-pdf.mjs
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(join(here, '../../frontend/package.json'))
const { chromium } = require('@playwright/test')

const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.goto(pathToFileURL(join(here, 'HUONG-DAN-SU-DUNG.html')).href)
  await page.evaluate(() => document.fonts.ready)
  const overflow = await page.evaluate(() => {
    const box = document.querySelector('.page')
    return box.scrollHeight - box.clientHeight
  })
  if (overflow > 0) throw new Error(`Nội dung dài hơn 1 trang A4 ${overflow}px. Hãy rút gọn.`)
  const out = resolve(here, '../HUONG-DAN-SU-DUNG.pdf')
  await page.pdf({ path: out, format: 'A4', printBackground: true, pageRanges: '1' })
  console.log('Đã tạo', out)
} finally {
  await browser.close()
}
