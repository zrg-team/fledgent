import type { Translated } from '../../types'

export const demand: Translated<'demand'> = {
  turnOn: 'Bật tối ưu',
  direct: 'Tối ưu MCP & Skill đang tắt nên mỗi client tự chạy các máy chủ này.',
  directTools:
    'Khi đó mô tả của {count} công cụ có thể nằm trong mọi yêu cầu. Hãy tắt những máy chủ dự án này không cần.',
  waits: '{names} chỉ dùng được khi bật Tối ưu MCP & Skill, nên đang tạm chờ.',
  turnThemOff: 'Tắt các máy chủ này',
  some: '{count} máy chủ chỉ dùng được khi bật Tối ưu MCP & Skill, nên đang tạm chờ.',
  refuses:
    '{client} có quy tắc không cho phép máy chủ của Fledgent. Vì vậy nó tự nạp máy chủ và skill của mình.',
  sharedOnly:
    'Dự án này có từ trước khi tính năng này tách riêng, nên phiên chỉ có những máy chủ bạn đã bật cho mọi client. Máy chủ chỉ có trong {client} không được dùng.',
  useOwn: 'Dùng cả những máy chủ đó',

  parts: 'Máy chủ hoặc skill',
  find: 'Tìm máy chủ hoặc skill',
  moreSkills: 'Khám phá skill',
  noneFound: 'Không tìm thấy',
  noServers: 'Phiên với {client} không có máy chủ MCP nào',
  noSkills: '{client} không có skill nào ở đây',
  colWay: 'Trong phiên',
  why: 'Lý do',
  useHere: 'Dùng trong dự án này',

  way_demand: 'Khi cần',
  way_client: '{client} tự nạp',
  way_given: 'Đưa vào lúc bắt đầu',
  way_bound: 'Đang chờ',
  way_off: 'Đang tắt',
  sum_off: '{count} đang tắt',

  server_demand: 'Phiên tìm công cụ của máy chủ này khi cần.',
  server_client: '{client} chạy máy chủ này cùng mỗi phiên.',
  server_given: 'Fledgent đưa cho {client} khi mỗi phiên bắt đầu.',
  server_bound: 'Chỉ dùng được khi bật Tối ưu MCP & Skill.',
  server_off: 'Phiên của dự án này không dùng.',
  skill_demand: 'Phiên đọc skill này khi cần.',
  skill_client: '{client} tự liệt kê skill này.',
  skill_given: 'Fledgent đưa cho {client} khi mỗi phiên bắt đầu.',
  skill_bound: 'Chỉ dùng được khi bật Tối ưu MCP & Skill.',
  skill_off: 'Phiên của dự án này không dùng.',
  inSession: 'Phiên làm gì',
  toServers: 'Mở MCP',
  toSkills: 'Mở Skill',
  noneHere: 'Phiên với {client} không nhận máy chủ này.',
  noneSkill: 'Phiên với {client} không nhận skill này.',

  givenNote: 'Những gì đưa vào lúc bắt đầu là do Fledgent thêm cho từng phiên.',
  asksItself: '{client} tự quyết định về máy chủ này và sẽ hỏi bạn.',
  ownRules: '{client} có quy tắc cho skill này, và chỉ {client} giữ đúng được.',
  ownSettings: 'Skill này dùng thứ chỉ {client} làm được.',
  readsSkills: '{client} vốn chỉ đọc skill khi cần.',

  doWithout: 'Tắt {count} skill',
  saves: 'Chưa dùng trong dự án này. Bớt khoảng {tokens} token mỗi phiên.',
  untouched:
    'Công tắc ở đây có hiệu lực cho phiên mới của dự án này. Cài đặt và tệp của {client} giữ nguyên.',
  elsewhere: 'Còn {count} máy chủ chỉ có trong client khác. Hãy chia sẻ ở trang MCP.',
}
