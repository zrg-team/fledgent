import type { Translated } from '../../types'

export const projects: Translated<'projects'> = {
  unreadable: 'Không thể đọc dự án',
  subtitle: 'Mỗi dự án có một thư mục riêng.',
  addHint: 'Chọn thư mục dự án',
  sessions: 'Phiên',
  openNamed: 'Mở {name}',
  startSession: 'Bắt đầu một phiên',
  run: 'Chạy',
  more: 'Thao tác khác cho {name}',
  folderGone: 'Thiếu thư mục',
  folderGoneAt: 'Không tìm thấy thư mục của dự án này:',
  folderGoneBody:
    'Thư mục đã bị xóa, chuyển đi, đổi tên hoặc ổ đĩa chưa được kết nối. Đưa thư mục về đúng chỗ cũ thì dự án sẽ hoạt động lại. Những gì dự án đã học vẫn còn.',
  remove: 'Xóa dự án',
  removeTitle: 'Xóa {name}?',
  removeLearned: 'Dự án sẽ quên những gì đã học: {count} quy ước và skill. Không thể hoàn tác việc này.',
  removeSettings: 'Cài đặt và lịch sử của dự án này trong Fledgent sẽ bị xóa vĩnh viễn.',
  removeEnds: '{count} phiên đang chạy trong Fledgent sẽ kết thúc. Bạn có thể tiếp tục sau.',
  removeProfile: 'Profile mà Fledgent đã viết cho agent sẽ được gỡ khỏi thư mục:',
  removeKeeps: 'Thư mục của bạn được giữ nguyên, cùng mọi tệp khác:',
  removeTalks: 'Các client của bạn vẫn giữ các cuộc trò chuyện.',
}
