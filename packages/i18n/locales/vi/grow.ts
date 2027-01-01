import type { Translated } from '../../types'

export const grow: Translated<'grow'> = {
  allowMoreSkills: 'Cho phép hơn 12 skill',
  paused: 'Skill mới đang chờ bạn cho phép.',
  pausedChoice: 'Xem lựa chọn',
  title: 'Tự động học',
  subtitle:
    'Dự án tự viết, cập nhật và xóa mà không hỏi. Muốn lấy lại, dùng Hoàn tác trong trang Đã học.',
  check: 'Tự động học',
  sessions: 'Từ các phiên',
  documents: 'Từ tệp và thư mục',
  sessionsHint:
    'Tự viết, cập nhật và xóa quy ước, skill. Client của bạn kiểm tra skill mới nhiều nhất một lần mỗi ngày, tối đa {count} câu hỏi ngắn trong hạn mức của bạn.',
  documentsHint:
    'Theo dõi các tệp và thư mục này, tự viết, cập nhật và xóa skill. Client của bạn kiểm tra tối đa {count} skill mỗi ngày, khoảng {calls} câu hỏi ngắn trong hạn mức của bạn. Dự án chỉ giữ những skill có ích. Chỉ thêm tài liệu bạn tin tưởng.',
  advanced: 'Nâng cao',
  watching: 'Đang theo dõi {count} tệp',
  nothing: 'Chưa có gì để theo dõi.',
  reading: 'Tự đọc các phiên mới',
  testing: 'Sắp kiểm tra một skill mới',
  stopped: 'Tiến trình nền không chạy.',
  restart: 'Chạy lại',
  lastChange: 'Thay đổi gần nhất {time}: {changes}',
  added: 'phát hành {count}',
  updated: 'cập nhật {count}',
  removed: 'xóa {count}',
  left: 'Còn {count} mục đang chờ chỗ trống. Fledgent tự học tối đa {most} skill.',
  tag: 'tự động',
  tagHint: 'Dự án tự viết và tự cập nhật mục này',
  addedIn: 'Tự học ở v{rev}',
  pageHint: 'Dự án tự giữ các skill khớp với những tệp này.',
  removeHint: 'Gỡ nguồn sẽ xóa cả những skill dự án đã tự viết từ đó.',
  limitTitle: 'Không còn chỗ cho skill mới',
  draftNext: 'Client của bạn sẽ kiểm tra bản nháp trong nền. Dự án chỉ giữ skill nếu kết quả tốt hơn.',
  quota:
    'Kiểm tra skill dùng hạn mức của bạn: tối đa {count} câu hỏi ngắn, nhiều nhất một lần mỗi ngày.',
}
