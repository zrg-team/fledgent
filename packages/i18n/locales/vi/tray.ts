import type { Translated } from '../../types'

export const tray: Translated<'tray'> = {
  title: 'Biểu tượng cạnh đồng hồ',
  hint: 'Vẫn ở đó khi bạn đóng cửa sổ và gần như không tốn bộ nhớ. Các phiên vẫn chạy tiếp, biểu tượng báo khi một phiên cần bạn, và bấm vào là mở lại cửa sổ.',
  notify: 'Thông báo trên màn hình',
  notifyHint: 'Khi một phiên cần bạn trả lời, hoặc có việc vừa xong trong lúc bạn đang xem thứ khác.',
  login: 'Khởi động cùng máy tính',
  loginHint: 'Chỉ biểu tượng khởi động. Cửa sổ mở ra khi bạn bấm vào đó.',
  open: 'Mở Fledgent',
  quit: 'Thoát',
  working: '{count} phiên đang làm việc',
  waiting: 'Cần bạn trả lời',
  done: 'Đã làm xong',
  failed: 'Đã đóng vì lỗi',
}
