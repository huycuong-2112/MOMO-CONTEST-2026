import type { TraceStep } from '../lib/demo'

export type Journey = 'qr' | 'group' | 'debt'
export type Step = [title: string, description: string, source: 'UI' | 'AI' | 'Dịch vụ']
/** Dòng chi tiết của một bước, lấy từ các bước backend đã chạy. `ok: false` là dừng ở bước đó. */
export type Note = { text: string; ok: boolean }
export type Notes = Record<number, Note>
// Chỉ số bước khớp với các lệnh update(...) trong Payer.tsx và Owner.tsx. Đổi thứ tự bước thì sửa cả hai nơi đó.
export const journeys: Record<Journey, { title: string; description: string; role: string; button: string; questions?: string[]; start: string; steps: Step[] }> = {
  qr: { title: 'Chuyển tiền QR ngay trên màn hình', description: 'MoCare quét mã đang hiện, bạn xác nhận.', role: 'Mọi máy',
    button: 'Thử với Tiền điện nước', start: 'Nhắn "Trả tiền QR trên màn hình".', steps: [
      ['Nhắn yêu cầu','"Trả tiền QR trên màn hình".','UI'],
      ['Quét màn hình','Tìm mã QR đang hiện, bạn chọn mã.','UI'],
      ['AI hiểu câu','Có phải lệnh chuyển, số tiền nào.','AI'],
      ['Code kiểm tra','Đối chiếu QR, người nhận, số tiền.','Dịch vụ'],
      ['Bạn xác nhận','Bấm Xác nhận chuyển.','UI'],
      ['Chuyển tiền','Trừ ví, ghi biên lai.','Dịch vụ'],
    ] },
  group: { title: 'Tự động tạo bill', description: 'Nói một câu, AI chia tiền.', role: 'Người tạo bill',
    button: 'Thử tạo bill', start: 'Bấm mic rồi nói, hoặc Dùng câu mẫu.', steps: [
      ['Nhận câu nói','Bạn nói hoặc dùng câu mẫu.','UI'],
      ['AI trích xuất','Tên bill, tổng tiền, người trả.','AI'],
      ['Code chia tiền','Tính phần từng người, ghi vào nháp.','Dịch vụ'],
      ['Bạn xác nhận','Sửa nếu cần.','UI'],
      ['Lưu bill','Mỗi người một mã QR.','Dịch vụ'],
      ['Gửi link','Bấm Hỏi AI lấy link.','Dịch vụ'],
    ] },
  debt: { title: 'AI quản lý các khoản thu chi', description: 'Hỏi AI còn nợ ai, còn thu ai.', role: 'Mọi máy',
    button: '', questions: ['Tôi còn nợ ai?', 'Ai còn nợ tôi?'], start: 'Chọn một câu hỏi để gửi cho MoCare.', steps: [
      ['Nhận câu hỏi','Ví dụ "Tôi còn nợ ai?".','UI'],
      ['Xét quyền','Chỉ dữ liệu của máy này.','Dịch vụ'],
      ['AI hiểu câu hỏi','Chọn tool cần gọi.','AI'],
      ['Gọi tool','get_data đọc database.','Dịch vụ'],
      ['Nhận dữ liệu','Code tính tổng tiền.','Dịch vụ'],
      ['Kiểm chứng','Đối chiếu rồi trả lời.','Dịch vụ'],
    ] },
}

/** Đổi các bước backend đã chạy thành dòng chi tiết cho từng bước. Trả bước hiện tại và có dừng giữa chừng không. */
export function fromTrace(trace: TraceStep[], stages: Partial<Record<TraceStep['stage'], number>>, first: string, done: number) {
  const notes: Notes = first ? { 0: { text: '“' + first + '”', ok: true } } : {}
  let stop: number | undefined
  for (const step of trace) {
    const index = stages[step.stage]
    if (index === undefined) continue
    notes[index] = { text: step.text, ok: step.ok }
    if (!step.ok && stop === undefined) stop = index
  }
  return { notes, step: stop ?? done, stop: stop !== undefined }
}
export const moneyStages = { auth: 1, understand: 2, tool: 3, data: 4, check: 5 } as const
export const billStages = { extract: 1, split: 2 } as const
export const qrStages = { understand: 2, check: 3, pay: 5 } as const
