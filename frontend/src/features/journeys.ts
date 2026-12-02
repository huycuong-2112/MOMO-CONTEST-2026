export type Journey = 'qr' | 'group' | 'debt'
export type Step = [title: string, description: string, source: 'UI' | 'Dịch vụ']
// Chỉ số bước khớp với các lệnh update(...) trong Payer.tsx và Owner.tsx. Đổi thứ tự bước thì sửa cả hai nơi đó.
export const journeys: Record<Journey, { title: string; description: string; role: string; button: string; start: string; steps: Step[] }> = {
  qr: { title: 'Chuyển tiền QR ngay trên màn hình', description: 'Agent quét mã đang hiện, bạn xác nhận.', role: 'Mọi máy',
    button: 'Thử với Tiền điện nước', start: 'Nhắn "Trả tiền QR trên màn hình".', steps: [
      ['Mở màn có QR','Ví dụ Tiền điện nước.','UI'],
      ['Nhắn yêu cầu','"Trả tiền QR trên màn hình".','UI'],
      ['Chọn mã','Agent quét màn hình.','Dịch vụ'],
      ['Kiểm tra','Người nhận, số tiền, số dư.','Dịch vụ'],
      ['Xác nhận','Bấm Xác nhận chuyển.','UI'],
      ['Biên lai','Hiện ngay trong chat.','Dịch vụ'],
    ] },
  group: { title: 'Tự động tạo bill', description: 'Nói một câu, AI chia tiền.', role: 'Người tạo bill',
    button: 'Thử tạo bill', start: 'Bấm Dùng giọng nói hoặc Dùng câu mẫu.', steps: [
      ['Nói yêu cầu','"Ăn tối 360k chia đều 3 người".','UI'],
      ['AI lập bản nháp','Chia phần từng người.','Dịch vụ'],
      ['Xác nhận','Sửa nếu cần.','UI'],
      ['Lưu bill','Mỗi người một mã QR.','Dịch vụ'],
      ['Gửi link','Qua Tin nhắn.','Dịch vụ'],
      ['Nhắc trả','Người đã ghi nợ.','Dịch vụ'],
    ] },
  debt: { title: 'AI quản lý các khoản thu chi', description: 'Ghi nợ rồi hỏi AI.', role: 'Mọi máy',
    button: 'Thử với bill Taxi', start: 'Mở phần của Lan trong bill Taxi.', steps: [
      ['Mở bill Taxi','Phần của Lan 60.000 ₫.','Dịch vụ'],
      ['Chọn phần','Xem số tiền, mã QR.','UI'],
      ['Ghi nợ','Lưu để trả sau.','UI'],
      ['Lưu khoản','Gắn vào tài khoản.','Dịch vụ'],
      ['Cần trả','Thẻ Taxi hiện trong ví.','UI'],
      ['Hỏi Pay Agent','"Tôi nợ ai?"','Dịch vụ'],
    ] },
}
