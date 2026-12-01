import { expect, test, type Locator, type Page } from '@playwright/test'
import { addUser, chooseQr, drag, toggleUser, userToggles } from './helpers'

// Chạy theo "Kịch bản chạy thử trước khi bàn giao" trong ACCEPTANCE-CRITERIA.md.
// Hai máy là máy giả lập trong cùng hồ sơ trình duyệt. Câu lệnh được nhập tay, không dùng mic hay Groq thật.
const phone = (page: Page, name: string) => page.getByRole('region', { name: 'Máy ' + name, exact: true })
const messageBox = (device: Locator, other: string) => device.getByRole('textbox', { name: 'Nhắn cho ' + other })
async function openChat(page: Page, name: string, other: string) {
  const device = phone(page, name)
  if (!await device.isVisible()) await toggleUser(page, name)
  await device.getByRole('button', { name: 'Về màn hình chính' }).click()
  await device.getByRole('button', { name: /^Tin nhắn/ }).click()
  await device.getByRole('button', { name: 'Tin nhắn mới' }).click()
  await device.getByRole('button', { name: other, exact: true }).click()
  await expect(messageBox(device, other)).toBeVisible()
  return device
}
async function say(device: Locator, text: string) {
  await device.getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill(text)
  await device.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
}
async function setup(page: Page) {
  await page.goto('/')
  await addUser(page, { name: 'An', balance: 1000000, bankName: 'ACB', bankAccount: 'DEMOAN01' })
  await addUser(page, { name: 'Bình', balance: 500000, bankName: 'BIDV', bankAccount: 'DEMOBINH01' })
  await page.reload()
}
async function home(device: Locator) {
  await device.getByRole('button', { name: 'Về màn hình chính' }).click()
  return device.locator('.launcher-profile')
}
/** Mã giao dịch mới nhất của một người, đọc qua API vì màn Lịch sử chưa hiện mã. */
const latestTransaction = (page: Page, name: string) => page.evaluate(async wanted => {
  const { token } = JSON.parse(localStorage.getItem('pay-agent-session-v2')!)
  const call = async (path: string, bearer: string, method = 'GET') =>
    (await fetch('/api/v1' + path, { method, headers: { Authorization: 'Bearer ' + bearer } })).json()
  const user = (await call('/demo/accounts', token)).find((item: { name: string }) => item.name === wanted)
  const opened = await call('/demo/accounts/' + user.id + '/tokens', token, 'POST')
  const { id, amount, title, direction } = (await call('/me/transactions', opened.token))[0]
  return { id, amount, title, direction }
}, name)

