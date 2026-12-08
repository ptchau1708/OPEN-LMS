/**
 * Mẫu luyện đọc to + ghi chép đọc (bản demo): bài "Vòng đời của ếch" giao lớp 5A ('as-5a-ech').
 * Bảo Ngân đọc 2 lần (tiến bộ), Hồng Phúc đọc bản dễ; cả hai đã ghi chép đọc (đoán, ý chính, sơ đồ, câu hỏi tự đặt).
 */
import type { AssignmentReading, PassageVersion, ReadingNote } from '@openedu/contracts';

/** [học sinh, bài đọc, bài giao, bản đọc, số giây, cách đây (phút), tự đánh giá] */
export const READING_SEED_READS: [string, string, string, PassageVersion, number, number, (1 | 2 | 3)?][] = [
  ['u-ngan5a2', 'ps-tv5-vong-doi-ech', 'as-5a-ech', 'full', 105, 300, 2],
  ['u-ngan5a2', 'ps-tv5-vong-doi-ech', 'as-5a-ech', 'full', 86, 280, 3],
  ['u-phuc5a3', 'ps-tv5-vong-doi-ech', 'as-5a-ech', 'simple', 95, 200, 1],
];

/** [cách đây (phút), ghi chép] */
export const READING_SEED_NOTES: [number, Omit<ReadingNote, 'studentName' | 'updatedAt'>][] = [
  [270, {
    studentId: 'u-ngan5a2', passageId: 'ps-tv5-vong-doi-ech', assignmentId: 'as-5a-ech', version: 'full',
    prediction: 'Bài nói về con ếch lớn lên như thế nào', predictCheck: 'dung',
    mainIdeas: { '2': { pick: 'Ếch mẹ đẻ trứng dưới nước', ok: true }, '4': { text: 'Nòng nọc mọc chân, đuôi ngắn lại' } },
    organizer: { correct: 4, total: 4, tries: 1 },
    ownQuestion: 'Vì sao nòng nọc phải sống dưới nước?',
  }],
  [190, {
    studentId: 'u-phuc5a3', passageId: 'ps-tv5-vong-doi-ech', assignmentId: 'as-5a-ech', version: 'simple',
    prediction: 'Bài nói về con ếch', predictCheck: 'gan',
    mainIdeas: { '2': { pick: 'Nòng nọc mọc chân', ok: false }, '4': { text: 'Nòng nọc có chân' } },
    organizer: { correct: 2, total: 4, tries: 2 },
    ownQuestion: 'Ếch đẻ trứng ở đâu?',
  }],
];

/**
 * Cách đọc mẫu:
 *   • "Vòng đời của ếch": cả lớp đọc có hướng dẫn; nhóm "Cần hỗ trợ đọc" (Hồng Phúc, Thu Trang) đọc có hỗ trợ.
 *   • "Mùa gặt ở quê em": theo bài đọc; Bảo Ngân (đọc tốt) ở nhóm "Đọc độc lập" để đánh giá.
 */
export const READING_SEED_PLANS: Record<string, AssignmentReading> = {
  'as-5a-ech': {
    all: { mode: 'huong-dan' },
    keepProfile: true,
    groups: [{ id: 'g1', name: 'Cần hỗ trợ đọc', studentIds: ['u-phuc5a3', 'u-trang5a4'], choice: { mode: 'ho-tro' } }],
  },
  'as-5a-dochieu': {
    all: { mode: 'theo-bai' },
    keepProfile: true,
    groups: [{ id: 'g1', name: 'Đọc độc lập', studentIds: ['u-ngan5a2'], choice: { mode: 'doc-lap' } }],
  },
};
