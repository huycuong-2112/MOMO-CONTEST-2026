import QRCode from 'qrcode'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { addUser, expectClearIcon, png, toggleUser, upload, vietQr } from './helpers'

// Mọi QR ở đây là dữ liệu giả, chỉ dùng để test.
const full = vietQr({ amount: '150000', memo: 'Tien an trua' })

async function openImport(page: Page, name = 'Mai') {
  await page.goto('/')
  await toggleUser(page, name)
  const phone = page.getByRole('region', { name: 'Máy ' + name, exact: true })
  await phone.getByRole('button', { name: 'Tin nhắn', exact: true }).click()
  await phone.getByRole('button', { name: 'Linh', exact: true }).click()
  await phone.getByRole('button', { name: 'Mở Pay Agent' }).click()
  await phone.getByRole('button', { name: 'Đưa ảnh QR vào' }).click()
  await expect(phone.getByRole('button', { name: /^Chọn ảnh QR/ })).toBeFocused()
  await expectClearIcon(phone.locator('.qr-drop'))
  return phone
}
const choose = (phone: Locator, file: ReturnType<typeof upload>) => phone.locator('input[type=file]').setInputFiles(file)
/** Vẽ các QR lên một ảnh lớn để giả lập ảnh chụp màn hình. */
async function compose(page: Page, codes: { text: string; x: number; y: number; size: number; angle?: number; blur?: number }[], width = 1000, height = 1600) {
  const items = await Promise.all(codes.map(async code => ({ ...code, url: await QRCode.toDataURL(code.text, { width: 600, margin: 3 }) })))
  const base64 = await page.evaluate(async ({ items, width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    const context = canvas.getContext('2d')!
    context.fillStyle = '#dfeaf5'; context.fillRect(0, 0, width, height)
    for (const item of items) {
      const image = new Image()
      image.src = item.url
      await image.decode()
      context.save()
      context.filter = item.blur ? `blur(${item.blur}px)` : 'none'
      context.translate(item.x + item.size / 2, item.y + item.size / 2)
      context.rotate((item.angle ?? 0) * Math.PI / 180)
      context.drawImage(image, -item.size / 2, -item.size / 2, item.size, item.size)
      context.restore()
    }
    return canvas.toDataURL('image/jpeg', .85).split(',')[1]
  }, { items, width, height })
  return upload(Buffer.from(base64, 'base64'), 'man-hinh.jpg', 'image/jpeg')
}

test('reads an outside QR, confirms once and never uploads the image', async ({ page }, info) => {
  await page.goto('/')
  await addUser(page, { name: 'Anh Ba', bankName: 'Vietcombank', bankAccount: '0000123456789' })
  const bodies: string[] = []
  page.on('request', request => { if (request.method() === 'POST') bodies.push(request.url() + ' ' + (request.postData() ?? '')) })
  const phone = await openImport(page)
  await choose(phone, upload(await png(full)))
  const card = phone.locator('.receipt')
  for (const text of ['Vietcombank', '0000123456789', '150.000 ₫', 'Tien an trua']) await expect(card).toContainText(text)
  await expect(phone.getByLabel('Số tiền (₫)')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('details.png'), animations: 'disabled' })
  await phone.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(card).toContainText('chưa xác minh với ngân hàng')
  await expect(card).toContainText('Anh Ba')
  await phone.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(card).toContainText('✓ Đã chuyển tiền')
  await expect(card).toContainText('Không chuyển tiền thật')
  await page.screenshot({ path: info.outputPath('receipt.png'), animations: 'disabled' })
  expect(bodies.some(body => body.includes('/payments/qr/inspect'))).toBe(true)
  expect(bodies.some(body => body.includes('data:image') || body.includes('iVBOR') || body.includes('multipart'))).toBe(false)
  expect(bodies.some(body => body.includes('/agent/'))).toBe(false)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('0000123456789')
  await phone.getByRole('button', { name: 'Đóng Pay Agent' }).click()
  await phone.getByRole('button', { name: 'Về màn hình chính' }).click()
  await phone.getByRole('button', { name: 'Pay Agent', exact: true }).click()
  await expect(phone.getByText('1.100.000 ₫')).toBeVisible()
  await phone.getByRole('button', { name: 'Quét QR' }).click()
  await expect(phone.getByRole('button', { name: /^Chọn ảnh QR/ })).toBeVisible()
  await phone.getByRole('button', { name: 'Thống kê' }).dispatchEvent('click')
  await expect(phone.getByText(/^Cần thu .* · Cần trả/)).toBeVisible()
})
test('asks for the amount when the QR has none', async ({ page }) => {
  await page.goto('/')
  await addUser(page, { name: 'Chị Tư', bankName: 'MoMo', bankAccount: '0000123456789' })
  const phone = await openImport(page)
  await choose(phone, upload(await png(vietQr({ bank: '971025' }))))
  await expect(phone.locator('.receipt')).toContainText('MoMo')
  await phone.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(phone.getByLabel('Số tiền (₫)')).toBeFocused()
  await phone.getByLabel('Số tiền (₫)').fill('20000')
  await phone.getByLabel('Nội dung').fill('Cà phê')
  await phone.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(phone.locator('.receipt')).toContainText('Chị Tư')
  await phone.getByRole('button', { name: 'Sửa thông tin' }).click()
  await expect(phone.getByLabel('Số tiền (₫)')).toHaveValue('20000')
  await phone.getByLabel('Số tiền (₫)').fill('30000')
  await phone.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(phone.locator('.receipt')).toContainText('30.000 ₫')
})
test('pasting and dropping an image both work', async ({ page }) => {
  const phone = await openImport(page)
  for (const [type, number] of [['paste', '1111222233'], ['drop', '4444555566']]) {
    const base64 = (await png(vietQr({ number }))).toString('base64')
    await phone.locator('.qr-drop').evaluate((element, { type, base64 }) => {
      const data = new DataTransfer()
      data.items.add(new File([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], 'qr.png', { type: 'image/png' }))
      element.dispatchEvent(type === 'paste'
        ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
        : new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
    }, { type, base64 })
    await expect(phone.locator('.receipt')).toContainText(number)
  }
  expect(page.url()).toContain('127.0.0.1:4173')
})
test('several codes in one screenshot must be chosen by the user', async ({ page }, info) => {
  const phone = await openImport(page)
  await choose(phone, await compose(page, [
    { text: full, x: 60, y: 150, size: 420 },
    { text: vietQr({ bank: '970422', number: '9999888877' }), x: 500, y: 900, size: 420 },
    { text: 'https://example.com/khong-mo', x: 60, y: 1050, size: 360 },
  ]))
  const group = phone.getByRole('group', { name: 'Chọn mã QR' })
  await expect(group.getByRole('button')).toHaveCount(3)
  await expect(phone.locator('.receipt')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('choose.png'), animations: 'disabled' })
  await group.getByRole('button', { name: 'MB Bank · 9999888877' }).click()
  await expect(phone.locator('.receipt')).toContainText('9999888877')
  await group.getByRole('button', { name: 'Liên kết' }).click()
  await expect(phone.getByText('App không tự mở liên kết')).toBeVisible()
  await expect(phone.getByRole('button', { name: 'Tiếp tục' })).toHaveCount(0)
})
for (const [name, options] of [
  ['small in a large screenshot', { x: 700, y: 1250, size: 190 }],
  ['rotated', { x: 250, y: 500, size: 450, angle: 20 }],
  ['slightly blurred', { x: 250, y: 500, size: 500, blur: 2 }],
] as const) {
  test('reads a QR that is ' + name, async ({ page }) => {
    const phone = await openImport(page)
    await choose(phone, await compose(page, [{ text: full, ...options }]))
    await expect(phone.locator('.receipt')).toContainText('0000123456789')
  })
}
for (const [name, options] of [
  ['dark mode', { color: { dark: '#ffffff', light: '#111111' } }],
  ['transparent background', { color: { dark: '#000000', light: '#00000000' } }],
  ['no border', { margin: 0 }],
] as const) {
  test('reads a QR with ' + name, async ({ page }) => {
    const phone = await openImport(page)
    await choose(phone, upload(await png(full, options)))
    await expect(phone.locator('.receipt')).toContainText('0000123456789')
  })
}
test('explains unusable files and recovers with a new image', async ({ page }) => {
  const phone = await openImport(page)
  const alert = phone.getByRole('alert')
  await choose(phone, upload(Buffer.from('abc'), 'ghi-chu.txt', 'text/plain'))
  await expect(alert).toContainText('PNG, JPG hoặc WebP')
  await choose(phone, upload(Buffer.from('abc')))
  await expect(alert).toContainText('Không mở được ảnh')
  await choose(phone, upload(Buffer.alloc(10 * 1024 * 1024 + 1)))
  await expect(alert).toContainText('10 MB')
  await choose(phone, await compose(page, []))
  await expect(alert).toContainText('Không tìm thấy mã QR')
  await choose(phone, upload(await png(full.slice(0, -4) + '0000')))
  await expect(phone.getByText('QR bị lỗi', { exact: true })).toBeVisible()
  await expect(alert).toHaveCount(0)
  await choose(phone, upload(await png('WIFI:T:WPA;S:nha;P:bimat;;')))
  await expect(phone.getByText('QR Wi-Fi', { exact: true })).toBeVisible()
  await expect(phone.getByText('bimat')).toHaveCount(0)
  await choose(phone, upload(await png(full)))
  await expect(phone.locator('.receipt')).toContainText('0000123456789')
})
test('an image of a bill QR from this app still settles that bill', async ({ page }) => {
  const phone = await openImport(page, 'Lan')
  await choose(phone, upload(await png(JSON.stringify({ to: 'Linh', amount: 85000, memo: 'Cà phê', ref: 'ca-phe:lan' }))))
  await phone.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(phone.locator('.receipt')).not.toContainText('Chưa xác minh')
  await phone.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(phone.locator('.receipt')).toContainText('✓ Đã chuyển tiền')
  await phone.getByRole('button', { name: 'Đóng Pay Agent' }).click()
  await phone.getByRole('button', { name: /Mở link hóa đơn/ }).click()
  await expect(phone.getByRole('button', { name: /^Lan 85/ })).toContainText('✓ Đã trả')
})
for (const width of [390, 320]) {
  test('QR import fits a ' + width + 'px screen', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 })
    const phone = await openImport(page)
    await page.screenshot({ path: info.outputPath('empty.png'), animations: 'disabled' })
    await choose(phone, upload(await png(vietQr({ number: '1234567890123456789' }))))
    await expect(phone.getByRole('button', { name: 'Tiếp tục' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(await phone.locator('.phone-screen').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
    await page.screenshot({ path: info.outputPath('mobile.png'), fullPage: true, animations: 'disabled' })
  })
}

test('a QR of someone outside the database is refused everywhere', async ({ page }, info) => {
  const phone = await openImport(page)
  const prepares: string[] = []
  page.on('request', request => { if (/payments\/.*prepare/.test(request.url())) prepares.push(request.url()) })
  await choose(phone, upload(await png(vietQr({ number: '9999000011', amount: '50000', name: 'LAN' }))))
  await expect(phone.getByRole('alert')).toContainText('Từ chối chuyển tiền: người nhận chưa được khai báo trong database')
  await expect(phone.getByRole('button', { name: 'Tiếp tục' })).toBeDisabled()
  await expect(phone.getByLabel(/^Tên người nhận/)).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('refused.png'), animations: 'disabled' })
  expect(prepares).toEqual([])
  // QR tự chế theo định dạng của app cũng bị backend từ chối.
  await choose(phone, upload(await png(JSON.stringify({ to: 'Linh', amount: 999000, memo: 'x', ref: 'demo-linh' }))))
  await phone.getByRole('button', { name: 'Tiếp tục' }).click()
  await expect(phone.getByRole('alert')).toContainText('Từ chối chuyển tiền')
  await expect(phone.getByRole('button', { name: 'Xác nhận chuyển' })).toHaveCount(0)
})
