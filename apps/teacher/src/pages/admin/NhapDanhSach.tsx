/** Quản trị → Tài khoản: nhập học sinh nhiều lớp, nhập giáo viên từ Excel; tải danh sách về (docs/QUAN_LI_TAI_KHOAN.md). */
import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccountSlip, ClassInfo, DataSource, SchoolUser } from '@openedu/contracts';
import { bridge, getSchoolSource, useClasses, useDataSource, useSchoolUsers } from '@openedu/data';
import { Btn, ErrorNote, Loading, PageHead } from '../../components/common';
import { cx } from '../../lib/format';
import { downloadBytes, todayStamp } from '../itembank/lib';

export interface ImportResult { slips: AccountSlip[]; title: string; note: string; warn?: boolean }

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'vi', { numeric: true });

/** Học sinh của mọi lớp (kèm mã học sinh), từng nhóm 5 lớp một. */
async function allStudents(ds: DataSource, classes: ClassInfo[]): Promise<bridge.RosterStudent[]> {
  const out: bridge.RosterStudent[] = [];
  for (let i = 0; i < classes.length; i += 5) {
    const part = classes.slice(i, i + 5);
    const lists = await Promise.all(part.map((c) => ds.listStudents(c.id)));
    lists.forEach((l, k) => l.forEach((s) => out.push({ id: s.id, name: s.name, classId: part[k]!.id, className: part[k]!.name, ...(s.externalCode ? { externalCode: s.externalCode } : {}), ...(s.username ? { username: s.username } : {}) })));
  }
  return out;
}

export async function downloadStudentList(ds: DataSource, classes: ClassInfo[]): Promise<void> {
  const list = await allStudents(ds, classes);
  downloadBytes(bridge.studentListXlsx([...classes].sort(byName).map((c) => ({ name: c.name, students: list.filter((s) => s.classId === c.id) }))), `danh-sach-hoc-sinh-${todayStamp()}.xlsx`, XLSX);
}
export function downloadTeacherList(users: SchoolUser[], classes: ClassInfo[]): void {
  const name = (id: string) => classes.find((c) => c.id === id)?.name;
  const names = (ids: string[] | undefined) => (ids ?? []).map(name).filter((x): x is string => !!x);
  downloadBytes(bridge.teacherListXlsx(users.filter((u) => u.role === 'teacher').map((u) => ({ name: u.name, username: u.username, homeroom: names(u.classIds), coTeach: names(u.coClassIds) }))), `danh-sach-giao-vien-${todayStamp()}.xlsx`, XLSX);
}

function FileStep({ title, steps, template, templateName, busy, error, onFile }: { title: string; steps: string[]; template: () => Uint8Array; templateName: string; busy: boolean; error: string; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <section className="tc-card nh-pick">
      <h2>{title}</h2>
      <ol className="nh-steps">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <div className="tc-row tc-wrap">
        <Btn icon="download" onClick={() => downloadBytes(template(), templateName, XLSX)} data-testid="nh-template">Tải tệp mẫu</Btn>
        <input ref={ref} type="file" accept=".xlsx,.xls,.xlsm" hidden data-testid="nh-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
        <Btn kind="primary" icon="upload" disabled={busy} onClick={() => ref.current?.click()}>{busy ? 'Đang đọc tệp…' : 'Chọn tệp Excel'}</Btn>
      </div>
      {error ? <div className="tc-alert tc-alert--error" role="alert"><span>{error}</span></div> : null}
    </section>
  );
}

/** Mở tệp: đọc, báo lỗi dễ hiểu. */
function useExcel<T>(read: (b: Uint8Array) => T) {
  const [file, setFile] = useState<{ name: string; rows: T } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const open = async (f: File) => {
    setBusy(true); setError('');
    try {
      if (f.size > 20 * 1024 * 1024) throw new Error('Tệp lớn hơn 20 MB. Thầy/cô kiểm tra lại có đúng tệp không.');
      setFile({ name: f.name, rows: read(new Uint8Array(await f.arrayBuffer())) });
    } catch (e) { setError(why(e)); } finally { setBusy(false); }
  };
  return { file, error, busy, open, clear: () => setFile(null) };
}

/* ============================ học sinh ============================ */

