import { expect, test, type Page } from '@playwright/test'
import { chooseQr, toggleUser } from './helpers'

const phone = (page: Page, name: string) => page.getByRole('region', { name: 'Máy ' + name, exact: true })
async function openAgent(page: Page, name = 'Mai', app?: string) {
  if (!await phone(page, name).isVisible()) await toggleUser(page, name)
  await phone(page, name).getByRole('button', { name: 'Về màn hình chính' }).click()
  if (app) await phone(page, name).getByRole('button', { name: app }).click()
  await phone(page, name).getByRole('button', { name: 'Mở Pay Agent' }).click()
  return phone(page, name)
}
/** Gửi câu và chờ lưu xong. Phải chờ từ trước khi bấm, vì yêu cầu lưu chạy rất nhanh. */
async function say(page: Page, name: string, text: string) {
  const saved = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/agent/chat'))
  await phone(page, name).getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill(text)
  await phone(page, name).getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  expect((await saved).status()).toBe(204)
}

test('chat, bill draft and receipt survive a reload and follow the person across screens', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  const mai = await openAgent(page)
  await say(page, 'Mai', 'Thống kê')
  await say(page, 'Mai', 'Tạo bill Ăn tối 360 nghìn, chia đều cho Lan và Cường')
  await openAgent(page, 'Mai', 'Tiền điện nước')
  await expect(mai.locator('.agent-turns .bubble')).toHaveText(['Thống kê', /^Tạo bill/]) // cùng một đoạn chat
  await mai.getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill('Chuyển tiền')
  await mai.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await chooseQr(mai)
  const saved = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/agent/chat'))
  await mai.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await saved

  await page.reload()
  await openAgent(page)
  await expect(mai.locator('.agent-turns .bubble')).toHaveText(['Thống kê', /^Tạo bill/, 'Chuyển tiền', 'Dùng mã Điện nước An Bình · 428.000 ₫'])
  await expect(mai.locator('.receipt:not(.bill-draft)')).toContainText('✓ Đã chuyển tiền')
  await expect(mai.locator('.receipt:not(.bill-draft)')).toContainText('Mã giao dịch: txn-')
  await page.screenshot({ path: info.outputPath('history-agent.png'), animations: 'disabled' })
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Thống kê') // nằm trong database
  // Bản nháp vẫn dùng được, và chỉ tạo một bill.
  const created = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/agent/chat'))
  await mai.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await expect(mai.locator('.bill-draft')).toContainText('✓ Đã tạo bill')
  await created
  await page.reload()
  await openAgent(page)
  await expect(mai.locator('.bill-draft')).toContainText('✓ Đã tạo bill')
  await expect(mai.getByRole('button', { name: 'Xác nhận tạo bill' })).toHaveCount(0)

  const lan = await openAgent(page, 'Lan')
  await expect(lan.getByText('Chào bạn, mình có thể giúp gì?')).toBeVisible() // người khác không thấy
  await expect(lan.locator('.agent-turns')).toHaveCount(0)
})

test('chat can be cleared, and restarting the demo removes it', async ({ page }) => {
  await page.goto('/')
  const mai = await openAgent(page)
  await say(page, 'Mai', 'Thống kê')
  const cleared = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/agent/chat'))
  await mai.getByRole('button', { name: 'Xóa đoạn chat' }).click()
  await cleared
  await page.reload()
  await openAgent(page)
  await expect(mai.locator('.agent-turns')).toHaveCount(0)
  await say(page, 'Mai', 'Thống kê')
  await page.getByRole('button', { name: 'Bắt đầu lại' }).click()
  await openAgent(page)
  await expect(mai.getByText('Chào bạn, mình có thể giúp gì?')).toBeVisible()
  await expect(mai.locator('.agent-turns')).toHaveCount(0)
})

test('a slow load never overwrites the saved chat', async ({ page }) => {
  await page.goto('/')
  await openAgent(page)
  await say(page, 'Mai', 'Thống kê')
  let failed = false
  await page.route('**/agent/chat', async route => {
    if (route.request().method() === 'GET' && !failed) { failed = true; return route.abort() } // lần đầu lỗi, sau 3 giây tự thử lại
    return route.continue()
  })
  await page.reload()
  const mai = await openAgent(page)
  await say(page, 'Mai', 'Ai còn nợ tôi?')
  await expect(mai.locator('.agent-turns .bubble')).toHaveText(['Thống kê', 'Ai còn nợ tôi?'])
  await page.reload()
  await openAgent(page)
  await expect(mai.locator('.agent-turns .bubble')).toHaveText(['Thống kê', 'Ai còn nợ tôi?'])
})

test('a failed save is shown and recovers on the next turn', async ({ page }) => {
  await page.goto('/')
  const mai = await openAgent(page)
  await page.route('**/agent/chat', route => route.request().method() === 'PUT' ? route.abort() : route.continue(), { times: 1 })
  await mai.getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill('Thống kê')
  await mai.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await expect(mai.getByRole('alert')).toContainText('Chưa lưu được đoạn chat')
  await say(page, 'Mai', 'Ai còn nợ tôi?')
  await expect(mai.getByRole('alert')).toHaveCount(0)
  await page.reload()
  await openAgent(page)
  await expect(mai.locator('.agent-turns .bubble')).toHaveText(['Thống kê', 'Ai còn nợ tôi?'])
})
