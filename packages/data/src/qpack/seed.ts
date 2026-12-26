/**
 * Gói câu hỏi mẫu (demo): hai gói Toán 5 từ câu có sẵn trong ngân hàng (có gợi ý + lời giải) và một gói đọc hiểu Tiếng Việt 5.
 * Bài giao mẫu 'as-5a-qpack', 'as-5a-dochieu', 'as-5a-ech' nằm ở seed/index.ts (lớp 5A, Thầy Quang).
 */
import type { QPack } from '@openedu/contracts';

const by = { createdBy: 'u-thayquang', createdByName: 'Thầy Quang' };

export const QPACK_SEED: QPack[] = [
  {
    ...by, shared: true, id: 'qp-toan5-stp', title: 'Số thập phân — ôn tập', subject: 'toan', grade: 5,
    topics: ['Số thập phân', 'Các phép tính với số thập phân'],
    itemIds: ['it-toan5-doc-stp', 'it-toan5-hang-stp', 'it-toan5-so-sanh-stp', 'it-toan5-sap-xep-stp', 'it-toan5-lam-tron-stp',
      'it-toan5-cong-stp', 'it-toan5-tru-stp', 'it-toan5-nhan-stp', 'it-toan5-nhan-100', 'it-toan5-so-do-stp'],
  },
  {
    ...by, id: 'qp-toan5-pt-hinh', title: 'Tỉ số phần trăm, hình học và đo lường', subject: 'toan', grade: 5,
    topics: ['Tỉ số. Tỉ số phần trăm', 'Hình học trực quan', 'Đo lường'],
    itemIds: ['it-toan5-ti-so-pt', 'it-toan5-gia-tri-pt', 'it-toan5-dt-tam-giac', 'it-toan5-the-tich-hop', 'it-toan5-van-toc', 'it-toan5-quat-tron'],
  },
  // Đọc hiểu (docs/DOC_HIEU.md): 5 câu của bài đọc "Mùa gặt ở quê em" + 2 câu luyện từ và câu (không có bài đọc).
  {
    ...by, id: 'qp-tv5-doc-hieu', title: 'Đọc hiểu: Mùa gặt ở quê em', subject: 'tieng-viet', grade: 5,
    topics: ['Đọc'],
    itemIds: ['dh-tv5-lua-1', 'dh-tv5-lua-2', 'dh-tv5-lua-3', 'dh-tv5-lua-4', 'dh-tv5-lua-5', 'dh-tv5-lua-6', 'ot-tv5-dong-nghia', 'ot-tv5-so-sanh'],
  },
  {
    ...by, id: 'qp-tv5-vong-doi-ech', title: 'Đọc hiểu: Vòng đời của ếch', subject: 'tieng-viet', grade: 5,
    topics: ['Đọc'],
    itemIds: ['dh-tv5-ech-1', 'dh-tv5-ech-2', 'dh-tv5-ech-3', 'dh-tv5-ech-4'],
  },
];

/** [học sinh, bài giao, cách đây (phút), làm trong (phút), vị trí câu bỏ trống]. */
export const QPACK_SEED_RUNS: [string, string, number, number, number[]][] = [
  ['u-ngan5a2', 'as-5a-qpack', 2880, 12, [1, 3, 5, 7]],
  ['u-ngan5a2', 'as-5a-qpack', 600, 10, [2, 5]],
  ['u-phuc5a3', 'as-5a-qpack', 1200, 14, [0, 4, 6]],
  ['u-ngan5a2', 'as-5a-dochieu', 240, 11, [6]],
  ['u-phuc5a3', 'as-5a-dochieu', 180, 13, [1]],
  ['u-ngan5a2', 'as-5a-ech', 260, 8, []],
  ['u-phuc5a3', 'as-5a-ech', 180, 10, [1, 3]],
];
