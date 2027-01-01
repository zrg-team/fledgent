import type { Translated } from '../../types'

export const tray: Translated<'tray'> = {
  title: 'Biểu tượng cạnh đồng hồ',
  hint: 'Vẫn ở đó khi bạn đóng cửa sổ và gần như không tốn bộ nhớ. Các phiên vẫn chạy tiếp, biểu tượng báo khi một phiên cần bạn, và bấm vào là mở lại cửa sổ.',
  notify: 'Thông báo trên màn hình',
  notifyHint: 'Khi một phiên cần bạn trả lời, hoặc có việc vừa xong trong lúc bạn đang xem thứ khác.',
  login: 'Khởi động cùng máy tính',
  loginHint: 'Tự động khởi động Fledgent khi bạn đăng nhập.',
  iconOnly: 'Chỉ hiện biểu tượng khi đăng nhập',
  iconOnlyHint: 'Giữ cửa sổ đóng khi đăng nhập. Khi bạn tự mở Fledgent, cửa sổ luôn hiện ra ngay.',
  open: 'Mở Fledgent',
  quit: 'Thoát',
  working: '{count} phiên đang làm việc',
  waiting: 'Cần bạn trả lời',
  done: 'Đã làm xong',
  failed: 'Đã đóng vì lỗi',
}
