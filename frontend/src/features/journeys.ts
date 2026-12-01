export type Journey = 'qr' | 'group' | 'debt'
export type Step = [title: string, description: string, source: 'UI' | 'Dịch vụ']
export const journeys: Record<Journey, { title: string; description: string; role: string; start: string; steps: Step[] }> = {
  qr: { title: 'Chuyển tiền từ QR trên màn hình', description: 'Dùng giọng nói để chuyển tiền từ QR đang mở.', role: 'Mọi máy',
    start: 'Bấm Thử với Tiền điện nước để bắt đầu.', steps: [
      ['Mở màn hình có QR','Hóa đơn Tiền điện nước, hoặc QR trong tin nhắn thật.','UI'],
      ['Nhận yêu cầu chuyển tiền','Nói hoặc nhập yêu cầu trong khay Agent.','UI'],
      ['Đọc QR và hiểu lệnh','Quét những gì đang hiện rồi bạn chọn mã.','Dịch vụ'],
      ['Hiện thẻ kiểm tra','Đối chiếu thông tin ngay trong chat.','UI'],
      ['Xác nhận chuyển','Bấm Xác nhận chuyển trên thẻ.','UI'],
      ['Trả kết quả chuyển tiền','Xem biên lai trong đoạn chat.','Dịch vụ'],
    ] },
  group: { title: 'Quản lý hóa đơn nhóm', description: 'Chia tiền, gửi link và theo dõi ai đã trả.', role: 'Người tạo bill',
    start: 'Bấm Thử tạo và chia bill để bắt đầu.', steps: [
      ['Nhập yêu cầu chia tiền','Nhập tay hoặc dùng giọng nói.','UI'],
      ['Tính và kiểm tra cách chia','Kiểm tra phần tiền của từng người.','UI'],
      ['Duyệt và tạo hóa đơn','Chỉnh các phần tiền rồi xác nhận.','UI'],
      ['Lưu hóa đơn','Tạo hóa đơn cùng các phần phải trả.','Dịch vụ'],
      ['Lấy link hóa đơn','Agent trả đường dẫn để sao chép.','Dịch vụ'],
      ['Gửi lời nhắc','Nhắc người đã ghi nợ nhưng chưa trả.','Dịch vụ'],
    ] },
  debt: { title: 'Quản lý hóa đơn nợ', description: 'Lưu khoản trả sau và tìm khoản cần ưu tiên.', role: 'Người trả',
    start: 'Chọn Thử ghi nợ để mở bill Cà phê.', steps: [
      ['Mở link hóa đơn chung','Người trả mở bill Cà phê.','Dịch vụ'],
      ['Chọn phần của mình','Hiện số tiền, cách chia và QR riêng.','UI'],
      ['Chọn Ghi nợ','Lưu phần tiền để trả sau.','UI'],
      ['Gắn khoản vào tài khoản','Lưu khoản theo phần của người trả.','Dịch vụ'],
      ['Hiện khoản trong Cần trả','Hiện thẻ Cà phê · 85.000 ₫.','UI'],
      ['Sắp xếp khoản cần trả','Theo thời gian, số tiền hoặc số lần nhắc.','UI'],
    ] },
}
