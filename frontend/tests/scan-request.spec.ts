import { expect, test } from '@playwright/test'
import { isScanRequest } from '../src/lib/screen'

test('scan sentences are recognised without catching transfers, refusals or questions', () => {
  for (const text of ['quét mã QR trên màn hình', 'Quét QR', 'quet ma qr tren man hinh', 'Đọc mã QR này giúp mình', 'quét màn hình đi',
    'Kiểm tra mã QR', 'check QR', 'scan QR', 'Thử QR trên màn hình này', 'quét mã bên kia vừa gửi', 'Quét đi']) expect(isScanRequest(text), text).toBe(true)
  for (const text of ['chào', 'Chuyển tiền theo mã QR', 'quét QR rồi chuyển 50k', 'Quét mã và thanh toán', 'quét mã rồi trả giúp mình',
    'đừng quét mã QR', 'không cần quét QR', 'Cách quét mã QR?', 'quét QR thế nào', 'Lấy link bill vừa tạo', 'Ai còn nợ tôi?', 'mã QR là gì']) expect(isScanRequest(text), text).toBe(false)
})
