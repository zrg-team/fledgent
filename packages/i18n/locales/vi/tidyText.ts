import type { Translated } from '../../types'

export const tidyText: Translated<'tidyText'> = {
  links: 'Lệnh `pnpm links` tìm các liên kết hỏng trong tài liệu.',
  merge: 'Cả hai ghi chú đều yêu cầu lint và kiểm thử đạt trước khi xong một thay đổi.',
  mergeWhy: 'Một ghi chú là đủ. Lệnh tìm liên kết hỏng được chuyển sang đó.',
  pagesNew: 'Danh sách dự án đọc theo con trỏ, mỗi lần 50 dự án.',
  pagesRest: 'Mã nằm ở `src/projects/list.ts`.',
  cursorSays: 'Danh sách lấy mỗi lần 50 dự án bằng con trỏ.',
  update: 'Danh sách dự án không còn đọc theo số trang.',
  updateWhy: 'Một ghi chú mới hơn cho biết giờ danh sách dùng con trỏ.',
  launchSays: 'Mở vào ngày 12 tháng 1.',
  conflict: 'Ngày ra mắt rơi vào những ngày không được phát hành gì.',
  conflictWhy: 'Không ghi chú nào cho biết bên nào đúng.',
}
