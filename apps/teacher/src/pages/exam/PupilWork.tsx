/**
 * Bài làm của một em ở một đề (docs/PHASE6_EXAM.md §12): từng câu em trả lời gì, đáp án, điểm, thời gian; bài tự luận; ghi chú khi làm.
 * Mở từ trang kết quả (nút Xem bài), từ hồ sơ học sinh và trang thống kê (?hs=<mã em>).
 */
import { Fragment, useMemo, useState } from 'react';
import { groupByPassage, type Exam, type ExamAttempt, type ExamReportStudent, type GuardLogRow, type Item } from '@openedu/contracts';
import { ActivityView, scoreItem } from '@openedu/activity-engine';
import { PassageView } from '@openedu/activity-engine/reading';
import {
  attemptIntegrity, essayNeedsLook, EXAM_WORK_LABEL, examWork, formatDuration, guardLines, itemLine, seenNumbers, shuffleOptions, useItemsByIds, usePassagesForItems, workAnswerText, workKeyText, workNeedsLook,
  type ExamEssayState, type ExamWorkEssay, type ExamWorkRow,
} from '@openedu/data';
import { KidShell } from '@openedu/ui';
import { AnswerDesk } from '../../components/AnswerDesk';
import { Btn, Dialog, Empty, ErrorNote, Seg } from '../../components/common';
import { GuardTimeline } from '../../components/Guard';
import { cx, fmtDateTime } from '../../lib/format';
import { HintExplain } from '../qpack/packs';
import { EssayAnswer, EssayTask, TryPicker } from './EssayGrader';
import { LevelTag, fmtPoints } from './shared';
import '../onthi/onthi.css';
import '../qpack/qpack.css';

const KIND_LABEL: Record<string, string> = { hidden: 'Rời màn hình (đổi tab / ẩn ứng dụng)', blur: 'Rời cửa sổ bài làm', 'fullscreen-exit': 'Thoát toàn màn hình', 'paste-blocked': 'Thử dán chữ (đã chặn)', 'duplicate-session': 'Bài mở ở máy/tab khác', resume: 'Mở lại bài' };
const ESSAY_LABEL: Record<ExamEssayState, string> = { 'da-cham': 'Đã chấm', 'cho-cham': 'Chờ chấm', 'khong-nop': 'Em không làm', 'dang-lam': 'Đang làm' };

export function PupilWork({ exam, students, id, leaves, onPick, onClose, onGrade }: {
  exam: Exam;
  /** Các em trong bảng kết quả, đúng thứ tự đang xếp. */
  students: ExamReportStudent[];
  id: string | null;
  /** Các lần rời bài (đề bật chế độ phòng thi). */
  leaves?: Record<string, GuardLogRow[]>;
  onPick: (id: string) => void;
  onClose: () => void;
  /** Chấm tự luận của em; `attemptId`: đúng lần đang xem. */
  onGrade: (id: string, attemptId?: string) => void;
}) {
  const s = students.find((x) => x.student.id === id);
  const did = students.filter((x) => x.attempt);
  const at = did.findIndex((x) => x.student.id === id);
  const near = (d: number) => did[at + d]?.student.id;
  const [pick, setPick] = useState<{ hs: string; id: string } | null>(null);
  const tries = s?.tries ?? (s?.attempt ? [s.attempt] : []);
  const a = tries.find((x) => pick?.hs === id && x.id === pick?.id) ?? s?.attempt ?? null;
  const essay = !!exam.essays?.length && a?.status === 'submitted';
  return (
    <Dialog open={!!id} full onClose={onClose} title={s ? `Bài làm của ${s.student.name}` : 'Bài làm'}
      footer={<>
        {at >= 0 ? <span className="tc-small tc-muted ex-grow">Em {at + 1}/{did.length} đã làm</span> : null}
        {at >= 0 ? <Btn icon="back" disabled={!near(-1)} onClick={() => onPick(near(-1)!)}>Em trước</Btn> : null}
        {at >= 0 ? <Btn icon="next" disabled={!near(1)} onClick={() => onPick(near(1)!)}>Em sau</Btn> : null}
        {essay ? <Btn kind={a!.essayPending && s!.attempt!.essayPending ? 'primary' : 'default'} icon="pencil" onClick={() => onGrade(s!.student.id, a!.id)}>{a!.essayPending ? 'Chấm tự luận' : 'Sửa điểm tự luận'}</Btn> : null}
        <Btn onClick={onClose}>Đóng</Btn>
      </>}>
      <div data-testid="pupil-work">
        {!s ? <Empty icon="book" title="Không có bài làm của em này ở đề này" />
          : !a ? <Empty icon="book" title="Em chưa làm bài này" /> : (
            <div className="ex-work">
              {tries.length > 1 ? <TryPicker tries={tries} counted={s.attempt?.id} value={a.id} onChange={(x) => setPick({ hs: s.student.id, id: x })} /> : null}
              <Work key={a.id} exam={exam} a={a} leaves={(leaves?.[s.student.id] ?? []).filter((x) => x.attemptId === a.id)} />
            </div>
          )}
      </div>
    </Dialog>
  );
}

