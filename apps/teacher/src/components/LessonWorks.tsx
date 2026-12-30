/** Bài vẽ, ghi âm, bài viết, bình chọn các em nộp trong một bài giảng: xếp theo câu, mỗi em một ô. Không tính điểm. */
import { AnswerPhotos, photosOf } from '@openedu/activity-engine';
import type { Item, LessonWork, Profile } from '@openedu/contracts';
import { useLessonWorks } from '@openedu/data';
import { fmtDateTime, shorten, typeLabel } from '../lib/format';
import { AnswerDesk } from './AnswerDesk';
import { ErrorNote } from './common';

function Work({ w, item }: { w: LessonWork; item?: Item }) {
  if (w.kind === 'DRAW') return w.fileUrl ? <a href={w.fileUrl} target="_blank" rel="noopener noreferrer" title="Mở ảnh cỡ lớn"><img src={w.fileUrl} alt="Bài vẽ của em" loading="lazy" /></a> : <span className="tc-muted tc-small">Đã nộp, ảnh chưa gửi lên được</span>;
  if (w.kind === 'RECORD_READ') return w.fileUrl ? <audio controls preload="none" src={w.fileUrl} /> : <span className="tc-muted tc-small">Đã ghi âm {Math.round(w.response.durationSec ?? 0)} giây, bản ghi chưa gửi lên được</span>;
  if (w.kind === 'OPEN_RESPONSE') {
    const photos = photosOf(w.response);
    return (
      <>
        {w.response.text || !photos.length ? <p className="tc-lw__text">{w.response.text || <span className="tc-muted">(để trống)</span>}</p> : null}
        <AnswerDesk><AnswerPhotos refs={photos} /></AnswerDesk>
        {w.response.voice ? <span className="tc-muted tc-small">Có đoạn nói thay gõ</span> : null}
      </>
    );
  }
  const o = item?.type === 'POLL' ? (item.payload as { options?: { id: string; text?: string }[] }).options?.find((x) => x.id === w.response.choice) : undefined;
  return <span className="tc-chip">{o?.text ?? w.response.choice ?? '—'}</span>;
}

export function LessonWorks({ lessonId, assignmentId, itemIds, items, students }: { lessonId: string; assignmentId: string; itemIds: string[]; items: Record<string, Item>; students: Pick<Profile, 'id' | 'name'>[] }) {
  const q = useLessonWorks({ lessonId, assignmentIds: [assignmentId] });
  if (q.error) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data) return null;
  return (
    <section data-testid="lesson-works">
      <h3 className="tc-h3">Bài vẽ, ghi âm, viết, bình chọn của các em</h3>
      {itemIds.map((id) => {
        const list = q.data.filter((w) => w.itemId === id && students.some((s) => s.id === w.userId));
        return (
          <details key={id} className="tc-lw" open={itemIds.length === 1}>
            <summary><b>{items[id] ? shorten(items[id].prompt.text, 90) : id}</b> <span className="tc-muted tc-small">{items[id] ? `${typeLabel(items[id].type)} · ` : ''}{list.length} bài xem được</span></summary>
            {!list.length ? <p className="tc-small tc-muted">Chưa có bài nào lưu lại. Bài các em nộp trước khi có mục này thì không xem lại được.</p> : (
              <ul className="tc-lw__grid">
                {list.map((w) => (
                  <li key={w.id}><strong>{students.find((s) => s.id === w.userId)?.name}</strong><Work w={w} item={items[id]} /><span className="tc-muted tc-small">{fmtDateTime(w.at)}</span></li>
                ))}
              </ul>
            )}
          </details>
        );
      })}
    </section>
  );
}
