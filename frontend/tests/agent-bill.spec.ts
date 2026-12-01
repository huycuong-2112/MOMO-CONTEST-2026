import { expect, test, type Locator, type Page } from '@playwright/test'
import { addUser, chooseQr, openDraft, saveShare, toggleUser, userToggles, visitBill } from './helpers'

const phone = (page: Page, name: string) => page.getByRole('region', { name: 'Máy ' + name, exact: true })
const card = (device: Locator) => device.locator('.bill-draft')
const said = 'tạo bill cho tôi, và cường 1 và nguyên 2 , số tiền 300k, cường 1 200k, nguyên 2 50k và còn lại của tôi. tạo bill nhóm'
async function say(device: Locator, text: string) {
  await device.getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill(text)
  await device.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
}
async function openAgent(page: Page, app?: string) {
  await toggleUser(page, 'Mai')
  const mai = phone(page, 'Mai')
  if (app) await mai.getByRole('button', { name: app }).click()
  await mai.getByRole('button', { name: 'Mở Pay Agent' }).click()
  return mai
}
type Call = { path: string; text: string; history?: { role: string; text: string }[] }
/** Giả Groq ở hai bước hiểu yêu cầu và lập quy tắc chia. Phần tạo bill vẫn dùng backend thật. */
async function fakeGroq(page: Page, split: (text: string) => object) {
  const calls: Call[] = []
  await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v2', 'groq:yes'))
  await page.route('**/api/v1/health', route => route.fulfill({ json: { status: 'ok', agentProvider: 'groq' } }))
  await page.route(/\/agent\/(messages|split)$/, route => {
    const path = route.request().url().split('/').at(-1)!
    const body = route.request().postDataJSON() as Call
    calls.push({ ...body, path })
    if (path === 'messages') {
      const kind = /^thôi/.test(body.text) ? 'other' : 'create_bill'
      return route.fulfill({ json: { kind, reply: kind === 'other' ? 'Ok bạn.' : 'x', provider: 'groq' } })
    }
    const result = split(body.text)
    return route.fulfill({ status: 'code' in result ? 422 : 200, json: result })
  })
  await page.goto('/')
  return calls
}
const bill = (people: [string, number][], title = 'Bill nhóm') => ({
  title, owner: 'Mai', provider: 'groq', total: people.reduce((sum, [, amount]) => sum + amount, 0),
  people: people.map(([name, amount], index) => ({ id: 'person-' + index, name, amount, paid: name === 'Mai', reminders: 0 })),
})

test('the exact request becomes a draft, then a real bill only after confirmation', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await fakeGroq(page, () => bill([['Mai', 50000], ['Cường 1', 200000], ['Nguyên 2', 50000]]))
  const creates: string[] = []
  page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/api/v1/bills')) creates.push(request.url()) })
  const mai = await openAgent(page)
  await say(mai, said)
  await expect(card(mai)).toContainText('Bản nháp bill')
  await expect(card(mai).locator('li')).toHaveText(['Mai (bạn)50.000 ₫', 'Cường 1200.000 ₫', 'Nguyên 250.000 ₫'])
  await expect(card(mai)).toContainText('Bill chỉ ghi tên')
  await expect(mai.getByText('Bạn chưa có bill vừa tạo.')).toHaveCount(0)
  expect(creates).toEqual([])
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('bill-draft.png'), animations: 'disabled' })
  await card(mai).getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await expect(card(mai)).toContainText('✓ Đã tạo bill')
  const created = card(mai).getByRole('textbox', { name: 'Link bill vừa tạo' })
  await expect(created).toHaveValue(/\?bill=/)
  await expect(userToggles(page).getByRole('button')).toHaveText(['Mai', 'Lan']) // không tự tạo người dùng
  await card(mai).getByRole('button', { name: 'Xem bill' }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('bill-created.png'), animations: 'disabled' })
  await addUser(page, { name: 'Cường 1', balance: 500000 })
  await saveShare(page, 'Cường 1', await created.inputValue())
  await expect(phone(page, 'Cường 1').locator('.debt-card')).toContainText('200.000 ₫')
  await card(mai).getByRole('button', { name: 'Xem bill' }).click()
  await expect(mai.getByText('Bạn là Owner của bill này')).toBeVisible()
  await expect(mai.locator('.bill-summary')).toContainText('Còn phải thu250.000')
})

test('rules can create an even bill without any AI', async ({ page }) => {
  await page.goto('/')
  const mai = await openAgent(page)
  await say(mai, 'Tạo bill Ăn tối 360 nghìn, chia đều cho Lan và Cường')
  await expect(card(mai).locator('li')).toHaveText(['Mai (bạn)120.000 ₫', 'Lan120.000 ₫', 'Cường120.000 ₫'])
  await expect(mai.getByText(/bằng Groq/)).toHaveCount(0)
  await card(mai).getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await expect(card(mai)).toContainText('✓ Đã tạo bill')
})

