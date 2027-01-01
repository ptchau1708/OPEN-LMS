/**
 * Hồ sơ học sinh › Bài làm & kết quả: các bài giao gói câu hỏi / đọc hiểu, đề kiểm tra, ôn thi của em
 * (RPC v2.student_results — SQL 33; kĩ năng đọc — SQL 34). Mỗi dòng mở đúng trang theo dõi / chấm của bài đó.
 * Hỗ trợ đọc (ReadingSupportCard): thầy/cô bật "Hỗ trợ nghe" / "Dễ đọc" cho em (lưu trong cài đặt của em).
 */
import { useState } from 'react';
import { Link } from 'react-router';
import {
  FLUENCY_LEVEL_LABEL, FLUENCY_NORM, fluencyLevel, READING_SKILL_HINT, READING_SKILL_LABEL, skillPct, SKILL_WEAK, SUBJECTS, TT27_TERM_LABEL, type FluencyRead, type Profile,
  cleanReadingChoice, readingChoiceText, THEO_BAI, type ReadingChoice, type ReadingSkillStat, type StudentExamResult,
  type StudentPackResult, type StudentSettings,
} from '@openedu/contracts';
import { fmtScore10, useStudentResults, useUpdateSettings } from '@openedu/data';
import { ErrorNote, Loading, Seg } from './common';
import { ModePicker } from './ReadingMode';
import { cx, fmtDate, fmtDateTime } from '../lib/format';

type Tab = 'goi' | 'de' | 'onthi';
const EXAM_STATUS: Record<StudentExamResult['status'], string> = { 'chua-lam': 'Chưa làm', 'dang-lam': 'Đang làm', 'da-nop': 'Đã nộp' };
const sc = (n?: number) => (n === undefined ? '—' : fmtScore10(n));

function packState(x: StudentPackResult): { text: string; tone: '' | 'ok' | 'warn' } {
  if (x.inProgress) return { text: 'Đang làm', tone: 'warn' };
  if (x.attempts > 0) return { text: `Đã làm ${x.attempts} lần`, tone: 'ok' };
  const late = !!x.dueAt && Date.parse(x.dueAt) < Date.now();
  return { text: late ? 'Quá hạn — chưa làm' : 'Chưa làm', tone: late ? 'warn' : '' };
}

