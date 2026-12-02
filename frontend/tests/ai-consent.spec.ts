import { expect, test, type Page } from '@playwright/test'
import { chooseQr, openDraft, toggleUser } from './helpers'

// Backend test luôn chạy bộ luật. Ở đây chỉ giả phần báo tên provider, rồi xem trình duyệt gửi gì. Không gọi AI thật.
async function setup(page: Page, name = 'groq') {
  const sent: (string | undefined)[] = []
  await page.route('**/api/v1/health', route => route.fulfill({ json: { status: 'ok', agentProvider: name } }))
  page.on('request', request => {
    if (/\/(agent\/(messages|split)|payments\/prepare)$/.test(request.url())) sent.push(request.headers()['x-ai-consent'])
  })
  await page.goto('/')
  return sent
}
const mai = (page: Page) => page.getByRole('region', { name: 'Máy Mai', exact: true })
async function ask(page: Page, text = 'Thống kê') {
  if (!await mai(page).isVisible()) {
    await toggleUser(page, 'Mai')
    await mai(page).getByRole('button', { name: 'Mở Pay Agent' }).click()
  }
  await mai(page).getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill(text)
  await mai(page).getByRole('button', { name: 'Gửi tin nhắn' }).click()
}

test('Groq is used without asking, and the page says so', async ({ page }, info) => {
  const headers: Record<string, string>[] = []
  page.on('request', request => { if (request.url().endsWith('/agent/messages')) headers.push(request.headers()) })
  await setup(page)
  await page.route('**/agent/messages', route => route.fulfill({ json: { kind: 'stats', reply: 'Cần thu 0 ₫', provider: 'groq' } }))
  await expect(page.getByRole('button', { name: /^AI:/ })).toHaveCount(0)
  await expect(page.getByText('Pay Agent dùng Groq để hiểu câu nhắn')).toBeVisible()
  await ask(page)
  await expect(mai(page).getByText('Hiểu yêu cầu bằng Groq. Nội dung do app trả lời.')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect([headers[0]['x-ai-consent'], headers[0]['x-ai-data-consent']]).toEqual(['groq', 'groq'])
  await page.screenshot({ path: info.outputPath('answer.png'), animations: 'disabled' })
})

test('splitting and on-screen QR requests carry the consent', async ({ page }) => {
  const sent = await setup(page)
  const phone = await openDraft(page)
  await phone.getByRole('button', { name: 'Dùng giọng nói' }).click()
  await phone.getByRole('button', { name: 'Dùng câu mẫu' }).click()
  await phone.getByRole('button', { name: 'Xem cách chia' }).click()
  await expect(phone.getByRole('heading', { name: 'Kiểm tra cách chia' })).toBeVisible()
  await phone.getByRole('button', { name: 'Về màn hình chính' }).click()
  await phone.getByRole('button', { name: 'Tiền điện nước' }).click()
  await phone.getByRole('button', { name: 'Mở Pay Agent' }).click()
  await phone.getByRole('button', { name: 'Thử QR trên màn hình này' }).click()
  await chooseQr(phone)
  await expect(phone.locator('.receipt')).toBeVisible()
  expect(sent).toEqual(['groq', 'groq', 'groq'])
})

test('rules never ask and an unknown configuration never sends consent', async ({ page }) => {
  const sent = await setup(page, 'rules')
  await ask(page)
  await expect(mai(page).getByRole('status')).toContainText('Cần thu 0 ₫')
  await expect(page.getByRole('button', { name: /^AI:/ })).toHaveCount(0)
  await page.unroute('**/api/v1/health')
  await page.route('**/api/v1/health', route => route.abort())
  await page.reload()
  await ask(page)
  await expect(mai(page).getByRole('status')).toContainText('Cần thu 0 ₫')
  expect(sent).toEqual([undefined, undefined])
})

for (const width of [390, 320]) {
  test('the header and the Groq note fit ' + width + 'px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 700 })
    await setup(page)
    await expect(page.getByRole('button', { name: 'Database', exact: true })).toBeVisible()
    await expect(page.getByText('Pay Agent dùng Groq để hiểu câu nhắn')).toBeVisible()
    await page.screenshot({ path: info.outputPath('top.png'), animations: 'disabled' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}

test('the team API never receives wallet data or earlier answers', async ({ page }) => {
  const requests: { headers: Record<string, string>; body: { history: { role: string; text: string }[] } }[] = []
  await page.route('**/agent/messages', route => {
    requests.push({ headers: route.request().headers(), body: route.request().postDataJSON() })
    return route.fulfill({ json: { kind: 'receivables', reply: 'Bạn còn cần thu 240.000 ₫', provider: 'external' } })
  })
  await setup(page, 'external')
  for (const text of ['Ai nợ tôi?', 'còn Lan thì sao?']) {
    await ask(page, text)
    await expect(mai(page).locator('.agent-turns .bubble.mine').last()).toHaveText(text)
    await expect(mai(page).getByText('Đang trả lời…')).toHaveCount(0)
  }
  expect(requests.map(item => [item.headers['x-ai-consent'], item.headers['x-ai-data-consent']])).toEqual([['external', undefined], ['external', undefined]])
  expect(JSON.stringify(requests[1].body)).not.toContain('240.000')
})

for (const width of [1440, 320]) {
  test('an answer written by Groq is labelled and shows the app data at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 })
    const data = 'Mình không thấy khoản cần trả nào, ghi nợ trong tháng 12/2026.\n\nBạn cần trả Minh, tổng 60.000 ₫, ghi nợ trong tháng 11/2026:\n• Taxi: 60.000 ₫ cho Minh'
    await page.route('**/agent/messages', route => route.fulfill({ json: route.request().postDataJSON().text === 'Số dư'
      ? { kind: 'balance', provider: 'groq', reply: 'Số dư ví của Mai là 1.250.000 ₫ (mô phỏng).' }
      : { kind: 'debts', provider: 'groq', aiWritten: true, data, reply: 'Tháng 11/2026 bạn cần trả nhiều hơn tháng 12/2026 60.000 ₫.' } }))
    await setup(page)
    await ask(page, 'So sánh nợ tháng 11 với tháng 12')
    const label = mai(page).getByText('Groq viết từ dữ liệu trong app, có thể chưa chính xác.')
    await expect(label).toBeVisible()
    await expect(mai(page).getByText('Taxi: 60.000 ₫ cho Minh')).toBeHidden()
    await mai(page).getByText('Xem số liệu từ app').click()
    await expect(mai(page).getByText('Taxi: 60.000 ₫ cho Minh')).toBeVisible()
    expect(await mai(page).locator('.phone-screen').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
    await mai(page).scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath('tool-answer-' + width + '.png'), animations: 'disabled' })
    // Câu do app viết, ví dụ khi câu của Groq không khớp dữ liệu, không mang nhãn này.
    await ask(page, 'Số dư')
    await expect(mai(page).getByText('Hiểu yêu cầu bằng Groq. Nội dung do app trả lời.')).toBeVisible()
    await expect(label).toHaveCount(1)
    await expect(mai(page).locator('.agent-data')).toHaveCount(1)
  })
}
