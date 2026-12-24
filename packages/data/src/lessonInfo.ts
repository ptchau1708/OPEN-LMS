import type { Lesson, LessonInfo, LessonInfoSlide } from '@openedu/contracts';

/** Bỏ nội dung slide, chỉ giữ phần danh sách bài cần (số trang, câu hỏi dùng trong bài). */
export function toLessonInfo(l: Lesson): LessonInfo {
  return {
    ...l,
    slides: l.slides.map((s): LessonInfoSlide => ({
      id: s.id, layout: s.layout, ...(s.itemId ? { itemId: s.itemId } : {}),
      ...(s.video?.questions?.length ? { video: { questions: s.video.questions.map((q) => ({ itemId: q.itemId })) } } : {}),
    })),
  };
}
