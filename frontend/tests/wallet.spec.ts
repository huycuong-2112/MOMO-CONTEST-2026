import { expect, test, type Page } from '@playwright/test'
import { toggleUser } from './helpers'

const phone = (page: Page, name: string) => page.getByRole('region', { name: 'Máy ' + name, exact: true })
/** Mở ví của một người rồi bấm một nút tiện ích. */
async function openTool(page: Page, name: string, tool: string) {
  const device = phone(page, name)
  if (!await device.isVisible()) await toggleUser(page, name)
  await device.getByRole('button', { name: 'Về màn hình chính' }).click()
  await device.getByRole('button', { name: 'MoCare', exact: true }).click()
  await device.getByRole('group', { name: 'Tiện ích ví' }).getByRole('button', { name: tool, exact: true }).click()
  await expect(device.getByRole('heading', { name: tool, exact: true })).toBeVisible()
  return device
}
async function fillSamples(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Dữ liệu người dùng', exact: true }).click()
  await page.getByRole('button', { name: 'Điền dữ liệu mẫu' }).click()
  await expect(page.locator('.user-row')).toHaveCount(7)
  await page.getByRole('button', { name: 'Đóng Dữ liệu người dùng' }).click()
}

test('top up changes the database balance once even when the reply is lost', async ({ page }) => {
  let calls = 0
  await page.route('**/me/top-ups', async route => {
    if (++calls > 1) return route.continue()
    await route.fetch()
    await route.abort()
  })
  await page.goto('/')
  const mai = await openTool(page, 'Mai', 'Nạp tiền')
  await mai.getByRole('button', { name: '500.000 ₫' }).click()
  const submit = mai.locator('form').getByRole('button', { name: 'Nạp tiền' })
  await submit.click()
  await expect(mai.getByRole('alert')).toContainText('Không kết nối được máy chủ')
  await submit.click()
  await expect(mai.getByRole('status')).toContainText('Đã nạp 500.000 ₫. Số dư mới: 1.750.000 ₫')
  await mai.getByLabel('Số tiền nạp').fill('1000')
  await submit.click()
  await expect(mai.getByRole('status')).toContainText('1.751.000 ₫')
  await mai.getByRole('button', { name: 'Quay lại' }).click()
  await expect(mai.locator('.wallet-balance')).toContainText('1.751.000 ₫')
  await page.getByRole('button', { name: 'Dữ liệu người dùng', exact: true }).click()
  await expect(page.locator('.user-row').first()).toContainText('1.751.000 ₫')
  await page.getByRole('button', { name: 'Đóng Dữ liệu người dùng' }).click()
  await page.getByRole('button', { name: 'Bắt đầu lại' }).click()
  await toggleUser(page, 'Mai')
  await expect(mai.locator('.launcher-profile')).toContainText('1.751.000 ₫')
})

test('manual transfer shows the database name, moves money and appears in both histories', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await fillSamples(page)
  const mai = await openTool(page, 'Mai', 'Chuyển tiền')
  await expect(mai.getByText('Số dư: 1.250.000 ₫')).toBeVisible()
  await mai.getByLabel('Ngân hàng').selectOption('MB Bank')
  await mai.getByLabel('Số tài khoản').fill('demo000002')
  await mai.getByLabel('Số tiền').fill('200000')
  await mai.getByLabel('Nội dung').fill('Trả tiền ăn')
  await page.screenshot({ path: info.outputPath('manual.png'), animations: 'disabled' })
  await mai.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(mai.locator('.receipt')).toContainText('Người nhận Lan')
  await expect(mai.getByText('Số dư: 1.250.000 ₫')).toBeVisible()
  await mai.getByRole('button', { name: 'Sửa thông tin' }).click()
  await expect(mai.getByLabel('Số tài khoản')).toHaveValue('demo000002')
  await mai.getByLabel('Số tiền').fill('250000')
  await mai.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(mai.locator('.receipt')).toContainText('250.000 ₫')
  await mai.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(mai.locator('.receipt')).toContainText('✓ Đã chuyển tiền')
  await expect(mai.getByText('Số dư: 1.000.000 ₫')).toBeVisible()
  await mai.getByRole('button', { name: 'Chuyển khoản khác' }).click()
  await expect(mai.getByLabel('Số tài khoản')).toHaveValue('')

  await openTool(page, 'Mai', 'Lịch sử')
  const lan = await openTool(page, 'Lan', 'Lịch sử')
  await expect(mai.locator('.users-history li')).toContainText(['Trả tiền ăn'])
  await expect(mai.locator('.users-history li')).toContainText(['Đến Lan'])
  await expect(mai.locator('.users-history li')).toContainText(['−250.000 ₫'])
  await expect(lan.locator('.users-history li')).toContainText(['Từ Mai'])
  await expect(lan.locator('.users-history li')).toContainText(['+250.000 ₫'])
  await page.screenshot({ path: info.outputPath('history.png'), animations: 'disabled' })

  // Mở lại web thì danh sách trống, giao dịch cũ vẫn còn trong Tất cả và số dư giữ nguyên.
  await page.reload()
  await openTool(page, 'Mai', 'Lịch sử')
  await expect(mai.getByText('Chưa có giao dịch')).toBeVisible()
  await mai.getByRole('button', { name: 'Tất cả' }).click()
  await expect(mai.locator('.users-history li')).toHaveCount(1)
  await mai.getByRole('button', { name: 'Quay lại' }).click()
  await expect(mai.locator('.wallet-balance')).toContainText('1.000.000 ₫')
})

