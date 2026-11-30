import { expect, test, type Page } from '@playwright/test'
import { toggleUser } from './helpers'

type Body = { text: string; history: { role: string; text: string }[] }
const mai = (page: Page) => page.getByRole('region', { name: 'Máy Mai', exact: true })
/** Giả Groq bằng câu trả lời cố định, không gọi AI thật. */
async function fakeGroq(page: Page, consent = true) {
  const bodies: Body[] = []
  if (consent) await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v1', 'groq:yes'))
  await page.route('**/api/v1/health', route => route.fulfill({ json: { status: 'ok', agentProvider: 'groq' } }))
  await page.route('**/agent/messages', route => {
    const body = route.request().postDataJSON() as Body
    bodies.push(body)
    const kind = body.text.includes('nợ') ? 'receivables' : body.text.includes('QR') ? 'read_qr' : 'other'
    const reply = kind === 'receivables' ? 'Bạn còn cần thu 240.000 ₫' : kind === 'read_qr' ? 'Mình chưa thấy mã QR' : 'Trả lời: ' + body.text
    return route.fulfill({ json: { kind, reply, provider: route.request().headers()['x-ai-consent'] ? 'groq' : 'rules' } })
  })
  await page.goto('/')
  await toggleUser(page, 'Mai')
  return bodies
}
async function say(page: Page, text: string) {
  await mai(page).getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill(text)
  await mai(page).getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
}
const reply = (page: Page, text: string) => mai(page).locator('.agent-reply').getByText(text, { exact: true })

test('the agent keeps the conversation but never sends wallet answers back', async ({ page }, info) => {
  const bodies = await fakeGroq(page)
  await mai(page).getByRole('button', { name: 'Mở Pay Agent' }).click()
  for (const text of ['Chào', 'Ai còn nợ mình?', 'Câu hai']) {
    await say(page, text)
    await expect(mai(page).locator('.agent-turns .bubble').last()).toHaveText(text)
    await expect(mai(page).getByText('Đang trả lời…')).toHaveCount(0)
  }
  await expect(mai(page).locator('.agent-turns .bubble')).toHaveText(['Chào', 'Ai còn nợ mình?', 'Câu hai'])
  await expect(reply(page, 'Trả lời: Chào')).toBeAttached()
  await expect(mai(page).getByText('Groq trả lời, có thể chưa chính xác.').last()).toBeVisible()
  expect(bodies[2].history).toEqual([{ role: 'user', text: 'Chào' }, { role: 'assistant', text: 'Trả lời: Chào' }])
  for (let number = 1; number <= 6; number++) {
    await say(page, 'Tin ' + number)
    await expect(reply(page, 'Trả lời: Tin ' + number)).toBeInViewport()
  }
  expect(bodies.at(-1)!.history).toHaveLength(8)
  await mai(page).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('chat.png'), animations: 'disabled' })
})

test('the tray on a QR screen can chat and still prepares a transfer', async ({ page }, info) => {
  const bodies = await fakeGroq(page)
  await mai(page).getByRole('button', { name: 'Tiền điện nước' }).click()
  await mai(page).getByRole('button', { name: 'Mở Pay Agent' }).click()
  await say(page, 'chào')
  await expect(reply(page, 'Trả lời: chào')).toBeVisible()
  await expect(mai(page).getByRole('alert')).toHaveCount(0)
  await expect(mai(page).locator('.receipt')).toHaveCount(0)
  await mai(page).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('qr-chat.png'), animations: 'disabled' })
  await say(page, 'Đừng chuyển tiền')
  await expect(reply(page, 'Trả lời: Đừng chuyển tiền')).toBeVisible()
  await expect(mai(page).locator('.receipt')).toHaveCount(0)
  expect(bodies[1].history).toHaveLength(2)
  await say(page, 'Bạn thấy QR nào?')
  await expect(mai(page).getByText(/^Mình thấy mã QR của Điện nước An Bình, 428\.000 ₫/)).toBeVisible()
  await say(page, 'Chuyển 90k')
  await expect(mai(page).getByRole('alert')).toContainText('QR ghi 428.000 ₫')
  expect(bodies).toHaveLength(3) // sai số tiền thì báo lỗi, không chuyển sang trò chuyện
  await say(page, 'Chuyển tiền')
  await expect(mai(page).locator('.receipt')).toContainText('Xác nhận chuyển khoản')
  expect(bodies).toHaveLength(3)
})

test('rules keep the transfer hint and earlier rules turns are not sent after consent', async ({ page }) => {
  const bodies = await fakeGroq(page, false)
  await mai(page).getByRole('button', { name: 'Tiền điện nước' }).click()
  await mai(page).getByRole('button', { name: 'Mở Pay Agent' }).click()
  await say(page, 'chào')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(mai(page).getByRole('alert')).toContainText('Nhập yêu cầu chuyển tiền từ QR')
  await expect(page.getByRole('dialog')).toHaveCount(0) // mỗi câu chỉ hỏi một lần
  await mai(page).getByRole('button', { name: 'Về màn hình chính' }).click()
  await mai(page).getByRole('button', { name: 'Mở Pay Agent' }).click()
  await say(page, 'Bí mật trước khi đồng ý')
  await page.getByRole('button', { name: 'Chỉ dùng bộ luật' }).click()
  await expect(reply(page, 'Trả lời: Bí mật trước khi đồng ý')).toBeVisible()
  await page.getByRole('button', { name: 'AI: Bộ luật' }).click()
  await page.getByRole('button', { name: 'Đồng ý dùng Groq' }).click()
  await say(page, 'Sau khi đồng ý')
  await expect(reply(page, 'Trả lời: Sau khi đồng ý')).toBeVisible()
  expect(bodies.at(-1)!.history).toEqual([])
})

test('a chat error keeps the text and the earlier conversation', async ({ page }) => {
  await fakeGroq(page)
  await mai(page).getByRole('button', { name: 'Mở Pay Agent' }).click()
  await say(page, 'Chào')
  await expect(reply(page, 'Trả lời: Chào')).toBeVisible()
  await page.route('**/agent/messages', route => route.abort(), { times: 1 })
  await say(page, 'Câu lỗi')
  await expect(mai(page).getByRole('alert')).toContainText('Không kết nối được máy chủ')
  await expect(mai(page).getByRole('textbox', { name: 'Nhắn Pay Agent' })).toHaveValue('Câu lỗi')
  await expect(mai(page).locator('.agent-turns .bubble')).toHaveText(['Chào'])
})

test('a long reply fits a 320px phone', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await fakeGroq(page)
  await mai(page).getByRole('button', { name: 'Mở Pay Agent' }).click()
  await say(page, 'x'.repeat(300))
  await expect(mai(page).locator('.agent-reply')).toBeVisible()
  expect(await mai(page).locator('.phone-screen').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  await expect(mai(page).getByRole('textbox', { name: 'Nhắn Pay Agent' })).toBeInViewport()
  await mai(page).screenshot({ path: info.outputPath('long.png'), animations: 'disabled' })
})