export function StudentResultsCard({ studentId }: { studentId: string }) {
  const q = useStudentResults(studentId);
  const [tab, setTab] = useState<Tab>('goi');
  const d = q.data;
  const pendingPacks = d?.packs.filter((x) => (x.pending ?? 0) > 0).length ?? 0;
  const pendingExams = d?.exams.filter((x) => x.essayPending).length ?? 0;
  return (
    <section className="tc-card" data-testid="profile-results">
      <header className="tc-card__head">
        <h2>Bài làm &amp; kết quả</h2>
        <Seg
          label="Loại bài"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'goi' as const, label: `Gói câu hỏi / Đọc hiểu${d ? ` (${d.packs.length})` : ''}` },
            { value: 'de' as const, label: `Đề kiểm tra${d ? ` (${d.exams.length})` : ''}` },
            { value: 'onthi' as const, label: `Ôn thi${d ? ` (${d.onthi.length})` : ''}` },
          ]}
        />
      </header>
      {pendingPacks || pendingExams ? (
        <p className="tc-small tc-res-pend" role="status">
          ✍ Còn bài chờ thầy/cô chấm: {[pendingPacks ? `${pendingPacks} gói câu hỏi` : '', pendingExams ? `${pendingExams} đề kiểm tra` : ''].filter(Boolean).join(', ')}.
        </p>
      ) : null}
      {d?.skills?.length && tab === 'goi' ? <ReadingSkillBars skills={d.skills} /> : null}
      {d?.fluency?.length && tab === 'goi' ? <FluencyTrend reads={d.fluency} /> : null}
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} /> : !d ? null : tab === 'goi' ? (
        !d.packs.length ? <p className="tc-muted tc-small">Em chưa được giao gói câu hỏi nào.</p> : (
          <div className="tc-tablewrap">
            <table className="tc-table" data-testid="profile-packs">
              <thead><tr><th>Bài giao</th><th>Môn</th><th>Số câu</th><th>Trạng thái</th><th>Cao nhất</th><th>Gần nhất</th><th /></tr></thead>
              <tbody>
                {d.packs.map((x) => {
                  const st = packState(x);
                  return (
                    <tr key={x.assignmentId}>
                      <td>{x.reading ? <span title="Có bài đọc (Đọc hiểu)">📖 </span> : null}<b>{x.title}</b>{x.dueAt ? <small className="tc-muted"> · hạn {fmtDateTime(x.dueAt)}</small> : null}</td>
                      <td>{SUBJECTS[x.subject]?.name ?? x.subject}</td>
                      <td>{x.questions}</td>
                      <td>
                        <span className={cx('tc-chip', st.tone === 'ok' && 'tc-chip--ok', st.tone === 'warn' && 'tc-chip--warn')}>{st.text}</span>
                        {x.pending ? <span className="tc-chip tc-chip--warn tc-res-chip">✍ Chờ chấm {x.pending} câu</span>
                          : x.gradedNo ? <span className="tc-chip tc-chip--ok tc-res-chip">Đã chấm{x.attempts > 1 ? ` lần ${x.gradedNo}` : ''}</span> : null}
                      </td>
                      <td>{x.best !== undefined ? <b className={x.best >= 5 ? 'tc-res-ok' : 'tc-res-no'}>{sc(x.best)}</b> : '—'}</td>
                      <td className="tc-small">{x.last !== undefined ? <>{sc(x.last)}{x.lastAt ? <span className="tc-muted"> · {fmtDate(x.lastAt)}</span> : null}</> : '—'}</td>
                      <td className="tc-noprint"><Link to={`/giao-bai/goi/${encodeURIComponent(x.assignmentId)}?hs=${encodeURIComponent(studentId)}`} state={{ from: `/hoc-sinh/${studentId}` }}>{x.pending ? 'Chấm bài' : 'Xem bài'}</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : tab === 'de' ? (
        !d.exams.length ? <p className="tc-muted tc-small">Em chưa có đề kiểm tra nào.</p> : (
          <div className="tc-tablewrap">
            <table className="tc-table" data-testid="profile-exams">
              <thead><tr><th>Đề kiểm tra</th><th>Môn</th><th>Kì</th><th>Trạng thái</th><th>Điểm</th><th>Nộp lúc</th><th /></tr></thead>
              <tbody>
                {d.exams.map((x) => (
                  <tr key={x.examId}>
                    <td><b>{x.title}</b></td>
                    <td>{SUBJECTS[x.subject]?.name ?? x.subject}</td>
                    <td className="tc-small">{x.termId ? TT27_TERM_LABEL[x.termId] : '—'}</td>
                    <td>
                      <span className={cx('tc-chip', x.status === 'da-nop' && 'tc-chip--ok', x.status === 'dang-lam' && 'tc-chip--warn')}>{EXAM_STATUS[x.status]}</span>
                      {x.essayPending ? <span className="tc-chip tc-chip--warn tc-res-chip">✍ Chờ chấm tự luận</span> : null}
                    </td>
                    <td>{x.score10 !== undefined ? <b className={x.score10 >= 5 ? 'tc-res-ok' : 'tc-res-no'}>{x.score10}</b> : x.score !== undefined ? <span className="tc-small">{sc(x.score)}/{sc(x.maxScore)}</span> : '—'}</td>
                    <td className="tc-small">{x.submittedAt ? fmtDateTime(x.submittedAt) : '—'}</td>
                    <td className="tc-noprint">{x.status === 'chua-lam' ? <span className="tc-muted">—</span> : <Link to={`/de-kiem-tra/${encodeURIComponent(x.examId)}/ket-qua?hs=${encodeURIComponent(studentId)}`} state={{ from: `/hoc-sinh/${studentId}` }}>{x.essayPending ? 'Xem và chấm' : 'Xem bài làm'}</Link>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        !d.onthi.length ? <p className="tc-muted tc-small">Em chưa làm bài luyện ôn thi nào.</p> : (
          <div className="tc-tablewrap">
            <table className="tc-table" data-testid="profile-onthi">
              <thead><tr><th>Bài luyện</th><th>Kiểu</th><th>Số lần</th><th>Cao nhất</th><th>Gần nhất</th><th /></tr></thead>
              <tbody>
                {d.onthi.map((x) => (
                  <tr key={x.setId}>
                    <td><b>{x.title}</b></td>
                    <td className="tc-small">{x.style === 'vio' ? 'Đấu trường VIOEDU' : 'Trạng Nguyên'}</td>
                    <td>{x.attempts}</td>
                    <td><b>{fmtScore10(x.best)}</b><span className="tc-muted tc-small">/{fmtScore10(x.maxScore)}</span></td>
                    <td className="tc-small">{x.lastAt ? fmtDateTime(x.lastAt) : '—'}</td>
                    <td className="tc-noprint"><Link to={x.assignmentId ? `/on-thi/giao/${encodeURIComponent(x.assignmentId)}` : `/on-thi/${encodeURIComponent(x.setId)}`} state={{ from: `/hoc-sinh/${studentId}` }}>Xem</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </section>
  );
}

/** Kĩ năng đọc của em (câu gắn kĩ năng, lần làm tốt nhất của mỗi bài giao). */
function ReadingSkillBars({ skills }: { skills: ReadingSkillStat[] }) {
  const weak = skills.filter((x) => x.total > 0 && x.score / x.total < SKILL_WEAK);
  return (
    <div className="tc-res-skills" data-testid="profile-reading-skills">
      <h3 className="tc-h3">Kĩ năng đọc <span className="tc-muted tc-small">(các bài đọc hiểu — lần làm tốt nhất mỗi bài)</span></h3>
      <ul>
        {skills.map((x) => {
          const pct = skillPct(x);
          return (
            <li key={x.skill} title={READING_SKILL_HINT[x.skill]}>
              <span className={cx('dh-kn', `dh-kn--${x.skill}`)}>{READING_SKILL_LABEL[x.skill]}</span>
              <span className={cx('tc-res-bar', pct < 50 && 'is-low')} aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
              <b>{pct}%</b>
              <small className="tc-muted">{x.total} câu</small>
            </li>
          );
        })}
      </ul>
      {weak.length ? <p className="tc-small tc-warn">Cần luyện thêm: {weak.map((x) => READING_SKILL_LABEL[x.skill].toLowerCase()).join(', ')}.</p> : null}
    </div>
  );
}

const SUPPORTS: { key: 'listenAlong' | 'easyRead' | 'simpleText'; label: string; desc: string }[] = [
  { key: 'listenAlong', label: 'Hỗ trợ nghe', desc: 'Bài đọc mở sẵn "Nghe và dò theo": máy đọc từng câu (chậm hơn), câu đang đọc sáng màu để em dò theo.' },
  { key: 'easyRead', label: 'Dễ đọc', desc: 'Bài đọc chữ thưa, dòng ngắn, nền dịu mắt (em vẫn tự tắt được trên máy của em).' },
  { key: 'simpleText', label: 'Đọc bản dễ trước', desc: 'Bài đọc có bản dễ (bài đọc hai mức) thì em mở bản dễ trước; em vẫn chuyển sang bản đầy đủ được.' },
];

/** Thầy/cô bật hỗ trợ đọc cho em (đọc chậm, khó khăn về đọc). */
export function ReadingSupportCard({ student }: { student: Profile }) {
  const upd = useUpdateSettings();
  const [cur, setCur] = useState<Partial<StudentSettings>>(() => ({ ...(student.settings ?? {}) }));
  const [saved, setSaved] = useState('');
  const [mode, setModeState] = useState<ReadingChoice>(() => cleanReadingChoice(student.settings?.readingMode) ?? THEO_BAI);
  const setMode = (c: ReadingChoice) => {
    const prev = mode;
    setModeState(c);
    setSaved('');
    upd.mutate({ userId: student.id, settings: { readingMode: c } }, {
      onSuccess: () => setSaved(`Đã lưu: cách đọc mặc định — ${readingChoiceText(c)}. Em thấy thay đổi ở lần mở bài đọc tiếp theo.`),
      onError: () => setModeState(prev),
    });
  };
  const flip = (k: 'listenAlong' | 'easyRead' | 'simpleText') => {
    const v = !cur[k];
    const label = SUPPORTS.find((x) => x.key === k)!.label;
    setCur((c) => ({ ...c, [k]: v }));
    setSaved('');
    upd.mutate({ userId: student.id, settings: { [k]: v } }, {
      onSuccess: () => setSaved(`Đã lưu: ${label} — ${v ? 'bật' : 'tắt'}. Em thấy thay đổi ở lần mở bài đọc tiếp theo.`),
      onError: () => setCur((c) => ({ ...c, [k]: !v })),
    });
  };
  return (
    <section className="tc-card tc-noprint" data-testid="profile-reading-support">
      <header className="tc-card__head"><h2>Hỗ trợ đọc</h2><span className="tc-muted tc-small">Dùng cho bài đọc hiểu, đề kiểm tra có bài đọc</span></header>
      <div className="tc-res-mode" data-testid="profile-reading-mode">
        <p className="tc-res-mode__h"><b>Cách đọc mặc định của em</b> <small className="tc-muted">— dùng cho mọi bài đọc; khi giao bài thầy/cô vẫn đổi được (nhóm riêng, hoặc bỏ "giữ cách đọc riêng")</small></p>
        <ModePicker compact value={mode} onChange={setMode} testId="support-readingMode" label="Cách đọc mặc định của em" />
      </div>
      <p className="tc-small tc-muted tc-res-mode__sub">Hỗ trợ thêm (dùng khi cách đọc là “Theo bài đọc”, hoặc phần đó để “em tự chọn / có nút nghe”):</p>
      <div className="tc-res-support">
        {SUPPORTS.map((x) => (
          <label key={x.key} className="tc-check tc-res-supportrow">
            <input type="checkbox" checked={!!cur[x.key]} disabled={upd.isPending} onChange={() => flip(x.key)} data-testid={`support-${x.key}`} />
            <span><b>{x.label}</b><br /><small className="tc-muted">{x.desc}</small></span>
          </label>
        ))}
      </div>
      {saved ? <p className="tc-small tc-ok" role="status">{saved}</p> : null}
      <ErrorNote error={upd.error} />
    </section>
  );
}

/** Tốc độ đọc to gần đây (mới trước) so với chuẩn lớp. */
function FluencyTrend({ reads }: { reads: FluencyRead[] }) {
  const list = reads.slice(0, 8);
  const first = reads[reads.length - 1];
  const last = reads[0];
  return (
    <div className="tc-res-skills" data-testid="profile-fluency">
      <h3 className="tc-h3">Đọc to <span className="tc-muted tc-small">({reads.length} lần gần đây{first && last && reads.length > 1 ? ` · từ ${first.rate} → ${last.rate} tiếng/phút` : ''})</span></h3>
      <ul className="tc-res-flu">
        {list.map((r) => {
          const g = r.grade ?? 5;
          const v = r.correctRate ?? r.rate;
          const lv = fluencyLevel(v, g);
          return (
            <li key={r.id}>
              <span>{new Date(r.createdAt).toLocaleDateString('vi-VN')} · {r.passageTitle ?? 'Bài đọc'}{r.version === 'simple' ? ' (bản dễ)' : r.version === 'mid' ? ' (bản vừa)' : ''}</span>
              <b>{r.rate} tiếng/phút</b>
              <span className="tc-small">{r.correctRate !== undefined ? `${r.correctRate} tiếng đúng/phút` : 'chưa chấm'}</span>
              <span className={cx('qp-flu-lv', `is-${lv}`)} title={`Chuẩn lớp ${g}: ${FLUENCY_NORM[g][0]}–${FLUENCY_NORM[g][1]} tiếng/phút`}>{FLUENCY_LEVEL_LABEL[lv]}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
