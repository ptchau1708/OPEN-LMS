/**
 * Gói câu hỏi được giao (app HS) — docs/GOI_CAU_HOI.md.
 * Trang bài: tên chủ đề, mạch kiến thức, cài đặt (thời gian, số lượt, gợi ý, khi nào xem đáp án), các lần đã làm,
 * nút Bắt đầu / Làm tiếp / Làm lại, Xem đáp án (khi thầy/cô cho xem).
 */
import { useNavigate, useParams } from 'react-router';
import { SUBJECTS, type QPackState } from '@openedu/contracts';
import { fmtScore10, useGuardOf, useQPackState } from '@openedu/data';
import { Button, Icon, MascotBubble, sfx } from '@openedu/ui';
import { EmptyState, ErrorState, LoadingScreen, TopBack } from '../../components/Common';
import { useMe } from '../../lib/util';
import { GuardNote } from '../../components/guard/GuardNote';
import { enterFullscreen } from '../../components/guard/fullscreen';
import { fmtTime } from '../onthi/shared';
import '../onthi/onthi.css';
import './qpack.css';

const p2 = (n: number) => String(n).padStart(2, '0');
export const qpWhen = (iso: string) => { const d = new Date(iso); return `${p2(d.getHours())}:${p2(d.getMinutes())} ngày ${d.getDate()}/${d.getMonth() + 1}`; };

/** Câu nói về đáp án theo cài đặt bài giao. */
export function revealLine(s: QPackState): string {
  if (s.canReveal) return 'Em đã xem được đáp án và lời giải chi tiết.';
  switch (s.settings.reveal) {
    case 'never': return 'Bài này không xem đáp án. Em xem câu nào chưa đúng rồi làm lại nhé.';
    case 'each': return 'Nộp bài xong là em xem được đáp án và lời giải.';
    case 'before-last': return s.settings.maxAttempts === 1 ? 'Làm xong lần này em xem được đáp án và lời giải.' : 'Khi chỉ còn 1 lượt, em xem được đáp án và lời giải rồi làm lần cuối.';
    default: return 'Làm hết lượt (hoặc khi hết hạn) em sẽ xem được đáp án và lời giải.';
  }
}

export default function QPackPage() {
  const { id = '' } = useParams();
  const q = useQPackState(id);
  if (q.isPending) return <LoadingScreen label="Đang mở bài được giao" />;
  if (q.isError) {
    const msg = (q.error as Error | null)?.message ?? '';
    if (/Không tìm thấy/.test(msg)) {
      return (
        <div className="ln-page ln-ot ln-qp">
          <TopBack title="Bài được giao" to="/" />
          <EmptyState title="Không thấy bài này" text="Bài có thể đã bị thầy/cô xoá. Em quay lại trang chính nhé." />
        </div>
      );
    }
    return <ErrorState message={msg || undefined} onRetry={() => void q.refetch()} />;
  }
  return <Body s={q.data} />;
}

