import { expect, test, type Page } from '@playwright/test'

const payer = (page: Page) => page.getByRole('region', { name: 'Máy Payer' })
const owner = (page: Page) => page.getByRole('region', { name: 'Máy Owner' })
async function openShare(page: Page) {
  await page.getByRole('button', { name: /Quản lý hóa đơn nợ/ }).click()
  await page.getByRole('button', { name: 'Thử ghi nợ' }).click()
  await payer(page).getByRole('button', { name: /^Lan 85/ }).click()
}
test('debt persists, lists once, and sorts each way', async ({ page }) => {
  await page.goto('/')
  await openShare(page)
  await payer(page).getByRole('button', { name: 'Ghi nợ', exact: true }).click()
  const card = payer(page).getByRole('button', { name: /^Cà phê 85/ })
  await expect(card).toHaveCount(1)
  await expect(owner(page).getByRole('heading', { name: 'Tạo bill' })).toBeVisible()
  await card.click()
  await payer(page).getByRole('button', { name: 'Ghi nợ', exact: true }).click()
  await expect(card).toHaveCount(1)
  for (const [sort, title] of [['Chưa trả lâu nhất', 'Taxi'], ['Số tiền lớn nhất', 'Vé xem phim'], ['Được nhắc nhiều nhất', 'Cà phê']]) {
    await payer(page).getByRole('button', { name: 'Sắp xếp', exact: true }).click()
    await payer(page).getByRole('button', { name: sort, exact: true }).click()
    await expect(payer(page).locator('.debt-card').first()).toContainText(title)
  }
  await page.reload()
  await payer(page).getByRole('button', { name: 'Quay lại' }).click()
  await payer(page).getByRole('button', { name: 'Quay lại' }).click()
  await payer(page).getByRole('button', { name: 'Hóa đơn · Cần trả' }).click()
  await expect(card).toHaveCount(1)
})
test('failed save can retry and a pending request cannot revive a reset', async ({ page }) => {
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem
    let fail = true
    Storage.prototype.setItem = function (key, value) {
      if (key === 'pay-agent-demo-v1' && fail) { fail = false; throw new Error('Lỗi lưu thử nghiệm') }
      write.call(this, key, value)
    }
  })
  await page.goto('/')
  await openShare(page)
  await payer(page).getByRole('button', { name: 'Ghi nợ', exact: true }).click()
  await expect(payer(page).getByRole('alert')).toContainText('Lỗi lưu thử nghiệm')
  await payer(page).getByRole('button', { name: 'Ghi nợ', exact: true }).click()
  await page.getByRole('button', { name: 'Bắt đầu lại' }).click()
  await expect(payer(page).getByRole('heading', { name: 'Tin nhắn' })).toBeVisible()
  await payer(page).getByRole('button', { name: 'Quay lại' }).click()
  await payer(page).getByRole('button', { name: 'Quay lại' }).click()
  await payer(page).getByRole('button', { name: 'Hóa đơn · Cần trả' }).click()
  await expect(payer(page).locator('.debt-card')).toHaveCount(2)
})
for (const [source, recipient, amount] of [
  ['Tin nhắn', 'Linh', '85.000 ₫'],
  ['Tiền điện nước', 'Điện nước An Bình', '428.000 ₫'],
]) {
  test('decodes and confirms QR from ' + source, async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Thử với ' + source, exact: true }).click()
    await expect(payer(page).locator('[data-payment-qr]')).toBeVisible()
    await payer(page).getByRole('button', { name: 'Dùng câu mẫu' }).click()
    await payer(page).getByRole('button', { name: 'Gửi tin nhắn' }).click()
    const receipt = payer(page).locator('.receipt')
    await expect(receipt).toContainText(recipient)
    await expect(receipt).toContainText(amount)
    await receipt.getByRole('button', { name: 'Xác nhận chuyển' }).click()
    await expect(receipt).toContainText('Đã chuyển tiền')
    await expect(receipt).toContainText('Mô phỏng')
  })
}
test('owner creates bill, copies a usable link and reminds a member', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await owner(page).getByRole('button', { name: 'Xem cách chia' }).click()
  await owner(page).getByLabel('Tổng bill (₫)').fill('365000')
  await expect(owner(page).getByRole('button', { name: 'Xác nhận tạo bill' })).toBeDisabled()
  await owner(page).getByLabel('Mai', { exact: true }).fill('125000')
  await owner(page).getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await owner(page).getByRole('button', { name: 'Hỏi AI lấy link' }).click()
  const link = owner(page).getByRole('textbox', { name: 'Link hóa đơn' })
  await expect(link).toBeVisible()
  const url = await link.inputValue()
  await owner(page).getByRole('button', { name: 'Sao chép' }).click()
  await expect(owner(page).getByRole('button', { name: 'Đã sao chép' })).toBeVisible()
  const receiver = await context.newPage()
  await receiver.goto(url)
  await expect(payer(receiver).getByRole('heading', { name: 'Ăn tối' })).toBeVisible()
  await receiver.close()
  await owner(page).getByRole('button', { name: 'Đóng Pay Agent' }).click()
  await owner(page).getByRole('button', { name: 'Nhắc trả Lan' }).click()
  await expect(owner(page).getByRole('status')).toContainText('Đã nhắc trả')
})
for (const [width, height] of [[1440,900], [1024,768], [768,1024], [390,844]]) {
  test('layout fits ' + width, async ({ page }, info) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(page.locator('[data-payment-qr]')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Đến khu vực dùng thử' })).toBeFocused({ timeout: 200 }).catch(async () => {
      await page.keyboard.press('Tab')
      await expect(page.getByRole('link', { name: 'Đến khu vực dùng thử' })).toBeFocused()
    })
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    if (width < 1000) {
      await page.getByRole('button', { name: 'Owner', exact: true }).click()
      await owner(page).getByRole('textbox', { name: 'Tên bill' }).fill('Nháp đang sửa')
      await page.getByRole('button', { name: 'Payer', exact: true }).click()
      await page.getByRole('button', { name: 'Owner', exact: true }).click()
      await expect(owner(page).getByRole('textbox', { name: 'Tên bill' })).toHaveValue('Nháp đang sửa')
      await page.getByRole('button', { name: 'Bắt đầu lại' }).click()
    } else {
      const guide = await page.locator('.guide').boundingBox()
      const phone = await payer(page).locator('.phone').boundingBox()
      const label = await payer(page).locator('.device-label').boundingBox()
      expect(Math.abs(guide!.y - label!.y)).toBeLessThan(2)
      expect(Math.abs(guide!.y + guide!.height - phone!.y - phone!.height)).toBeLessThan(2)
    }
    expect(errors).toEqual([])
    await page.screenshot({ path: info.outputPath('demo.png'), fullPage: true, animations: 'disabled' })
  })
}
