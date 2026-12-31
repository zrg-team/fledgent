import type { Translated } from '../../types'

export const features: Translated<'features'> = {
  count: '{on}/{all} đang bật',
  none: 'Đều đang tắt',
  good: 'Lợi ích',
  limit: 'Nên biết',
  openMap: 'Mở bản đồ công cụ',
  openTasks: 'Mở bảng công việc',

  demand: 'Tối ưu MCP & Skill',
  demandAbout: 'Phiên chỉ nhận máy chủ MCP và skill khi cần, thay vì nhận tất cả ngay lúc bắt đầu.',
  demandGood:
    'Ít nội dung phải đọc trước mỗi câu trả lời. Bạn có càng nhiều máy chủ và skill thì càng có ích.',
  demandSafe: 'Không có gì bị di chuyển: máy chủ, skill và cài đặt của bạn vẫn ở nguyên chỗ cũ.',
  demandLimit:
    'Những gì client có quy tắc riêng thì client vẫn tự nạp. Một lần chấp thuận trong client có thể áp dụng cho mọi máy chủ đi theo đường này.',
  demandOn: 'Phiên nạp máy chủ MCP và skill khi cần.',
  demandOff: 'Mỗi client tự nạp máy chủ MCP và skill của mình.',
  servers: '{count} máy chủ',
  skills: '{count} skill',
  whenNeeded: '{what} khi cần',
  atStart: '{what} ngay từ đầu',

  freehand: 'Tối ưu công cụ có sẵn (Freehand)',
  freehandAbout:
    'Một công cụ Bash làm thay các công cụ riêng của client cho tệp, tìm kiếm, lệnh và trang web.',
  freehandGood: 'Mỗi yêu cầu mang ít mô tả công cụ hơn.',
  freehandRisk:
    'Lệnh chạy trong thư mục thật với quyền của bạn, ngoài sandbox của client. Client vẫn hỏi bạn theo quy tắc riêng.',
  freehandLimit:
    'Những công cụ Bash không thay được vẫn ở lại, như tìm kiếm web và chế độ lập kế hoạch.',
  freehandOn: 'Một công cụ Bash thay các công cụ riêng của client ở những chỗ nó làm được.',
  freehandOff: 'Client dùng công cụ riêng.',
}
