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

test('nothing is sent until the user agrees, and the choice is remembered', async ({ page }, info) => {
  const sent = await setup(page)
  await page.route('**/agent/messages', route => route.fulfill({ json: { kind: 'stats', reply: 'Cần thu 0 ₫', provider: 'groq' } }))
  await expect(page.getByRole('button', { name: 'AI: Bộ luật' })).toBeVisible()
  await ask(page)
  const dialog = page.getByRole('dialog', { name: 'Cho Groq đọc dữ liệu để trả lời?' })
  await expect(dialog).toBeVisible()
  await page.screenshot({ path: info.outputPath('dialog.png'), animations: 'disabled' })
  await page.waitForTimeout(300)
  expect(sent).toEqual([])
  await dialog.getByRole('button', { name: 'Đồng ý dùng Groq' }).click()
  await expect(mai(page).getByText('Hiểu yêu cầu bằng Groq. Nội dung do app trả lời.')).toBeVisible()
  expect(sent).toEqual(['groq'])
  await page.screenshot({ path: info.outputPath('answer.png'), animations: 'disabled' })
  await page.reload()
  await expect(page.getByRole('button', { name: 'AI: Groq' })).toBeVisible()
  await ask(page)
  await expect.poll(() => sent).toEqual(['groq', 'groq'])
  await expect(dialog).toHaveCount(0)

  // Rút lại đồng ý thì câu sau không còn được phép gửi ra ngoài.
  await page.getByRole('button', { name: 'AI: Groq' }).click()
  await dialog.getByRole('button', { name: 'Chỉ dùng bộ luật' }).click()
  await ask(page)
  await expect.poll(() => sent).toEqual(['groq', 'groq', undefined])
})

test('closing the question uses rules once and asks again next time', async ({ page }) => {
  const sent = await setup(page)
  await ask(page)
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(mai(page).getByRole('status')).toContainText('Cần thu 0 ₫')
  expect(sent).toEqual([undefined])
  await ask(page)
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('agreeing to one provider does not cover another', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v2', 'external:yes'))
  const sent = await setup(page)
  await ask(page)
  await page.getByRole('button', { name: 'Chỉ dùng bộ luật' }).click()
  await expect.poll(() => sent).toEqual([undefined])
})

test('splitting and on-screen QR requests carry the consent', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v2', 'groq:yes'))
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
  await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v2', 'groq:yes'))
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
  test('AI choice fits ' + width + 'px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 700 })
    await setup(page)
    const button = page.getByRole('button', { name: 'AI: Bộ luật' })
    await expect(button).toBeVisible()
    await page.screenshot({ path: info.outputPath('top.png'), animations: 'disabled' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await button.click()
    await page.screenshot({ path: info.outputPath('dialog.png'), animations: 'disabled' })
    const dialog = page.getByRole('dialog')
    expect(await dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
    await dialog.getByRole('button', { name: 'Đồng ý dùng Groq' }).click()
    await expect(page.getByRole('button', { name: 'AI: Groq' })).toBeVisible()
  })
}

test('an earlier text-only consent is asked again before any wallet data is sent', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v1', 'groq:yes'))
  const headers: Record<string, string>[] = []
  page.on('request', request => { if (request.url().endsWith('/agent/messages')) headers.push(request.headers()) })
  await setup(page)
  await expect(page.getByRole('button', { name: 'AI: Bộ luật' })).toBeVisible()
  await ask(page)
  const dialog = page.getByRole('dialog', { name: 'Cho Groq đọc dữ liệu để trả lời?' })
  for (const text of ['số dư, giao dịch, bill, khoản nợ', 'tin nhắn của bạn', 'số tài khoản', 'Chỉ dùng dữ liệu giả', 'gồm cả câu trả lời có số liệu']) {
    await expect(dialog).toContainText(text)
  }
  expect(headers).toEqual([])
  await dialog.getByRole('button', { name: 'Chỉ dùng bộ luật' }).click()
  await expect.poll(() => headers.length).toBe(1)
  expect([headers[0]['x-ai-consent'], headers[0]['x-ai-data-consent']]).toEqual([undefined, undefined])
  await page.getByRole('button', { name: 'AI: Bộ luật' }).click()
  await dialog.getByRole('button', { name: 'Đồng ý dùng Groq' }).click()
  await ask(page)
  await expect.poll(() => headers.length).toBe(2)
  expect([headers[1]['x-ai-consent'], headers[1]['x-ai-data-consent']]).toEqual(['groq', 'groq'])
  // Bảng đồng ý dài hơn nên phải vừa màn hình nhỏ và bấm được cả hai nút.
  await page.setViewportSize({ width: 320, height: 600 })
  await page.getByRole('button', { name: 'AI: Groq' }).click()
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  for (const name of ['Chỉ dùng bộ luật', 'Đồng ý dùng Groq']) {
    await dialog.getByRole('button', { name }).scrollIntoViewIfNeeded()
    await expect(dialog.getByRole('button', { name })).toBeInViewport()
  }
  await page.screenshot({ path: info.outputPath('consent-320.png') })
})

test('the team API never receives wallet data or earlier answers', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v2', 'external:yes'))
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
  await page.getByRole('button', { name: /^AI:/ }).click()
  await expect(page.getByRole('dialog')).toContainText('Không gửi kèm: số dư')
})

for (const width of [1440, 320]) {
  test('an answer written by Groq is labelled and shows the app data at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v2', 'groq:yes'))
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
