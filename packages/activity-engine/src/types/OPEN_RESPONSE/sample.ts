import type { ItemOf } from '@openedu/contracts';

/** Item mẫu: Tiếng Việt lớp 4 — đọc hiểu, trả lời bằng câu văn (thầy/cô chấm). */
export function sample(): ItemOf<'OPEN_RESPONSE'> {
  return {
    id: 'sample-open-tv4',
    type: 'OPEN_RESPONSE',
    grade: 4,
    subject: 'tieng-viet',
    difficulty: 'van-dung',
    prompt: { text: 'Qua câu chuyện, em học được điều gì từ bạn nhỏ? Viết 1–2 câu.', lang: 'vi-VN' },
    payload: { minWords: 8, maxChars: 600, lines: 3, placeholder: 'Em viết câu trả lời ở đây…' },
    key: {
      sample: 'Em học được tính trung thực: làm sai thì dám nhận lỗi và sửa lỗi.',
      criteria: 'Nêu được một bài học hợp lí (trung thực / dũng cảm nhận lỗi): ½ điểm.\nViết thành câu trọn vẹn, đúng chính tả: ½ điểm.',
    },
    hint: 'Em nghĩ xem bạn nhỏ đã làm gì khi mắc lỗi.',
    stars: 1,
  };
}