function Work({ exam, a, leaves }: { exam: Exam; a: ExamAttempt; leaves: GuardLogRow[] }) {
  const w = useMemo(() => examWork(exam, a), [exam, a]);
  const ids = useMemo(() => w.rows.map((r) => r.itemId), [w]);
  const items = useItemsByIds(ids);
  const psg = usePassagesForItems(ids);
  const seen = useMemo(() => seenNumbers(w.rows, a.seed, psg.data ?? []), [w, a.seed, psg.data]);
  const note = useMemo(() => attemptIntegrity(exam, a), [exam, a]);
  const [only, setOnly] = useState<'het' | 'xem-lai'>('het');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const done = a.status === 'submitted';
  const look = w.rows.filter(workNeedsLook);
  const essays = w.essays.filter((e) => only === 'het' || essayNeedsLook(e));
  const rows = only === 'het' ? w.rows : look;
  const groups = groupByPassage(rows.map((r) => ({ id: r.itemId, r })), psg.data ?? []);
  const notes = [...guardLines(leaves), ...note.lines];
  const allOpen = rows.length > 0 && rows.every((r) => open[r.slotId]);
  const c = w.count;
  return (
    <>
      <dl className="ex-worksum" data-testid="work-sum">
        <div><dt>Điểm</dt><dd>{done ? (typeof a.score10 === 'number' ? a.score10 : 'Chờ chấm') : 'Đang làm'}{done ? <small>{fmtPoints(a.score ?? 0)}/{fmtPoints(a.maxScore ?? 0)}</small> : null}</dd></div>
        <div><dt>{w.essays.length ? 'Câu máy chấm' : 'Số câu'}</dt><dd>{done ? <>{c.dung}/{w.rows.length}<small>đúng</small></> : <>{w.rows.length - c['bo-trong']}/{w.rows.length}<small>đã trả lời</small></>}</dd></div>
        {done ? <div><dt>Chưa đúng</dt><dd>{c.sai + c['mot-phan']}<small>{[c['mot-phan'] ? `${c['mot-phan']} câu đúng một phần` : '', c['bo-trong'] ? `bỏ trống ${c['bo-trong']}` : ''].filter(Boolean).join(', ')}</small></dd></div> : null}
        {w.essays.length ? <div><dt>Tự luận</dt><dd>{w.essay.pending === w.essays.length || !done ? '–' : fmtPoints(w.essay.score)}<small>/{fmtPoints(w.essay.max)}{w.essay.pending ? `, còn ${w.essay.pending} câu chờ chấm` : ''}</small></dd></div> : null}
        <div><dt>Thời gian làm</dt><dd>{w.usedMs !== undefined ? <>{Math.max(1, Math.round(w.usedMs / 60_000))}<small>trên {exam.durationMin} phút</small></> : '–'}</dd></div>
      </dl>
      <p className="tc-small tc-muted ex-workline">
        Đề {a.variant}. Bắt đầu {fmtDateTime(a.startedAt)}{a.submittedAt ? `, ${a.autoSubmitted ? 'hết giờ máy tự nộp' : 'nộp'} ${fmtDateTime(a.submittedAt)}` : '. Em chưa nộp, dưới đây là phần em đã lưu tới lúc này'}.
      </p>
      <details className="ex-worknote" data-testid="work-note">
        <summary>{notes.length ? <>Ghi chú khi làm bài: <span>{notes.join('; ')}</span></> : 'Ghi chú khi làm bài: không có gì đặc biệt'}</summary>
        {leaves.length ? <GuardTimeline events={leaves} bare /> : null}
        {note.timeline.length ? <ul className="ex-timeline">{note.timeline.map((x, i) => <li key={i}><span className="tc-muted">{new Date(x.at).toLocaleTimeString('vi-VN')}</span> {KIND_LABEL[x.kind] ?? x.kind}{x.awayMs ? `, ${formatDuration(x.awayMs)}` : ''}</li>)}</ul> : null}
        <p className="tc-small tc-muted">Ghi chú chỉ để thầy/cô tham khảo và trò chuyện với em, hệ thống không trừ điểm.</p>
      </details>
      <div className="ex-workbar">
        {done ? <Seg label="Lọc câu" value={only} onChange={setOnly} options={[{ value: 'het', label: `Tất cả (${w.rows.length + w.essays.length})` }, { value: 'xem-lai', label: `Cần xem lại (${look.length + w.essays.filter(essayNeedsLook).length})` }]} /> : <span />}
        {rows.length ? <Btn size="sm" onClick={() => setOpen(allOpen ? {} : Object.fromEntries(rows.map((r) => [r.slotId, true])))}>{allOpen ? 'Thu gọn' : 'Mở hết các câu'}</Btn> : null}
      </div>
      {items.error ? <ErrorNote error={items.error} onRetry={() => void items.refetch()} /> : null}
      {!rows.length && !essays.length ? <Empty icon="star" title="Em làm đúng hết, không có câu nào cần xem lại" /> : null}
      <ol className="ot-review ex-workq" data-testid="work-rows">
        {groups.map((g, k) => (
          <Fragment key={`${g.passage?.id ?? ''}${k}`}>
            {g.passage ? (
              <li className="qp-rvpsg-row"><details className="qp-rvpsg"><summary>Bài đọc: {g.passage.title}</summary><KidShell className="qp-rvpsg__kid" bigText={false}><PassageView passage={g.passage} headingLevel={3} /></KidShell></details></li>
            ) : null}
            {g.items.map(({ r }) => (
              <Row key={r.slotId} r={r} item={items.data?.[r.itemId]} loading={items.isLoading} seed={a.seed} seen={seen[r.itemId]} open={!!open[r.slotId]} onOpen={(v) => setOpen((x) => ({ ...x, [r.slotId]: v }))} />
            ))}
          </Fragment>
        ))}
      </ol>
      {essays.map((e) => <EssayBlock key={e.essay.id} e={e} done={done} />)}
    </>
  );
}