test('one person can owe the whole bill, paid through the bill QR', async ({ page }, info) => {
  await page.goto('/')
  const mai = await openAgent(page)
  await say(mai, 'Tạo 1 cái bill cho tôi chuyển tiền ăn trưa 100k. Lan là người phải trả, không có tôi.')
  await expect(card(mai).locator('li')).toHaveText(['Lan100.000 ₫'])
  await expect(card(mai)).toContainText('Mai (bạn) không chia, chỉ nhận tiền.')
  await mai.screenshot({ path: info.outputPath('one-payer.png'), animations: 'disabled' })
  await card(mai).getByRole('button', { name: 'Sửa chi tiết' }).click()
  await expect(mai.getByText('Trả toàn bộ bill.')).toBeVisible()
  await mai.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await expect(mai.locator('.bill-summary')).toContainText('Còn phải thu100.000')
  await mai.getByRole('button', { name: 'Hỏi AI lấy link' }).click()
  const link = await mai.getByRole('textbox', { name: 'Link hóa đơn' }).inputValue()
  await mai.getByRole('button', { name: 'Đóng Pay Agent' }).click()
  const lan = await visitBill(page, 'Lan', link)
  await expect(lan.locator('.notice')).toHaveCount(0)
  await lan.getByRole('button', { name: /^Lan 100/ }).click()
  await expect(lan.getByText('Khi bạn ghi nợ hoặc trả tiền, phần này sẽ gắn với tài khoản của bạn.')).toBeVisible()
  await expect(lan.locator('.phone-screen')).toContainText('100.000 ₫')
  await lan.screenshot({ path: info.outputPath('one-payer-lan.png'), animations: 'disabled' })
  await lan.getByRole('button', { name: 'Trả qua Pay Agent' }).click()
  await say(lan, 'Chuyển tiền')
  await chooseQr(lan)
  await lan.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(lan.getByText('✓ Đã thanh toán')).toBeVisible()
  await expect(lan.getByText('Bạn là Payer của bill này')).toBeVisible() // trả xong mới gắn
  await expect(mai.locator('.bill-person')).toContainText('✓ Đã trả')
  await expect(mai.locator('.bill-summary')).toContainText('Còn phải thu0')
  await mai.getByRole('button', { name: 'Về màn hình chính' }).click()
  await expect(mai.locator('.launcher-profile')).toContainText('1.350.000 ₫')
})

test('the form can leave the owner out and add them back', async ({ page }, info) => {
  await page.goto('/')
  const mai = await openDraft(page)
  const people = mai.getByRole('textbox', { name: 'Người chia' })
  const alone = mai.getByRole('checkbox', { name: 'Tôi không chia, chỉ thu tiền' })
  await alone.check()
  await expect(people).toHaveValue('Lan, Minh')
  await people.fill('Lan')
  await people.blur()
  await expect(people).toHaveValue('Lan')
  await alone.uncheck()
  await expect(people).toHaveValue('Mai, Lan')
  await alone.check()
  await expect(people).toHaveValue('Lan')
  await mai.screenshot({ path: info.outputPath('one-payer-form.png'), animations: 'disabled' })
  await mai.getByRole('button', { name: 'Xem cách chia' }).click()
  await expect(mai.locator('.bill-person')).toHaveCount(1)
  await expect(mai.locator('.bill-person')).toContainText('360.000 ₫')
  await mai.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await expect(mai.locator('.bill-summary')).toContainText('Còn phải thu360.000')
  await expect(mai.getByText('Mai (bạn) không chia, chỉ nhận tiền.')).toBeVisible()
})

for (const app of [undefined, 'Tiền điện nước']) {
  test('missing details are asked for and kept ' + (app ? 'on a QR screen' : 'in the normal tray'), async ({ page }) => {
    const calls = await fakeGroq(page, text => text.includes('360') ? bill([['Mai', 120000], ['Lan', 240000]], 'Ăn tối')
      : { code: 'INTENT_UNCLEAR', message: 'Tổng bill là bao nhiêu?' })
    const mai = await openAgent(page, app)
    const first = 'Tạo bill Ăn tối cho tôi và Lan'
    await say(mai, first)
    await expect(mai.locator('.agent-reply')).toHaveText(['Tổng bill là bao nhiêu?'])
    await expect(card(mai)).toHaveCount(0)
    await say(mai, '360 nghìn')
    await expect(card(mai)).toContainText('Ăn tối')
    expect(calls[2].history).toEqual([{ role: 'user', text: first }, { role: 'assistant', text: 'Bạn bổ sung thông tin còn thiếu để tạo bill nhé.' }])
    expect(calls[3]).toMatchObject({ path: 'split', text: first + '. 360 nghìn' })
    await expect(mai.locator('.receipt:not(.bill-draft)')).toHaveCount(0) // không nhầm thành chuyển tiền
  })
}

