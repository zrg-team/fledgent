import type { Translated } from '../../types'

export const library: Translated<'library'> = {
  undo: 'Hoàn tác',
  noSkills: 'Chưa có skill. Tạo từ hướng dẫn của repo hoặc học cách chọn lệnh từ các phiên đã hoàn tất.',
  noRules: 'Duyệt một đề xuất để bổ sung quy ước của repo.',
  removeRule: 'Gỡ quy ước',
  commands: 'Lệnh gợi ý',
  commandCount: '{count} lệnh',
  pinHint: 'Lệnh sẽ được giữ lại, kể cả khi các phiên thay đổi.',
  passed: 'Phiên chạy thành công',
  failed: 'Phiên chạy lỗi',
  commandsHint: 'Tự thêm tối đa 3 lệnh từ 2 phiên thành công trở lên, chưa ghi nhận lỗi.',
  automatic: 'Tự học',
  pinned: 'Đã ghim',
  outside: 'Ngoài profile',
  pin: 'Ghim lệnh',
  restoreTitle: 'Khôi phục nội dung trước đó?',
  restoreBody:
    'Thay thế quy ước, skill và lệnh gợi ý hiện tại bằng bản lưu trước. Profile đã cài sẽ được cập nhật nếu tệp vẫn nguyên vẹn.',
  restore: 'Khôi phục',
}