test('manual transfer explains unknown, own and unaffordable accounts', async ({ page }) => {
  await fillSamples(page)
  const mai = await openTool(page, 'Mai', 'Chuyển tiền')
  async function prepare(bank: string, number: string, amount = '1000') {
    await mai.getByLabel('Ngân hàng').selectOption(bank)
    await mai.getByLabel('Số tài khoản').fill(number)
    await mai.getByLabel('Số tiền').fill(amount)
    await mai.getByRole('button', { name: 'Tiếp tục' }).click()
  }
  await prepare('Vietcombank', 'DEMO000001')
  await expect(mai.getByRole('alert')).toContainText('Đây là tài khoản của bạn')
  await prepare('ACB', 'DEMO000002') // đúng STK của Lan nhưng sai ngân hàng
  await expect(mai.getByRole('alert')).toContainText('Từ chối chuyển tiền')
  await expect(mai.locator('.receipt')).toHaveCount(0)
  await prepare('MB Bank', 'DEMO000002', '1250001')
  await mai.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(mai.getByRole('alert')).toContainText('Số dư không đủ')
})

test('another phone can scan the receive QR that is on screen', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await fillSamples(page)
  const mai = await openTool(page, 'Mai', 'Chuyển tiền')
  await mai.getByRole('button', { name: 'Quét QR', exact: true }).click()
  await mai.getByRole('button', { name: 'Quét QR trên máy khác' }).click()
  await expect(mai.getByRole('alert')).toContainText('Chưa thấy QR nào')

  const lan = await openTool(page, 'Lan', 'Nhận tiền')
  await expect(lan.getByAltText('QR nhận tiền của Lan')).toBeVisible()
  await expect(lan.getByText('MB Bank · DEMO000002')).toBeVisible()
  await lan.getByLabel('Số tiền trên QR').fill('50000')
  await expect(lan.getByAltText('QR nhận tiền của Lan')).toHaveCount(0)
  await lan.getByRole('button', { name: 'Tạo QR' }).click()
  await expect(lan.getByAltText('QR nhận tiền của Lan')).toBeVisible()
  await mai.getByRole('button', { name: 'Quét QR trên máy khác' }).click()
  await expect(mai.locator('.receipt')).toContainText('Người nhận Lan')
  await expect(mai.locator('.receipt')).toContainText('50.000 ₫')
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('scan.png'), animations: 'disabled' })

  // Có nhiều QR thì hỏi. Máy đã tắt không được tính.
  const hung = await openTool(page, 'Hùng', 'Nhận tiền')
  await expect(hung.getByAltText('QR nhận tiền của Hùng')).toBeVisible()
  await mai.getByRole('button', { name: 'Quét QR trên máy khác' }).click()
  const choices = mai.getByRole('group', { name: 'Chọn máy để quét' })
  await expect(choices.getByRole('button')).toHaveText(['Lan', 'Hùng'])
  await toggleUser(page, 'Hùng')
  await mai.getByRole('button', { name: 'Quét QR trên máy khác' }).click()
  await expect(mai.locator('.receipt')).toContainText('Người nhận Lan')
  await mai.getByRole('button', { name: 'Tiếp tục' }).click()
  await mai.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(mai.locator('.receipt')).toContainText('✓ Đã chuyển tiền')
  await openTool(page, 'Lan', 'Lịch sử')
  await expect(lan.locator('.users-history li')).toContainText(['+50.000 ₫'])
})

test('receive needs a bank account and warns before making a QR of a real-looking one', async ({ page }) => {
  await page.goto('/')
  const mai = await openTool(page, 'Mai', 'Nhận tiền')
  await expect(mai.getByText('Chưa có tài khoản ngân hàng')).toBeVisible()
  await page.getByRole('button', { name: 'Dữ liệu người dùng', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /^Mai/ }).click()
  await dialog.getByLabel('Ngân hàng').fill('ACB')
  await dialog.getByLabel('Số tài khoản').fill('123456')
  await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(dialog.getByText('✓ Đã lưu Mai')).toBeVisible() // đóng sớm hơn thì app hỏi bỏ thay đổi
  await dialog.getByRole('button', { name: 'Đóng Dữ liệu người dùng' }).click()
  const create = mai.getByRole('button', { name: 'Tạo QR' })
  await expect(create).toBeDisabled()
  await expect(mai.getByAltText('QR nhận tiền của Mai')).toHaveCount(0)
  await mai.getByRole('checkbox').check()
  await create.click()
  await expect(mai.getByAltText('QR nhận tiền của Mai')).toBeVisible()
})

for (const width of [1024, 390, 320]) {
  test('wallet tools fit ' + width + 'px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 })
    await fillSamples(page)
    for (const tool of ['Chuyển tiền', 'Nhận tiền', 'Nạp tiền', 'Lịch sử']) {
      const mai = await openTool(page, 'Mai', tool)
      if (tool === 'Nhận tiền') await expect(mai.getByAltText('QR nhận tiền của Mai')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      expect(await mai.locator('.phone-screen').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
      await mai.screenshot({ path: info.outputPath(tool.replaceAll(' ', '-') + '.png'), animations: 'disabled' })
    }
  })
}
