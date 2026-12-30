/** Bọc chỗ em trả lời câu viết: có nút Nói để viết, Chụp ảnh, Chọn ảnh. `readOnly`: chỉ mở được ảnh đã gửi (trang kết quả). */
import { useMemo, type ReactNode } from 'react';
import { AnswerToolsProvider } from '@openedu/activity-engine';
import { useAnswerPhotos, useMyAccess } from '@openedu/data';

export function AnswerDesk({ readOnly, children }: { readOnly?: boolean; children: ReactNode }) {
  const photos = useAnswerPhotos(!readOnly);
  const voice = useMyAccess().can('noi-thay-go') && !readOnly;
  const tools = useMemo(() => ({ ...photos, voice }), [photos, voice]);
  return <AnswerToolsProvider value={tools}>{children}</AnswerToolsProvider>;
}
