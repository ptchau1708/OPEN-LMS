/**
 * Theo dõi một bài giao gói câu hỏi (app GV): từng em (số lần, điểm cao nhất, lần gần nhất), cho làm thêm lượt,
 * xem bài làm từng câu (đáp án + lời giải), chấm câu viết / sửa kết quả máy chấm (kèm nhận xét), tỉ lệ đúng từng câu,
 * kĩ năng đọc (câu gắn kĩ năng: cả lớp, từng em, gợi ý nhóm cần hỗ trợ), cách cho em đọc (đổi được), xuất Excel. docs/GOI_CAU_HOI.md
 */
import { Fragment, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  GUARD_BREAK_MS, itemSkill, QPACK_GRADE_STEPS, READING_SKILL_HINT, READING_SKILL_LABEL, READING_SKILL_SHORT, READING_SKILLS, skillPct, skillStats, skillSupportGroups, SUBJECTS,
  TEACHER_GRADED_TYPES, type Item, type Passage, type Profile, type QPackItemResult, type QPackReport, type QPackReportRow, type QPackResult, type ReadingSkill,
  type ReadingSkillStat,
} from '@openedu/contracts';
import { ActivityView, withSpelling } from '@openedu/activity-engine';
import { PassageView } from '@openedu/activity-engine/reading';
import {
  bridge, fmtDuration, fmtScore10, guardLines, guardSettingsText, slugId, useAssignments, useClasses, useGradeQPackItems, useGrantQPack, useGuardReport, useItemsByIds, usePassagesForItems, useQPackReport, useQPackResult,
  useQPackStudentAttempts, useStudents, writtenMark,
} from '@openedu/data';
import { KidShell } from '@openedu/ui';
import { Btn, Dialog, Empty, ErrorNote, Loading, PageHead } from '../../components/common';
import { GuardCell } from '../../components/Guard';
import { ItemPreview } from '../../components/items';
import { cx, fmtDateTime, shorten, typeLabel } from '../../lib/format';
import { GivenActions } from '../assign/GivenActions';
import { useFresh } from '../../lib/news';
import { NoticeBar, type GivenNotice } from '../assign/RutXoa';
import { rowOf } from '../assign/given';
import { headIcon } from '../assign/GivenList';
import { HintExplain, qpackSettingsText } from './packs';
import { FluencySection, NotesSection, SupportButton } from './ReadingPractice';
import { ReadingModeCard, readingStudents } from '../../components/ReadingMode';
import { ShareLinkButton } from '../../components/ShareLink';
import { NoSkillNote } from '../../components/SkillTag';
import { AnswerDesk } from '../../components/AnswerDesk';
import { SpellCheck } from '../../components/SpellingPick';
import '../onthi/onthi.css';
import './qpack.css';
import '../assign/giao.css';

function rowState(r: QPackReportRow, overdue: boolean): { text: string; tone: '' | 'ok' | 'warn' } {
  if (r.inProgress) return { text: 'Đang làm', tone: 'warn' };
  if (r.attempts > 0) return { text: r.attemptsLeft === 0 ? 'Đã hết lượt' : 'Đã làm', tone: 'ok' };
  return { text: overdue ? 'Quá hạn — chưa làm' : 'Chưa làm', tone: overdue ? 'warn' : '' };
}

