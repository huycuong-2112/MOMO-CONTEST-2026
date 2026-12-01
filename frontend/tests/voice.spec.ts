import { expect, test, type Page } from '@playwright/test'
import { openDraft, toggleUser } from './helpers'

// Mic và Groq đều là giả: không ghi âm thật, không gọi Groq thật.
const mai = (page: Page) => page.getByRole('region', { name: 'Máy Mai', exact: true })
async function setup(page: Page, { provider = 'groq', deny = '' } = {}) {
  const sent: { type?: string; consent?: string; size: number }[] = []
  await page.addInitScript(denied => {
    const log = { opened: 0, stopped: 0 }
    Object.assign(window, { micLog: log })
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => {
      if (denied) throw new DOMException('x', denied)
      log.opened++
      return { getTracks: () => [{ stop: () => { log.stopped++ } }] }
    } } })
    class FakeRecorder {
      static isTypeSupported = (type: string) => type.startsWith('audio/webm')
      state = 'inactive'; mimeType = 'audio/webm;codecs=opus'
      ondataavailable?: (event: { data: Blob }) => void
      onstop?: () => void
      start() { this.state = 'recording' }
      stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['am-thanh']) }); this.onstop?.() }
    }
    Object.defineProperty(window, 'MediaRecorder', { value: FakeRecorder })
  }, deny)
  await page.route('**/api/v1/health', route => route.fulfill({ json: { status: 'ok', agentProvider: provider } }))
  await page.route('**/agent/transcriptions', route => {
    const headers = route.request().headers()
    sent.push({ type: headers['content-type'], consent: headers['x-ai-voice-consent'], size: route.request().postDataBuffer()?.length ?? 0 })
    return route.fulfill({ json: { text: 'Chuyển tiền cho Lan' } })
  })
  await page.goto('/')
  await toggleUser(page, 'Mai')
  await mai(page).getByRole('button', { name: 'Mở Pay Agent' }).click()
  return sent
}
const micLog = (page: Page) => page.evaluate(() => (window as unknown as { micLog: { opened: number; stopped: number } }).micLog)
const press = (page: Page) => mai(page).getByRole('button', { name: 'Nói với Pay Agent' }).click()
const agree = (page: Page) => page.getByRole('button', { name: 'Đồng ý gửi giọng nói' }).click()

test('voice needs its own consent, then fills the box without sending', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('pay-agent-ai-consent-v2', 'groq:yes'))
  const sent = await setup(page)
  const messages: string[] = []
  page.on('request', request => { if (request.url().endsWith('/agent/messages')) messages.push(request.url()) })
  await press(page)
  const dialog = page.getByRole('dialog', { name: 'Gửi giọng nói cho Groq?' })
  await expect(dialog).toBeVisible() // đồng ý gửi chữ chưa đủ
  expect((await micLog(page)).opened).toBe(0)
  await page.screenshot({ path: info.outputPath('voice-consent.png'), animations: 'disabled' })
  await agree(page)
  await expect(mai(page).getByText(/^Đang nghe…/)).toBeVisible()
  await mai(page).getByRole('button', { name: 'Xong ghi âm' }).click()
  await expect(mai(page).getByRole('textbox', { name: 'Nhắn Pay Agent' })).toHaveValue('Chuyển tiền cho Lan')
  expect(sent).toEqual([{ type: 'audio/webm;codecs=opus', consent: 'groq', size: 8 }])
  expect(await micLog(page)).toEqual({ opened: 1, stopped: 1 }) // mic đã tắt
  expect(messages).toEqual([])
  await page.reload()
  await toggleUser(page, 'Mai')
  await mai(page).getByRole('button', { name: 'Mở Pay Agent' }).click()
  await press(page)
  await expect(mai(page).getByText(/^Đang nghe…/)).toBeVisible() // đã nhớ lựa chọn
  // Chọn bộ luật thì rút luôn đồng ý gửi giọng nói.
  await mai(page).getByRole('button', { name: 'Xong ghi âm' }).click()
  await page.getByRole('button', { name: 'AI: Groq' }).click()
  await page.getByRole('button', { name: 'Chỉ dùng bộ luật' }).click()
  await press(page)
  await expect(dialog).toBeVisible()
})

