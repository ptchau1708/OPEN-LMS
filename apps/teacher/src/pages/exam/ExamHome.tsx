import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { SUBJECTS, TT27_TERM_LABEL, type Exam, type Profile } from '@openedu/contracts';
import { EXAM_STATE_LABEL, examFacets, examState, filterExams, matrixTotals, useExamMatrices, useExams, type ExamListFilter, type ExamState } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { byFocus, useClasses, useFocusGrade } from '../../lib/focusGrade';
import { Btn, Empty, ErrorNote, Loading, PageHead } from '../../components/common';
import { fmtDateTime } from '../../lib/format';
import { ExamTabs, fmtPoints } from './shared';
import { ShareClassroomButton } from '../bridge/ShareClassroom';
import { ShareLinkButton } from '../../components/ShareLink';
import { DuplicateDialog } from './DuplicateDialog';
import { MatrixUploadDialog } from './MatrixUpload';
import { NoticeBar, useRutXoa, type GivenNotice } from '../assign/RutXoa';

/** Các nút của một đề, kèm Rút lại và Xoá. */
function ExamButtons({ e, me, onDup, onNotice }: { e: Exam; me: Profile; onDup: () => void; onNotice: (n: GivenNotice | null) => void }) {
  const nav = useNavigate();
  const live = e.status === 'published';
  const { buttons, ask } = useRutXoa({ t: { kind: 'exam', id: e.id, title: e.title, ...(e.withdrawnAt ? { withdrawnAt: e.withdrawnAt } : {}) }, me, onNotice, size: 'sm', ...(live ? {} : { only: 'xoa' as const }) });
  const share = live && !e.withdrawnAt;
  return (
    <>
      <span className="tc-row tc-wrap ex-endrow">
        <Btn size="sm" onClick={() => nav(`/de-kiem-tra/${e.id}/in`)}>Bản in</Btn>
        <Btn size="sm" onClick={() => nav(`/de-kiem-tra/${e.id}/sua`)}>Soạn</Btn>
        <Btn size="sm" onClick={onDup} data-testid="exam-dup">Nhân bản / giao lớp khác</Btn>
        {share ? <ShareLinkButton compact info={{ kind: 'exam', id: e.id, title: e.title, openAt: e.openAt, dueAt: e.closeAt, note: `${e.durationMin} phút, ${e.maxAttempts > 1 ? `làm tối đa ${e.maxAttempts} lần` : 'làm một lần'}` }} /> : null}
        {share ? <ShareClassroomButton kind="exam" id={e.id} title={e.title} compact /> : null}
        <Btn size="sm" kind="primary" onClick={() => nav(`/de-kiem-tra/${e.id}/ket-qua`)}>Kết quả</Btn>
        {buttons}
      </span>
      {ask}
    </>
  );
}

