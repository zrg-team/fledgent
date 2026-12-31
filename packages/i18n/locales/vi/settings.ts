import type { Translated } from '../../types'

export const settings: Translated<'settings'> = {
  reading: 'Đọc các phiên',
  appSubtitle: 'Áp dụng cho toàn bộ ứng dụng trên máy này.',
  languageHint: 'Dùng cho mọi trang và thông báo.',
  vaultHint: 'Một mã bảo vệ khóa MCP của mọi dự án.',
  aboutMe: 'Về tôi',
  creator: 'Mình là @{author}, người tạo ra Fledgent.',
  githubProfile: 'Hồ sơ GitHub',
  background: 'Đọc phiên khi chạy nền',
  backgroundHint: 'Học từ quy ước và kết quả lệnh. Không gọi mô hình.',
  source: 'Phiên của client nào',
  sourceHint: 'Chỉ đọc các phiên thuộc đúng repo này.',
  interval: 'Đọc ít nhất mỗi',
  sessionsHere: 'Phiên trong repo này',
  lastRead: 'Đọc phiên lần cuối {time}',
  intervalHint:
    'Phiên cũng được đọc khi bạn mở dự án này hoặc tab Đang chạy, khi một phiên xong việc và trước khi dự án học.',
  prepare: 'Chuẩn bị SkillOpt-Sleep',
  prepareHint:
    'Trong lúc đọc phiên khi chạy nền, gom các phiên mới và chờ bạn xác nhận trước khi gửi yêu cầu.',
  skipped: '{count} phiên bị bỏ qua.',
  unread: 'Chưa đọc được {clients}.',
  localHistory: 'Mọi thứ nằm trên máy này.',
  profilesHint: 'Chạy agent với client nào thì profile của client đó được lưu.',
  profiles: 'Profile trong repo',
  storageNotice:
    'SQLite lưu quy ước, lệnh và mã phiên đã băm. Đợt kiểm tra có thể giữ câu hỏi ngắn cùng phản hồi khi chờ. Kiểm tra dữ liệu trước khi gửi cho client.',
  sourceMissing: 'Thiếu nguồn',
}
