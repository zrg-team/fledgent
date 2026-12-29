import type { Translated } from '../../types'

export const presetAbout: Translated<'presetAbout'> = {
  semble:
    'Tìm đoạn code trả lời câu hỏi và chỉ trả về những dòng đó. Tải một mô hình tìm kiếm nhỏ ở lần dùng đầu tiên.',
  codegraph:
    'Giải thích code hoạt động ra sao, kèm mã nguồn và lời gọi giữa các hàm, dựa trên chỉ mục của dự án.',
  'code-review-graph': 'Lập sơ đồ hàm, nơi gọi và kiểm thử để khi review chỉ đọc phần bị ảnh hưởng.',
  'codebase-memory': 'Lưu đồ thị hàm, lời gọi và route để dùng lại giữa các phiên.',
  context7: 'Tài liệu mới nhất và ví dụ code của thư viện bạn dùng, theo từng phiên bản.',
  deepwiki: 'Trả lời câu hỏi về repo GitHub công khai và cho xem wiki của repo.',
  gitmcp: 'Đọc tài liệu và code của repo GitHub công khai.',
  'basic-memory': 'Ghi chú agent tự viết và tìm lại về sau, lưu thành tệp Markdown bạn đọc được.',
  obsidian: 'Đọc, tìm và sửa ghi chú trong kho Obsidian hoặc một thư mục Markdown.',
  markitdown: 'Chuyển PDF, tệp Office và trang web thành Markdown gọn.',
  exa: 'Tìm trên web và trả về phần nội dung liên quan của từng trang.',
  'grep-app': 'Tìm code thật trong các repo GitHub công khai để xem cách dùng.',
  'microsoft-learn': 'Tài liệu chính thức của Microsoft và Azure, kèm code mẫu.',
  'aws-knowledge': 'Tài liệu, hướng dẫn chính thức của AWS và khu vực hỗ trợ.',
  'cloudflare-docs': 'Tìm trong tài liệu của Cloudflare.',
  'openai-docs': 'Tài liệu cho nhà phát triển và tham chiếu API của OpenAI.',
  'claude-code-docs': 'Tài liệu Claude Code: cài đặt, hook, skill và nhiều nội dung khác.',
  'hugging-face': 'Tra cứu mô hình, bộ dữ liệu và repo khác trên Hugging Face.',
  'langchain-docs': 'Tài liệu của LangChain, LangGraph và LangSmith.',
  svelte: 'Tài liệu Svelte và SvelteKit, kèm công cụ kiểm tra lỗi thường gặp trong component.',
  'astro-docs': 'Tìm trong tài liệu của Astro.',
}
