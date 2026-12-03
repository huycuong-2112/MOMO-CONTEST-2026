// Tạo docs/HUONG-DAN-SU-DUNG.pdf từ HUONG-DAN-SU-DUNG.html. BTC yêu cầu tối đa 1 trang A4.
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
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]))
  const overflow = await page.evaluate(() => [...document.querySelectorAll('.page')]
    .map((box, i) => [i + 1, box.scrollHeight - box.clientHeight]).filter(([, extra]) => extra > 0))
  if (overflow.length) throw new Error('Nội dung tràn trang A4: ' + overflow.map(([n, px]) => `trang ${n} thừa ${px}px`).join(', ') + '. Hãy rút gọn.')
  const pages = await page.locator('.page').count()
  if (pages !== 1) throw new Error(`Hướng dẫn phải đúng 1 trang A4, đang có ${pages} trang.`)
  const out = resolve(here, '../HUONG-DAN-SU-DUNG.pdf')
  await page.pdf({ path: out, format: 'A4', printBackground: true, pageRanges: '1' })
  console.log('Đã tạo', out)
} finally {
  await browser.close()
}
