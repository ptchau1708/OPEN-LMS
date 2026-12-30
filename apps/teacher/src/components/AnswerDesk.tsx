/** Bọc bài làm của em để mở được ảnh bài viết tay kèm câu trả lời. */
import type { ReactNode } from 'react';
import { AnswerToolsProvider } from '@openedu/activity-engine';
import { useAnswerPhotos } from '@openedu/data';

export function AnswerDesk({ children }: { children: ReactNode }) {
  return <AnswerToolsProvider value={useAnswerPhotos(false)}>{children}</AnswerToolsProvider>;
}
