import { expect, test, type Locator, type Page } from '@playwright/test'
import { addUser, openDraft, toggleUser } from './helpers'

const phone = (page: Page, name: string) => page.getByRole('region', { name: 'Máy ' + name, exact: true })
const web = (device: Locator) => device.getByRole('region', { name: 'Trang web' })
async function openBrowser(page: Page, name: string) {
  if (!await phone(page, name).isVisible()) await toggleUser(page, name)
  await phone(page, name).getByRole('button', { name: 'Về màn hình chính' }).click()
  await phone(page, name).getByRole('button', { name: 'Trình duyệt' }).click()
  return phone(page, name)
}
async function visit(device: Locator, address: string) {
  await device.getByRole('textbox', { name: 'Địa chỉ trang web' }).fill(address)
  await device.getByRole('button', { name: 'Mở', exact: true }).click()
}
/** Mai tạo bill cho Mai, Lan, Minh rồi trả về link. */
async function createBill(page: Page) {
  const mai = await openDraft(page)
  await mai.getByRole('button', { name: 'Xem cách chia' }).click()
  await mai.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await mai.getByRole('button', { name: 'Hỏi AI lấy link' }).click()
  const link = mai.getByRole('textbox', { name: 'Link hóa đơn' })
  await expect(link).toHaveValue(/bill=/)
  return link.inputValue()
}

test('a copied bill link is pasted, opened and paid on another phone', async ({ page, context }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  const link = await createBill(page)
  await page.evaluate(text => navigator.clipboard.writeText(text), link)
  const lan = await openBrowser(page, 'Lan')
  await expect(web(lan)).toContainText('Trang mới')
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('browser-start.png'), animations: 'disabled' })
  await lan.getByRole('button', { name: 'Dán link và mở' }).click()
  await expect(lan.getByRole('textbox', { name: 'Địa chỉ trang web' })).toHaveValue(link)
  await expect(web(lan)).toContainText('Chọn tên của bạn')
  await expect(web(lan)).not.toContainText('Phần của bạn') // chưa đoán người xem là ai
  const mine = web(lan).locator('li').filter({ hasText: 'Lan' })
  const other = web(lan).locator('li').filter({ hasText: 'Minh' })
  // Dòng của mình phải đọc được và rộng bằng các dòng khác.
  expect(await mine.evaluate(element => getComputedStyle(element).color)).toBe(await other.evaluate(element => getComputedStyle(element).color))
  expect(Math.abs((await mine.boundingBox())!.width - (await other.boundingBox())!.width)).toBeLessThan(1)
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('browser-bill.png'), animations: 'disabled' })
  await web(lan).getByRole('button', { name: /^Lan 120/ }).click()
  await expect(web(lan)).toContainText('Phần của Lan') // vẫn ở trong trang web
  await page.screenshot({ path: info.outputPath('browser-share.png'), animations: 'disabled' })
  await lan.getByRole('button', { name: 'Trả qua Pay Agent' }).click()
  await lan.getByRole('button', { name: 'Dùng câu mẫu' }).click()
  await lan.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await lan.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(lan.locator('.receipt')).toContainText('✓ Đã chuyển tiền')
  await lan.getByRole('button', { name: 'Đóng Pay Agent' }).click()
  await lan.getByRole('button', { name: 'Quay lại' }).click()
  await expect(web(lan)).toContainText('Bạn là Payer của bill này') // quay lại đúng trang đang mở
  await expect(mine).toContainText('✓ Đã trả · Phần của bạn')
})

test('the page depends on who opens it', async ({ page }) => {
  await page.goto('/')
  await addUser(page, { name: 'Hùng' })
  const link = await createBill(page)
  const hung = await openBrowser(page, 'Hùng')
  await visit(hung, 'Bill đây ' + link.replace('127.0.0.1', 'localhost').replace('http://', ''))
  await expect(web(hung)).not.toContainText('Bạn là')
  await expect(web(hung).getByRole('button', { name: 'Quản lý bill' })).toHaveCount(0)
  await web(hung).getByRole('button', { name: /^Lan 120/ }).click()
  await expect(web(hung)).toContainText('Phần này ghi tên Lan, khác tên tài khoản Hùng')
  await web(hung).getByRole('button', { name: 'Ghi nợ', exact: true }).click()
  await expect(hung.getByRole('alert')).toContainText('Phần này không thuộc tài khoản đang thử')
  const mai = await openBrowser(page, 'Mai')
  await visit(mai, link)
  await expect(web(mai)).toContainText('Bạn là Owner của bill này')
  await web(mai).getByRole('button', { name: 'Quản lý bill' }).click()
  await expect(mai.getByRole('heading', { name: 'Chi tiết bill' })).toBeVisible()
})

test('outside links are never loaded and missing bills are explained', async ({ page }) => {
  const outside: string[] = []
  page.on('request', request => { if (!request.url().startsWith('http://127.0.0.1:4173') && !request.url().startsWith('data:')) outside.push(request.url()) })
  await page.goto('/')
  const mai = await openBrowser(page, 'Mai')
  for (const address of ['https://example.com/?bill=abc', 'javascript:alert(1)?bill=1', 'http://localhost:9999/?bill=abc', 'chào', 'http://127.0.0.1:4173/']) {
    await visit(mai, address)
    await expect(mai.getByRole('alert')).toContainText('chỉ mở link bill của Pay Agent')
    await expect(web(mai)).toContainText('Trang mới')
  }
  expect(outside).toEqual([])
  expect(page.url()).toBe('http://127.0.0.1:4173/')
  await visit(mai, '/?bill=khong-co')
  await expect(web(mai)).toContainText('Không mở được trang')
  await expect(web(mai)).toContainText('Không tìm thấy hóa đơn')
})

test('a blocked clipboard explains how to paste by hand', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { readText: () => Promise.reject(new Error('x')) } }))
  await page.goto('/')
  const mai = await openBrowser(page, 'Mai')
  await mai.getByRole('button', { name: 'Dán link và mở' }).click()
  await expect(mai.getByRole('alert')).toContainText('nhấn Ctrl+V')
})

test('the browser and launcher fit a 320px phone', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/')
  const link = await createBill(page)
  const mai = phone(page, 'Mai')
  await mai.getByRole('button', { name: 'Về màn hình chính' }).click()
  await mai.screenshot({ path: info.outputPath('launcher.png'), animations: 'disabled' })
  await openBrowser(page, 'Mai')
  await visit(mai, link)
  await expect(web(mai)).toContainText('Ăn tối')
  expect(await mai.locator('.phone-screen').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  await mai.screenshot({ path: info.outputPath('browser-small.png'), animations: 'disabled' })
})
