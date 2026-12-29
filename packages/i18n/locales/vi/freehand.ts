import type { Translated } from '../../types'

export const freehand: Translated<'freehand'> = {
  region: 'Bản đồ Freehand',
  off: 'Freehand đang tắt nên phiên mới giữ mọi công cụ của {client}. Bản đồ này cho thấy điều gì thay đổi khi bật.',
  turnOn: 'Bật Freehand',
  tools: 'công cụ',
  chooseClient: 'Chọn client',
  becomes: '{before} công cụ còn lại {after}',
  beforeParts: '{builtin} của {client} + {mcp} từ máy chủ MCP',
  countHint: 'Khởi động máy chủ để lấy danh sách công cụ. Không công cụ nào được gọi.',

  builtin: 'Công cụ có sẵn',
  builtinCount: '{count} được thay',
  task_files: 'Đọc và sửa tệp',
  task_find: 'Tìm tệp và nội dung',
  task_commands: 'Chạy lệnh',
  task_web: 'Mở trang web',
  task_skills: 'Dùng skill',
  task_worktrees: 'Chuyển worktree',

  serverTools: '{count} công cụ',
  serverUnknown: 'Đang bật, chưa đếm công cụ',
  serverCounting: 'Đang hỏi danh sách công cụ…',
  serverFailed: 'Không lấy được danh sách công cụ',
  serverLocked: 'Mở kho khóa để xem công cụ',
  noServers: 'Dự án này chưa dùng máy chủ MCP nào.',
  manageServers: 'Quản lý máy chủ MCP',

  pointHint: 'Rê chuột vào công cụ hoặc máy chủ để xem lệnh',
  moreCommands: 'Còn {count} lệnh. Bấm để xem hết.',
  viaBash: '{count} công cụ MCP dùng qua Bash',

  oneTool: 'Một công cụ: Bash',

  kept: 'Không gỡ được',
  keptCount: '{count} giữ lại',
  kept_websearch: 'Tìm kiếm web',
  kept_websearchWhy: 'Bash mở được địa chỉ đã biết nhưng không có máy tìm kiếm.',
  kept_agents: 'Agent khác',
  kept_agentsWhy: 'Bash không thể gọi hay nhắn cho agent của {client}.',
  kept_ask: 'Hỏi bạn',
  kept_askWhy: 'Chỉ {client} hiện được câu hỏi và chờ bạn trả lời.',
  kept_plan: 'Chế độ kế hoạch',
  kept_planWhy: 'Chỉ {client} có thể xin bạn duyệt kế hoạch.',
  kept_schedule: 'Hẹn giờ',
  kept_scheduleWhy: 'Bash không thể đánh thức phiên về sau.',
  kept_findings: 'Kết quả review',
  kept_findingsWhy: 'Chỉ {client} hiện được dạng danh sách.',
  kept_loader: 'Nạp công cụ',
  kept_loaderWhy: 'Nạp các công cụ khác trong danh sách này khi cần.',
  kept_extras: 'Script và tính năng thêm',
  kept_extrasWhy: '{client} để các tính năng như tạo ảnh, hẹn giờ ở đây.',
  kept_image: 'Xem ảnh',
  kept_imageWhy: 'Bash không thể đưa ảnh cho model xem.',
  kept_patch: 'Vá tệp',
  kept_patchWhy: 'Bash làm được, nhưng {client} không có tùy chọn để tắt.',
  kept_helpers: 'Công cụ phụ của {client}',
  kept_helpersWhy: 'Thuộc về {client}: kết hợp công cụ, chờ và nói chuyện với bạn.',

  bashAndKept: '1 Bash + {kept} giữ lại',
  runWith: 'Chạy với {client}',
  options: 'Tùy chọn khởi động',
  guide: 'Hướng dẫn cho agent',

  replacedBy: '{count} công cụ được Bash thay',
  staysIn: '{count} công cụ ở lại {client}',
  whyKept: 'Vì sao giữ lại',
  note_files: 'Hướng dẫn yêu cầu agent chỉ sửa tệp qua Bash.',
  note_commands:
    'Lệnh dừng sau 2 phút, hoặc tối đa 1 giờ nếu agent yêu cầu. Không thể nhập thêm khi lệnh đang chạy.',
  note_web: 'Bash nhận mã nguồn trang, không phải bản tóm tắt.',
  note_skills:
    'freehand skills liệt kê skill của dự án này. Skill chỉ cài trong {client} không có trong danh sách đó.',
  note_worktrees: 'Phiên vẫn ở thư mục này, nên lệnh dùng cd để sang worktree.',
  keptNote_websearch: 'Bạn cũng có thể bật một máy chủ MCP có tìm kiếm web.',
  keptNote_agents: 'Chúng có cùng giới hạn. Lệnh Bash của nhiều agent chạy lần lượt từng lệnh.',
  keptNote_patch: 'Hướng dẫn yêu cầu {client} sửa tệp qua Bash.',

  serverAsk: 'Xem công cụ',
  noTools: 'Máy chủ này không có công cụ nào.',
  lookUp: 'Agent tìm công cụ thế nào',
  lookUpServers: 'Liệt kê các máy chủ của dự án này.',
  lookUpTools: 'Liệt kê công cụ của máy chủ này, chỉ khi cần.',
  callTools: 'Mỗi công cụ thành một lệnh Bash',

  shellTitle: 'Bash chạy thế nào',
  shellFolder: 'Lệnh chạy trong thư mục thật với quyền của bạn, ngoài sandbox của {client}.',
  shellApproval:
    '{client} xin bạn chấp thuận theo quy tắc riêng. Fledgent không bao giờ duyệt thay bạn.',
  shellOrder: 'Mỗi lúc chạy một lệnh. Giới hạn là 2 phút, hoặc tối đa 1 giờ nếu agent yêu cầu.',
  shellServers: '{client} chỉ nạp máy chủ MCP Freehand. Các máy chủ bạn bật được gọi qua Bash.',
  programs: 'Chương trình tìm thấy trên máy',

  optionsBody:
    'Fledgent thêm các tùy chọn này khi khởi động {client}. Tệp cài đặt của bạn không thay đổi.',
  versions:
    'Danh sách ghi lại từ Claude Code 2.1, Codex 0.180 và OpenCode 2.6. Phiên bản, model và gói khác có thể khác.',
}
