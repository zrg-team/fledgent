import type { Cues } from '../../cues'

export const cues: Cues = {
  self: '(?:tôi|mình|em|anh|chị) (?:là|tên|làm|sống|ở|thích|không thích|ghét|biết|không biết|rành|dùng|quen|có|chưa)|(?:tên|vai trò|công việc|nhóm|công ty|múi giờ) (?:của )?(?:tôi|mình)|gọi (?:tôi|mình) là',
  order:
    'hãy|đừng|luôn|không|chỉ|cần|phải|nhớ|dùng|chạy|trả lời|viết|giữ|tránh|hỏi|kiểm tra|ưu tiên|giải thích|đọc|thêm|xóa|xoá|báo|làm|tạo|đặt|sửa|cập nhật|commit|khi|trước khi|sau khi|nếu',
  rule: 'luôn luôn|luôn|không bao giờ|đừng|hãy|phải|bắt buộc|thay vì|không được',
  found: String.raw`(?:nằm|ở|xem|tìm|lưu|để)\s+(?:trong|tại|ở|trên|dưới)?`,
  where:
    'thư mục|kênh|bảng|tài liệu|wiki|notion|figma|jira|slack|linear|confluence|trello|sentry|grafana',
  see: 'xem',
}
