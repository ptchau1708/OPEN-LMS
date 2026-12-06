/**
 * Bài ôn thi được giao: chuỗi vòng (vòng 1 → 2 → …). Vòng sau mở khi em hoàn thành vòng trước
 * (đạt mức đạt, hoặc chỉ cần nộp — tuỳ thầy/cô). Mỗi vòng có thể giới hạn số lần làm.
 */
import { useNavigate, useParams } from 'react-router';
import type { OnThiMyAssignment, OnThiRoundState } from '@openedu/contracts';
import { useMyOnThiAssignments } from '@openedu/data';
import { Button, Confetti, Icon, MascotBubble, ProgressBar, sfx } from '@openedu/ui';
import { EmptyState, ErrorState, LoadingScreen, TopBack } from '../../components/Common';
import { useMe } from '../../lib/util';
import { StyleArt } from './Art';
import { STYLE_PATH, fmtScore, styleTitle } from './shared';
import './onthi.css';

const p2 = (n: number) => String(n).padStart(2, '0');
const when = (iso: string) => { const d = new Date(iso); return `${p2(d.getHours())}:${p2(d.getMinutes())} ngày ${d.getDate()}/${d.getMonth() + 1}`; };

/** Dòng hạn / trạng thái của cả bài giao. */
export function asgDue(a: OnThiMyAssignment): { text: string; tone: 'ok' | 'warn' | 'late' | 'muted' } {
  const { assignment: g, state } = a;
  if (state === 'upcoming') return { text: `Mở lúc ${when(g.openAt)}`, tone: 'muted' };
  if (state === 'done') return { text: 'Đã xong mọi vòng', tone: 'ok' };
  if (state === 'closed') return { text: 'Đã hết hạn', tone: 'late' };
  if (state === 'late') return { text: 'Quá hạn — vẫn làm được', tone: 'late' };
  const due = a.dueExt ?? g.dueAt;
  if (!due) return { text: 'Không có hạn', tone: 'muted' };
  const ms = Date.parse(due) - Date.now();
  const days = Math.floor(ms / 86_400_000);
  const label = a.dueExt ? 'Thầy/cô gia hạn cho em tới' : 'Hạn';
  return { text: days >= 1 ? `${label} ${when(due)} · còn ${days} ngày` : `${label} ${when(due)}`, tone: days >= 1 ? 'ok' : 'warn' };
}

export default function OnThiAssignedPage() {
  const { id = '' } = useParams();
  const q = useMyOnThiAssignments();
  if (q.isPending) return <LoadingScreen label="Đang mở bài được giao" />;
  if (q.isError) return <ErrorState message={(q.error as Error)?.message} onRetry={() => void q.refetch()} />;
  const a = (q.data ?? []).find((x) => x.assignment.id === id);
  if (!a) {
    return (
      <div className="ln-page ln-ot">
        <TopBack title="Bài được giao" to="/on-thi" />
        <EmptyState title="Không thấy bài này" text="Bài có thể đã hết hạn lâu hoặc thầy/cô đã xoá. Em quay lại trang Ôn thi nhé." />
      </div>
    );
  }
  return <Body a={a} />;
}

