import type { Translated } from '../../types'

export const claude: Translated<'claude'> = {
  remembers: 'Mỗi dự án một thư mục ghi chú',
  memory:
    'Claude Code viết một ghi chú mỗi khi học được điều gì, và giữ ghi chú của từng dự án tách riêng. Phiên bắt đầu với 200 dòng đầu của danh sách và mở ghi chú khi cần. Quy tắc cho mọi dự án được đọc ở mọi thư mục.',
  packed: 'Claude Code mặc định xóa phiên sau 30 ngày, còn phiên đã nén thì được giữ.',
  get_claude: 'Có sẵn trong gói Pro, Max, Ultra, Team và Enterprise, trừ gói miễn phí',
}
