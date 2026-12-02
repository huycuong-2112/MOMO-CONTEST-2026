import { expect, test, type Page } from '@playwright/test'
import { toggleUser } from './helpers'

// Bảng hướng dẫn cho thấy các bước backend thật sự đã chạy. Backend test dùng bộ luật, không gọi Groq.
test.beforeEach(async ({ context }) => { await context.addInitScript(() => localStorage.setItem('pay-agent-guide', 'open')) })
const phone = (page: Page, name: string) => page.getByRole('region', { name: 'Máy ' + name, exact: true })
const steps = (page: Page) => page.locator('.desktop-timeline li')

test('the money journey asks a question and shows each step the agent ran', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await page.getByRole('button', { name: /^AI quản lý các khoản thu chi/ }).click()
  await page.getByRole('button', { name: 'Tôi còn nợ ai?' }).click()
  // Chưa bật máy nào thì dùng máy Lan, người có khoản Taxi mẫu.
  await expect(phone(page, 'Lan').locator('.agent-reply').last()).toContainText('60.000 ₫')
  await expect(steps(page).nth(5)).toContainText('✓ Xong')
  await expect(steps(page).nth(0).locator('.trace-note')).toHaveText('“Tôi còn nợ ai?”')
  await expect(steps(page).nth(1).locator('.trace-note')).toContainText('Tài khoản Lan, lấy từ token')
  await expect(steps(page).nth(2).locator('.trace-note')).toContainText('Bộ luật phân loại câu hỏi: khoản cần trả')
  await expect(steps(page).nth(4).locator('.trace-note')).toContainText('Cần trả = 60.000 ₫')
  await page.locator('#guide').screenshot({ path: info.outputPath('money-trace.png') })

  // Hỏi dữ liệu của người khác thì dừng ở bước xét quyền.
  await phone(page, 'Lan').getByRole('textbox', { name: 'Nhắn MoCare' }).fill('Số dư của Mai là bao nhiêu?')
  await phone(page, 'Lan').getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await expect(steps(page).nth(1)).toContainText('Dừng')
  await expect(steps(page).nth(1).locator('.trace-note.stopped')).toContainText('dữ liệu riêng của người khác')
  await expect(steps(page).nth(2)).toContainText('Chờ')

  // Chọn lại tính năng thì làm mới tiến trình và đưa máy về màn hình chính.
  await page.getByRole('button', { name: /^AI quản lý các khoản thu chi/ }).click()
  await expect(page.locator('.desktop-timeline .trace-note')).toHaveCount(0)
  await expect(phone(page, 'Lan').getByRole('button', { name: 'MoCare', exact: true })).toBeVisible()
})

test('creating a bill from the guide opens a blank voice form and shows the extraction', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await toggleUser(page, 'Mai')
  await page.getByRole('button', { name: /^Tự động tạo bill/ }).click()
  await page.getByRole('button', { name: 'Thử tạo bill' }).click()
  const mai = phone(page, 'Mai')
  await expect(mai.getByRole('button', { name: 'Bấm mic' })).toBeVisible()
  await expect(mai.getByRole('textbox', { name: 'Yêu cầu chia tiền' })).toHaveValue('')
  await mai.getByRole('button', { name: 'Dùng câu mẫu' }).click()
  await mai.getByRole('button', { name: 'Xem cách chia' }).click()
  await expect(mai.getByRole('heading', { name: 'Kiểm tra cách chia' })).toBeVisible()
  await expect(steps(page).nth(3)).toContainText('Đang làm')
  await expect(steps(page).nth(1).locator('.trace-note')).toContainText('tổng 360.000 ₫')
  await expect(steps(page).nth(2).locator('.trace-note')).toContainText('= 360.000 ₫')
  await page.locator('#guide').screenshot({ path: info.outputPath('bill-trace.png') })

  // Bấm lại Tự động tạo bill thì form và tiến trình về trạng thái ban đầu.
  await page.getByRole('button', { name: /^Tự động tạo bill/ }).click()
  await expect(page.locator('.desktop-timeline .trace-note')).toHaveCount(0)
  await page.getByRole('button', { name: 'Thử tạo bill' }).click()
  await expect(mai.getByRole('textbox', { name: 'Yêu cầu chia tiền' })).toHaveValue('')
})

test('the QR journey shows the scan, the backend checks and the payment', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await toggleUser(page, 'Mai')
  await page.getByRole('button', { name: /^Chuyển tiền QR ngay trên màn hình/ }).click()
  await page.getByRole('button', { name: 'Thử với Tiền điện nước' }).click()
  const mai = phone(page, 'Mai')
  const send = async (text: string) => {
    await mai.getByRole('textbox', { name: 'Nhắn MoCare' }).fill(text)
    await mai.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  }

  // Số tiền không khớp QR thì dừng ở bước Code kiểm tra.
  await send('Chuyển 200k theo QR')
  await expect(steps(page).nth(1).locator('.trace-note')).toContainText('thấy 1 mã: Điện nước An Bình')
  await mai.locator('.screen-qrs button').first().click()
  await expect(steps(page).nth(3)).toContainText('Dừng')
  await expect(steps(page).nth(3).locator('.trace-note.stopped')).toContainText('QR ghi 428.000 ₫')

  await send('Trả tiền QR trên màn hình')
  await mai.locator('.screen-qrs button').first().click()
  await expect(steps(page).nth(0).locator('.trace-note')).toHaveText('“Trả tiền QR trên màn hình”')
  await expect(steps(page).nth(2).locator('.trace-note')).toContainText('hiểu là lệnh chuyển tiền')
  await expect(steps(page).nth(3).locator('.trace-note')).toContainText('Code đối chiếu: QR ghi 428.000 ₫')
  await mai.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(steps(page).nth(5).locator('.trace-note')).toContainText('Code trừ 428.000 ₫ khỏi ví Mai')
  await expect(steps(page).nth(5)).toContainText('✓ Xong')
  await page.locator('#guide').screenshot({ path: info.outputPath('qr-trace.png') })
})
