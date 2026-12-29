import type { Assignment } from '@openedu/contracts';

/** Trang kết quả của một bài giảng / gói câu hỏi / gói HTML5 đã giao. */
export const resultPath = (a: Pick<Assignment, 'id' | 'classId' | 'targetType'>) => (a.targetType === 'qpack' ? `/giao-bai/goi/${encodeURIComponent(a.id)}` : `/giao-bai/xem/${encodeURIComponent(a.id)}?lop=${encodeURIComponent(a.classId)}`);
