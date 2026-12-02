import { expect, test, type Page } from '@playwright/test'
import { openDraft, toggleUser, userToggles } from './helpers'

const phone = (page: Page, name: string) => page.getByRole('region', { name: 'Máy ' + name, exact: true })
const log = (page: Page, name: string) => phone(page, name).getByRole('log')
async function openInbox(page: Page, name: string) {
  const device = phone(page, name)
  if (!await device.isVisible()) await toggleUser(page, name)
  await device.getByRole('button', { name: 'Về màn hình chính' }).click()
  await device.getByRole('button', { name: /^Tin nhắn/ }).click()
  return device
}
async function startChat(page: Page, name: string, other: string) {
  const device = await openInbox(page, name)
  await device.getByRole('button', { name: 'Tin nhắn mới' }).click()
  await device.getByRole('button', { name: other, exact: true }).click()
  await expect(device.getByRole('heading', { name: other, exact: true })).toBeVisible()
  return device
}
async function send(page: Page, name: string, other: string, text: string) {
  await phone(page, name).getByRole('textbox', { name: 'Nhắn cho ' + other }).fill(text)
  await phone(page, name).getByRole('textbox', { name: 'Nhắn cho ' + other }).press('Enter')
  await expect(log(page, name).getByText(text, { exact: true })).toBeVisible()
}

test('a person from the database can be added and both phones chat live', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const mai = await openInbox(page, 'Mai')
  await expect(mai.locator('.conversation')).toHaveCount(0) // không có đoạn chat mẫu
  await expect(mai.getByText('Chưa có tin nhắn')).toBeVisible()
  await page.screenshot({ path: info.outputPath('inbox.png'), animations: 'disabled' })
  await mai.getByRole('button', { name: 'Tin nhắn mới' }).click()
  await expect(mai.locator('.conversation')).toHaveText(['LLan'])
  await page.screenshot({ path: info.outputPath('picker.png'), animations: 'disabled' })
  await mai.locator('.conversation').click()
  await expect(mai.getByText('Hãy gửi tin nhắn đầu tiên cho Lan.')).toBeVisible()
  await expect(mai.getByRole('button', { name: 'Gửi tin nhắn' })).toBeDisabled()
  await send(page, 'Mai', 'Lan', 'Chào Lan')
  await expect(mai.getByRole('textbox', { name: 'Nhắn cho Lan' })).toHaveValue('')
  await expect(mai.getByRole('textbox', { name: 'Nhắn cho Lan' })).toBeFocused()
  await send(page, 'Mai', 'Lan', 'Tối nay đi ăn nhé')

  // Máy Lan có số tin mới ở thanh tên, màn hình chính và danh sách tin nhắn.
  await expect(userToggles(page).getByRole('button')).toHaveText(['Mai', 'Lan2'])
  await toggleUser(page, 'Lan')
  const lan = phone(page, 'Lan')
  await expect(lan.getByRole('button', { name: 'Tin nhắn, 2 tin mới' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('unread.png'), animations: 'disabled' })
  await lan.getByRole('button', { name: 'Tin nhắn, 2 tin mới' }).click()
  const row = lan.locator('.conversation').filter({ hasText: 'Mai' })
  await expect(row).toContainText('Tối nay đi ăn nhé')
  await row.click()
  await expect(log(page, 'Lan').locator('.bubble > span')).toHaveText(['Chào Lan', 'Tối nay đi ăn nhé'])
  await expect(userToggles(page).getByRole('button')).toHaveText(['Mai', 'Lan'])
  await send(page, 'Lan', 'Mai', 'Ok Mai')
  await expect(log(page, 'Mai').getByText('Ok Mai')).toBeVisible()
  await expect(userToggles(page).getByRole('button')).toHaveText(['Mai', 'Lan']) // đang mở nên đã đọc
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('chat.png'), animations: 'disabled' })

  await page.reload()
  await openInbox(page, 'Mai')
  await expect(mai.locator('.conversation').first()).toContainText('Ok Mai')
  await page.getByRole('button', { name: 'Bắt đầu lại' }).click()
  await openInbox(page, 'Mai')
  await expect(mai.getByText('Chưa có tin nhắn')).toBeVisible()
  await expect(mai.locator('.conversation')).toHaveCount(0)
})

