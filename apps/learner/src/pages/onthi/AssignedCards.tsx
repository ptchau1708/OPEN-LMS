/**
 * Thẻ "Bài ôn thi được giao" — trên trang Hôm nay (tải lười) và đầu trang từng kiểu thi.
 * Mỗi thẻ: tên bài, vòng đang tới, hạn; chấm tròn từng vòng (xanh lá = xong, màu kiểu thi = đang mở).
 */
import { useNavigate } from 'react-router';
import type { OnThiMyAssignment, OnThiStyle } from '@openedu/contracts';
import { useMyOnThiAssignments } from '@openedu/data';
import { Card, Icon, sfx } from '@openedu/ui';
import { asgDue } from './OnThiAssigned';
import './onthi.css';

function sub(a: OnThiMyAssignment): string {
  const due = asgDue(a).text;
  if (a.state === 'done' || a.state === 'upcoming' || a.state === 'closed') return due;
  const k = a.rounds.findIndex((r) => !r.done);
  return `Vòng ${k + 1}/${a.total} · ${due}`;
}

export default function AssignedCards({ style, heading = 'Bài ôn thi được giao', activeOnly = false }: { style?: OnThiStyle; heading?: string; activeOnly?: boolean }) {
  const nav = useNavigate();
  const q = useMyOnThiAssignments();
  const list = (q.data ?? []).filter((a) => (!style || a.assignment.style === style) && (!activeOnly || a.state === 'open' || a.state === 'late'));
  if (!list.length) return null;
  return (
    <>
      <h2 className="ln-h2 ln-section-h ln-ot-h">{heading}</h2>
      <div className="ln-tasks ln-ot-asg">
        {list.map((a) => (
          <Card key={a.assignment.id} interactive onClick={() => { sfx.tap(); nav(`/on-thi/giao/${a.assignment.id}`); }}
            className={`ln-task ln-ot-asgcard ln-ot--${a.assignment.style}${a.state === 'done' ? ' is-done' : ''}`} aria-label={`Bài ôn thi: ${a.assignment.title}. ${sub(a)}`}
            data-testid="onthi-asg-card">
            <span className="ln-ot-asgcard__tile" aria-hidden="true"><Icon name={a.state === 'done' ? 'check' : 'scroll'} size={30} strokeWidth={2.4} /></span>
            <span className="ln-task__body">
              <span className="ln-task__title">{a.assignment.title}</span>
              <span className="ln-task__sub">
                {sub(a)}
                <span className="ln-ot-asgcard__dots" aria-hidden="true">
                  {a.rounds.map((r) => <i key={r.setId} className={r.done ? 'is-done' : r.open ? 'is-open' : ''} />)}
                </span>
              </span>
            </span>
            <span className="ln-task__go" aria-hidden="true"><Icon name={a.state === 'done' ? 'eye' : 'play'} size={28} strokeWidth={2.6} /></span>
          </Card>
        ))}
      </div>
    </>
  );
}
