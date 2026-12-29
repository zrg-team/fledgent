import type { Translated } from '../../types'

export const memoryText: Translated<'memoryText'> = {
  tests_: 'Chạy kiểm thử trước khi kết thúc',
  tests:
    'Chạy `pnpm lint` và `pnpm test` trước khi báo là đã xong. Kiểm thử hỏng thì báo là hỏng, kèm kết quả.\n\n**Vì sao:** hai phiên bản đã phát hành với danh sách dự án bị lỗi.\n\n**Cách làm:** áp dụng cả với thay đổi nhỏ. Phần còn lại nằm ở [[release]].',
  checks_: 'Lint và kiểm thử trước pull request',
  checks: 'Lint và kiểm thử phải đạt trước khi tạo pull request.',
  pages_: 'Danh sách dự án được đọc thế nào',
  pages: 'Danh sách dự án đọc theo số trang, mỗi trang 20 dự án.',
  small_: 'Mỗi pull request một thay đổi',
  small:
    'Một pull request chỉ đổi một việc và ghi rõ đã kiểm tra những gì, xem [[tests]]. Việc lớn được chia thành các bước có thể phát hành riêng, dùng cờ khi cần: [[flags]].',
  words_: 'Lời lẽ đơn giản trên giao diện',
  words:
    'Nút bấm nói rõ điều sẽ xảy ra: “Lưu trữ dự án”, không phải “Gửi”. Không dùng dấu chấm than. Thông báo lỗi nói người dùng có thể làm gì tiếp.\n\nNội dung của bản thiết kế mới nhất nằm ở [[designs]].',
  packages_: 'Hỏi trước khi thêm gói thư viện',
  packages:
    'Gói mới nào cũng phải bàn trước. Hàm nhỏ thì tự viết.\n\n**Vì sao:** một gói xử lý ngày từng làm trang nặng gấp đôi, xem [[slow]].',
  cursor_: 'Danh sách dự án đọc theo con trỏ',
  cursor:
    'Danh sách lấy mỗi lần 50 dự án bằng con trỏ. Đánh số trang từng bỏ sót dòng khi có dự án mới.\n\n- Bộ nhớ đệm nằm ở `src/projects/cache.ts` và giữ ba trang\n- Đổi bộ lọc là bắt đầu con trỏ mới, xem [[search]]\n- Các trường cũ trong phản hồi được giữ lại, xem [[contract]]',
  status_: 'Dự án có trạng thái từ tháng 12',
  status:
    'Một dự án là `active`, `paused` hoặc `archived`. Các dự án có sẵn bắt đầu là active. Thay đổi nằm trong `db/migrations/0042_status.sql`, theo quy tắc ở [[migrations]].',
  migrations_: 'Migration chỉ đi tới',
  migrations:
    'Không sửa migration đã chạy ở bất kỳ đâu. Sai thì sửa bằng migration kế tiếp.\n\n**Vì sao:** máy chủ thử và máy chủ thật từng lệch cột suốt một tuần.',
  contract_: 'Vì sao API giữ các trường cũ',
  contract:
    'Ứng dụng điện thoại còn đọc `owner_name` cho đến khi bỏ phiên bản 4. Trường mới được thêm bên cạnh. Phần kiểm tra nằm ở `tests/contract.test.ts`, chạy cùng [[tests]].',
  flags_: 'Phần mới ẩn sau một cờ',
  flags:
    'Các cờ nằm trong `src/flags.ts`. Cờ được gỡ hai tuần sau khi mọi người đã có phần mới. Danh sách ở trên bảng: [[board]].',
  scroll_: 'Quay lại đúng chỗ trong danh sách',
  scroll:
    'Danh sách ghi nhớ con trỏ và vị trí cuộn ngay trong địa chỉ trang. Người dùng yêu cầu điều này nhiều nhất. Phần này dựa vào [[cursor]].',
  cookie_: 'Đăng nhập nằm trong cookie',
  cookie:
    'Phiên nằm trong cookie mà mã trên trang không đọc được, không bao giờ ở local storage. Phiên hết hạn sau 14 ngày. Ứng dụng điện thoại dùng token, xem [[contract]].',
  search_: 'Tìm kiếm bỏ qua dấu',
  search:
    'Tên được so sánh không dấu, nên “ha noi” tìm ra “Hà Nội”. Cơ sở dữ liệu có chỉ mục riêng cho việc này, xem [[migrations]].',
  release_: 'Phát hành một phiên bản',
  release:
    '1. Chạy mọi kiểm thử, xem [[tests]]\n2. Ghi chú bằng cả hai ngôn ngữ\n3. Tạo tag để bắt đầu triển khai\n4. Theo dõi nhật ký mười phút, xem [[logs]]',
  phone_: 'Thanh điều hướng trên điện thoại',
  phone:
    'Tối đa năm mục. Mục thứ sáu nằm trong “Thêm”. Cả hai độ rộng được kiểm tra bởi [[tests]], hình nằm ở [[designs]].',
  slow_: 'Điều gì làm danh sách chậm',
  slow: 'Mỗi dòng tự hỏi chủ dự án. Gộp thành một yêu cầu cho cả trang giảm từ 1,9 giây còn 140 ms. Con trỏ được thêm sau: [[cursor]].',
  sample_: 'Dữ liệu mẫu lấy từ một tệp',
  sample:
    '`tests/fixtures/projects.json` được dùng cho mọi kiểm thử và bản xem trước. Không đưa dữ liệu thật vào đó.',
  designs_: 'Bản thiết kế nằm ở đâu',
  designs: 'Mọi màn hình nằm trong tệp “Atlas 3”: https://example.com/designs/atlas-3',
  board_: 'Việc đang mở nằm trên bảng của nhóm',
  board: 'https://example.com/boards/atlas có việc dự kiến, việc đang chờ và danh sách các cờ.',
  logs_: 'Máy chủ ghi nhật ký ở đâu',
  logs: 'https://example.com/logs, dự án “atlas-web”. Lỗi của lần triển khai gần nhất nằm ở màn hình đầu.',
  role_: 'Rành nhất về phần web',
  role: 'Làm giao diện và rành React. Khi đổi cơ sở dữ liệu thì nên giải thích thêm một câu.',
  cents_: 'Số tiền là số nguyên theo xu',
  cents:
    'Mọi số tiền là số nguyên theo đơn vị nhỏ nhất của loại tiền. Không dùng số thực, kể cả trong kiểm thử.',
  twice_: 'Webhook có thể đến hai lần',
  twice:
    'Nhà cung cấp gửi lại khi phản hồi lâu hơn 5 giây. `events.seen` giữ mọi ID trong 30 ngày. Về số tiền trong đó, xem [[cents]].',
  refunds_: 'Phần hoàn tiền',
  refunds:
    'Hoàn tiền qua `POST /refunds` và cần ID của khoản thanh toán. Yêu cầu thứ hai cho cùng khoản đó nhận lại lần hoàn đầu tiên.\n\n- Chạy kiểm thử bằng `pnpm test refunds`\n- Nhà cung cấp làm tròn xuống',
  reviewed_: 'Rà soát mọi truy vấn dữ liệu',
  reviewed:
    'Đã xem 31 truy vấn. Bốn truy vấn thiếu giới hạn và đã được sửa. Báo cáo thanh toán vẫn đọc cả bảng, dự kiến làm sau.',
  sandbox_: 'Chỉ kiểm thử với môi trường thử',
  sandbox:
    'Không gọi nhà cung cấp thật từ kiểm thử hay script. Khóa của môi trường thử bắt đầu bằng `test_`.',
  provider_: 'Tài liệu của bên thanh toán',
  provider: 'https://example.com/payments/docs. Trang về webhook là trang cần nhất: [[twice]].',
  apart_: 'Tách riêng dữ liệu thử',
  apart: 'Dữ liệu thử có thư mục và cơ sở dữ liệu riêng, không bao giờ đụng đến ghi chú của người dùng.',
  offline_: 'Ghi chú dùng được khi mất mạng',
  offline:
    'Mọi thay đổi vào danh sách cục bộ trước rồi gửi sau. Với từng đoạn, thay đổi mới hơn được giữ.',
  voice_: 'Giọng văn của trang web',
  voice: 'Câu ngắn, không dùng từ tuyệt đối. Mỗi trang có một việc để khách làm.',
  pictures_: 'Hình ảnh lấy từ đâu',
  pictures: 'Chỉ lấy trong thư mục `brand/2026`. Hình cũ còn logo cũ.',
  launch_: 'Trang ra mắt',
  launch: 'Mở vào ngày 12 tháng 1. Giá được thêm vào tối hôm trước.',
  freeze_: 'Những ngày không phát hành',
  freeze: 'Không phát hành gì từ ngày 10 đến 15 tháng 1 vì đợt kiểm toán.',
  language_: 'Trả lời bằng tiếng Việt',
  language: 'Trả lời bằng tiếng Việt và ngắn gọn. Mã nguồn và tên tệp giữ nguyên.',
  why_: 'Commit nói rõ lý do',
  why: 'Dòng đầu nói thay đổi gì, phần dưới nói vì sao. Không liệt kê tệp.',
  handbook_: 'Sổ tay của nhóm',
  handbook: 'https://example.com/handbook có quy tắc rà soát, lịch trực và ngày nghỉ.',
}