function Body({ s }: { s: QPackState }) {
  const me = useMe();
  const nav = useNavigate();
  const st = s.settings;
  const { guard } = useGuardOf({ work: 'asg', id: s.assignmentId });
  // Vào toàn màn hình phải gọi ngay lúc em bấm nút.
  const start = async () => {
    sfx.tap();
    if (guard?.on) await enterFullscreen();
    nav(`/goi-cau-hoi/${encodeURIComponent(s.assignmentId)}/lam`);
  };
  const done = s.attempts.length;
  const opened = Date.parse(s.openAt) <= Date.now();
  const label = s.inProgress ? 'Làm tiếp' : done ? 'Làm lại' : 'Bắt đầu làm bài';
  const why = s.canStart ? '' : !opened ? `Bài mở lúc ${qpWhen(s.openAt)}.` : s.locked ? 'Đã hết hạn làm bài này.' : s.attemptsLeft === 0 ? 'Em đã làm hết số lượt. Em nhờ thầy/cô cho làm thêm nhé.' : '';
  const due = s.dueAt ? `${s.overdue ? 'Đã quá hạn' : 'Hạn'} ${qpWhen(s.dueAt)}${s.overdue && !s.locked ? ' — vẫn làm được' : ''}` : 'Không có hạn';
  const last = s.attempts[s.attempts.length - 1];
  const mood = s.best && s.best.score >= 8 ? 'happy' : 'think';
  const msg = !done ? (s.inProgress ? 'Em đang làm dở bài này. Mình làm tiếp nhé!' : `Bài có ${s.questions} câu. Em đọc kĩ từng câu rồi làm nhé!`)
    : s.best && s.best.score >= 10 ? 'Em được 10 điểm rồi. Giỏi quá!'
      : `Điểm cao nhất của em: ${fmtScore10(s.best?.score ?? 0)}. ${s.canStart ? 'Em làm lại để nâng điểm nhé!' : ''}`;
  return (
    <div className="ln-page ln-ot ln-qp">
      <TopBack title="Bài được giao" to="/" />
      <header className="ln-ot-band">
        <span className="ln-qp-badge" aria-hidden="true"><Icon name="check" size={40} /></span>
        <div>
          <p className="ln-ot-band__kicker">Gói câu hỏi · {SUBJECTS[s.subject]?.name ?? ''} lớp {s.grade}</p>
          <h1 className="ln-ot-band__title" data-testid="qp-title">{s.title}</h1>
          {s.packTitle !== s.title ? <p className="ln-ot-band__text">{s.packTitle}</p> : null}
          <p className="ln-qp-topics">{s.topics.map((t) => <span key={t}>{t}</span>)}</p>
        </div>
      </header>

      <ul className="ln-qp-facts" aria-label="Cách làm bài">
        <li><Icon name="book" size={20} /> {s.questions} câu · điểm 10</li>
        <li><Icon name="clock" size={20} /> {st.timeLimitMin > 0 ? `${st.timeLimitMin} phút mỗi lần làm` : 'Không giới hạn thời gian'}</li>
        <li><Icon name="retry" size={20} /> {s.attemptsLeft === null ? 'Làm bao nhiêu lần cũng được' : `Còn ${s.attemptsLeft} lượt (đã làm ${done})`}</li>
        <li><Icon name="hint" size={20} /> {st.showHints ? 'Có nút Gợi ý cách làm' : 'Không có gợi ý'}</li>
        <li className={s.overdue ? 'is-late' : ''}><Icon name="clock" size={20} /> {due}</li>
      </ul>

      <MascotBubble mascot={me.avatarMascot} mood={mood}>{msg}</MascotBubble>
      <p className="ln-qp-reveal" data-testid="qp-reveal-line"><Icon name="eye" size={20} /> {revealLine(s)}</p>

      {guard?.on && s.canStart ? <GuardNote guard={guard} /> : null}

      <div className="ln-qp-actions">
        <Button size="xl" disabled={!s.canStart} icon={<Icon name={s.canStart ? 'play' : 'lock'} size={30} />} onClick={() => void start()} data-testid="qp-start">{label}</Button>
        {s.canReveal && last ? (
          <Button size="lg" variant="secondary" icon={<Icon name="eye" size={24} />} onClick={() => nav(`/goi-cau-hoi/${encodeURIComponent(s.assignmentId)}/ket-qua/${last.attemptId}`)} data-testid="qp-see-keys">Xem đáp án và lời giải</Button>
        ) : null}
      </div>
      {why ? <p className="ln-qp-why"><Icon name="lock" size={18} /> {why}</p> : null}

      {done ? (
        <>
          <h2 className="ln-h2 ln-ot-h">Các lần em đã làm</h2>
          <ol className="ln-qp-history" data-testid="qp-history">
            {[...s.attempts].reverse().map((a) => (
              <li key={a.attemptId}>
                <button type="button" onClick={() => { sfx.tap(); nav(`/goi-cau-hoi/${encodeURIComponent(s.assignmentId)}/ket-qua/${a.attemptId}`); }}>
                  <span className="ln-qp-history__no">Lần {a.attemptNo}</span>
                  <b className="ln-qp-history__score">{fmtScore10(a.score)} <small>điểm</small></b>
                  <span className="ln-qp-history__meta">Đúng {a.correct} · sai {a.wrong} · bỏ {a.skipped} · {fmtTime(a.durationMs)}{a.submittedAt ? ` · ${qpWhen(a.submittedAt)}` : ''}</span>
                  {s.best?.attemptId === a.attemptId ? <span className="ln-qp-history__best"><Icon name="trophy" size={16} /> Cao nhất</span> : null}
                  <Icon name="chevron" size={20} />
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}