test('a hidden phone does not mark messages as read', async ({ page }) => {
  await page.goto('/')
  await startChat(page, 'Lan', 'Mai')
  await toggleUser(page, 'Lan')
  await startChat(page, 'Mai', 'Lan')
  await send(page, 'Mai', 'Lan', 'Bạn ơi')
  await expect(userToggles(page).getByRole('button')).toHaveText(['Mai', 'Lan1'])
  await page.waitForTimeout(3500) // qua ít nhất một lượt tự tải
  await expect(userToggles(page).getByRole('button')).toHaveText(['Mai', 'Lan1'])
  await toggleUser(page, 'Lan')
  await expect(log(page, 'Lan').getByText('Bạn ơi')).toBeVisible()
  await expect(userToggles(page).getByRole('button')).toHaveText(['Mai', 'Lan'])
})

test('a lost reply keeps the text and resending does not duplicate it', async ({ page }) => {
  let calls = 0
  await page.route('**/me/conversations/*/messages', async route => {
    if (route.request().method() !== 'POST' || ++calls > 1) return route.continue()
    await route.fetch()
    await route.abort()
  })
  await page.goto('/')
  const mai = await startChat(page, 'Mai', 'Lan')
  const input = mai.getByRole('textbox', { name: 'Nhắn cho Lan' })
  await input.fill('Một lần thôi')
  await input.press('Enter')
  await expect(mai.getByRole('alert')).toContainText('Không kết nối được máy chủ')
  await expect(input).toHaveValue('Một lần thôi')
  await mai.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(input).toHaveValue('')
  await expect(mai.getByRole('alert')).toHaveCount(0)
  await expect(log(page, 'Mai').locator('.bubble')).toHaveCount(1)
})

test('only bill links from this app can be opened and text is never run as HTML', async ({ page }) => {
  await page.goto('/')
  const mai = await openDraft(page)
  await mai.getByRole('button', { name: 'Xem cách chia' }).click()
  await mai.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await mai.getByRole('button', { name: 'Hỏi AI lấy link' }).click()
  const link = await mai.getByRole('textbox', { name: 'Link hóa đơn' }).inputValue()
  await startChat(page, 'Mai', 'Lan')
  await send(page, 'Mai', 'Lan', 'https://example.com/?bill=abc')
  await send(page, 'Mai', 'Lan', '<b>đậm</b>')
  await expect(log(page, 'Mai').getByRole('button')).toHaveCount(0)
  await expect(log(page, 'Mai').locator('a, b')).toHaveCount(0)
  await send(page, 'Mai', 'Lan', 'Bill đây ' + link)
  await startChat(page, 'Lan', 'Mai')
  await log(page, 'Lan').getByRole('button', { name: 'Mở hóa đơn' }).click()
  const lan = phone(page, 'Lan')
  await expect(lan.getByRole('region', { name: 'Trang web' })).toContainText('Chọn phần của bạn')
  expect(page.url()).toBe('http://127.0.0.1:4173/') // không tải lại trang
  await lan.getByRole('button', { name: 'Quay lại' }).click()
  await expect(lan.getByRole('heading', { name: 'Mai', exact: true })).toBeVisible()
})

for (const width of [1024, 390, 320]) {
  test('a long chat stays at the newest message and fits ' + width + 'px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    const mai = await startChat(page, 'Mai', 'Lan')
    for (let number = 1; number <= 12; number++) await send(page, 'Mai', 'Lan', number + ' ' + 'tin nhắn dài '.repeat(5).trim())
    await send(page, 'Mai', 'Lan', 'x'.repeat(200))
    const atBottom = () => mai.locator('.phone-screen').evaluate(element => element.scrollHeight - element.scrollTop - element.clientHeight)
    await expect.poll(atBottom).toBeLessThanOrEqual(2)
    await expect(mai.getByRole('button', { name: 'Quay lại' })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(await mai.locator('.phone-screen').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
    await mai.screenshot({ path: info.outputPath('long.png'), animations: 'disabled' })
    await toggleUser(page, 'Mai')
    await toggleUser(page, 'Mai')
    await expect.poll(atBottom).toBeLessThanOrEqual(2)
  })
}
