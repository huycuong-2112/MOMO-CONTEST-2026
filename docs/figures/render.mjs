// Xuất docs/figures/svg/*.svg thành docs/images/*.png (độ phân giải gấp đôi), dùng font Inter của frontend.
// Chạy từ gốc repo sau "python3 docs/figures/make_figures.py":  node docs/figures/render.mjs
import { createRequire } from 'node:module'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(join(here, '../../frontend/package.json'))
const { chromium } = require('@playwright/test')
const font = pathToFileURL(require.resolve('@fontsource-variable/inter/index.css')).href

const folder = mkdtempSync(join(tmpdir(), 'pay-agent-figures-'))
const temp = join(folder, 'page.html')
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ deviceScaleFactor: 2 })
  for (const file of readdirSync(join(here, 'svg')).filter(name => name.endsWith('.svg'))) {
    const svg = readFileSync(join(here, 'svg', file), 'utf8')
    // Mở bằng file:// để trang được tải font trên ổ đĩa.
    writeFileSync(temp, `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${font}">
      <style>body{margin:0;background:#fff}svg{display:block}</style></head><body>${svg}</body></html>`)
    await page.goto(pathToFileURL(temp).href)
    await page.evaluate(async () => { await document.fonts.load('700 16px "Inter Variable"', 'Việt'); await document.fonts.ready })
    const out = join(here, '../images', file.replace('.svg', '.png'))
    await page.locator('svg').first().screenshot({ path: out })
    console.log('Đã tạo', out)
  }
} finally {
  await browser.close()
  rmSync(folder, { recursive: true, force: true })
}
