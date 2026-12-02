// Ghép ảnh chụp màn hình trong docs/images thành banner và storyboard cho README.
// Chạy từ gốc repo: node docs/figures/showcase.mjs
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const images = join(here, '../images')
const require = createRequire(join(here, '../../frontend/package.json'))
const { chromium } = require('@playwright/test')
const font = pathToFileURL(require.resolve('@fontsource-variable/inter/index.css')).href
const brand = pathToFileURL(join(here, '../brand/assets/mocare-app-icon.svg')).href
const img = name => pathToFileURL(join(images, name + '.png')).href

const base = `
  * { box-sizing: border-box; margin: 0; }
  body { font-family: "Inter Variable", Inter, sans-serif; color: #1d1d1f; background: #fff; }
  .phone { width: 283px; border-radius: 40px; box-shadow: 0 24px 48px -18px rgba(76, 0, 46, .35), 0 2px 6px rgba(0,0,0,.08); display: block; }
`

const hero = `
<div class="hero">
  <div class="copy">
    <span class="badge">MoMo Tech Contest 2026</span>
    <h1><img class="mark" src="${brand}" alt="">MoCare</h1>
    <p class="lead">Trợ lý AI cho thanh toán nhóm. Nói một câu để chia bill, trả tiền theo mã QR đang hiện trên màn hình, hỏi ai còn nợ mình.</p>
    <ul>
      <li><b>Trợ lý thanh toán:</b> thanh toán trực tiếp mã QR trên màn hình</li>
      <li><b>Tự động tạo hóa đơn nhóm:</b> nói một câu, AI chia tiền</li>
      <li><b>Trợ lý quản lý thu chi:</b> hỏi ai còn nợ mình, mình còn nợ ai</li>
    </ul>
  </div>
  <div class="phones">
    <img class="phone side" src="${img('agent-bill-draft')}">
    <img class="phone mid" src="${img('agent-transfer-confirm')}">
    <img class="phone side" src="${img('agent-amount-mismatch')}">
  </div>
</div>
<style>
  .hero { width: 1600px; height: 760px; padding: 0 80px; display: flex; align-items: center; gap: 40px;
    background: radial-gradient(900px 600px at 85% 30%, #fbe3ef 0%, rgba(251,227,239,0) 70%), linear-gradient(180deg, #fff8fb, #fff); }
  .copy { width: 600px; flex: none; }
  .badge { display: inline-block; font-size: 15px; font-weight: 700; letter-spacing: .6px; color: #a50064; background: #fbe3ef; border-radius: 99px; padding: 8px 16px; }
  h1 { font-size: 92px; letter-spacing: -3px; margin: 22px 0 18px; line-height: 1; display: flex; align-items: center; gap: 22px; }
  h1 .mark { width: 96px; height: 96px; }
  .lead { font-size: 24px; line-height: 1.45; color: #4b4b52; }
  ul { list-style: none; padding: 0; margin-top: 30px; display: grid; gap: 14px; }
  li { font-size: 19px; color: #4b4b52; padding-left: 34px; position: relative; }
  li::before { content: "✓"; position: absolute; left: 0; top: -1px; width: 22px; height: 22px; border-radius: 6px; background: #a50064; color: #fff; font-size: 14px; font-weight: 800; display: grid; place-items: center; }
  li b { color: #1d1d1f; }
  .phones { flex: 1; display: flex; justify-content: center; align-items: center; }
  .phone.side { width: 250px; opacity: .97; }
  .phone.mid { width: 300px; margin: 0 -28px; position: relative; z-index: 1; }
</style>`

function story(steps) {
  return `
<div class="story">
  ${steps.map(([image, title, text], i) => `
    <figure>
      <img class="phone" src="${img(image)}">
      <figcaption><span class="n">${i + 1}</span><b>${title}</b><span class="t">${text}</span></figcaption>
    </figure>${i < steps.length - 1 ? '<div class="arrow">→</div>' : ''}`).join('')}
</div>
<style>
  .story { width: 1600px; padding: 56px 48px 48px; display: flex; align-items: flex-start; justify-content: center; gap: 10px; background: linear-gradient(180deg, #fff8fb, #fff); }
  figure { width: 320px; display: flex; flex-direction: column; align-items: center; }
  .arrow { align-self: center; margin-top: -120px; font-size: 34px; color: #c6a3b6; width: 30px; text-align: center; }
  figcaption { margin-top: 26px; text-align: center; display: grid; justify-items: center; gap: 6px; }
  .n { width: 30px; height: 30px; border-radius: 50%; background: #a50064; color: #fff; font-weight: 700; font-size: 15px; display: grid; place-items: center; }
  figcaption b { font-size: 21px; letter-spacing: -.2px; }
  .t { font-size: 16px; color: #5f5f66; line-height: 1.45; max-width: 290px; }
</style>`
}

const pages = {
  'showcase-hero': hero,
  'story-bill': story([
    ['agent-bill-draft', 'Nói để tạo bill', 'MoCare lập bản nháp, chưa xác nhận thì chưa lưu'],
    ['message-bill-link', 'Gửi link qua Tin nhắn', 'Người nhận bấm Mở hóa đơn ngay trong chat'],
    ['bill-share', 'Mỗi người một mã QR', 'Chọn phần của mình để ghi nợ hoặc trả'],
    ['agent-wallet-answer', 'Hỏi ai còn nợ', 'Trả lời từ dữ liệu của chính người đang dùng máy'],
  ]),
  'story-qr': story([
    ['agent-qr-choice', 'Quét màn hình', 'MoCare tìm mã QR đang hiện và chờ bạn chọn'],
    ['agent-transfer-confirm', 'Kiểm tra rồi xác nhận', 'Người nhận, phần đang trả và số tiền ghi rõ'],
    ['agent-transfer-done', 'Biên lai trong chat', 'Bill và số dư cập nhật, gửi lại không trừ hai lần'],
  ]),
  'story-safety': story([
    ['agent-amount-mismatch', 'Số tiền không khớp', 'Nói 200k nhưng QR ghi 428k: không tạo giao dịch'],
    ['agent-refuse-self', 'Không tự trả cho mình', 'Chủ bill nhắn trả tiền thì MoCare giải thích và dừng'],
  ]),
}

const folder = mkdtempSync(join(tmpdir(), 'pay-agent-figures-'))
const temp = join(folder, 'page.html')
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1600, height: 900 } })
  for (const [name, body] of Object.entries(pages)) {
    // Mở bằng file:// để trang được tải ảnh và font trên ổ đĩa.
    writeFileSync(temp, `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${font}"><style>${base}</style></head><body>${body}</body></html>`)
    await page.goto(pathToFileURL(temp).href)
    await page.evaluate(() => Promise.all([document.fonts.load('700 16px "Inter Variable"', 'Việt'), document.fonts.ready, ...[...document.images].map(i => i.decode())]))
    await page.locator('body > div').first().screenshot({ path: join(images, name + '.png') })
    console.log('Đã tạo', name + '.png')
  }
} finally {
  await browser.close()
  rmSync(folder, { recursive: true, force: true })
}
