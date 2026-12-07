/**
 * Hồ sơ học sinh › Bài làm & kết quả: các bài giao gói câu hỏi / đọc hiểu, đề kiểm tra, ôn thi của em
 * (RPC v2.student_results — SQL 33). Mỗi dòng mở đúng trang theo dõi / chấm của bài đó.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { SUBJECTS, TT27_TERM_LABEL, type StudentExamResult, type StudentPackResult } from '@openedu/contracts';
import { fmtScore10, useStudentResults } from '@openedu/data';
import { ErrorNote, Loading, Seg } from './common';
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
                        {x.pending ? <span className="tc-chip tc-chip--warn tc-res-chip">✍ Chờ chấm {x.pending} câu</span> : null}
                      </td>
                      <td>{x.best !== undefined ? <b className={x.best >= 5 ? 'tc-res-ok' : 'tc-res-no'}>{sc(x.best)}</b> : '—'}</td>
                      <td className="tc-small">{x.last !== undefined ? <>{sc(x.last)}{x.lastAt ? <span className="tc-muted"> · {fmtDate(x.lastAt)}</span> : null}</> : '—'}</td>
                      <td className="tc-noprint"><Link to={`/giao-bai/goi/${encodeURIComponent(x.assignmentId)}`}>{x.pending ? 'Chấm bài' : 'Xem bài'}</Link></td>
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
                    <td className="tc-noprint"><Link to={`/de-kiem-tra/${encodeURIComponent(x.examId)}/ket-qua`}>{x.essayPending ? 'Chấm tự luận' : 'Kết quả'}</Link></td>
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
                    <td className="tc-noprint"><Link to={x.assignmentId ? `/on-thi/giao/${encodeURIComponent(x.assignmentId)}` : `/on-thi/${encodeURIComponent(x.setId)}`}>Xem</Link></td>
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