const STATE: Record<bridge.RosterState, { label: string; tone: string }> = {
  new: { label: 'Em mới', tone: '' },
  same: { label: 'Đã có', tone: 'tc-chip--ok' },
  code: { label: 'Đã có, ghi thêm mã', tone: 'tc-chip--ok' },
  elsewhere: { label: 'Đang ở lớp khác', tone: 'tc-chip--warn' },
  unsure: { label: 'Có thể trùng', tone: 'tc-chip--warn' },
  twice: { label: 'Trùng dòng trên', tone: 'tc-chip--warn' },
};
type Act = 'create' | 'code' | 'move' | 'skip';
const DEFAULT_ACT: Record<bridge.RosterState, Act> = { new: 'create', same: 'skip', code: 'code', elsewhere: 'skip', unsure: 'skip', twice: 'skip' };
const NEW = '+';
const SKIP = '-';

export function ImportStudents({ onBack, onDone }: { onBack: () => void; onDone: (r: ImportResult) => void }) {
  const ds = useDataSource();
  const qc = useQueryClient();
  const classesQ = useClasses();
  const classes = useMemo(() => [...(classesQ.data ?? [])].sort(byName), [classesQ.data]);
  const users = useSchoolUsers();
  const x = useExcel(bridge.readRoster);
  // Học sinh của mọi lớp: chỉ tải khi đã chọn tệp.
  const have = useQuery({ queryKey: ['students', 'ca-truong', classes.map((c) => c.id)], queryFn: () => allStudents(ds, classes), enabled: !!x.file && classesQ.isSuccess, staleTime: 0 });
  const [target, setTarget] = useState<Record<string, string>>({});
  const [acts, setActs] = useState<Record<string, Act>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [run, setRun] = useState<{ done: number; total: number; what: string } | null>(null);
  const [error, setError] = useState('');

  const students = useMemo(() => {
    const homeless = (users.data ?? []).filter((u) => u.role === 'student' && !u.classId).map((u) => ({ id: u.id, name: u.name, ...(u.username ? { username: u.username } : {}) }));
    return [...(have.data ?? []), ...homeless];
  }, [have.data, users.data]);
  const groups = useMemo(() => (x.file ? bridge.planRoster(x.file.rows, classes, students, target) : []), [x.file, classes, students, target]);
  /** Nhóm sẽ vào đâu: mã lớp, NEW = tạo lớp, SKIP = bỏ qua. */
  const goes = (g: bridge.RosterGroup): string => target[g.id] ?? g.classId ?? (bridge.gradeOfClassName(g.className) ? NEW : SKIP);
  const act = (g: bridge.RosterGroup, r: bridge.RosterItem): Act => (goes(g) === SKIP ? 'skip' : acts[r.key] ?? DEFAULT_ACT[r.state]);
  const pick = (g: bridge.RosterGroup, a: Act) => g.rows.filter((r) => act(g, r) === a);
  const total = (a: Act) => groups.reduce((n, g) => n + pick(g, a).length, 0);
  const [nNew, nCode, nMove] = [total('create'), total('code'), total('move')];
  const newClasses = groups.filter((g) => goes(g) === NEW && g.rows.some((r) => act(g, r) !== 'skip'));
  const className = (id?: string) => classes.find((c) => c.id === id)?.name;

  const go = async () => {
    setError('');
    const slips: AccountSlip[] = [];
    const notes: string[] = [];
    let warn = false;
    const totalWork = nNew;
    let base = 0;
    const school = getSchoolSource(ds);
    const br = bridge.getBridgeSource(ds);
    setRun({ done: 0, total: totalWork, what: 'Đang chuẩn bị…' });
    for (const g of groups) {
      const make = pick(g, 'create'); const code = pick(g, 'code'); const move = pick(g, 'move');
      if (!make.length && !code.length && !move.length) continue;
      const label = `lớp ${className(goes(g)) ?? g.className}`;
      try {
        let classId = goes(g);
        if (classId === NEW) {
          setRun({ done: base, total: totalWork, what: `Đang tạo ${label}…` });
          classId = (await school.saveClass({ name: g.className.replace(/\s+/g, '').toUpperCase(), grade: bridge.gradeOfClassName(g.className)! })).id;
        }
        if (move.length) await school.moveStudents(move.map((r) => r.student!.id), classId);
        const codes = [...code, ...move].filter((r) => r.code && r.student?.externalCode !== r.code);
        if (codes.length) await br.setExternalIds(classId, codes.map((r) => ({ studentId: r.student!.id, externalCode: r.code })));
        if (make.length) {
          setRun({ done: base, total: totalWork, what: `Đang tạo tài khoản ${label}…` });
          slips.push(...await br.createStudents(classId, make.map((r) => ({ name: r.name, ...(r.code ? { externalCode: r.code } : {}) })), (n) => setRun({ done: base + n, total: totalWork, what: `Đang tạo tài khoản ${label}…` })));
          base += make.length;
        }
      } catch (e) {
        if (e instanceof bridge.PartialCreateError) slips.push(...e.slips);
        warn = true;
        // Dừng ở lớp lỗi: các lớp sau thường cũng lỗi như vậy (mất mạng, hết phiên).
        notes.push(`Dừng ở ${label}. ${why(e)} Nhập lại tệp này: em nào đã có tài khoản sẽ được nhận ra, không tạo trùng.`);
        break;
      }
    }
    void qc.invalidateQueries();
    setRun(null);
    if (!slips.length && warn) { setError(notes.join(' ')); return; }
    const sum = [slips.length ? `tạo ${slips.length} tài khoản` : '', !warn && newClasses.length ? `mở ${newClasses.length} lớp mới` : '', !warn && nCode ? `ghi mã cho ${nCode} em` : '', !warn && nMove ? `chuyển lớp ${nMove} em` : ''].filter(Boolean).join(', ');
    onDone({ slips, title: `tai-khoan-hoc-sinh-${todayStamp()}`, note: [sum ? `Đã ${sum}.` : '', ...notes].filter(Boolean).join(' '), warn });
  };

  const head = <PageHead title="Nhập học sinh từ Excel" sub="Một tệp cho nhiều lớp. App tạo tài khoản cho em mới, em đã có thì giữ nguyên." actions={<Btn icon="back" disabled={!!run} onClick={onBack}>Về danh sách tài khoản</Btn>} />;
  if (!x.file) {
    return (
      <div className="tc-page ad-page nh">
        {head}
        <FileStep title="Chọn tệp danh sách" busy={x.busy} error={x.error} onFile={(f) => { setTarget({}); setActs({}); setOpen({}); setError(''); void x.open(f); }}
          template={() => bridge.studentTemplateXlsx()} templateName="mau-danh-sach-hoc-sinh.xlsx"
          steps={['Tải tệp mẫu rồi điền, hoặc dùng luôn danh sách của trường, tệp xuất từ VnEdu. Cần cột “Họ và tên” và “Lớp”; nên có “Mã học sinh”.', 'Mỗi lớp một trang tính (đặt tên 5A1, 5A2…) cũng được.', 'Xem trước theo từng lớp rồi mới tạo. Tạo xong thì in phiếu tài khoản.']} />
      </div>
    );
  }
  const ready = classesQ.isSuccess && have.isSuccess && users.isSuccess;
  return (
    <div className="tc-page ad-page nh">
      {head}
      <div className="tc-alert tc-alert--info"><span><b>{x.file.name}</b> · {x.file.rows.length} học sinh · {groups.filter((g) => g.id).length} lớp</span><Btn size="sm" disabled={!!run} onClick={x.clear}>Chọn tệp khác</Btn></div>
      <ErrorNote error={have.error ?? users.error ?? classesQ.error} onRetry={() => { void have.refetch(); void users.refetch(); void classesQ.refetch(); }} />
      {!ready ? (have.isError || users.isError || classesQ.isError ? null : <Loading />) : (
        <>
          {groups.map((g) => {
            const at = goes(g);
            const review = at === SKIP ? [] : g.rows.filter((r) => ['elsewhere', 'unsure', 'twice'].includes(r.state));
            const show = open[g.id] ?? (review.length > 0);
            const canNew = !!bridge.gradeOfClassName(g.className) && !classes.some((c) => bridge.classKey(c.name) === g.id);
            return (
              <section key={g.id} className={cx('tc-card nh-group', at === SKIP && 'is-off')} data-testid={`nh-lop-${g.id || 'khong'}`}>
                <header className="nh-group__head">
                  <h2>{g.className ? `Lớp ${g.className}` : 'Chưa ghi lớp'} <span className="tc-muted">{g.rows.length} em</span></h2>
                  <label className="tc-row tc-small nh-group__to">Nhập vào
                    <select className="tc-input tc-input--sm" disabled={!!run} value={at} onChange={(e) => { const v = e.target.value; setTarget((t) => { const n = { ...t }; if (v === NEW) delete n[g.id]; else n[g.id] = v; return n; }); }} aria-label={`Nhập nhóm ${g.className || 'chưa ghi lớp'} vào`}>
                      {canNew ? <option value={NEW}>Lớp mới {g.className}</option> : null}
                      {classes.map((c) => <option key={c.id} value={c.id}>Lớp {c.name}</option>)}
                      <option value={SKIP}>{g.className || classes.length ? 'Không nhập nhóm này' : 'Chưa có lớp nào'}</option>
                    </select>
                  </label>
                  <span className="tc-row tc-wrap nh-group__sum">
                    {pick(g, 'create').length ? <span className="tc-chip" data-testid="nh-new">Tạo mới {pick(g, 'create').length}</span> : null}
                    {g.rows.filter((r) => r.state === 'same' || r.state === 'code').length ? <span className="tc-chip tc-chip--ok">Đã có {g.rows.filter((r) => r.state === 'same' || r.state === 'code').length}</span> : null}
                    {review.length ? <span className="tc-chip tc-chip--warn">Cần xem {review.length}</span> : null}
                  </span>
                  <Btn size="sm" kind="ghost" aria-expanded={show} onClick={() => setOpen((o) => ({ ...o, [g.id]: !show }))}>{show ? 'Thu gọn' : 'Xem từng em'}</Btn>
                </header>
                {show ? (
                  <div className="tc-tablewrap nh-scroll">
                    <table className="tc-table ad-table">
                      <thead><tr><th>Dòng</th><th>Họ và tên</th><th>Mã học sinh</th><th>Kết quả</th><th>Việc sẽ làm</th></tr></thead>
                      <tbody>
                        {[...review, ...g.rows.filter((r) => !review.includes(r))].map((r) => (
                          <tr key={r.key}>
                            <td>{r.line}</td><td>{r.name}</td><td>{r.code || <span className="tc-muted">–</span>}</td>
                            <td>
                              <span className={cx('tc-chip', STATE[r.state].tone)}>{r.state === 'elsewhere' ? (r.student?.classId ? `Đang ở lớp ${className(r.student.classId) ?? 'khác'}` : 'Đang chưa có lớp') : STATE[r.state].label}</span>
                              {r.state === 'unsure' && r.student ? <span className="tc-small tc-muted"> giống {r.student.name}{r.student.externalCode ? `, mã ${r.student.externalCode}` : ''}</span> : null}
                              {r.namesake ? <span className="tc-small tc-muted"> cùng tên một em lớp {className(r.namesake.classId) ?? 'khác'}</span> : null}
                            </td>
                            <td>
                              {r.state === 'same' ? <span className="tc-muted">Giữ nguyên</span> : (
                                <select className="tc-input tc-input--sm" disabled={!!run || at === SKIP} value={act(g, r)} onChange={(e) => setActs((a) => ({ ...a, [r.key]: e.target.value as Act }))} aria-label={`Việc sẽ làm với ${r.name}, dòng ${r.line}`}>
                                  {r.state === 'code' ? <option value="code">Ghi mã học sinh</option> : null}
                                  {r.state === 'elsewhere' ? <option value="move">Chuyển sang lớp này</option> : null}
                                  {r.state !== 'code' ? <option value="create">Tạo tài khoản mới</option> : null}
                                  <option value="skip">Bỏ qua</option>
                                </select>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </section>
            );
          })}
          <div className="tc-card nh-go">
            {error ? <div className="tc-alert tc-alert--error" role="alert"><span>{error}</span></div> : null}
            {run ? (
              <div className="nh-run" role="status"><span>{run.what}{run.total ? ` ${run.done}/${run.total} em` : ''}</span><progress max={run.total || 1} value={run.done} /><span className="tc-small tc-muted">Giữ trang này mở tới khi xong.</span></div>
            ) : (
              <>
                <p data-testid="nh-sum">{nNew || nCode || nMove
                  ? <>Sẽ {[nNew ? `tạo ${nNew} tài khoản` : '', newClasses.length ? `mở ${newClasses.length} lớp mới (${newClasses.map((g) => g.className).join(', ')})` : '', nCode ? `ghi mã cho ${nCode} em` : '', nMove ? `chuyển lớp ${nMove} em` : ''].filter(Boolean).join(', ')}.{nNew > 60 ? ' Tạo nhiều tài khoản mất vài phút.' : ''}</>
                  : 'Không có gì để nhập: các em trong tệp đều đã có, hoặc đang được bỏ qua.'}</p>
                <Btn kind="primary" icon="check" disabled={!nNew && !nCode && !nMove} onClick={() => void go()} data-testid="nh-go">{nNew ? `Tạo ${nNew} tài khoản` : 'Cập nhật'}</Btn>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ============================ giáo viên ============================ */

const T_STATE: Record<bridge.TeacherState, { label: string; tone: string }> = {
  new: { label: 'Tạo tài khoản', tone: '' },
  same: { label: 'Đã có, giữ nguyên', tone: 'tc-chip--ok' },
  unsure: { label: 'Cùng tên một thầy cô đã có', tone: 'tc-chip--warn' },
  taken: { label: 'Tên đăng nhập đã có người dùng', tone: 'tc-chip--warn' },
  twice: { label: 'Trùng dòng trên', tone: 'tc-chip--warn' },
};

export function ImportTeachers({ onBack, onDone }: { onBack: () => void; onDone: (r: ImportResult) => void }) {
  const ds = useDataSource();
  const qc = useQueryClient();
  const classesQ = useClasses();
  const users = useSchoolUsers();
  const x = useExcel(bridge.readTeachers);
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [run, setRun] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const plan = useMemo(() => {
    const all = users.data ?? [];
    return x.file ? bridge.planTeachers(x.file.rows, all.filter((u) => u.role !== 'student' && u.role !== 'parent'), all.map((u) => u.username ?? '').filter(Boolean), classesQ.data ?? []) : [];
  }, [x.file, users.data, classesQ.data]);
  /** Tích sẵn thầy cô mới; người cùng tên với tài khoản đã có thì để quản trị tự tích. */
  const on = (t: bridge.TeacherItem) => (t.state === 'new' || t.state === 'unsure') && !(off[t.key] ?? t.state === 'unsure');
  const make = plan.filter(on);

  const go = async () => {
    setError('');
    const school = getSchoolSource(ds);
    const slips: AccountSlip[] = [];
    const notes: string[] = [];
    let assigned = 0;
    let warn = false;
    for (const t of make) {
      setRun({ done: slips.length, total: make.length });
      try {
        const slip = await school.createTeacher({ name: t.name, ...(t.username ? { username: t.username } : {}) });
        slips.push(slip);
        const h = t.homeroom;
        if (h && (h.kind === 'assign' || h.kind === 'create')) {
          const cls = h.kind === 'assign' ? classesQ.data?.find((c) => c.id === h.classId) : undefined;
          try {
            await school.saveClass(cls ? { id: cls.id, name: cls.name, grade: cls.grade, teacherId: slip.userId } : { name: h.name, grade: h.grade!, teacherId: slip.userId });
            assigned++;
          } catch (e) { warn = true; notes.push(`Chưa giao được lớp ${h.name} cho ${t.name}: ${why(e)}`); }
        }
      } catch (e) {
        warn = true;
        notes.push(`Dừng ở ${t.name}. ${why(e)} Nhập lại tệp này: thầy cô đã có tài khoản sẽ được nhận ra.`);
        break;
      }
    }
    void qc.invalidateQueries();
    setRun(null);
    if (!slips.length) { setError(notes.join(' ') || 'Chưa tạo được tài khoản nào.'); return; }
    onDone({ slips, title: `tai-khoan-giao-vien-${todayStamp()}`, note: [`Đã tạo ${slips.length} tài khoản giáo viên${assigned ? `, giao ${assigned} lớp chủ nhiệm` : ''}.`, ...notes].join(' '), warn });
  };

  const ready = users.isSuccess && classesQ.isSuccess;
  return (
    <div className="tc-page ad-page nh">
      <PageHead title="Nhập giáo viên từ Excel" sub="Tạo tài khoản và giao lớp chủ nhiệm cho nhiều thầy cô một lúc." actions={<Btn icon="back" disabled={!!run} onClick={onBack}>Về danh sách tài khoản</Btn>} />
      {!x.file ? (
        <FileStep title="Chọn tệp danh sách" busy={x.busy} error={x.error} onFile={(f) => { setOff({}); setError(''); void x.open(f); }}
          template={bridge.teacherTemplateXlsx} templateName="mau-danh-sach-giao-vien.xlsx"
          steps={['Tải tệp mẫu rồi điền. Chỉ cột “Họ và tên” là bắt buộc.', 'Cột “Lớp chủ nhiệm”: lớp chưa có thì được tạo mới, lớp đã có chủ nhiệm thì giữ nguyên.', 'Xem trước rồi tạo, sau đó in phiếu có mật khẩu tạm cho từng thầy cô.']} />
      ) : (
        <>
          <div className="tc-alert tc-alert--info"><span><b>{x.file.name}</b> · {x.file.rows.length} thầy cô</span><Btn size="sm" disabled={!!run} onClick={x.clear}>Chọn tệp khác</Btn></div>
          <ErrorNote error={users.error ?? classesQ.error} onRetry={() => { void users.refetch(); void classesQ.refetch(); }} />
          {!ready ? (users.isError || classesQ.isError ? null : <Loading />) : (
            <section className="tc-card tc-card--flush">
              <div className="tc-tablewrap nh-scroll">
                <table className="tc-table ad-table">
                  <thead><tr><th className="ad-pick" /><th>Họ và tên</th><th>Tên đăng nhập</th><th>Việc sẽ làm</th><th>Lớp chủ nhiệm</th></tr></thead>
                  <tbody>
                    {plan.map((t) => (
                      <tr key={t.key}>
                        <td className="ad-pick">{t.state === 'new' || t.state === 'unsure' ? <input type="checkbox" disabled={!!run} checked={on(t)} onChange={() => setOff((o) => ({ ...o, [t.key]: on(t) }))} aria-label={`Tạo tài khoản cho ${t.name}`} /> : null}</td>
                        <td>{t.name}</td>
                        <td>{t.username ? <code className="ad-code">{t.username}</code> : <span className="tc-muted">tự đặt</span>}</td>
                        <td><span className={cx('tc-chip', T_STATE[t.state].tone)}>{t.state === 'new' && !on(t) ? 'Bỏ qua' : t.state === 'unsure' && on(t) ? 'Vẫn tạo tài khoản mới' : T_STATE[t.state].label}</span></td>
                        <td>{!t.homeroom ? <span className="tc-muted">{t.className || '–'}</span> : t.homeroom.kind === 'assign' ? `Giao lớp ${t.homeroom.name}` : t.homeroom.kind === 'create' ? `Mở lớp mới ${t.homeroom.name}`
                          : <span className="tc-warn">{t.homeroom.kind === 'has' ? `Lớp ${t.homeroom.name} đã có chủ nhiệm` : `Không rõ lớp “${t.homeroom.name}”`}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="nh-go nh-go--in">
                {error ? <div className="tc-alert tc-alert--error" role="alert"><span>{error}</span></div> : null}
                {run ? <div className="nh-run" role="status"><span>Đang tạo {run.done}/{run.total}…</span><progress max={run.total} value={run.done} /><span className="tc-small tc-muted">Giữ trang này mở tới khi xong.</span></div>
                  : <><p data-testid="nh-sum">{make.length ? `Sẽ tạo ${make.length} tài khoản giáo viên.` : 'Không có tài khoản nào cần tạo.'}</p><Btn kind="primary" icon="check" disabled={!make.length} onClick={() => void go()} data-testid="nh-go">{make.length ? `Tạo ${make.length} tài khoản` : 'Tạo tài khoản'}</Btn></>}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