test('a new bill request or a refusal does not reuse the unfinished one', async ({ page }) => {
  const calls = await fakeGroq(page, () => ({ code: 'INTENT_UNCLEAR', message: 'Tổng bill là bao nhiêu?' }))
  const mai = await openAgent(page)
  await say(mai, 'Tạo bill Ăn tối cho tôi và Lan')
  await expect(mai.locator('.agent-reply')).toHaveCount(1)
  await say(mai, 'Tạo bill taxi cho tôi và Minh')
  await expect(mai.locator('.agent-reply')).toHaveCount(2)
  expect(calls.at(-1)!.text).toBe('Tạo bill taxi cho tôi và Minh')
  await say(mai, 'thôi không tạo nữa')
  await expect(mai.getByText('Ok bạn.')).toBeVisible()
  await say(mai, '100k')
  await expect(mai.locator('.agent-reply')).toHaveCount(4)
  expect(calls.at(-1)!.text).toBe('100k')
})

test('a draft can be edited or cancelled before anything is saved', async ({ page }) => {
  await fakeGroq(page, () => bill([['Mai', 50000], ['Lan', 250000]]))
  const mai = await openAgent(page)
  await say(mai, said)
  await card(mai).getByRole('button', { name: 'Hủy' }).click()
  await expect(card(mai)).toContainText('Đã hủy bản nháp')
  await expect(card(mai).getByRole('button')).toHaveCount(0)
  await say(mai, 'Tạo bill khác')
  await card(mai).last().getByRole('button', { name: 'Sửa chi tiết' }).click()
  await expect(mai.getByRole('heading', { name: 'Kiểm tra cách chia' })).toBeVisible()
  await expect(mai.locator('.bill-person').last()).toContainText('250.000 ₫')
  await mai.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await expect(mai.getByRole('heading', { name: 'Chi tiết bill' })).toBeVisible()
  await mai.getByRole('button', { name: 'Quay lại' }).click()
  await expect(mai.locator('.debt-card')).toHaveCount(1)
})

test('a lost reply creates one bill even after closing and reopening the tray', async ({ page }) => {
  await fakeGroq(page, () => bill([['Mai', 50000], ['Lan', 250000]]))
  let calls = 0
  await page.route('**/api/v1/bills', async route => {
    if (++calls > 1) return route.continue()
    await route.fetch()
    await route.abort()
  })
  const mai = await openAgent(page, 'Tiền điện nước')
  await say(mai, said)
  await card(mai).getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await expect(card(mai).getByRole('alert')).toContainText('Không kết nối được máy chủ')
  await mai.getByRole('button', { name: 'Đóng Pay Agent' }).click()
  await mai.getByRole('button', { name: 'Mở Pay Agent' }).click()
  await card(mai).getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await expect(card(mai)).toContainText('✓ Đã tạo bill')
  await card(mai).getByRole('button', { name: 'Xem bill' }).click()
  await expect(mai.getByRole('heading', { name: 'Chi tiết bill' })).toBeVisible() // màn trước cũng có nút Quay lại
  await mai.getByRole('button', { name: 'Quay lại' }).click()
  await expect(mai.locator('.debt-card')).toHaveCount(1)
})

test('a bill draft fits a 320px phone', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await fakeGroq(page, () => bill([['Mai', 50000], ['Nguyễn Trần Hoàng Minh Phương Anh', 200000], ['Lan', 50000]]))
  const mai = await openAgent(page)
  await say(mai, said)
  await expect(card(mai)).toBeVisible()
  await card(mai).getByRole('button', { name: 'Xác nhận tạo bill' }).scrollIntoViewIfNeeded()
  await expect(mai.getByRole('textbox', { name: 'Nhắn Pay Agent' })).toBeInViewport()
  expect(await mai.locator('.phone-screen').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  // Số tiền phải hiện đủ trong thẻ, kể cả khi tên dài.
  const box = (await card(mai).boundingBox())!
  for (const amount of await card(mai).locator('li b').all()) {
    const item = (await amount.boundingBox())!
    expect(item.x + item.width).toBeLessThanOrEqual(box.x + box.width - 5)
    expect(await amount.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  }
  await mai.screenshot({ path: info.outputPath('bill-small.png'), animations: 'disabled' })
})