export default function ExamHome({ user }: { user: Profile }) {
  const nav = useNavigate();
  const mq = useExamMatrices();
  const eq = useExams();
  const [notice, setNotice] = useState<GivenNotice | null>(null);
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  const focus = useFocusGrade().grade;
  const className = (id: string) => classes.data?.find((c) => c.id === id)?.name ?? id;
  const now = Date.now();
  const [f, setF] = useState<ExamListFilter>({});
  const [dup, setDup] = useState<Exam | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [upload, setUpload] = useState(false);
  const facets = useMemo(() => examFacets(eq.data ?? []), [eq.data]);
  const list = useMemo(() => filterExams(eq.data ?? [], f), [eq.data, f]);
  const filtered = Object.values(f).some(Boolean);
  const put = (p: Partial<ExamListFilter>) => setF((x) => ({ ...x, ...p }));
  return (
    <div className="tc-page ex-page">
      <PageHead title="Đề kiểm tra" sub="Ra đề theo ma trận, từ tệp có sẵn hoặc tự chọn câu. Học sinh làm trên máy hoặc in giấy." />
      <ExamTabs />
      <nav className="ex-ways" aria-label="Cách ra đề">
        <button type="button" className="ex-way" onClick={() => nav('/de-kiem-tra/tu-tep')} data-testid="way-file"><Icon name="upload" size={22} /><b>Tạo đề từ tệp</b><span>Có sẵn đề Word, PDF hoặc ảnh</span></button>
        <button type="button" className="ex-way" onClick={() => nav('/de-kiem-tra/ra-de?tuDo=1')} data-testid="way-free"><Icon name="plus" size={22} /><b>Tạo đề không cần ma trận</b><span>Tự chọn câu trong ngân hàng</span></button>
        <button type="button" className="ex-way" onClick={() => nav('/de-kiem-tra/ma-tran/moi')} data-testid="way-matrix"><Icon name="map" size={22} /><b>Ma trận mới</b><span>Máy chọn câu theo ma trận</span></button>
      </nav>
      <section className="tc-card">
        <div className="tc-card__head"><h2 className="ex-h2">Ma trận đề</h2><Btn size="sm" icon="upload" onClick={() => setUpload(true)} data-testid="home-mt-upload">Tải lên ma trận, bản đặc tả</Btn></div>
        {mq.isLoading ? <Loading /> : mq.error ? <ErrorNote error={mq.error} onRetry={() => void mq.refetch()} /> : !mq.data?.length ? (
          <Empty icon="map" title="Chưa có ma trận">Tải lên ma trận hoặc bản đặc tả có sẵn, hoặc bấm “Ma trận mới” để tự lập.</Empty>
        ) : (
          <div className="ex-cards">
            {byFocus(mq.data, focus, (m) => m.grade).map((m) => {
              const tt = matrixTotals(m);
              return (
                <article key={m.id} className="ex-mcard">
                  <h3>{m.title}</h3>
                  <p className="tc-muted tc-small">{SUBJECTS[m.subject]?.name ?? m.subject} lớp {m.grade}{m.termId ? ` · ${TT27_TERM_LABEL[m.termId]}` : ''} · {m.durationMin} phút</p>
                  <div className="ex-mcard__nums">
                    <span><b>{tt.questions}</b> câu</span><span><b>{tt.tn}</b> TN · <b>{tt.tl}</b> TL</span><span><b>{fmtPoints(tt.points)}</b> điểm</span>
                  </div>
                  <div className="ex-lvbar" aria-label="Tỉ lệ điểm theo mức">
                    {([1, 2, 3] as const).map((l) => <i key={l} className={`ex-lvbar--${l}`} style={{ flexGrow: tt.byLevel[l].points || 0.0001 }} title={`Mức ${l}: ${fmtPoints(tt.byLevel[l].points)} điểm`} />)}
                  </div>
                  <div className="tc-row ex-mcard__act">
                    <Btn size="sm" icon="pencil" onClick={() => nav(`/de-kiem-tra/ma-tran/${m.id}`)}>Sửa</Btn>
                    <Btn size="sm" kind="primary" icon="play" onClick={() => nav(`/de-kiem-tra/ra-de?maTran=${encodeURIComponent(m.id)}`)}>Ra đề</Btn>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      <section className="tc-card tc-card--flush">
        <div className="tc-card__head ex-pad"><h2 className="ex-h2">Đề đã ra {eq.data?.length ? <span className="tc-muted tc-small">({filtered ? `${list.length}/` : ''}{eq.data.length} đề)</span> : null}</h2></div>
        {msg ? <div className="tc-alert tc-alert--ok ex-mx" role="status">{msg}</div> : null}
        {eq.data?.length ? (
          <div className="ex-filters ex-pad" role="search" aria-label="Tìm, lọc đề">
            <input className="tc-input tc-input--sm" type="search" placeholder="Tìm tên đề…" value={f.q ?? ''} onChange={(e) => put({ q: e.target.value })} aria-label="Tìm tên đề" data-testid="exam-q" />
            <select className="tc-input tc-input--sm" value={f.subject ?? ''} onChange={(e) => put({ subject: e.target.value as ExamListFilter['subject'] })} aria-label="Môn" data-testid="exam-f-subject"><option value="">Mọi môn</option>{facets.subjects.map((x) => <option key={x} value={x}>{SUBJECTS[x]?.name ?? x}</option>)}</select>
            <select className="tc-input tc-input--sm" value={f.classId ?? ''} onChange={(e) => put({ classId: e.target.value })} aria-label="Lớp"><option value="">Mọi lớp</option>{facets.classIds.map((x) => <option key={x} value={x}>Lớp {className(x)}</option>)}</select>
            <select className="tc-input tc-input--sm" value={f.termId ?? ''} onChange={(e) => put({ termId: e.target.value as ExamListFilter['termId'] })} aria-label="Kì" data-testid="exam-f-term"><option value="">Mọi kì</option>{facets.terms.map((x) => <option key={x} value={x}>{TT27_TERM_LABEL[x]}</option>)}</select>
            <select className="tc-input tc-input--sm" value={f.year ?? ''} onChange={(e) => put({ year: e.target.value })} aria-label="Năm học" data-testid="exam-f-year"><option value="">Mọi năm học</option>{facets.years.map((x) => <option key={x} value={x}>Năm học {x.replace('-', ' – ')}</option>)}</select>
            <select className="tc-input tc-input--sm" value={f.state ?? ''} onChange={(e) => put({ state: e.target.value as ExamState | '' })} aria-label="Trạng thái"><option value="">Mọi trạng thái</option>{(Object.keys(EXAM_STATE_LABEL) as ExamState[]).map((x) => <option key={x} value={x}>{EXAM_STATE_LABEL[x]}</option>)}</select>
            {filtered ? <Btn size="sm" kind="ghost" onClick={() => setF({})}>Bỏ lọc</Btn> : null}
          </div>
        ) : null}
        <NoticeBar notice={notice} onNotice={setNotice} />
        {eq.isLoading ? <Loading /> : eq.error ? <ErrorNote error={eq.error} /> : !eq.data?.length ? <Empty title="Chưa có đề nào">Chọn một cách ra đề ở đầu trang.</Empty> : !list.length ? <Empty title="Không có đề khớp bộ lọc"><Btn size="sm" onClick={() => setF({})}>Bỏ lọc</Btn></Empty> : (
          <div className="tc-tablewrap">
            <table className="tc-table">
              <thead><tr><th>Đề</th><th>Lớp</th><th>Thời gian mở</th><th>Trạng thái</th><th /></tr></thead>
              <tbody>
                {list.map((e) => {
                  const state = EXAM_STATE_LABEL[examState(e, now)];
                  return (
                    <tr key={e.id}>
                      <td><b>{e.title}</b><div className="tc-muted tc-small">{SUBJECTS[e.subject]?.name ?? e.subject} lớp {e.grade}{e.termId ? ` · ${TT27_TERM_LABEL[e.termId]}` : ''} · {e.paper.A.filter((s) => s.itemId).length} câu{e.essays?.length ? ` + ${e.essays.length} tự luận` : ''} · {e.durationMin} phút{e.onlineVariants === 'AB' ? ' · đề A/B' : ''}{e.setup?.copyOf ? ' · bản sao' : ''}</div></td>
                      <td>{className(e.classId)}</td>
                      <td className="tc-small">{fmtDateTime(e.openAt)} → {fmtDateTime(e.closeAt)}</td>
                      <td><span className={`tc-chip ${state === 'Đang mở' ? 'tc-chip--ok' : state === 'Nháp' || e.withdrawnAt ? 'tc-chip--warn' : ''}`}>{state}</span>{e.resultsPolicy === 'after-release' ? <span className="tc-chip ex-ml">{e.releasedAt ? 'Đã công bố' : 'Chờ công bố'}</span> : null}</td>
                      <td className="ex-right">
                        <ExamButtons e={e} me={user} onDup={() => { setMsg(null); setDup(e); }} onNotice={setNotice} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {upload ? <MatrixUploadDialog subject="toan" grade={focus} onClose={() => setUpload(false)} onUse={(m) => nav('/de-kiem-tra/ma-tran/moi', { state: { maTran: m } })} /> : null}
      {dup ? <DuplicateDialog exam={dup} classes={classes.data ?? []} onClose={() => setDup(null)} onDone={(m) => { setDup(null); setMsg(m); }} /> : null}
    </div>
  );
}