function Body({ a }: { a: OnThiMyAssignment }) {
  const me = useMe();
  const nav = useNavigate();
  const g = a.assignment;
  const base = `/on-thi/${STYLE_PATH[g.style]}`;
  const due = asgDue(a);
  const rule = g.unlock === 'pass' ? 'Đạt vòng trước mới mở vòng sau.' : 'Nộp xong vòng trước là mở vòng sau.';
  const cap = g.maxAttempts > 0 ? `Mỗi vòng làm tối đa ${g.maxAttempts} lần.` : 'Mỗi vòng làm bao nhiêu lần cũng được.';
  const next = a.rounds.findIndex((r) => r.open && !r.done);
  const allDone = a.state === 'done';

  const go = (r: OnThiRoundState) => { sfx.tap(); nav(`${base}/bai/${r.setId}?giao=${g.id}`); };
  const review = (r: OnThiRoundState) => { if (r.best) { sfx.tap(); nav(`${base}/ket-qua/${r.best.attemptId}`); } };

  return (
    <div className={`ln-page ln-ot ln-ot--${g.style}`}>
      <TopBack title="Bài được giao" to="/on-thi" />
      <Confetti show={allDone} />
      <header className="ln-ot-band">
        <StyleArt style={g.style} size={76} />
        <div>
          <p className="ln-ot-band__kicker">{styleTitle(g.style)}{g.createdByName ? ` · ${g.createdByName} giao` : ''}</p>
          <h1 className="ln-ot-band__title" data-testid="onthi-giao-title">{g.title}</h1>
          <p className="ln-ot-band__text">{rule} {cap}</p>
        </div>
      </header>

      <div className="ln-ot-giao__status">
        <span className={`ln-ot-chip is-${due.tone}`}><Icon name="clock" size={18} /> {due.text}</span>
        <div className="ln-ot-giao__prog">
          <span>Xong <b>{a.done}</b>/{a.total} vòng</span>
          <ProgressBar value={a.total ? a.done / a.total : 0} color="var(--ot-a)" label={`Xong ${a.done} trên ${a.total} vòng`} />
        </div>
      </div>

      {allDone ? (
        <MascotBubble mascot={me.avatarMascot} mood="happy">Em đã hoàn thành cả {a.total} vòng. Giỏi lắm! Em có thể làm lại để nâng điểm.</MascotBubble>
      ) : a.state === 'closed' ? (
        <MascotBubble mascot={me.avatarMascot} mood="think">Bài đã hết hạn. Em hỏi thầy/cô nếu muốn làm tiếp nhé.</MascotBubble>
      ) : null}

      <ol className="ln-ot-path" aria-label="Các vòng ôn">
        {a.rounds.map((r, i) => {
          const prev = i > 0 ? a.rounds[i - 1] : undefined;
          const tone = r.done ? 'done' : r.open ? 'open' : 'locked';
          const label = r.inProgress ? 'Làm tiếp' : r.attempts > 0 ? 'Làm lại' : 'Bắt đầu';
          const why = r.open ? '' : a.state === 'upcoming' ? `Mở lúc ${when(g.openAt)}`
            : a.state === 'closed' ? 'Đã hết hạn'
              : prev && !prev.done ? (g.unlock === 'pass' ? `Đạt vòng ${i} để mở` : `Nộp vòng ${i} để mở`)
                : 'Hết lượt — em nhờ thầy/cô cho làm thêm';
          return (
            <li key={r.setId} className={`ln-ot-step is-${tone}${i === next ? ' is-next' : ''}`} data-testid="onthi-round">
              <span className="ln-ot-step__node" aria-hidden="true">
                {r.done ? <Icon name="check" size={26} /> : r.open ? i + 1 : <Icon name="lock" size={22} />}
              </span>
              <article className="ln-ot-step__card">
                <div className="ln-ot-step__body">
                  <p className="ln-ot-step__round">Vòng {i + 1}{r.done ? ' · Xong' : ''}</p>
                  <h2 className="ln-ot-step__title">{r.title}</h2>
                  <p className="ln-ot-step__meta">{r.questions} câu · {r.minutes} phút · đạt từ {fmtScore(r.passScore)}/{fmtScore(r.maxScore)} điểm</p>
                  <p className="ln-ot-step__note">
                    {r.best ? <>Cao nhất <b>{fmtScore(r.best.score)}</b>/{fmtScore(r.maxScore)} {r.best.passed ? <span className="ln-ot-pass">Đạt</span> : <span className="ln-ot-try">Chưa đạt</span>}</> : 'Chưa làm'}
                    {r.attemptsLeft !== null ? <span className="ln-ot-step__left"> · còn {r.attemptsLeft} lượt</span> : null}
                  </p>
                  {why ? <p className="ln-ot-step__why"><Icon name="lock" size={18} /> {why}</p> : null}
                </div>
                <div className="ln-ot-step__act">
                  <Button size="lg" disabled={!r.open} icon={<Icon name={r.open ? 'play' : 'lock'} size={24} />} onClick={() => go(r)}
                    variant={r.done && !r.inProgress ? 'secondary' : 'primary'} aria-label={`${label} vòng ${i + 1}`}>{label}</Button>
                  {r.best ? <button type="button" className="ln-ot-link" onClick={() => review(r)}>Xem lại</button> : null}
                </div>
              </article>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
