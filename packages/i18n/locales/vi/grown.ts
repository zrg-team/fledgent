import type { Translated } from '../../types'

export const grown: Translated<'grown'> = {
  region: 'Bản đồ những gì đã tự học',
  fromSources: 'từ {sessions} và {files}',
  testedOf: 'Đã kiểm tra {count}/{total}',

  sessions: 'Phiên',
  documents: 'Tài liệu',
  rules: '{count} quy ước',
  taughtNothing: 'Chưa học được gì từ đây',
  noSessions: 'Không có phiên nào',
  moreFiles: 'Thêm {count} tệp',
  manageSessions: 'Cài đặt phiên',
  manageDocuments: 'Quản lý tài liệu',
  addDocuments: 'Thêm tài liệu',

  skillsTitle: 'Skill',
  usedTimes: 'Đã dùng {count} lần',
  conventions: 'Quy ước',
  toReview: '{count} mục chờ bạn duyệt',
  helpCount: '{count} skill giúp trả lời tốt hơn',

  howTitle: 'Skill được học thế nào',
  howUse: 'Skill từ tài liệu được mở khi công việc cần. Phần còn lại có trong mọi phiên.',
  howUndo: 'Mỗi thay đổi tạo một phiên bản profile mới. Nút Hoàn tác ở trang Đã học sẽ lấy lại bản cũ.',

  copyAll: 'Sao chép JSON',

  testAll: 'Kiểm tra skill',

  split: '{train} để học, {check} để kiểm tra',
  change: '{before} → {after}',
  points: '{sign}{count} điểm',
  noGain: 'Không khác biệt',
  times: '{count}×',
  notUsed: 'Chưa dùng',

  origin: 'Học từ đâu',
  usableLines: '{count} dòng dùng được',
  keptLines: 'Giữ lại {count} dòng',
  lineNumbers: 'Dòng {lines}',
  approvedIn: 'Bạn đã duyệt ở v{rev}',
  approved: 'Bạn đã duyệt',
  viewMap: 'Xem ở Tổng quan',

  teaches: 'Skill này dạy gì',
  fromLine: 'Dòng {line} trong {file}',
  fullText: 'Toàn bộ nội dung',

  result: 'Đánh giá',
  bySessions: 'Chọn đúng lệnh trong các phiên trước đây',
  byClient: 'Bài ngắn {client} giải được',
  without: 'Không có skill',
  with: 'Có skill',
  sessionsHint:
    'Các phiên này được tách riêng, không dùng để học. Agent phải nêu đúng lệnh kiểm tra đã chạy đạt lúc đó. Không lệnh nào được chạy lại.',
  easyHint: 'Không có skill cũng giải được hết, nên lần kiểm tra này chưa cho thấy khác biệt.',
  picked: 'Được chọn đúng lúc: {percent}',
  testSessions: '{count} phiên kiểm tra',
  expected: 'Lệnh đúng: {command}',
  right: 'đúng',
  wrong: 'sai',
  untestedAuto: 'Chưa kiểm tra. Client của bạn sẽ tự kiểm tra, tối đa {count} skill mỗi ngày.',
  untestedHint:
    'Client bạn đã đăng nhập có thể giải vài bài ngắn khi có và không có skill này, để biết skill có giúp ích không.',
  test: 'Kiểm tra',
  testAgain: 'Kiểm tra lại',

  use: 'Sử dụng',
  use_read: 'Mở khi cần',
  use_loaded: 'Gửi cùng phiên',
  use_terminal: 'Đọc trong terminal',
  terminal: 'Terminal',
  lastUse: 'Gần nhất {time}',
  neverUsed: 'Chưa agent nào dùng skill này.',
  countHint: 'Tính trong các phiên mở từ Fledgent, kể từ khi skill được phát hành.',
  wayRead: 'Agent thấy tên skill và mở ra khi công việc cần.',
  wayDirect: 'Nội dung nằm trong profile nên phiên nào cũng nhận được.',
  readyFor: 'Sẵn sàng cho {clients}.',
  readyNone: 'Chưa client nào có profile, nên chưa agent nào dùng được.',
  openRun: 'Cài profile',
  costRead: 'Khoảng {count} token mỗi lần mở',
  costAlways: 'Khoảng {count} token mỗi phiên',

  copyText: 'Sao chép nội dung',
  remove: 'Gỡ skill',
  removeTitle: 'Gỡ “{name}”?',
  removeBody:
    'Phiên bản profile tiếp theo sẽ không còn skill này. Bạn có thể lấy lại bằng nút Hoàn tác ở trang Đã học.',

  draftAuto: 'Được kiểm tra tự động',
  draftReady: 'Sẵn sàng để duyệt',

  called: 'Đã gọi ×{times}',
  loaded: 'Đã nạp ×{times}',
  cliRead: 'CLI đọc ×{times}',
  noUsage: 'Chưa dùng',
}
