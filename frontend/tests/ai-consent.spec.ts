import { expect, test, type Page } from '@playwright/test'
import { openDraft, toggleUser } from './helpers'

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
  const dialog = page.getByRole('dialog', { name: 'Dùng Groq để hiểu câu của bạn?' })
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
  await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v1', 'external:yes'))
  const sent = await setup(page)
  await ask(page)
  await page.getByRole('button', { name: 'Chỉ dùng bộ luật' }).click()
  await expect.poll(() => sent).toEqual([undefined])
})

test('splitting and on-screen QR requests carry the consent', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v1', 'groq:yes'))
  const sent = await setup(page)
  const phone = await openDraft(page)
  await phone.getByRole('button', { name: 'Dùng giọng nói' }).click()
  await phone.getByRole('button', { name: 'Dùng câu mẫu' }).click()
  await phone.getByRole('button', { name: 'Xem cách chia' }).click()
  await expect(phone.getByRole('heading', { name: 'Kiểm tra cách chia' })).toBeVisible()
  await phone.getByRole('button', { name: 'Về màn hình chính' }).click()
  await phone.getByRole('button', { name: 'Tiền điện nước' }).click()
  await phone.getByRole('button', { name: 'Mở Pay Agent' }).click()
  await phone.getByRole('button', { name: 'Dùng câu mẫu' }).click()
  await phone.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(phone.locator('.receipt')).toBeVisible()
  expect(sent).toEqual(['groq', 'groq', 'groq'])
})

test('rules never ask and an unknown configuration never sends consent', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v1', 'groq:yes'))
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
