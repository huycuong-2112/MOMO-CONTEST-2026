import { expect, test, type Page } from '@playwright/test'
import { addUser, toggleUser } from './helpers'

const phone = (page: Page, name: string) => page.getByRole('region', { name: 'Máy ' + name, exact: true })
const open = (page: Page, name: string) => phone(page, name).getByRole('button', { name: 'Mở Pay Agent' }).click()
const close = (page: Page, name: string) => phone(page, name).getByRole('button', { name: 'Đóng Pay Agent' }).click()
const hints = (page: Page, name: string) => phone(page, name).getByRole('button', { name: /^(Thử QR trên màn hình này|Quét mã QR trên màn hình|Đưa ảnh QR vào|Lấy link bill vừa tạo)$/ })
const input = (page: Page, name: string) => phone(page, name).getByRole('textbox', { name: 'Nhắn Pay Agent' })
async function say(page: Page, name: string, text: string) {
  await input(page, name).fill(text)
  await phone(page, name).getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await expect(phone(page, name).locator('.agent-turns .bubble.mine').last()).toHaveText(text)
}

test('hints show once per phone, then stay hidden until the demo restarts', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await addUser(page, { name: 'Hùng' })
  await toggleUser(page, 'Mai')
  await open(page, 'Mai')
  await expect(hints(page, 'Mai')).toHaveCount(3)
  await page.screenshot({ path: info.outputPath('hints-first.png'), animations: 'disabled' })
  await say(page, 'Mai', 'Số dư của tôi')
  await expect(phone(page, 'Mai').locator('.agent-reply')).toContainText('Số dư ví của Mai')
  await expect(hints(page, 'Mai')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('hints-after.png'), animations: 'disabled' })

  // Xóa đoạn chat vẫn dùng được, và không làm gợi ý hiện lại.
  const clear = phone(page, 'Mai').getByRole('button', { name: 'Xóa đoạn chat' })
  await clear.click()
  await expect(phone(page, 'Mai').locator('.agent-turns')).toHaveCount(0)
  await expect(clear).toHaveCount(0)
  await expect(hints(page, 'Mai')).toHaveCount(0)
  // Áp dụng cho cả khay ở màn có mã QR.
  await phone(page, 'Mai').getByRole('button', { name: 'Về màn hình chính' }).click()
  await phone(page, 'Mai').getByRole('button', { name: 'Tiền điện nước' }).click()
  await open(page, 'Mai')
  await expect(input(page, 'Mai')).toBeVisible()
  await expect(hints(page, 'Mai')).toHaveCount(0)

  // Máy khác tính riêng. Chỉ mở rồi đóng cũng tính là đã xem.
  await toggleUser(page, 'Lan')
  await open(page, 'Lan')
  await expect(hints(page, 'Lan')).toHaveCount(3)
  await close(page, 'Lan')
  await open(page, 'Lan')
  await expect(input(page, 'Lan')).toBeVisible()
  await expect(hints(page, 'Lan')).toHaveCount(0)

  await page.reload()
  for (const name of ['Mai', 'Lan']) {
    await toggleUser(page, name)
    await open(page, name)
    await expect(input(page, name)).toBeVisible()
    await expect(hints(page, name)).toHaveCount(0)
  }

  // Bắt đầu lại thì mỗi máy hiện lại một lần, kể cả người dùng được giữ lại.
  await page.getByRole('button', { name: 'Bắt đầu lại' }).click()
  await expect(page.locator('section.device')).toHaveCount(0)
  for (const name of ['Mai', 'Lan', 'Hùng']) {
    await toggleUser(page, name)
    await open(page, name)
    await expect(hints(page, name)).toHaveCount(3)
    await close(page, name)
    await open(page, name)
    await expect(hints(page, name)).toHaveCount(0)
    await toggleUser(page, name)
  }
})

test('hints stay hidden after a reload while the tray is open, or after a failed message', async ({ page }) => {
  await page.goto('/')
  await toggleUser(page, 'Mai')
  await open(page, 'Mai')
  await expect(hints(page, 'Mai')).toHaveCount(3)
  await page.reload()
  await toggleUser(page, 'Mai')
  await open(page, 'Mai')
  await expect(input(page, 'Mai')).toBeVisible()
  await expect(hints(page, 'Mai')).toHaveCount(0)

  await toggleUser(page, 'Lan')
  await open(page, 'Lan')
  await expect(hints(page, 'Lan')).toHaveCount(3)
  await page.route('**/agent/messages', route => route.abort())
  await input(page, 'Lan').fill('Chào')
  await phone(page, 'Lan').getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await expect(phone(page, 'Lan').getByRole('alert')).toContainText('Không kết nối được máy chủ')
  await expect(hints(page, 'Lan')).toHaveCount(0)
})

test('hints still hide when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    const { getItem, setItem } = Storage.prototype
    const blocked = (key: string) => { if (key.startsWith('pay-agent-hints')) throw new Error('blocked') }
    Storage.prototype.getItem = function (key) { blocked(key); return getItem.call(this, key) }
    Storage.prototype.setItem = function (key, value) { blocked(key); setItem.call(this, key, value) }
  })
  await page.goto('/')
  await toggleUser(page, 'Mai')
  await open(page, 'Mai')
  await expect(hints(page, 'Mai')).toHaveCount(3)
  await close(page, 'Mai')
  await open(page, 'Mai')
  await expect(input(page, 'Mai')).toBeVisible()
  await expect(hints(page, 'Mai')).toHaveCount(0)
})

test('the tray header fits a 320px phone', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/')
  await toggleUser(page, 'Mai')
  await open(page, 'Mai')
  await say(page, 'Mai', 'Số dư của tôi')
  const clear = phone(page, 'Mai').getByRole('button', { name: 'Xóa đoạn chat' })
  const [left, right] = [(await clear.boundingBox())!, (await phone(page, 'Mai').getByRole('button', { name: 'Đóng Pay Agent' }).boundingBox())!]
  expect(left.x + left.width).toBeLessThanOrEqual(right.x)
  expect(await phone(page, 'Mai').locator('.phone-screen').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  await phone(page, 'Mai').screenshot({ path: info.outputPath('hints-320.png'), animations: 'disabled' })
})
