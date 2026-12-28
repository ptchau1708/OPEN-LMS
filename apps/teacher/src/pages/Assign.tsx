import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { DEFAULT_ASSIGNMENT_READING, passageWords, qpackDefaultMinutes, qpackSettingsError, QPACK_DEFAULT_SETTINGS, SUBJECTS, type Assignment, type AssignmentReading, type Grade, type LatePolicy, type Profile, type QPackSettings } from '@openedu/contracts';
import { fmtScore10, roundsOf, useAssignments, useCreateAssignment, useDeleteAssignment, useLessons, usePackages, usePassagesForItems, useQPackReport, useQPacks, useSaveAssignmentReading, useStudents, useUpdateAssignment, useWithdrawAssignment } from '@openedu/data';
import { byFocus, useClasses, useFocusGrade } from '../lib/focusGrade';
import { Avatar, Btn, ConfirmBar, DateInput, Dialog, Empty, ErrorNote, Field, Loading, PageHead, Seg } from '../components/common';
import { cx, duePast, dueProblem, fmtDateTime, toLocalInput } from '../lib/format';
import { ShareClassroomButton } from './bridge/ShareClassroom';
import { ShareLinkButton, ShareLinkDialog, type ShareInfo, type ShareKind } from '../components/ShareLink';
import { AssignmentDetail, LateField, RetryDialog, roundLabel, StudentChip, useAssignmentReports } from './assign/report';
import { QPackSettingsFields, qpackSettingsText } from './qpack/packs';
import { ReadingModeDialog, ReadingModeEditor, readingStudents } from '../components/ReadingMode';

type Kind = 'lesson' | 'package' | 'qpack';

/** Bài giao → link mở thẳng bài ở app HS (gói câu hỏi theo id bài giao; bài giảng / gói HTML5 theo id nội dung). */
function shareOf(a: Assignment): Omit<ShareInfo, 'students'> | null {
  const kind: ShareKind | null = a.targetType === 'qpack' ? 'qpack' : a.targetType === 'lesson' ? 'lesson' : a.targetType === 'package' ? 'package' : null;
  if (!kind) return null;
  return { kind, id: kind === 'qpack' ? a.id : a.targetId, title: a.title, openAt: a.openAt, dueAt: a.dueAt ?? null };
}
const foldVi = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const KIND_LABEL: Record<Assignment['targetType'], string> = { lesson: 'Bài giảng', package: 'Gói HTML5', qpack: 'Gói câu hỏi', practice: 'Luyện tập' };

/** Chip từng em trên thẻ bài giao gói câu hỏi: điểm cao nhất / đang làm / chưa làm. */
function QPackChips({ a, who }: { a: Assignment; who: Profile[] }) {
  const r = useQPackReport(a.id);
  if (!r.data) return <div className="tc-chips">{who.map((s) => <span key={s.id} className="tc-chip tc-chip--student">{s.name}</span>)}</div>;
  return (
    <div className="tc-chips" data-testid="qp-chips">
      {r.data.students.map((s) => (
        <span key={s.studentId} className={cx('tc-chip tc-chip--student', s.best !== undefined ? (s.best >= 5 ? 'tc-chip--ok' : 'tc-chip--warn') : s.inProgress ? 'tc-chip--warn' : '')} title={`${s.name}: ${s.attempts} lần làm`}>
          {s.name} · {s.best !== undefined ? `${fmtScore10(s.best)} điểm${s.attempts > 1 ? ` (${s.attempts} lần)` : ''}` : s.inProgress ? 'đang làm' : 'chưa làm'}
        </span>
      ))}
    </div>
  );
}

