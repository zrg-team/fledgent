import type { Translated } from '../../types'

export const containers: Translated<'containers'> = {
  title: 'Container',
  count: '{count} container',
  running: '{count} đang chạy',
  stopped: '{count} đã dừng',
  body: 'Đây là các container của dự án này. Mở từng cái để xem vì sao nó có ở đây và nó ghi ra những gì.',
  single: 'Được mở riêng lẻ',

  state_created: 'Chưa từng chạy',
  state_running: 'Đang chạy',
  state_paused: 'Tạm dừng',
  state_restarting: 'Đang khởi động lại',
  state_removing: 'Đang bị xóa',
  state_exited: 'Đã dừng',
  state_dead: 'Bị hỏng',
  health_starting: 'Đang chuẩn bị',
  health_unhealthy: 'Hoạt động không ổn',
  failed: 'Kết thúc với lỗi {code}',

  why: 'Vì sao có trong danh sách',
  why_compose: 'Compose đã mở nó từ một file trong dự án này.',
  why_dev: 'Đây là dev container mà trình soạn code dùng để mở dự án này.',
  why_supabase: 'Supabase đã mở nó cho dự án này.',
  why_mount: 'Nó dùng một thư mục hoặc file của dự án này.',
  why_session: 'Một agent đã mở nó từ dự án này, {time}.',

  name: 'Tên',
  image: 'Image',
  stack: 'Dự án Compose',
  ports: 'Địa chỉ',
  created: 'Tạo lúc',
  code: 'Mã kết thúc',
  engine: 'Chạy trong',

  start: 'Chạy',
  starting: 'Đang mở…',
  startIt: 'Chạy “{name}”',
  stopEnds: 'Nó có mười giây để kết thúc.',
  stopKeeps: 'Mọi thứ bên trong vẫn còn, và bạn có thể chạy lại ngay tại đây.',
  stopDeletes: 'Nó được mở với “--rm” nên sẽ bị xóa khi kết thúc. Những gì chỉ lưu bên trong nó sẽ mất.',

  off: 'Chưa biết dự án này có những container nào vì Docker không chạy. Theo {file} thì có thể có vài cái.',
  denied:
    'Chưa biết dự án này có những container nào vì tài khoản của bạn không được phép hỏi Docker. Theo {file} thì có thể có vài cái.',
}