test('handover scenarios 1 and 2 end with the expected balances', async ({ page, context }) => {
  test.setTimeout(90000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await setup(page)

  // Kịch bản 1: An gửi QR 85.000 ₫, Bình chuẩn bị rồi duyệt.
  // Khung chat chỉ có nút gửi, nên An lấy ảnh QR ở màn Nhận tiền rồi thả vào chat.
  await toggleUser(page, 'An')
  await phone(page, 'An').getByRole('button', { name: 'Pay Agent', exact: true }).click()
  await phone(page, 'An').getByRole('button', { name: 'Nhận tiền' }).click()
  const source = await phone(page, 'An').getByAltText('QR nhận tiền của An').getAttribute('src')
  const an = await openChat(page, 'An', 'Bình')
  const binh = await openChat(page, 'Bình', 'An')
  await drag(an.locator('.chat-area:visible'), ['drop'], Buffer.from(source!.split(',')[1], 'base64'))
  await expect(an.getByRole('group', { name: 'Mã QR sắp gửi' })).toBeVisible()
  await messageBox(an, 'Bình').fill('Gửi mình 85k nhé')
  await an.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(binh.locator('.message-qr-image img')).toBeVisible()
  await messageBox(binh, 'An').fill('Ok An')
  await binh.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(an.getByText('Ok An')).toHaveCount(1)
  await expect(binh.getByText('Gửi mình 85k nhé')).toHaveCount(1)
  await binh.getByRole('button', { name: 'Mở Pay Agent' }).click()
  await say(binh, 'Chuyển tiền')
  await chooseQr(binh)
  await expect(binh.getByText('Bạn muốn chuyển bao nhiêu?')).toBeVisible()
  await say(binh, '85k')
  await expect(binh.getByRole('button', { name: 'Xác nhận chuyển' })).toBeVisible()
  await binh.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(binh.locator('.receipt')).toContainText('✓ Đã chuyển tiền')
  const [paid, received] = [await latestTransaction(page, 'Bình'), await latestTransaction(page, 'An')]
  expect(paid.id).toBe(received.id)
  expect([paid.amount, received.amount, paid.title === received.title, paid.direction, received.direction]).toEqual([85000, 85000, true, 'out', 'in'])
  await expect(binh.locator('.receipt')).toContainText(paid.id)
  await expect(await home(binh)).toContainText('415.000 ₫')
  await expect(await home(an)).toContainText('1.085.000 ₫')

  // Kịch bản 2: tạo bill 360.000 ₫ từ khay trong Tin nhắn, thiếu số tiền ở lần đầu.
  // Chỉ giả phần Groq hiểu câu và chia tiền. Xác nhận, lưu bill, ghi nợ và thanh toán dùng backend thật.
  await page.route('**/agent/messages', route => {
    const { text } = route.request().postDataJSON() as { text: string }
    return /^(Tạo bill|360)/.test(text) ? route.fulfill({ json: { kind: 'create_bill', reply: '', provider: 'groq' } }) : route.continue()
  })
  await page.route('**/agent/split', route => {
    const { text } = route.request().postDataJSON() as { text: string }
    if (!text.includes('360')) return route.fulfill({ status: 422, json: { code: 'INTENT_UNCLEAR', message: 'Tổng bill là bao nhiêu?' } })
    expect(text).toContain('An và Bình') // tên và thành viên của câu đầu được giữ lại
    return route.fulfill({ json: { title: 'Ăn tối', owner: 'An', total: 360000, provider: 'groq', people: [
      { id: 'an', name: 'An', amount: 180000, paid: true, reminders: 0 }, { id: 'binh', name: 'Bình', amount: 180000, paid: false, reminders: 0 }] } })
  })
  await openChat(page, 'An', 'Bình')
  await an.getByRole('button', { name: 'Mở Pay Agent' }).click()
  await say(an, 'Tạo bill Ăn tối chia đều cho An và Bình')
  await expect(an.locator('.agent-reply').last()).toHaveText('Tổng bill là bao nhiêu?')
  await say(an, '360 nghìn')
  await an.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await expect(an.locator('.bill-draft')).toContainText('✓ Đã tạo bill')
  await say(an, 'Lấy link bill vừa tạo')
  const link = await an.getByRole('textbox', { name: 'Link hóa đơn' }).inputValue()
  expect(link).toContain('?bill=')
  await an.getByRole('button', { name: 'Đóng Pay Agent' }).click()
  await messageBox(an, 'Bình').fill(link) // vẫn ở đúng cuộc trò chuyện
  await an.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(an.locator('.chat-bubble').last()).toContainText('?bill=')

  await page.reload() // link vẫn dùng được sau khi tải lại
  await openChat(page, 'Bình', 'An')
  await binh.getByRole('button', { name: 'Mở hóa đơn' }).click()
  await binh.getByRole('button', { name: /^Bình 180/ }).click()
  await binh.getByRole('button', { name: 'Ghi nợ', exact: true }).click()
  await expect(binh.locator('.debt-card')).toHaveCount(1)
  await binh.locator('.debt-card').click()
  await binh.getByRole('button', { name: 'Ghi nợ', exact: true }).click()
  await expect(binh.locator('.debt-card')).toHaveCount(1)
  await binh.getByRole('button', { name: 'Về màn hình chính' }).click()
  await binh.getByRole('button', { name: 'Mở Pay Agent' }).click()
  await say(binh, 'Tôi nợ ai?')
  await expect(binh.locator('.agent-reply').last()).toContainText('Bạn cần trả An, tổng 180.000 ₫:')
  await binh.getByRole('button', { name: 'Xem hóa đơn' }).last().click()
  await binh.locator('.debt-card').click()
  await binh.getByRole('button', { name: 'Trả qua Pay Agent' }).click()
  await say(binh, 'Chuyển tiền')
  await chooseQr(binh)
  await binh.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(binh.getByText('✓ Đã thanh toán')).toBeVisible()
  await expect(await home(binh)).toContainText('235.000 ₫')
  await binh.getByRole('button', { name: 'Mở Pay Agent' }).click()
  await say(binh, 'Tôi nợ ai?')
  await expect(binh.locator('.agent-reply').last()).toHaveText('Hiện chưa có khoản nào cần trả.')
  await toggleUser(page, 'An')
  await expect(an.locator('.launcher-profile')).toContainText('1.265.000 ₫')
  await an.getByRole('button', { name: 'Trình duyệt' }).click()
  await an.getByRole('textbox', { name: 'Địa chỉ trang web' }).fill(link)
  await an.getByRole('button', { name: 'Mở', exact: true }).click()
  await expect(an.getByRole('region', { name: 'Trang web' }).locator('li').filter({ hasText: 'Bình' })).toContainText('✓ Đã trả')
})

test('DEMO-03: a message still being sent during a restart never reaches a new run', async ({ page, browser }) => {
  await setup(page)
  const otherContext = await browser.newContext({ baseURL: 'http://127.0.0.1:4173' })
  const other = await otherContext.newPage()
  await setup(other)
  await openChat(other, 'An', 'Bình')

  const an = await openChat(page, 'An', 'Bình')
  await messageBox(an, 'Bình').fill('Tin của lượt một')
  await an.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(an.locator('.chat-bubble')).toHaveCount(1)
  await page.route('**/me/conversations/*/messages', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    await new Promise(resolve => setTimeout(resolve, 1200))
    await route.continue().catch(() => { /* Trang đã bỏ yêu cầu này. */ })
  })
  await messageBox(an, 'Bình').fill('Tin gửi dở')
  await an.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await page.getByRole('button', { name: 'Bắt đầu lại' }).click()
  await expect(userToggles(page).getByRole('button')).toHaveText(['Mai', 'Lan', 'An', 'Bình'])
  await page.waitForTimeout(1800)
  await openChat(page, 'Bình', 'An')
  await expect(phone(page, 'Bình').getByText('Hãy gửi tin nhắn đầu tiên cho An.')).toBeVisible()
  await expect(phone(page, 'Bình').locator('.chat-bubble')).toHaveCount(0)

  const second = phone(other, 'An')
  await expect(second.locator('.chat-bubble')).toHaveCount(0)
  await messageBox(second, 'Bình').fill('Lượt hai vẫn chạy')
  await second.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(second.locator('.chat-bubble')).toHaveCount(1)
  await otherContext.close()
})
