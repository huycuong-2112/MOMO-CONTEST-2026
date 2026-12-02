import { expect, test } from '@playwright/test'
import { toggleUser } from './helpers'

test('the phone clock follows Vietnam time and moves to the next minute and day', async ({ page }) => {
  // 23:59 giờ Việt Nam ngày thứ hai 30/11, để thấy cả giờ lẫn ngày đổi.
  await page.clock.install({ time: new Date('2026-11-30T23:59:30+07:00') })
  await page.goto('/')
  await toggleUser(page, 'Mai')
  const phone = page.locator('#phone-mai, [aria-label="Máy Mai"]').first()
  const clock = phone.locator('.launcher-clock')
  await expect(clock).toContainText('23:59')
  await expect(clock).toContainText('Thứ hai, 30 tháng 11')
  await expect(phone.locator('.status b')).toHaveText('23:59')
  await page.clock.runFor(31_000)
  await expect(clock).toContainText('0:00')
  await expect(clock).toContainText('Thứ ba, 1 tháng 12')
  await expect(phone.locator('.status b')).toHaveText('0:00')
  await page.clock.runFor(60_000)
  await expect(clock).toContainText('0:01')
})
