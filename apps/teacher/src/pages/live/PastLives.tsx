/** Buổi đã dạy (/truc-tiep/da-day): xem lại kết quả các buổi trực tiếp, đố vui, thẻ giấy. Câu trả lời giữ 6 tháng. */
import { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { Item, Profile } from '@openedu/contracts';
import { bridge, buildPastLive, GAME_MODE_LABEL, slugId, useItemsByIds, useLesson, useLessons, usePastLive, usePastLives, type PastCell } from '@openedu/data';
import { useClasses } from '../../lib/focusGrade';
import { cx, fmtDateTime, shorten } from '../../lib/format';
import { Btn, Empty, ErrorNote, Loading, PageHead } from '../../components/common';
import { correctLetterOf } from './GameControl';

export default function PastLives({ user }: { user: Profile }) {
  const { sessionId } = useParams();
  return sessionId ? <PastDetail id={sessionId} /> : <PastList user={user} />;
}

function PastList({ user }: { user: Profile }) {
  const q = usePastLives();
  const lessons = useLessons();
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  const nav = useNavigate();
  return (
    <div className="tc-page">
      <PageHead title="Buổi đã dạy" sub="Kết quả các buổi trực tiếp và đố vui. Câu trả lời của các em được giữ 6 tháng." actions={<Link className="tc-btn" to="/truc-tiep">Lớp trực tiếp</Link>} />
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {q.isLoading ? <Loading /> : !q.data?.length ? <Empty icon="tv" title="Chưa có buổi nào">Mở một buổi ở trang Lớp trực tiếp, dạy xong thì xem lại ở đây.</Empty> : (
        <section className="tc-card tc-card--flush"><div className="tc-tablewrap">
          <table className="tc-table" data-testid="past-list">
            <thead><tr><th>Bài giảng</th><th>Lớp</th><th>Lúc</th><th>Hình thức</th><th>Số em vào</th><th /></tr></thead>
            <tbody>{q.data.map((s) => (
              <tr key={s.sessionId}>
                <td><strong>{lessons.data?.find((l) => l.id === s.lessonId)?.title ?? 'Bài giảng đã xoá'}</strong></td>
                <td>{classes.data?.find((c) => c.id === s.classId)?.name ?? '—'}</td>
                <td className="tc-small">{fmtDateTime(s.startedAt)}</td>
                <td>{s.mode ? GAME_MODE_LABEL[s.mode].name : 'Theo bài giảng'}</td>
                <td>{s.joined}</td>
                <td><Btn size="sm" onClick={() => nav(`/truc-tiep/da-day/${encodeURIComponent(s.sessionId)}`)}>Xem</Btn></td>
              </tr>
            ))}</tbody>
          </table>
        </div></section>
      )}
    </div>
  );
}

const mark = (c?: PastCell) => (!c ? '' : c.correct === undefined ? 'Đã trả lời' : `${c.letter ? `${c.letter} ` : ''}${c.correct ? 'Đúng' : 'Sai'}`);

function PastDetail({ id }: { id: string }) {
  const q = usePastLive(id);
  const lesson = useLesson(q.data?.lessonId);
  const ids = useMemo(() => {
    const own = (lesson.data?.slides ?? []).map((s) => s.itemId).filter((x): x is string => !!x);
    return [...new Set([...own, ...(q.data?.responses ?? []).map((r) => r.itemId)])].sort();
  }, [lesson.data, q.data]);
  const bank = useItemsByIds(ids);
  const items = useMemo(() => {
    const m: Record<string, Item | undefined> = { ...(bank.data ?? {}) };
    for (const s of lesson.data?.slides ?? []) if (s.item) m[s.item.id] = s.item;
    return m;
  }, [bank.data, lesson.data]);
  const board = useMemo(() => (q.data ? buildPastLive(q.data, lesson.data, (x) => correctLetterOf(items[x])) : null), [q.data, lesson.data, items]);
  if (q.isLoading) return <div className="tc-page"><Loading /></div>;
  if (q.error || !q.data || !board) return <div className="tc-page"><ErrorNote error={q.error ?? new Error('Không tìm thấy buổi dạy này.')} onRetry={() => void q.refetch()} /></div>;
  const title = lesson.data?.title ?? 'Bài giảng đã xoá';
  const game = q.data.mode;
  const text = (x: string) => shorten(items[x]?.prompt.text ?? 'Câu đã xoá', 100);
  const exportXlsx = () => bridge.downloadBytes(`buoi-day-${slugId(title, [], 'buoi')}.xlsx`, bridge.writeXlsx([
    { name: 'Từng em', header: 1, rows: [[`${title}, ${fmtDateTime(q.data!.startedAt)}`], ['Học sinh', 'Đã trả lời', 'Đúng', ...(game ? ['Điểm thi đua'] : ['Sao']), ...board.questions.map((_, i) => `Câu ${i + 1}`)],
      ...board.students.map((s) => [s.name, s.answered, s.correct, game ? s.points ?? 0 : s.stars, ...board.questions.map((x) => mark(s.cells[x.itemId]))])] },
    { name: 'Từng câu', header: 0, rows: [['Câu', 'Đề', 'Số em trả lời', 'Số em đúng', 'Tỉ lệ đúng (%)'], ...board.questions.map((x, i) => [i + 1, text(x.itemId), x.answered, x.ungraded ? 'Không chấm' : x.correct, x.percent ?? ''])] },
  ]));
  return (
    <div className="tc-page tc-page--wide">
      <PageHead title={title} sub={`${fmtDateTime(q.data.startedAt)} · ${game ? GAME_MODE_LABEL[game].name : 'Theo bài giảng'} · ${board.students.length} em`} actions={<>
        <Link className="tc-btn" to="/truc-tiep/da-day">Buổi đã dạy</Link>
        <Btn icon="download" disabled={!board.students.length} onClick={exportXlsx}>Xuất Excel</Btn>
      </>} />
      {!board.questions.length ? <Empty icon="tv" title="Buổi này chưa có câu trả lời">{board.students.length ? `Có ${board.students.length} em vào lớp nhưng chưa em nào trả lời câu hỏi, hoặc câu trả lời đã quá 6 tháng.` : 'Chưa em nào vào lớp.'}</Empty> : (
        <>
          <section className="tc-card tc-card--flush"><div className="tc-tablewrap">
            <table className="tc-table tc-table--compact" data-testid="past-board">
              <thead><tr><th>Học sinh</th><th>Đúng</th><th>{game ? 'Điểm thi đua' : 'Sao'}</th>{board.questions.map((x, i) => <th key={x.itemId} title={text(x.itemId)}>Câu {i + 1}</th>)}</tr></thead>
              <tbody>{board.students.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.name}</strong></td>
                  <td>{s.correct}/{board.questions.filter((x) => !x.ungraded).length}</td>
                  <td>{game ? s.points ?? 0 : s.stars}</td>
                  {board.questions.map((x) => { const c = s.cells[x.itemId]; return <td key={x.itemId} className={cx('tc-small', c?.correct === true && 'tc-ok', c?.correct === false && 'tc-bad')}>{mark(c) || '—'}</td>; })}
                </tr>
              ))}</tbody>
            </table>
          </div></section>
          <section className="tc-card tc-stack">
            <h2>Từng câu</h2>
            <ol className="tc-qstats">{board.questions.map((x, i) => (
              <li key={x.itemId}>
                {x.ungraded ? null : <span className="tc-qstats__bar" style={{ ['--p' as string]: `${x.percent ?? 0}%` }} aria-hidden="true" />}
                <span><strong>Câu {i + 1}.</strong> {text(x.itemId)}</span>
                <span className={cx('tc-small', (x.percent ?? 100) < 50 ? 'tc-bad' : 'tc-muted')}>{x.ungraded ? `${x.answered} em đã trả lời, câu không chấm` : `${x.correct}/${x.answered} em đúng${x.percent !== null ? ` (${x.percent}%)` : ''}`}</span>
              </li>
            ))}</ol>
          </section>
        </>
      )}
    </div>
  );
}
