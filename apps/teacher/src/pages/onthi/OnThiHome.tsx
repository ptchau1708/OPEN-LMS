/**
 * Ôn thi (app GV): bài luyện theo dạng câu của sân chơi Trạng Nguyên / Đấu trường VioEdu (docs/ON_THI.md).
 * Tạo bài từ tệp Word theo mẫu (mỗi tệp một bài); bài "hiện cho cả khối" để HS tự luyện;
 * "Giao bài ôn": chuỗi vòng cho lớp / từng em, vòng sau mở khi xong vòng trước.
 */
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ONTHI_STYLES, SUBJECTS, type Grade, type OnThiAssignment, type OnThiStyle, type Profile } from '@openedu/contracts';
import { useDeleteOnThiSet, useOnThiAssignments, useOnThiSets, usePref } from '@openedu/data';
import { Btn, ConfirmBar, Empty, ErrorNote, Loading, PageHead, Seg } from '../../components/common';
import { GRADES, useFocusGrade } from '../../lib/focusGrade';
import { downloadBytes, loadImportLib } from '../itembank/lib';
import { WordImportDialog } from './WordImport';
import { AssignDialog } from './AssignDialog';
import { ShareLinkButton } from '../../components/ShareLink';
import { useClasses } from '../../lib/focusGrade';
import { fmtDateTime } from '../../lib/format';
import './onthi.css';

export const STYLE_LABEL: Record<OnThiStyle, string> = { tn: 'Trạng Nguyên', vio: 'Đấu trường VIOEDU' };
const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

export async function downloadOnThiTemplate(style: OnThiStyle): Promise<void> {
  const lib = await loadImportLib();
  downloadBytes(lib.buildOnThiTemplateDocx(style), style === 'tn' ? 'mau-on-thi-trang-nguyen.docx' : 'mau-on-thi-vioedu.docx', lib.DOCX_MIME);
}

/** Khối đang xem: giữ khi mở một bài rồi quay lại; tải lại trang thì về khối ưu tiên. */
let lastGrade: { userId: string; grade: Grade } | null = null;

