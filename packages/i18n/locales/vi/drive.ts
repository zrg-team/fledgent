import type { Translated } from '../../types'

export const drive: Translated<'drive'> = {
  title: 'Kiểm tra skill bằng {client}',
  sends:
    'Mỗi câu hỏi được gửi cho {client} trong một ngữ cảnh mới ngoài repo và dùng hạn mức gói của bạn.',
  codex: 'Codex dùng cấu hình mặc định, bỏ qua config.toml.',
  unlimited: 'Không giới hạn lượt gọi. Đợt kiểm tra tự kết thúc sau tối đa {rounds} lượt.',
  limited: 'Tối đa {count} lượt gọi.',
  agree: 'Nhập RUN để đồng ý > ',
  round: 'Lượt {round} · {count} câu hỏi',
  improve: 'Cải thiện nội dung skill',
  question: 'Câu hỏi {number}',
  expected: 'cần {command}',
  unchanged: 'Không đề xuất thay đổi',
  score: 'Chọn đúng lệnh trong các phiên giữ riêng: {before}% → {after}%',
  better: 'Xong sau {count} lượt gọi. Dự án đã có skill này.',
  same: 'Xong sau {count} lượt gọi. Nội dung mới không tốt hơn nên giữ nguyên như cũ.',
  saved: 'Các lượt đã xong được lưu lại. Lần chạy sau sẽ tiếp tục từ đó.',
}