export default function AssignTrack({ user }: { user: Profile }) {
  const { id = '' } = useParams();
  const here = useLocation();
  const [sp, setSp] = useSearchParams();
  const q = useQPackReport(id, { live: true });
  const grant = useGrantQPack();
  const items = useItemsByIds(q.data?.pack.itemIds ?? []);
  const psg = usePassagesForItems(q.data?.pack.itemIds ?? []);
  // lớp của bài giao (để biết cách đọc riêng trong hồ sơ từng em)
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  const classId = classes.data?.find((c) => q.data?.students.some((s) => c.studentIds.includes(s.studentId)))?.id;
  const classStudents = useStudents(psg.data?.length ? classId : undefined);
  // ?hs=<id>: mở sẵn bài làm của một em (bấm ô trong Bảng điểm, hồ sơ em).
  const setView = (s: QPackReportRow | null) => setSp((p) => { const n = new URLSearchParams(p); if (s) n.set('hs', s.studentId); else n.delete('hs'); return n; }, { replace: true, state: here.state });
  const [notice, setNotice] = useState<GivenNotice | null>(null);
  const fresh = useFresh('gv-lam-xong', id);
  const given = useAssignments({ classId }).data;
  const a = given?.find((x) => x.id === id);
  const roster = useStudents(a?.classId);
  const nav = useNavigate();
  const [openQ, setOpenQ] = useState<string | null>(null);
  // Mở trang bằng link không kèm lớp thì chưa biết bài có bật chế độ phòng thi không: cứ hỏi máy chủ.
  const guardLog = useGuardReport(id ? { work: 'asg', id } : null);
  if (q.isLoading) return <div className="tc-page"><Loading /></div>;
  if (q.error || !q.data) return <div className="tc-page"><ErrorNote error={q.error ?? new Error('Không tìm thấy bài giao.')} onRetry={() => void q.refetch()} /></div>;
  const r: QPackReport = q.data;
  const view = r.students.find((s) => s.studentId === sp.get('hs')) ?? null;
  const home = { to: `/giao-bai${classId ? `?lop=${encodeURIComponent(classId)}` : ''}`, label: 'Bài đã giao' };
  const overdue = !!r.dueAt && Date.parse(r.dueAt) < Date.now();
  const n = r.students.length;
  const done = r.students.filter((s) => s.attempts > 0).length;
  const doing = r.students.filter((s) => !s.attempts && s.inProgress).length;
  const waiting = r.students.filter((s) => (s.pending ?? 0) > 0).length;
  const bests = r.students.map((s) => s.best).filter((x): x is number => x !== undefined);
  const avg = bests.length ? bests.reduce((a, b) => a + b, 0) / bests.length : null;
  const byId = items.data ?? {};
  const guarded = !!a?.guard?.on || Object.keys(guardLog.data ?? {}).length > 0;
  const breakMs = r.settings.timeLimitMin > 0 ? undefined : GUARD_BREAK_MS;

  const exportXlsx = () => {
    const head = ['STT', 'Học sinh', 'Số lần làm', 'Lượt còn', 'Điểm cao nhất (/10)', 'Điểm lần gần nhất', 'Nộp gần nhất', 'Trạng thái', 'Câu chờ chấm', ...(guarded ? ['Rời bài'] : [])];
    const rows = r.students.map((s, i) => [
      i + 1, s.name, s.attempts, s.attemptsLeft === null ? 'không giới hạn' : s.attemptsLeft,
      s.best ?? '', s.last ?? '', s.lastAt ? fmtDateTime(s.lastAt) : '', rowState(s, overdue).text, s.pending ?? '', ...(guarded ? [guardLines(guardLog.data?.[s.studentId] ?? [], breakMs).join('; ')] : []),
    ]);
    const qrows = r.itemStats.map((x, i) => [i + 1, typeLabel(x.type), shorten(byId[x.itemId]?.prompt.text ?? x.itemId, 120), x.done, x.correct, x.done ? `${Math.round((x.correct / x.done) * 100)}%` : '']);
    const sk = readingSkillRows(r, byId);
    bridge.downloadBytes(`goi-cau-hoi-${slugId(r.title, [], 'bai-giao')}.xlsx`, bridge.writeXlsx([
      { name: 'Từng em', header: 2, rows: [[`${r.title} — gói “${r.pack.title}” (${r.pack.itemIds.length} câu)`], [qpackSettingsText(r.settings) + (r.dueAt ? ` · hạn ${fmtDateTime(r.dueAt)}` : '')], head, ...rows] },
      { name: 'Từng câu', header: 1, rows: [['Câu', 'Dạng', 'Kĩ năng đọc', 'Đề', 'Số em làm', 'Số em đúng', 'Tỉ lệ đúng'], ...qrows.map((x, i) => {
        const k = byId[r.itemStats[i]!.itemId] ? itemSkill(byId[r.itemStats[i]!.itemId]!) : undefined;
        return [x[0], x[1], k ? READING_SKILL_LABEL[k] : '', ...x.slice(2)];
      })] },
      ...(sk.present.length ? [{ name: 'Kĩ năng đọc', header: 1, rows: [['Học sinh', ...sk.present.map((k) => `${READING_SKILL_LABEL[k]} (%)`)],
        ...sk.rows.map((x) => [x.name, ...sk.present.map((k) => { const st = x.stats.find((y) => y.skill === k); return st ? skillPct(st) : ''; })])] }] : []),
    ]));
  };

  return (
    <div className="tc-page ot-page gb-page">
      <PageHead
        title={r.title}
        back={home}
        {...headIcon('qpack')}
        sub={`Gói “${r.pack.title}” · ${SUBJECTS[r.pack.subject]?.name ?? ''} lớp ${r.pack.grade} · ${r.pack.itemIds.length} câu · mạch: ${r.pack.topics.join(', ')} · ${qpackSettingsText(r.settings)}${r.dueAt ? ` · hạn ${fmtDateTime(r.dueAt)}` : ''}${a?.guard?.on ? ` · ${guardSettingsText(a.guard)}` : ''}`}
        actions={<>
          {r.withdrawnAt ? <span className="tc-chip" data-testid="qp-withdrawn">Đã rút, học sinh không thấy</span> : a ? null : <ShareLinkButton info={{ kind: 'qpack', id: r.assignmentId, title: r.title, dueAt: r.dueAt ?? null, note: qpackSettingsText(r.settings), students: r.students.map((x) => ({ id: x.studentId, name: x.name, role: 'student' }) as Profile) }} />}
          <Btn icon="download" onClick={exportXlsx} disabled={!n} data-testid="qp-xlsx">Xuất Excel</Btn>
        </>}
      />
      {a ? <GivenActions row={rowOf(a)} me={user} students={roster.data ?? []} all={given ?? []} onNotice={setNotice} onDeleted={() => nav(home.to, { replace: true })} /> : null}
      <NoticeBar notice={notice} all={given ?? []} onNotice={setNotice} />
      <ErrorNote error={grant.error} />
      {items.data ? <NoSkillNote me={user} items={Object.values(byId).filter((i): i is Item => !!i)} /> : null}

      <section className="tc-card tc-card--flush">
        <div className="tc-card__head ot-pad">
          <h2 className="ot-h2">Từng em</h2>
          <span className="tc-row ot-stats">
            <span className="tc-chip">Được giao {n}</span>
            <span className="tc-chip tc-chip--ok">Đã làm {done}</span>
            <span className="tc-chip">Đang làm {doing}</span>
            <span className="tc-chip">Chưa làm {n - done - doing}</span>
            {waiting ? <span className="tc-chip tc-chip--warn" data-testid="qp-waiting">Chờ chấm {waiting} em</span> : null}
            {avg !== null ? <span className="tc-chip">Điểm cao nhất trung bình {fmtScore10(avg)}</span> : null}
          </span>
        </div>
        {!n ? <Empty icon="team" title="Chưa có học sinh">Không có em nào trong bài giao này.</Empty> : (
          <div className="tc-tablewrap">
            <table className="tc-table ot-prog" data-testid="qp-progress">
              <thead><tr><th>Học sinh</th><th>Số lần</th><th>Điểm cao nhất</th><th>Lần gần nhất</th><th>Trạng thái</th>{guarded ? <th>Rời bài</th> : null}<th /></tr></thead>
              <tbody>
                {r.students.map((s) => {
                  const st = rowState(s, overdue);
                  return (
                    <tr key={s.studentId}>
                      <td><b>{s.name}</b>{fresh(s.lastAt) ? <em className="tc-fresh">mới</em> : null}</td>
                      <td>{s.attempts}{s.attemptsLeft !== null ? `/${s.attempts + s.attemptsLeft}` : ''}{s.extra ? <span className="tc-muted tc-small"> (+{s.extra})</span> : null}</td>
                      <td>{s.best !== undefined ? <b className={s.best >= 5 ? 'ot-ok' : 'ot-no'}>{fmtScore10(s.best)}</b> : <span className="tc-muted">—</span>}</td>
                      <td>{s.last !== undefined ? <>{fmtScore10(s.last)} <span className="tc-muted tc-small">{s.lastAt ? fmtDateTime(s.lastAt) : ''}</span></> : <span className="tc-muted">—</span>}</td>
                      <td>
                        <span className={cx('tc-chip', st.tone === 'ok' && 'tc-chip--ok', st.tone === 'warn' && 'tc-chip--warn')}>{st.text}</span>
                        {s.pending ? <span className="tc-chip tc-chip--warn qp-pend" data-testid="qp-pending">✍ Chờ chấm {s.pending} câu</span>
                          : s.gradedNo ? <span className="tc-chip tc-chip--ok qp-pend" data-testid="qp-graded" title={s.attempts > s.gradedNo ? 'Em có làm thêm sau lần đã chấm. Thầy/cô mở bài để xem, không bắt buộc chấm thêm.' : undefined}>Đã chấm{s.attempts > 1 ? ` lần ${s.gradedNo}` : ''}</span> : null}
                      </td>
                      {guarded ? <td><GuardCell name={s.name} events={guardLog.data?.[s.studentId]} breakMs={breakMs} part="Lần" /></td> : null}
                      <td className="ot-right">
                        <span className="tc-row ot-endrow">
                          {s.attempts ? <Btn size="sm" kind={s.pending ? 'primary' : undefined} onClick={() => setView(s)} data-testid="qp-view">{s.pending ? 'Chấm bài' : 'Xem bài'}</Btn> : null}
                          {r.settings.maxAttempts > 0 ? (
                            <Btn size="sm" kind="ghost" icon="plus" disabled={grant.isPending} onClick={() => grant.mutate({ assignmentId: r.assignmentId, studentId: s.studentId })} title="Cho em làm thêm 1 lần" data-testid="qp-grant">Cho làm thêm</Btn>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ReadingSkills r={r} byId={byId} />
      {psg.data?.length ? (
        <ReadingModeCard assignmentId={r.assignmentId} title={r.title}
          students={readingStudents((classStudents.data ?? []).filter((p) => r.students.some((s) => s.studentId === p.id)))
            .concat(r.students.filter((s) => !(classStudents.data ?? []).some((p) => p.id === s.studentId)).map((s) => ({ id: s.studentId, name: s.name })))} />
      ) : null}
      <FluencySection assignmentId={r.assignmentId} passages={psg.data ?? []} students={r.students} />
      <NotesSection assignmentId={r.assignmentId} passages={psg.data ?? []} students={r.students} />

      <section className="tc-card tc-card--flush">
        <div className="tc-card__head ot-pad"><h2 className="ot-h2">Từng câu <span className="tc-muted tc-small">(lần làm tốt nhất của mỗi em)</span></h2></div>
        <ol className="qp-qstats" data-testid="qp-qstats">
          {r.itemStats.map((x, i) => {
            const it: Item | undefined = byId[x.itemId];
            const pct = x.done ? Math.round((x.correct / x.done) * 100) : null;
            const open = openQ === x.itemId;
            return (
              <li key={x.itemId}>
                <b className="tc-muted">{i + 1}</b>
                <button type="button" aria-expanded={open} onClick={() => setOpenQ(open ? null : x.itemId)}>
                  <span className="tc-small tc-muted">{typeLabel(x.type)}{it && itemSkill(it) ? ` · ${READING_SKILL_LABEL[itemSkill(it)!]}` : ''} · </span>{it ? shorten(it.prompt.text, 120) : '…'}
                </button>
                <span className={cx('qp-bar', pct !== null && pct < 50 && 'is-low')} aria-hidden="true"><i style={{ width: `${pct ?? 0}%` }} /></span>
                <span className="tc-small" title={`${x.correct}/${x.done} em làm đúng`}>{pct === null ? '—' : `${pct}% đúng`}</span>
                {open && it ? <div className="qp-qstats__open"><ItemPreview item={it} compact /><HintExplain item={it} /></div> : null}
              </li>
            );
          })}
        </ol>
      </section>
      {view ? <StudentWork r={r} row={view} onClose={() => setView(null)} /> : null}
    </div>
  );
}

/* ---------------- kĩ năng đọc ---------------- */
const SUPPORT_TIP: Record<ReadingSkill, string> = {
  tim: 'Cùng em gạch chân từ khoá trong câu hỏi rồi tìm câu có từ đó trong bài; em đọc chậm thì bật "Hỗ trợ nghe" trong hồ sơ học sinh.',
  suy: 'Hỏi "Vì sao em biết?" để em chỉ ra chi tiết trong bài làm chỗ dựa; luyện thêm câu hỏi "vì sao", "nhân vật cảm thấy thế nào".',
  tong: 'Luyện nói ý chính từng đoạn bằng một câu, sắp xếp các sự việc theo thứ tự, nối ý giữa các đoạn.',
  danh: 'Cho em nói trước rồi viết, dùng câu mở đầu "Em thích… vì…", "Nếu là… em sẽ…"; liên hệ với điều em đã gặp.',
};

/** Kĩ năng có trong gói + kết quả từng em (lần làm tốt nhất; câu chờ chấm chưa tính). */
function readingSkillRows(r: QPackReport, byId: Record<string, Item>): { present: ReadingSkill[]; rows: { studentId: string; name: string; stats: ReadingSkillStat[] }[] } {
  const skillOf = (id: string): ReadingSkill | undefined => (byId[id] ? itemSkill(byId[id]!) : undefined);
  const present = READING_SKILLS.filter((k) => r.pack.itemIds.some((id) => skillOf(id) === k));
  const rows = present.length
    ? r.students.filter((s) => s.bestItems && Object.keys(s.bestItems).length).map((s) => ({ studentId: s.studentId, name: s.name, stats: skillStats(s.bestItems!, skillOf) }))
    : [];
  return { present, rows };
}

/** Kĩ năng đọc của bài giao: cả lớp, từng em, gợi ý nhóm cần hỗ trợ (dưới 50%). */
function ReadingSkills({ r, byId }: { r: QPackReport; byId: Record<string, Item> }) {
  const { present, rows } = useMemo(() => readingSkillRows(r, byId), [r, byId]);
  if (!present.length) return null;
  const count = (k: ReadingSkill) => r.pack.itemIds.filter((id) => byId[id] && itemSkill(byId[id]!) === k).length;
  const cls = (k: ReadingSkill) => {
    const all = rows.map((x) => x.stats.find((s) => s.skill === k)).filter((x): x is ReadingSkillStat => !!x);
    const total = all.reduce((t, x) => t + x.total, 0);
    return total ? skillPct({ total, score: all.reduce((t, x) => t + x.score, 0) }) : null;
  };
  const groups = skillSupportGroups(rows);
  return (
    <section className="tc-card tc-card--flush" data-testid="qp-skills">
      <div className="tc-card__head ot-pad">
        <h2 className="ot-h2">Kĩ năng đọc <span className="tc-muted tc-small">(lần làm tốt nhất của mỗi em · câu chờ chấm chưa tính)</span></h2>
      </div>
      <div className="qp-skl-class ot-pad">
        {present.map((k) => {
          const pct = cls(k);
          return (
            <div key={k} className="qp-skl" title={READING_SKILL_HINT[k]}>
              <span className={cx('dh-kn', `dh-kn--${k}`)}>{READING_SKILL_LABEL[k]}</span>
              <span className="tc-small tc-muted">{count(k)} câu</span>
              <span className={cx('qp-bar', pct !== null && pct < 50 && 'is-low')} aria-hidden="true"><i style={{ width: `${pct ?? 0}%` }} /></span>
              <b>{pct === null ? '—' : `${pct}%`}</b>
            </div>
          );
        })}
      </div>
      {!rows.length ? <p className="ot-pad tc-muted">Chưa có em nào nộp bài.</p> : (
        <>
          <div className="tc-tablewrap">
            <table className="tc-table qp-skl-table" data-testid="qp-skill-table">
              <thead><tr><th>Học sinh</th>{present.map((k) => <th key={k} title={READING_SKILL_LABEL[k]}>{READING_SKILL_SHORT[k]}</th>)}</tr></thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.studentId}>
                    <td><b>{x.name}</b></td>
                    {present.map((k) => {
                      const st = x.stats.find((y) => y.skill === k);
                      const pct = st ? skillPct(st) : null;
                      return <td key={k} className={cx('qp-skl-cell', pct !== null && pct < 50 && 'is-low', pct !== null && pct >= 80 && 'is-high')}>{pct === null ? '—' : `${pct}%`}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {groups.length ? (
            <div className="qp-skl-groups ot-pad" data-testid="qp-support">
              <h3 className="qp-skl-h3">Gợi ý nhóm cần hỗ trợ <span className="tc-muted tc-small">(dưới 50% ở kĩ năng)</span></h3>
              <ul>
                {groups.map((g) => (
                  <li key={g.skill}>
                    <span className={cx('dh-kn', `dh-kn--${g.skill}`)}>{READING_SKILL_LABEL[g.skill]}</span> <b>{g.students.length} em:</b> {g.students.map((x) => `${x.name} (${x.pct}%)`).join(', ')}
                    <p className="tc-small tc-muted">{SUPPORT_TIP[g.skill]}</p>
                    <SupportButton students={g.students} />
                  </li>
                ))}
              </ul>
            </div>
          ) : <p className="ot-pad tc-small tc-muted">Không có em nào dưới 50% ở kĩ năng nào.</p>}
        </>
      )}
    </section>
  );
}

/** Bài làm của một em: các lần nộp; chọn một lần để xem từng câu (kèm đáp án + lời giải), chấm câu viết, sửa kết quả máy chấm. */
function StudentWork({ r, row, onClose }: { r: QPackReport; row: QPackReportRow; onClose: () => void }) {
  const q = useQPackStudentAttempts(r.assignmentId, row.studentId);
  const [pick, setPick] = useState<string | null>(null);
  // Mặc định mở lần đã chấm xong; chưa chấm lần nào thì lần còn câu chờ chấm (mới nhất), không có thì lần mới nhất.
  const mark = writtenMark(q.data ?? []);
  const cur = pick ?? q.data?.find((x) => x.attemptNo === mark.gradedNo)?.attemptId ?? q.data?.find((x) => (x.pending ?? 0) > 0)?.attemptId ?? q.data?.[0]?.attemptId ?? null;
  const many = (q.data?.filter((x) => x.pending || x.graded).length ?? 0) > 1;
  return (
    <Dialog open onClose={onClose} wide title={`Bài làm của ${row.name}`}>
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error} /> : !q.data?.length ? <Empty icon="book" title="Em chưa nộp lần nào" /> : (
        <div className="ot-work">
          <ul className="ot-work__list" aria-label="Các lần nộp">
            {q.data.map((x) => (
              <li key={x.attemptId}>
                <button type="button" className={x.attemptId === cur ? 'is-on' : ''} onClick={() => setPick(x.attemptId)} aria-pressed={x.attemptId === cur}>
                  <b>Lần {x.attemptNo}</b> · {fmtScore10(x.score)} điểm
                  <small>{fmtDateTime(x.submittedAt)} · {fmtDuration(x.durationMs)} · đúng {x.correct}, sai {x.wrong}, bỏ {x.skipped}</small>
                  {x.pending ? (mark.gradedNo ? <small>Không cần chấm lần này</small> : <small className="qp-pend-t">✍ Chờ chấm {x.pending} câu</small>) : x.graded ? <small className="ot-ok">Đã chấm</small> : null}
                </button>
              </li>
            ))}
          </ul>
          <div className="tc-stack">
            {many ? <p className="tc-small tc-muted qp-onetry" data-testid="qp-onetry">{mark.gradedNo ? `Thầy/cô đã chấm lần ${mark.gradedNo}, bài của em tính là đã chấm. Muốn chấm thêm lần khác vẫn được.` : 'Em làm nhiều lần. Thầy/cô chỉ cần chọn một lần để chấm câu viết, chấm xong lần đó là bài đã chấm.'}</p> : null}
            {cur ? <AttemptReview key={cur} attemptId={cur} assignmentId={r.assignmentId} /> : null}
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** Kết quả một câu (chữ trên dòng đầu). */
function verdict(x: QPackItemResult): string {
  if (x.pending) return 'Chờ chấm';
  if (!x.answered && !x.manual) return 'Bỏ qua';
  if (x.correct) return 'Đúng';
  if (x.spelling?.only && !x.manual) return 'Sai chính tả';
  return x.fraction > 0 ? 'Đúng một phần' : 'Sai';
}
const STEP_LABEL: Record<number, string> = { 0: '0', 0.25: '¼', 0.5: '½', 0.75: '¾', 1: 'Trọn điểm' };

function AttemptReview({ attemptId, assignmentId }: { attemptId: string; assignmentId: string }) {
  const q = useQPackResult(attemptId);
  const ids = useMemo(() => (q.data?.items ?? []).map((x) => x.itemId), [q.data]);
  const items = useItemsByIds(ids);
  const psg = usePassagesForItems(ids);
  const passageOf = useMemo(() => {
    const m = new Map<string, Passage>();
    for (const p of psg.data ?? []) for (const id of p.itemIds) m.set(id, p);
    return m;
  }, [psg.data]);
  // undefined = tự mở câu chờ chấm đầu tiên; null = đóng hết.
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const firstPending = q.data?.items.find((x) => x.pending)?.itemId ?? null;
  const shown = open === undefined ? firstPending : open;
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorNote error={q.error ?? new Error('Chưa tải được bài làm.')} />;
  const res = q.data;
  const byId = items.data ?? {};
  return (
    <div className="qp-rvwrap">
      <p className="qp-rvsum" data-testid="qp-review-sum">
        <b>{fmtScore10(res.score)} điểm</b> · đúng {res.correct}, sai {res.wrong}, bỏ {res.skipped}
        {res.pending ? (res.gradedNo ? <span className="tc-chip">{res.pending} câu viết chưa chấm ở lần này</span> : <span className="tc-chip tc-chip--warn">✍ Còn {res.pending} câu chờ chấm</span>) : null}
        <span className="tc-muted tc-small"> — bấm vào câu để xem bài làm; thầy/cô có thể chấm lại bất kì câu nào.</span>
      </p>
      <ol className="ot-review" data-testid="qp-review">
        {res.items.map((x, i) => {
          const it: Item | undefined = byId[x.itemId];
          const isOpen = shown === x.itemId;
          const p = passageOf.get(x.itemId);
          const head = p && passageOf.get(res.items[i - 1]?.itemId ?? '') !== p;
          return (
            <Fragment key={x.itemId}>
            {head ? (
              <li className="qp-rvpsg-row">
                <details className="qp-rvpsg" data-testid="qp-review-passage">
                  <summary>📖 Bài đọc: {p.title} — bấm để xem</summary>
                  <KidShell className="qp-rvpsg__kid" bigText={false}><PassageView passage={p} headingLevel={3} /></KidShell>
                </details>
              </li>
            ) : null}
            <li className={x.pending ? 'is-pend' : x.correct ? 'is-ok' : x.answered || x.manual ? 'is-no' : 'is-skip'}>
              <button type="button" className="ot-review__head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : x.itemId)}>
                <span>Câu {i + 1}</span>
                <span className="tc-muted">{typeLabel(x.type)}{x.manual ? <span className="qp-manual"> · thầy/cô chấm</span> : null}</span>
                <b>{verdict(x)} · {fmtScore10(x.earned)}/{fmtScore10(x.points)}</b>
              </button>
              {isOpen ? (it ? (
                <>
                  <KidShell className="ot-review__kid" bigText={false}>
                    <AnswerDesk><ActivityView item={withSpelling(it, x.spelling?.mode)} value={res.responses[it.id] ?? undefined} onChange={() => undefined} disabled reveal /></AnswerDesk>
                  </KidShell>
                  {x.points > 0 ? <GradePanel item={it} row={x} res={res} assignmentId={assignmentId} onDone={(next) => setOpen(next ?? x.itemId)} /> : null}
                  <div className="qp-review-he"><HintExplain item={it} /></div>
                </>
              ) : <Loading />) : null}
            </li>
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}

/** Ô chấm một câu: câu viết (0 · ¼ · ½ · ¾ · trọn) hoặc sửa kết quả máy chấm (tính đúng / tính sai / về máy chấm) + nhận xét. */
function GradePanel({ item, row, res, assignmentId, onDone }: {
  item: Item; row: QPackItemResult; res: QPackResult; assignmentId: string; onDone: (next?: string | null) => void;
}) {
  const save = useGradeQPackItems();
  const teacherType = TEACHER_GRADED_TYPES.includes(item.type);
  const [frac, setFrac] = useState<number | null>(row.manual || (teacherType && !row.pending) ? row.fraction : null);
  const [comment, setComment] = useState(row.comment ?? '');
  const key = teacherType ? (item as Extract<Item, { type: 'OPEN_RESPONSE' }>).key : null;
  const nextPending = res.items.find((x) => x.pending && x.itemId !== row.itemId)?.itemId ?? null;
  const commit = (f: number | null) => save.mutate(
    { attemptId: res.attemptId, assignmentId, grades: { [row.itemId]: { fraction: f, ...(f !== null && comment.trim() ? { comment: comment.trim() } : {}) } } },
    { onSuccess: () => { if (f !== null && row.pending && nextPending) onDone(nextPending); } },
  );
  const pts = (f: number) => fmtScore10(Math.round(f * row.points * 100) / 100);
  return (
    <div className="qp-grade" data-testid="qp-grade">
      {teacherType ? (
        <>
          {/* Đáp án mẫu đã hiện ngay dưới câu trả lời của em (ô xanh "Gợi ý câu trả lời"). */}
          {!key?.criteria && !key?.sample ? <p className="tc-small tc-muted">Câu này chưa có đáp án mẫu / ý cần có — thầy/cô chấm theo nhận định của mình.</p> : null}
          {key?.criteria ? <p className="qp-grade__key qp-pre"><b>Ý cần có / cách cho điểm:</b> {key.criteria}</p> : null}
          {!res.responses[item.id] ? <p className="tc-small tc-muted">Em chưa viết câu trả lời.</p>
            : !(res.responses[item.id] as { text?: string }).text?.trim() ? <p className="tc-small tc-muted">Em gửi bài bằng ảnh: bấm vào ảnh để xem cỡ lớn.</p>
            : item.subject === 'tieng-viet' || key?.spelling ? <SpellCheck text={(res.responses[item.id] as { text?: string }).text ?? ''} sample={key?.sample} onAdd={(t) => setComment((c) => [c.trim(), t].filter(Boolean).join(' '))} /> : null}
        </>
      ) : (
        <p className="tc-small tc-muted">Máy chấm: <b>{!row.answered ? 'em bỏ trống' : row.manual ? (row.autoFraction ?? 0) >= 1 ? 'đúng' : (row.autoFraction ?? 0) > 0 ? 'đúng một phần' : 'sai' : verdict(row).toLowerCase()}</b>. Thầy/cô thấy em làm đúng ý (khác cách ghi đáp án, làm trên giấy…) thì sửa lại ở đây.</p>
      )}
      <div className="qp-grade__steps" role="group" aria-label={teacherType ? 'Điểm câu viết' : 'Sửa kết quả'}>
        {teacherType ? QPACK_GRADE_STEPS.map((f) => (
          <button key={f} type="button" className={cx('qp-step', frac === f && 'is-on')} aria-pressed={frac === f} onClick={() => setFrac(f)} data-testid="qp-step">
            {STEP_LABEL[f]} <small>({pts(f)} đ)</small>
          </button>
        )) : (
          <>
            <button type="button" className={cx('qp-step', frac === 1 && 'is-on')} aria-pressed={frac === 1} onClick={() => setFrac(1)} data-testid="qp-mark-right">✓ Tính đúng</button>
            <button type="button" className={cx('qp-step', frac === 0 && 'is-on')} aria-pressed={frac === 0} onClick={() => setFrac(0)}>✗ Tính sai</button>
            {[0.25, 0.5, 0.75].map((f) => (
              <button key={f} type="button" className={cx('qp-step qp-step--sm', frac === f && 'is-on')} aria-pressed={frac === f} onClick={() => setFrac(f)} title="Cho một phần điểm">{STEP_LABEL[f]}</button>
            ))}
          </>
        )}
      </div>
      <label className="qp-grade__cmt">
        <span className="tc-small">Nhận xét cho em (không bắt buộc)</span>
        <textarea rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="VD: Ý đúng rồi, em viết thêm một câu nêu việc em sẽ làm nhé." data-testid="qp-comment" />
      </label>
      <div className="tc-row qp-grade__act">
        <Btn size="sm" kind="primary" icon="check" disabled={frac === null || save.isPending} onClick={() => commit(frac)} data-testid="qp-grade-save">
          {save.isPending ? 'Đang lưu…' : 'Lưu điểm câu này'}
        </Btn>
        {row.manual ? <Btn size="sm" kind="ghost" disabled={save.isPending} onClick={() => commit(null)} title={teacherType ? 'Bỏ điểm đã chấm, câu trở lại chờ chấm' : 'Bỏ điểm thầy/cô sửa, dùng lại kết quả máy chấm'}>{teacherType ? 'Bỏ điểm đã chấm' : 'Về kết quả máy chấm'}</Btn> : null}
        {save.isSuccess && !save.isPending ? <span className="tc-small ot-ok" role="status">Đã lưu — điểm bài: {fmtScore10(res.score)}</span> : null}
      </div>
      <ErrorNote error={save.error} />
    </div>
  );
}