const TONE: Record<ExamWorkRow['state'], string> = { dung: 'is-ok', 'mot-phan': 'is-no', sai: 'is-no', 'bo-trong': 'is-skip', 'da-lam': '' };

function Row({ r, item, loading, seed, seen, open, onOpen }: { r: ExamWorkRow; item?: Item; loading: boolean; seed: number; seen?: number; open: boolean; onOpen: (v: boolean) => void }) {
  const answer = item ? workAnswerText(item, r.response) : '';
  const key = item ? workKeyText(item) : '';
  // Câu sửa đáp án sau khi em nộp: điểm vẫn theo lúc nộp nên phải nói rõ, không thì nhìn như máy chấm nhầm.
  const changed = useMemo(() => {
    if (!item || r.score === undefined || !r.response) return false;
    try { return Math.abs(scoreItem(item, r.response).score - r.score) > 0.01; } catch { return false; }
  }, [item, r]);
  const asSeen = useMemo(() => (item ? shuffleOptions(item, seed) : undefined), [item, seed]);
  return (
    <li className={TONE[r.state]} data-testid="work-row">
      <button type="button" className="ex-workhead" aria-expanded={open} onClick={() => onOpen(!open)}>
        <span className="ex-workhead__no">Câu {r.no}</span>
        <span className="ex-workhead__q"><LevelTag level={r.level} /> {item ? itemLine(item) : loading ? 'Đang tải câu…' : 'Câu không còn trong ngân hàng, hoặc là câu riêng của thầy/cô khác'}</span>
        <b className={cx('ex-workhead__v', r.state === 'dung' && 'is-ok', workNeedsLook(r) && 'is-no')}>{EXAM_WORK_LABEL[r.state]}{r.earned !== undefined ? <small>{fmtPoints(r.earned)}/{fmtPoints(r.points)} điểm</small> : null}</b>
        {item ? (
          <span className="ex-workhead__a">
            <span>Em trả lời: {r.state === 'bo-trong' ? <i>bỏ trống</i> : <b>{answer || 'bấm để xem'}</b>}</span>
            {r.state !== 'dung' && key ? <span>Đáp án: <b>{key}</b></span> : null}
            {r.ms > 0 ? <span className="tc-muted">{formatDuration(r.ms)}</span> : null}
            {r.flagged ? <span className="tc-muted">em đánh dấu để xem lại</span> : null}
          </span>
        ) : null}
      </button>
      {open && asSeen ? (
        <>
          {changed ? <p className="tc-alert tc-alert--warn ex-workwarn">Câu này đã được sửa sau khi em nộp bài. Điểm của em giữ theo đáp án lúc nộp.</p> : null}
          <KidShell className="ot-review__kid" bigText={false}>
            <AnswerDesk><ActivityView item={asSeen} value={r.response} onChange={() => undefined} disabled reveal /></AnswerDesk>
          </KidShell>
          <div className="qp-review-he"><HintExplain item={asSeen} />{seen && seen !== r.no ? <p className="tc-small tc-muted ex-seen">Máy xáo thứ tự câu cho từng em: trên máy của em, đây là câu {seen}.</p> : null}</div>
        </>
      ) : null}
    </li>
  );
}

function EssayBlock({ e, done }: { e: ExamWorkEssay; done: boolean }) {
  return (
    <section className="ex-grade__q" data-testid="work-essay">
      <EssayTask essay={e.essay} title={`Câu ${e.no}. Tự luận`} />
      <EssayAnswer answer={e.answer} none={done ? 'Em không nộp bài câu này.' : 'Em chưa làm câu này.'} />
      <div className="ex-grade__mark">
        <h4 className="ex-h4">Điểm</h4>
        {e.grade ? <p className="ex-essaypt"><b>{fmtPoints(e.grade.points)}</b>/{fmtPoints(e.essay.points)}</p> : <span className={cx('tc-chip', e.state !== 'dang-lam' && 'tc-chip--warn')}>{ESSAY_LABEL[e.state]}</span>}
        {e.grade?.comment ? <div><h4 className="ex-h4">Nhận xét</h4><p className="ex-pre">{e.grade.comment}</p></div> : null}
      </div>
    </section>
  );
}