test('refusing or closing the question never opens the microphone', async ({ page }) => {
  const sent = await setup(page)
  for (const refuse of [() => page.getByRole('button', { name: 'Không, tôi sẽ nhập tay' }).click(), () => page.keyboard.press('Escape')]) {
    await press(page)
    await expect(page.getByRole('dialog')).toBeVisible()
    await refuse()
    await expect(mai(page).getByRole('alert')).toContainText('Mic cần bạn đồng ý')
  }
  expect(sent).toEqual([])
  expect((await micLog(page)).opened).toBe(0)
})

test('closing the tray or hiding the phone drops the recording', async ({ page }) => {
  const sent = await setup(page)
  await press(page)
  await agree(page)
  await expect(mai(page).getByText(/^Đang nghe…/)).toBeVisible()
  await mai(page).getByRole('button', { name: 'Đóng Pay Agent' }).click()
  await mai(page).getByRole('button', { name: 'Mở Pay Agent' }).click()
  await press(page)
  await expect(mai(page).getByText(/^Đang nghe…/)).toBeVisible()
  await toggleUser(page, 'Mai')
  await page.waitForTimeout(300)
  expect(sent).toEqual([])
  const { opened, stopped } = await micLog(page)
  expect(opened).toBe(2)
  expect(stopped).toBeGreaterThanOrEqual(2)
})

for (const [name, message] of [['NotAllowedError', 'Quyền mic đang bị chặn'], ['NotFoundError', 'Không tìm thấy mic'], ['NotReadableError', 'Mic đang được ứng dụng khác dùng']]) {
  test('explains ' + name, async ({ page }) => {
    await setup(page, { deny: name })
    await press(page)
    await agree(page)
    await expect(mai(page).getByRole('alert')).toContainText(message)
    await expect(mai(page).getByRole('button', { name: 'Nói với Pay Agent' })).toBeEnabled()
  })
}

test('a backend error is shown and the mic can be used again', async ({ page }) => {
  await setup(page)
  await page.route('**/agent/transcriptions', route => route.fulfill({ status: 422, json: { code: 'NO_SPEECH', message: 'Không nghe rõ.' } }), { times: 1 })
  for (const check of [() => expect(mai(page).getByRole('alert')).toContainText('Không nghe rõ.'),
    () => expect(mai(page).getByRole('textbox', { name: 'Nhắn Pay Agent' })).toHaveValue('Chuyển tiền cho Lan')]) {
    await press(page)
    const question = page.getByRole('button', { name: 'Đồng ý gửi giọng nói' })
    await expect(question.or(mai(page).getByText(/^Đang nghe…/))).toBeVisible()
    if (await question.isVisible()) await question.click()
    await mai(page).getByRole('button', { name: 'Xong ghi âm' }).click()
    await check()
  }
})

test('without Groq the browser is used and Brave-style errors are clear', async ({ page }) => {
  await page.addInitScript(() => {
    class Broken { onerror?: (event: { error: string }) => void; start() { setTimeout(() => this.onerror?.({ error: 'network' })) } stop() {} abort() {} }
    Object.defineProperty(window, 'SpeechRecognition', { value: Broken })
  })
  const sent = await setup(page, { provider: 'rules' })
  await press(page)
  await expect(mai(page).getByRole('alert')).toContainText('Brave thường chặn')
  expect(sent).toEqual([])
})

test('the bill form also uses Groq voice', async ({ page }) => {
  const sent = await setup(page)
  await toggleUser(page, 'Mai')
  await page.reload()
  const phone = await openDraft(page)
  await phone.getByRole('button', { name: 'Dùng giọng nói' }).click()
  await phone.getByRole('button', { name: 'Bấm mic' }).click()
  await agree(page)
  await phone.getByRole('button', { name: 'Xong ghi âm' }).click()
  await expect(phone.getByRole('textbox', { name: 'Yêu cầu chia tiền' })).toHaveValue('Chuyển tiền cho Lan')
  expect(sent).toHaveLength(1)
})
