import type { Translated } from '../../types'

export const projects: Translated<'projects'> = {
  locateDesktop: 'Dùng ứng dụng máy tính để tìm thư mục đã di chuyển.',
  locate: 'Tìm thư mục',
  reconnect: 'Kết nối lại dự án',
  checkFolder: 'Kết nối lại {name} với thư mục này? Hãy chọn đúng dự án để áp dụng các tác nhân và cài đặt cho đúng tệp.',
  stillMissing: 'Vẫn chưa tìm thấy thư mục ban đầu.',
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
    'Nếu bạn đã di chuyển hoặc đổi tên thư mục, hãy chọn vị trí mới. Nếu ổ đĩa bị ngắt kết nối, hãy kết nối lại rồi thử lại. Dữ liệu dự án vẫn còn.',
  remove: 'Xóa dự án',
  removeTitle: 'Xóa {name}?',
  removeLearned: 'Dự án sẽ quên những gì đã học: {count} quy ước và skill. Không thể hoàn tác việc này.',
  removeSettings: 'Cài đặt và lịch sử của dự án này trong Fledgent sẽ bị xóa vĩnh viễn.',
  removeEnds: '{count} phiên đang chạy trong Fledgent sẽ kết thúc. Bạn có thể tiếp tục sau.',
  removeProfile: 'Profile mà Fledgent đã viết cho agent sẽ được gỡ khỏi thư mục:',
  removeKeeps: 'Thư mục của bạn được giữ nguyên, cùng mọi tệp khác:',
  removeTalks: 'Các client của bạn vẫn giữ các cuộc trò chuyện.',
}
