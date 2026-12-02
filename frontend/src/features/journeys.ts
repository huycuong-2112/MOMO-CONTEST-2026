export type Journey = 'qr' | 'group' | 'debt'
export type Step = [title: string, description: string, source: 'UI' | 'Dịch vụ']
// Chỉ số bước khớp với các lệnh update(...) trong Payer.tsx và Owner.tsx. Đổi thứ tự bước thì sửa cả hai nơi đó.
export const journeys: Record<Journey, { title: string; description: string; role: string; button: string; start: string; steps: Step[] }> = {
  qr: { title: 'Chuyển tiền QR ngay trên màn hình', description: 'Nhắn hoặc nói, Agent quét mã đang hiện và chờ bạn xác nhận.', role: 'Mọi máy',
    button: 'Thử với Tiền điện nước', start: 'Bấm Thử với Tiền điện nước, rồi nhắn "Trả tiền QR trên màn hình".', steps: [
      ['Mở màn hình có mã QR','Tiền điện nước, bill của bạn bè hoặc QR trong tin nhắn.','UI'],
      ['Nhắn hoặc nói yêu cầu','Ví dụ "Trả tiền QR trên màn hình" trong khay Pay Agent.','UI'],
      ['Quét màn hình, chọn mã','AI hiểu lệnh, app đọc mã đang hiện. Bạn bấm chọn mã.','Dịch vụ'],
      ['Kiểm tra giao dịch','Người nhận đã khai báo, số tiền khớp QR, đủ số dư.','Dịch vụ'],
      ['Xác nhận chuyển','Xem thẻ rồi bấm Xác nhận chuyển hoặc Hủy.','UI'],
      ['Nhận biên lai','Biên lai hiện trong chat, số dư và bill cập nhật.','Dịch vụ'],
    ] },
  group: { title: 'Tự động tạo bill', description: 'Nói một câu, AI lập bản nháp và chia tiền cho từng người.', role: 'Người tạo bill',
    button: 'Thử tạo bill', start: 'Bấm Thử tạo bill, chọn Dùng giọng nói rồi nói hoặc bấm Dùng câu mẫu. Cũng có thể nhắn yêu cầu trong khay Pay Agent.', steps: [
      ['Nói yêu cầu chia tiền','Ví dụ "Tạo bill ăn tối 360k chia đều tôi, Lan và Hùng".','UI'],
      ['AI lập bản nháp','Tách tên bill, tổng tiền, người trả và phần của từng người.','Dịch vụ'],
      ['Kiểm tra và xác nhận','Sửa phần tiền nếu cần rồi bấm Xác nhận tạo bill.','UI'],
      ['Lưu bill','Mỗi người có một phần và một mã QR riêng.','Dịch vụ'],
      ['Gửi link','Bấm Hỏi AI lấy link, rồi Mở Tin nhắn để gửi.','Dịch vụ'],
      ['Nhắc trả','Nhắc người đã ghi nợ nhưng chưa trả.','Dịch vụ'],
    ] },
  debt: { title: 'AI quản lý các khoản thu chi', description: 'Ghi nợ để theo dõi, rồi hỏi AI ai nợ bạn và bạn nợ ai.', role: 'Mọi máy',
    button: 'Thử với bill Taxi', start: 'Bấm Thử với bill Taxi để mở phần của Lan.', steps: [
      ['Mở bill Taxi','Lan có phần 60.000 ₫ trong bill mẫu.','Dịch vụ'],
      ['Chọn phần của mình','Xem số tiền và mã QR riêng.','UI'],
      ['Bấm Ghi nợ','Lưu khoản để trả sau.','UI'],
      ['Gắn khoản vào tài khoản','Khoản thuộc về người đang dùng máy.','Dịch vụ'],
      ['Xem trong Cần trả','Thẻ Taxi · 60.000 ₫ hiện trong ví.','UI'],
      ['Hỏi Pay Agent','"Tôi nợ ai?", "So sánh tháng 11 với tháng 12". AI chỉ đọc dữ liệu của máy này.','Dịch vụ'],
    ] },
}
