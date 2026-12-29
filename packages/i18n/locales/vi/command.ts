import type { Translated } from '../../types'

export const command: Translated<'command'> = {
  openLink: 'Mở liên kết ở trên trong trình duyệt.',
  passcode: 'Mở khóa MCP cho phiên này · Mã chung: ',
  memory_none: 'Chưa có ghi chú nào.',
  memory_noHit: 'Không ghi chú nào có đủ các từ này.',
  memory_more: 'Còn {count} ghi chú nữa. Hãy dùng từ khác để tìm.',
  memory_byUser: 'do bạn viết',
  memory_byClient: 'do {client} viết',
  memory_bySession: 'do {client} viết trong phiên {session}',
  memory_links: 'Dẫn tới: {names}',
  memory_back: 'Được nhắc trong: {names}',
  memory_hidden: 'Mật khẩu hoặc khóa trong ghi chú này không được hiện.',
  memory_saved: 'Đã lưu thành {name}. Từ giờ mọi client của dự án này đều biết.',
  memory_changed: 'Đã sửa {name}. Bản trước được giữ 30 ngày.',
  memory_removed: 'Đã gỡ {name}. Bạn có thể khôi phục trong 30 ngày.',
}