export default function Assign({ user }: { user: Profile }) {
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  const lessons = useLessons(user.role === 'admin' ? {} : { ownerId: user.id });
  const pkgs = usePackages();
  const qpacks = useQPacks();
  const nav = useNavigate();
  const [classId, setClassId] = useState('');
  useEffect(() => { if (!classId && classes.data?.[0]) setClassId(classes.data[0].id); }, [classes.data, classId]);
  const students = useStudents(classId || undefined);
  const list = useAssignments({ classId: classId || undefined });
  const create = useCreateAssignment();

  // ?bai=<id>: giao một bài giảng. ?goi=<id>: đến từ Ngân hàng câu hỏi → giao gói câu hỏi.
  const [params] = useSearchParams();
  const [kind, setKind] = useState<Kind>(() => (params.get('goi') ? 'qpack' : 'lesson'));
  const [targetId, setTargetId] = useState(() => params.get('goi') ?? params.get('bai') ?? '');
  const [qs, setQs] = useState<QPackSettings>(QPACK_DEFAULT_SETTINGS);
  const [rcfg, setRcfg] = useState<AssignmentReading>(DEFAULT_ASSIGNMENT_READING);
  const saveReading = useSaveAssignmentReading();
  const [packQ, setPackQ] = useState('');
  const [title, setTitle] = useState('');
  const [all, setAll] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [openAt, setOpenAt] = useState(() => toLocalInput(new Date()));
  const [dueAt, setDueAt] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 3); d.setHours(20, 0, 0, 0); return toLocalInput(d); });
  const [ok, setOk] = useState('');
  // Bài vừa giao: hiện nút chia sẻ link ngay trong thông báo.
  const [justMade, setJustMade] = useState<Assignment | null>(null);
  const [shareNew, setShareNew] = useState(false);
  const [late, setLate] = useState<LatePolicy>('allow');
  const [detail, setDetail] = useState<Assignment | null>(null);
  const [retry, setRetry] = useState<Assignment | null>(null);
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const del = useDeleteAssignment();
  // Bài vừa rút / vừa hiện lại: báo ngay đầu danh sách, có nút làm ngược lại.
  const pull = useWithdrawAssignment();
  const [pulled, setPulled] = useState<Assignment | null>(null);
  const [showGone, setShowGone] = useState(false);
  const given = (list.data ?? []).filter((a) => !a.withdrawnAt);
  const gone = (list.data ?? []).filter((a) => a.withdrawnAt);
  const doPull = (a: Assignment, on: boolean) => { setDelId(null); pull.mutate({ id: a.id, on }, { onSuccess: setPulled }); };
  const reports = useAssignmentReports((list.data ?? []).filter((a) => a.targetType !== 'qpack'), students.data ?? [], lessons.data ?? []);
  const focus = useFocusGrade().grade;
  const clsGrade = classes.data?.find((c) => c.id === classId)?.grade;
  const targets = kind === 'lesson' ? byFocus(lessons.data ?? [], (clsGrade ?? focus) as Grade, (l) => l.grade).map((l) => ({ id: l.id, title: l.title, sub: `Lớp ${l.grade} · ${l.slides.length} slide${l.status === 'draft' ? ' · nháp' : ''}` }))
    : kind === 'qpack' ? byFocus(qpacks.data ?? [], (clsGrade ?? focus) as Grade, (p) => p.grade)
      .filter((p) => p.id === targetId || !packQ.trim() || foldVi([p.title, ...p.topics, SUBJECTS[p.subject]?.name ?? '', p.note ?? ''].join(' ')).includes(foldVi(packQ.trim())))
      .map((p) => ({ id: p.id, title: p.title, sub: `${SUBJECTS[p.subject]?.name ?? ''} ${p.grade} · ${p.itemIds.length} câu · ${p.topics.join(', ')}${p.createdBy && p.createdBy !== user.id && p.createdByName ? ` · của ${p.createdByName}` : ''}` }))
      : (pkgs.data ?? []).map((p) => ({ id: p.id, title: p.title, sub: p.kind.toUpperCase() }));
  const pack = kind === 'qpack' ? qpacks.data?.find((p) => p.id === targetId) : undefined;
  // Chọn gói → thời gian gợi ý theo số câu.
  useEffect(() => { if (pack) setQs((s) => (s.timeLimitMin > 0 ? { ...s, timeLimitMin: qpackDefaultMinutes(pack.itemIds.length) } : s)); }, [pack]);
  // Gói có bài đọc → tổng số chữ của các bài đọc (nhắc khi đặt giờ quá gắt).
  const packPsg = usePassagesForItems(pack?.itemIds ?? []);
  const reading = pack && packPsg.data?.length ? { syllables: packPsg.data.reduce((t, p) => t + passageWords(p), 0), grade: pack.grade } : undefined;
  const qsBad = kind === 'qpack' ? qpackSettingsError(qs) : null;
  const hasReading = !!pack && !!packPsg.data?.length;
  const pickedStudents = (students.data ?? []).filter((s) => all || picked.includes(s.id));
  const lessonById = useMemo(() => Object.fromEntries((lessons.data ?? []).map((l) => [l.id, l])), [lessons.data]);

  const submit = () => {
    setOk('');
    setJustMade(null);
    const t = targets.find((x) => x.id === targetId);
    if (!t || !classId) return;
    create.mutate(
      { targetType: kind, targetId, title: title.trim() || t.title, classId, studentIds: all ? [] : picked, openAt: new Date(openAt).toISOString(), ...(dueAt ? { dueAt: new Date(dueAt).toISOString() } : {}), createdBy: user.id, latePolicy: late, ...(kind === 'qpack' ? { qpack: qs } : {}) },
      {
        onSuccess: (a) => {
          setOk(`Đã giao “${a.title}”.`); setJustMade(a); setTargetId(''); setTitle('');
          // cách đọc lưu riêng (SQL 36); mặc định thì không cần lưu
          if (kind === 'qpack' && hasReading && (rcfg.all.mode !== 'theo-bai' || !rcfg.keepProfile || rcfg.groups.length)) {
            saveReading.mutate({ assignmentId: a.id, cfg: rcfg }, { onSuccess: () => setRcfg(DEFAULT_ASSIGNMENT_READING) });
          } else setRcfg(DEFAULT_ASSIGNMENT_READING);
        },
      },
    );
  };
  const card = (a: Assignment) => {
    const who = (students.data ?? []).filter((s) => !a.studentIds.length || a.studentIds.includes(s.id));
    const overdue = a.dueAt && new Date(a.dueAt).getTime() < Date.now();
    const out = !!a.withdrawnAt;
    return (
      <article key={a.id} className="tc-card tc-assigncard" data-testid="assign-card">
        <header className="tc-row tc-wrap">
          <span className="tc-chip">{KIND_LABEL[a.targetType]}</span>
          <strong>{a.title}</strong>
          {(a.round ?? 1) > 1 ? <span className="tc-chip tc-chip--ok">{roundLabel(a)}</span> : null}
          {out ? <span className="tc-chip tc-chip--warn">Đã rút {fmtDateTime(a.withdrawnAt!)}</span> : null}
          {a.latePolicy === 'lock' ? <span className="tc-chip" title="Quá hạn thì khóa bài">Khóa khi quá hạn</span> : null}
          <span className="tc-ebar__spacer" />
          {!out && shareOf(a) ? <ShareLinkButton info={{ ...shareOf(a)!, students: who, ...(a.targetType === 'qpack' && a.qpack ? { note: qpackSettingsText(a.qpack) } : {}) }} /> : null}
          {!out && (a.targetType === 'lesson' || a.targetType === 'package') ? <ShareClassroomButton kind={a.targetType === 'package' ? 'package' : 'lesson'} id={a.targetId} title={a.title} compact /> : null}
          <span className={cx('tc-small', overdue ? 'tc-warn' : 'tc-muted')}>Mở {fmtDateTime(a.openAt)}{a.dueAt ? ` · Hạn ${fmtDateTime(a.dueAt)}${overdue ? ' (đã quá hạn)' : ''}` : ''}</span>
        </header>
        <div className="tc-row tc-wrap">
          <p className="tc-muted tc-small">{a.studentIds.length ? `${a.studentIds.length} học sinh được chọn` : 'Cả lớp'}{a.targetType === 'qpack' && a.qpack ? ` · ${qpackSettingsText(a.qpack)}` : ''}{reports.reports[a.id] ? ` · hoàn thành ${reports.reports[a.id]!.summary.completed}/${reports.reports[a.id]!.summary.assigned}${reports.reports[a.id]!.summary.avgPercent != null ? ` · điểm TB ${reports.reports[a.id]!.summary.avgPercent}%` : ''}` : ''}</p>
          <span className="tc-ebar__spacer" />
          {a.targetType === 'qpack' ? (
            <Btn size="sm" icon="eye" onClick={() => nav(`/giao-bai/goi/${encodeURIComponent(a.id)}`)} data-testid="qp-track">Theo dõi</Btn>
          ) : <>
            <Btn size="sm" icon="eye" onClick={() => setDetail(a)} data-testid="assign-report">Báo cáo</Btn>
            {out ? null : <Btn size="sm" icon="plus" onClick={() => setRetry(a)} data-testid="assign-retry">Giao lại</Btn>}
          </>}
          <Btn size="sm" icon="pencil" onClick={() => setEditing(a)} data-testid="assign-edit">Sửa</Btn>
          {out
            ? <Btn size="sm" kind="primary" disabled={pull.isPending} onClick={() => doPull(a, false)} data-testid="assign-show">Hiện lại cho HS</Btn>
            : <Btn size="sm" disabled={pull.isPending} title="Ẩn bài với học sinh, giữ kết quả. Hiện lại lúc nào cũng được." onClick={() => doPull(a, true)} data-testid="assign-withdraw">Rút lại</Btn>}
          <Btn size="sm" kind="ghost" icon="trash" aria-label={`Xoá bài đã giao ${a.title}`} onClick={() => setDelId(a.id)} data-testid="assign-delete" />
        </div>
        {delId === a.id ? <ConfirmBar text={`Xoá hẳn “${a.title}”? Không lấy lại được; ${a.targetType === 'qpack' ? 'bài làm và điểm của các em trong gói này cũng mất theo' : 'báo cáo của bài giao cũng mất (tiến độ học vẫn giữ trong hồ sơ em)'}.${out ? '' : ' Chỉ muốn ẩn với học sinh thì bấm Rút lại.'}`} busy={del.isPending} onCancel={() => setDelId(null)} onConfirm={() => del.mutate(a.id, { onSuccess: () => { setDelId(null); setPulled(null); setOk(`Đã xoá “${a.title}”.`); } })} /> : null}
        {a.targetType === 'qpack' ? <QPackChips a={a} who={who} /> : <div className="tc-chips">{reports.reports[a.id] ? reports.reports[a.id]!.students.map((s) => <StudentChip key={s.studentId} s={s} profile={who.find((p) => p.id === s.studentId)} />) : who.map((s) => <span key={s.id} className="tc-chip tc-chip--student">{s.name}</span>)}</div>}
      </article>
    );
  };
  // Rút một lượt mà lớp còn lượt khác của cùng nội dung: học sinh vẫn thấy lượt kia.
  const twin = pulled?.withdrawnAt ? given.find((x) => x.id !== pulled.id && x.targetType === pulled.targetType && x.targetId === pulled.targetId) : undefined;
  const selectedLesson = kind === 'lesson' ? lessonById[targetId] : undefined;

  return (
    <div className="tc-page">
      <PageHead title="Giao bài" sub="Giao bài giảng, gói câu hỏi (từ Ngân hàng câu hỏi) hoặc gói HTML5 cho cả lớp hay từng em, có hạn nộp." />
      <div className="tc-assign">
        <section className="tc-card tc-stack">
          <h2>Giao bài mới</h2>
          <div className="tc-field"><span className="tc-field__label">1. Nội dung</span><Seg label="Loại" value={kind} onChange={(k) => { setKind(k); setTargetId(''); }} options={[{ value: 'lesson', label: 'Bài giảng' }, { value: 'qpack', label: 'Gói câu hỏi' }, { value: 'package', label: 'Gói HTML5' }]} /></div>
          <p className="tc-small tc-muted" data-testid="assign-onthi-hint">Bài ôn thi kiểu Trạng Nguyên / VioEdu nhiều vòng (vòng sau mở khi xong vòng trước): giao ở <Link to="/on-thi">Ôn thi → Giao bài ôn</Link>.</p>
          {kind === 'qpack' && (qpacks.data?.length ?? 0) > 5 ? (
            <input className="tc-input" value={packQ} onChange={(e) => setPackQ(e.target.value)} placeholder="Lọc gói: tên, mạch kiến thức, môn…" aria-label="Lọc gói câu hỏi" data-testid="assign-pack-q" />
          ) : null}
          <select className="tc-input" value={targetId} onChange={(e) => setTargetId(e.target.value)} aria-label="Chọn nội dung">
            <option value="">— Chọn {kind === 'lesson' ? 'bài giảng' : kind === 'qpack' ? `gói câu hỏi${packQ.trim() ? ` (${targets.length} gói khớp)` : ''}` : 'gói'} —</option>
            {targets.map((t) => <option key={t.id} value={t.id}>{t.title} ({t.sub})</option>)}
          </select>
          {kind === 'qpack' && qpacks.data && !qpacks.data.length ? <p className="tc-small tc-muted">Chưa có gói câu hỏi nào. Vào <Link to="/ngan-hang?xem=goi">Ngân hàng câu hỏi</Link> tải câu lên (bật “Lưu thành một gói”) hoặc chọn câu rồi tạo gói.</p> : null}
          {pack ? <p className="tc-small tc-muted" data-testid="qp-picked">{pack.itemIds.length} câu · mạch: {pack.topics.join(', ')} · <Link to="/ngan-hang?xem=goi">xem / sửa gói</Link></p> : null}
          {kind === 'qpack' ? <QPackSettingsFields value={qs} onChange={setQs} questions={pack?.itemIds.length} reading={reading} /> : null}
          {kind === 'qpack' && hasReading ? (
            <div className="tc-field" data-testid="assign-reading">
              <span className="tc-field__label">Cách cho em đọc <span className="tc-muted tc-small">(gói có bài đọc — tùy mục đích, tùy em)</span></span>
              <ReadingModeEditor value={rcfg} onChange={setRcfg} students={readingStudents(pickedStudents)} />
            </div>
          ) : null}
          {selectedLesson?.status === 'draft' ? <p className="tc-small tc-warn">Bài này còn là nháp — HS vẫn mở được, nhưng nên xuất bản trước khi giao.</p> : null}
          <Field label="Tên hiển thị cho HS"><input className="tc-input" value={title} placeholder={targets.find((t) => t.id === targetId)?.title ?? ''} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="2. Lớp">
            <select className="tc-input" value={classId} onChange={(e) => { setClassId(e.target.value); setPicked([]); }}>
              {(classes.data ?? []).map((c) => <option key={c.id} value={c.id}>Lớp {c.name} ({c.studentIds.length} HS)</option>)}
            </select>
          </Field>
          <div className="tc-field">
            <span className="tc-field__label">3. Học sinh</span>
            <Seg label="Đối tượng" value={all ? 'all' : 'some'} onChange={(v) => setAll(v === 'all')} options={[{ value: 'all', label: 'Cả lớp' }, { value: 'some', label: 'Chọn từng em' }]} />
            {!all ? (
              <div className="tc-pickstudents">
                {(students.data ?? []).map((s) => (
                  <button key={s.id} type="button" aria-pressed={picked.includes(s.id)} onClick={() => setPicked((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))}>
                    <Avatar mascot={s.avatarMascot} color={s.avatarColor} size={26} /> {s.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="tc-grid2 tc-grid2--tight tc-grid2--dates">
            <Field label="4. Mở lúc"><DateInput className="tc-input" type="datetime-local" value={openAt} onChange={(e) => setOpenAt(e.target.value)} /></Field>
            <Field label="Hạn nộp"><DateInput className="tc-input" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></Field>
          </div>
          {dueProblem(openAt, dueAt) ? <p className="tc-small tc-warn" role="alert" data-testid="due-problem">{dueProblem(openAt, dueAt)}</p> : duePast(dueAt) ? <p className="tc-small tc-warn">Hạn nộp này đã qua rồi. Thầy/cô xem lại nhé.</p> : null}
          <LateField value={late} onChange={setLate} />
          <ErrorNote error={create.error} />
          {saveReading.error ? <div className="tc-small tc-warn" data-testid="assign-reading-error">Đã giao bài, nhưng chưa lưu được cách đọc: <ErrorNote error={saveReading.error} /> Thầy/cô mở Theo dõi › Đổi cách đọc để lưu lại.</div> : null}
          {ok ? (
            <div className="tc-alert tc-alert--ok tc-row tc-wrap">
              <span>{ok}</span>
              {justMade && shareOf(justMade) ? <Btn size="sm" kind="primary" icon="send" onClick={() => setShareNew(true)} data-testid="assign-share-new">Chia sẻ link cho HS</Btn> : null}
            </div>
          ) : null}
          {qsBad ? <p className="tc-small tc-warn">{qsBad}</p> : null}
          <Btn kind="primary" size="lg" onClick={submit} disabled={!targetId || !classId || (!all && !picked.length) || create.isPending || !!qsBad || !!dueProblem(openAt, dueAt)} data-testid="assign-go">Giao bài</Btn>
        </section>

        <section className="tc-stack">
          <h2>Bài đã giao{classes.data?.find((c) => c.id === classId) ? ` — lớp ${classes.data.find((c) => c.id === classId)?.name}` : ''}</h2>
          <ErrorNote error={del.error ?? pull.error} />
          {pulled && pulled.classId === classId ? (
            <div className="tc-alert tc-alert--ok tc-row tc-assignpulled" role="status" data-testid="assign-pulled">
              <span>{pulled.withdrawnAt
                ? <>Đã rút “{pulled.title}”. Học sinh không còn thấy bài, kết quả vẫn giữ.{twin ? ` Lớp còn “${twin.title}”${(twin.round ?? 1) > 1 ? ` (${roundLabel(twin)})` : ''} cùng nội dung đang giao, muốn ẩn hẳn thì rút cả bài đó.` : ''}</>
                : <>Học sinh thấy lại “{pulled.title}”.{pulled.dueAt && new Date(pulled.dueAt).getTime() < Date.now() ? ' Hạn nộp đã qua, bấm Sửa để dời hạn.' : ''}</>}</span>
              <Btn size="sm" disabled={pull.isPending} onClick={() => doPull(pulled, !pulled.withdrawnAt)} data-testid="assign-pull-undo">{pulled.withdrawnAt ? 'Hiện lại' : 'Rút lại'}</Btn>
              <Btn size="sm" kind="ghost" icon="close" aria-label="Đóng thông báo" onClick={() => setPulled(null)} />
            </div>
          ) : null}
          {list.isLoading ? <Loading /> : !given.length ? <Empty icon="check" title={gone.length ? 'Lớp này không còn bài nào đang giao' : 'Lớp này chưa có bài được giao'} /> : given.map(card)}
          {gone.length ? (
            <details className="tc-assigngone" open={showGone} onToggle={(e) => setShowGone(e.currentTarget.open)} data-testid="assign-gone">
              <summary>Đã rút lại ({gone.length})</summary>
              {showGone ? <div className="tc-stack">{gone.map(card)}</div> : null}
            </details>
          ) : null}
        </section>
      </div>
      {shareNew && justMade && shareOf(justMade) ? (
        <ShareLinkDialog
          info={{ ...shareOf(justMade)!, students: (students.data ?? []).filter((s) => justMade.classId === classId && (!justMade.studentIds.length || justMade.studentIds.includes(s.id))), ...(justMade.qpack ? { note: qpackSettingsText(justMade.qpack) } : {}) }}
          onClose={() => setShareNew(false)}
        />
      ) : null}
      {detail ? <AssignmentDetail a={detail} all={list.data ?? []} me={user} className={classes.data?.find((c) => c.id === detail.classId)?.name ?? ''} onClose={() => setDetail(null)} /> : null}
      {editing ? <EditAssignmentDialog a={editing} students={students.data ?? []} onClose={() => setEditing(null)} onSaved={(n) => { setEditing(null); setOk(`Đã sửa “${n.title}”.`); }} /> : null}
      {retry && students.data ? <RetryDialog base={retry} rounds={roundsOf(retry, list.data ?? [])} report={reports.reports[roundsOf(retry, list.data ?? []).slice(-1)[0]?.id ?? retry.id]} students={students.data} me={user} onClose={() => setRetry(null)} onDone={(n) => { setRetry(null); setOk(`Đã giao lại “${n.title}” (${roundLabel(n)}).`); }} /> : null}
    </div>
  );
}

/** Sửa bài đã giao: tên, đối tượng, giờ mở, hạn nộp, nộp muộn (+ cài đặt gói câu hỏi). Nội dung giữ nguyên — muốn đổi thì giao bài mới. */
function EditAssignmentDialog({ a, students, onClose, onSaved }: { a: Assignment; students: Profile[]; onClose: () => void; onSaved: (a: Assignment) => void }) {
  const save = useUpdateAssignment();
  const [title, setTitle] = useState(a.title);
  const [all, setAll] = useState(!a.studentIds.length);
  const [picked, setPicked] = useState<string[]>(a.studentIds);
  const [openAt, setOpenAt] = useState(() => toLocalInput(new Date(a.openAt)));
  const [dueAt, setDueAt] = useState(() => (a.dueAt ? toLocalInput(new Date(a.dueAt)) : ''));
  const [late, setLate] = useState<LatePolicy>(a.latePolicy ?? 'allow');
  const [qs, setQs] = useState<QPackSettings>({ ...QPACK_DEFAULT_SETTINGS, ...(a.qpack ?? {}) });
  const isPack = a.targetType === 'qpack';
  const [readingOpen, setReadingOpen] = useState(false);
  const bad = !title.trim() || (!all && !picked.length) || !!dueProblem(openAt, dueAt) || (isPack && !!qpackSettingsError(qs));
  const submit = () => {
    const next: Assignment = { ...a, title: title.trim(), studentIds: all ? [] : picked, openAt: new Date(openAt).toISOString(), latePolicy: late, ...(isPack ? { qpack: qs } : {}) };
    if (dueAt) next.dueAt = new Date(dueAt).toISOString(); else delete next.dueAt;
    save.mutate(next, { onSuccess: onSaved });
  };
  return (
    <Dialog open title="Sửa bài đã giao" onClose={onClose} footer={<>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn kind="primary" onClick={submit} disabled={bad || save.isPending} data-testid="assign-edit-save">{save.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}</Btn>
    </>}>
      <div className="tc-stack">
        <Field label="Tên hiển thị cho HS"><input className="tc-input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <div className="tc-field">
          <span className="tc-field__label">Học sinh</span>
          <Seg label="Đối tượng" value={all ? 'all' : 'some'} onChange={(v) => setAll(v === 'all')} options={[{ value: 'all', label: 'Cả lớp' }, { value: 'some', label: 'Chọn từng em' }]} />
          {!all ? (
            <div className="tc-pickstudents">
              {students.map((s) => (
                <button key={s.id} type="button" aria-pressed={picked.includes(s.id)} onClick={() => setPicked((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))}>
                  <Avatar mascot={s.avatarMascot} color={s.avatarColor} size={26} /> {s.name}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="tc-grid2 tc-grid2--tight tc-grid2--dates">
          <Field label="Mở lúc"><DateInput className="tc-input" type="datetime-local" value={openAt} onChange={(e) => setOpenAt(e.target.value)} /></Field>
          <Field label="Hạn nộp (để trống = không hạn)"><DateInput className="tc-input" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} aria-label="Hạn nộp" /></Field>
        </div>
        <LateField value={late} onChange={setLate} />
        {isPack ? <QPackSettingsFields value={qs} onChange={setQs} /> : null}
        {isPack ? (
          <div className="tc-row tc-wrap">
            <Btn size="sm" icon="book" onClick={() => setReadingOpen(true)} data-testid="assign-edit-reading">Cách cho em đọc…</Btn>
            <span className="tc-small tc-muted">Bài có bài đọc: chọn cách đọc cho cả lớp, nhóm riêng, giữ cách đọc trong hồ sơ em (lưu ngay).</span>
          </div>
        ) : null}
        {readingOpen ? <ReadingModeDialog assignmentId={a.id} title={a.title} students={readingStudents(students.filter((s) => all || picked.includes(s.id)))} onClose={() => setReadingOpen(false)} /> : null}
        {dueProblem(openAt, dueAt) ? <p className="tc-small tc-warn" role="alert" data-testid="due-problem">{dueProblem(openAt, dueAt)}</p> : null}
        <ErrorNote error={save.error} />
      </div>
    </Dialog>
  );
}