export default function OnThiHome({ user }: { user: Profile }) {
  const nav = useNavigate();
  const [sp] = useSearchParams(); // ?giao=1: bấm từ Giao bài mới, mở luôn hộp giao
  const focus = useFocusGrade().grade;
  // Kiểu bài luyện xem lần trước (nhớ theo tài khoản).
  const pref = usePref<OnThiStyle>(user.id, 'on-thi.kieu');
  const style: OnThiStyle = pref.value === 'vio' ? 'vio' : 'tn';
  const setStyle = (v: OnThiStyle) => { if (v !== style) pref.set(v); };
  const [picked, setPicked] = useState<Grade | null>(lastGrade?.userId === user.id ? lastGrade.grade : null);
  const grade = picked ?? focus;
  const setGrade = (g: Grade) => { lastGrade = { userId: user.id, grade: g }; setPicked(g); };
  const [notice, setNotice] = useState('');
  const [importing, setImporting] = useState(false);
  const [askDel, setAskDel] = useState<string | null>(null);
  const [view, setView] = useState<'sets' | 'asg'>('sets');
  const [assign, setAssign] = useState<{ preset?: string; copyFrom?: OnThiAssignment } | null>(() => (sp.get('giao') ? {} : null));
  const q = useOnThiSets({ style, grade });
  const del = useDeleteOnThiSet();
  const list = q.data ?? [];
  return (
    <div className="tc-page ot-page">
      <PageHead
        title="Ôn thi"
        sub="Bài luyện cho cả khối với các dạng câu giống sân chơi Trạng Nguyên và Đấu trường VioEdu. Học sinh làm ở mục Ôn thi trong app học sinh."
        actions={<>
          <Btn icon="download" onClick={() => void downloadOnThiTemplate(style)} data-testid="ot-template">Tải tệp Word mẫu</Btn>
          <Btn icon="plus" onClick={() => { setNotice(''); setImporting(true); }} data-testid="ot-import-open">Tạo bài từ tệp Word</Btn>
          <Btn kind="primary" icon="send" onClick={() => setAssign({})} disabled={!list.length} data-testid="ot-assign-open">Giao bài ôn</Btn>
        </>}
      />
      <div className="ot-filters">
        <Seg label="Kiểu bài luyện" value={style} onChange={setStyle} options={[{ value: 'tn', label: 'Ôn thi Trạng Nguyên' }, { value: 'vio', label: 'Ôn thi Đấu trường VIOEDU' }]} />
        <Seg label="Khối" value={grade} onChange={(g) => setGrade(g as Grade)} options={GRADES.map((g) => ({ value: g, label: `Khối ${g}` }))} />
        <Seg label="Xem" value={view} onChange={setView} options={[{ value: 'sets', label: 'Bài luyện' }, { value: 'asg', label: 'Bài đã giao' }]} />
      </div>
      {notice ? <p className="tc-alert tc-alert--ok" role="status">{notice}</p> : null}
      {view === 'asg' ? <AssignList style={style} grade={grade} onNew={() => setAssign({})} onCopy={(a) => setAssign({ copyFrom: a })} canNew={list.length > 0} /> : <>
      <p className="tc-muted tc-small ot-rule">
        {style === 'tn'
          ? `Kiểu Trạng Nguyên: mỗi câu ${ONTHI_STYLES.tn.points} điểm, câu nhiều ý phải đúng hết mới được điểm; học sinh nhảy câu bằng bảng câu; mức đạt mặc định 80% (30 câu: 240/300).`
          : `Kiểu VioEdu: mỗi câu ${ONTHI_STYLES.vio.points} điểm, sai không trừ; mỗi lần một câu, có nút Bỏ qua và thanh nhịp; câu Đúng – Sai nhiều ý tính điểm lũy tiến.`}
      </p>
      <section className="tc-card tc-card--flush">
        <ErrorNote error={del.error} />
        {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} /> : !list.length ? (
          <Empty icon="scroll" title={`Khối ${grade} chưa có bài luyện ${STYLE_LABEL[style]}`}>
            <ol className="ot-steps">
              <li>Bấm <b>Tải tệp Word mẫu</b>, soạn câu theo đúng cách viết trong mẫu (mỗi tệp là một bài luyện).</li>
              <li>Bấm <b>Tạo bài từ tệp Word</b>, chọn một hoặc nhiều tệp, soát câu rồi bấm Tạo bài luyện.</li>
              <li>Học sinh khối {grade} thấy bài ở mục <b>Ôn thi</b> trong app.</li>
            </ol>
          </Empty>
        ) : (
          <div className="tc-tablewrap">
            <table className="tc-table" data-testid="ot-sets">
              <thead><tr><th>#</th><th>Bài luyện</th><th>Câu · thời gian</th><th>Mức đạt</th><th>Đã làm</th><th>Trạng thái</th><th /></tr></thead>
              <tbody>
                {list.map((s, i) => {
                  const mine = s.createdBy === user.id || user.role === 'admin' || !s.createdBy;
                  return (
                    <tr key={s.id}>
                      <td>{i + 1}</td>
                      <td><b>{s.title}</b><div className="tc-muted tc-small">{SUBJECTS[s.subject]?.name ?? s.subject}{s.createdByName ? ` · ${s.createdByName}` : ''}</div></td>
                      <td className="tc-small">{s.itemIds.length} câu · {s.minutes} phút · {fmt(s.points)} điểm/câu</td>
                      <td className="tc-small">{fmt(s.passScore)}/{fmt(s.itemIds.length * s.points)}</td>
                      <td>{s.done ?? '—'}</td>
                      <td>
                        <span className={`tc-chip ${s.status === 'published' ? 'tc-chip--ok' : ''}`} title={s.status === 'published' ? 'Học sinh cả khối thấy ở mục Ôn thi' : 'Học sinh chỉ thấy khi được giao'}>{s.status === 'published' ? 'Cả khối tự luyện' : 'Chỉ dùng để giao'}</span>
                        {s.lockOrder ? <span className="tc-chip ot-ml" title="Phải đạt bài trước mới mở">Khóa thứ tự</span> : null}
                        {!s.showBoard ? <span className="tc-chip ot-ml">Ẩn xếp hạng</span> : null}
                      </td>
                      <td className="ot-right">
                        <span className="tc-row ot-endrow">
                          <Btn size="sm" kind="primary" onClick={() => nav(`/on-thi/${s.id}`)}>Kết quả</Btn>
                          <Btn size="sm" icon="send" onClick={() => setAssign({ preset: s.id })} aria-label={`Giao bài ${s.title}`}>Giao</Btn>
                          {mine ? <Btn size="sm" kind="ghost" icon="trash" aria-label={`Xoá bài ${s.title}`} title="Xoá bài" onClick={() => setAskDel(s.id)} /> : null}
                        </span>
                        {askDel === s.id ? <ConfirmBar text={`Xoá bài “${s.title}”? Bài làm của học sinh cũng bị xoá. Câu hỏi vẫn còn trong ngân hàng.`} busy={del.isPending} onCancel={() => setAskDel(null)} onConfirm={() => del.mutate(s.id, { onSuccess: () => setAskDel(null) })} /> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </>}
      <AssignDialog open={!!assign} onClose={() => setAssign(null)} user={user} style={assign?.copyFrom?.style ?? style} grade={assign?.copyFrom?.grade ?? grade} preset={assign?.preset} copyFrom={assign?.copyFrom}
        onSaved={(a) => { setAssign(null); nav(`/on-thi/giao/${a.id}`); }} />
      {importing ? <WordImportDialog onClose={() => setImporting(false)} style={style} grade={grade}
        onCreated={(x) => {
          setImporting(false); setStyle(x.style); setGrade(x.grade);
          if (x.ids.length === 1) nav(`/on-thi/${x.ids[0]}`);
          else { setView('sets'); setNotice(`Đã tạo ${x.ids.length} bài luyện ${STYLE_LABEL[x.style]}.`); }
        }} /> : null}
    </div>
  );
}


/** Danh sách bài ôn đã giao (theo kiểu + khối). */
/** Trạng thái chung của bài giao (theo hạn chung). */
export function asgStatus(a: Pick<OnThiAssignment, 'openAt' | 'dueAt' | 'latePolicy' | 'withdrawnAt'>, now = Date.now()): { text: string; tone: '' | 'ok' | 'warn' } {
  if (a.withdrawnAt) return { text: 'Đã rút', tone: 'warn' };
  if (now < Date.parse(a.openAt)) return { text: 'Sắp mở', tone: '' };
  if (a.dueAt && now > Date.parse(a.dueAt)) return a.latePolicy === 'lock' ? { text: 'Đã khóa', tone: 'warn' } : { text: 'Quá hạn', tone: 'warn' };
  return { text: 'Đang mở', tone: 'ok' };
}

function AssignList({ style, grade, onNew, onCopy, canNew }: { style: OnThiStyle; grade: Grade; onNew: () => void; onCopy: (a: OnThiAssignment) => void; canNew: boolean }) {
  const nav = useNavigate();
  const q = useOnThiAssignments({ style, grade });
  const classes = useClasses();
  const cname = (id: string) => classes.data?.find((c) => c.id === id)?.name ?? id;
  const who = (a: OnThiAssignment) => a.targets.map((t) => (t.studentIds.length ? `${cname(t.classId)}: ${t.studentIds.length} em` : `${cname(t.classId)} (cả lớp)`)).join(' · ');
  const list = q.data ?? [];
  return (
    <section className="tc-card tc-card--flush">
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} /> : !list.length ? (
        <Empty icon="send" title={`Chưa giao bài ôn ${STYLE_LABEL[style]} nào cho khối ${grade}`}>
          <p>Giao một chuỗi bài luyện (vòng 1, vòng 2, …) cho cả lớp hoặc từng em. Em hoàn thành vòng trước mới mở vòng sau.</p>
          {canNew ? <Btn kind="primary" icon="send" onClick={onNew}>Giao bài ôn</Btn> : <p className="tc-muted">Tạo bài luyện trước rồi giao.</p>}
        </Empty>
      ) : (
        <div className="tc-tablewrap">
          <table className="tc-table" data-testid="ot-asgs">
            <thead><tr><th>Bài giao</th><th>Vòng</th><th>Giao cho</th><th>Mở · hạn</th><th>Trạng thái</th><th>Xong mọi vòng</th><th /></tr></thead>
            <tbody>
              {list.map((a) => {
                const pct = a.students ? Math.round(((a.completed ?? 0) / a.students) * 100) : 0;
                const over = a.dueAt && Date.parse(a.dueAt) < Date.now();
                const st = asgStatus(a);
                return (
                  <tr key={a.id}>
                    <td><b>{a.title}</b><div className="tc-muted tc-small">{a.unlock === 'pass' ? 'Đạt vòng trước mới mở vòng sau' : 'Nộp vòng trước là mở vòng sau'}{a.createdByName ? ` · ${a.createdByName}` : ''}</div></td>
                    <td>{a.setIds.length}</td>
                    <td className="tc-small">{who(a)}</td>
                    <td className="tc-small">{fmtDateTime(a.openAt)}{a.dueAt ? <><br /><span className={over ? 'tc-warn' : ''}>Hạn {fmtDateTime(a.dueAt)}</span></> : <><br />Không hạn</>}</td>
                    <td><span className={`tc-chip${st.tone ? ` tc-chip--${st.tone}` : ''}`}>{st.text}</span></td>
                    <td className="ot-barcol"><span className="ot-bar"><i style={{ width: `${pct}%` }} /><b>{a.completed ?? 0}/{a.students ?? 0} em</b></span></td>
                    <td className="ot-right"><span className="tc-row ot-endrow">
                      <ShareLinkButton compact info={{ kind: 'onthi', id: a.id, title: a.title, openAt: a.openAt, dueAt: a.dueAt ?? null }} />
                      <Btn size="sm" onClick={() => onCopy(a)} title="Giao lại các vòng này cho lớp khác / tuần sau" data-testid="ot-asg-copy">Nhân bản</Btn>
                      <Btn size="sm" kind="primary" onClick={() => nav(`/on-thi/giao/${a.id}`)}>Tiến độ</Btn>
                    </span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
