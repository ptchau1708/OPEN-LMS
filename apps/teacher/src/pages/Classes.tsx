import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { mascotName, rankMap, rankState, sortByVnName, type ClassMascot, type NameOrder, type Profile } from '@openedu/contracts';
import type { AccountSlip, LoginCard } from '@openedu/contracts';
import { foldVietnamese, generateStudentAccounts, parseNameList, useBulkCreateStudents, useClassMascots, useDataSource, useRemovedStudents, useRestoreToClass, useSchoolUsers, useSite, useStudents } from '@openedu/data';
import { DressedMascot } from '@openedu/ui';
import { useClasses } from '../lib/focusGrade';
import { Avatar, Btn, Dialog, Empty, ErrorNote, Field, Loading, PageHead, Seg } from '../components/common';
import { SlipSheet } from './admin/Slips';
import { LoginCardsDialog, LoginCardSheet } from './admin/The';
import { RenameStudentDialog, ResetPasswordDialog } from './admin/util';
import { RemovedStudentsDialog, RemoveStudentsDialog } from './lop/XoaHocSinh';
import { canPersistTeams, defaultTeams, MAX_TEAMS, MIN_TEAMS, persistTeams, TEAM_COLORS, teamsFor, useTeamsStore, type TeamDef } from '../lib/teams';
import { cx } from '../lib/format';
import '../styles/linh-vat.css';

const LinhVatDialog = lazy(() => import('./lop/LinhVat').then((m) => ({ default: m.LinhVatDialog })));

/** Cách xếp tên nhớ theo máy. */
const ORDER_KEY = 'oe.lop.xep-ten';
const readOrder = (): NameOrder => { try { return localStorage.getItem(ORDER_KEY) === 'ho' ? 'ho' : 'ten'; } catch { return 'ten'; } };

export default function Classes({ user }: { user: Profile }) {
  const ds = useDataSource();
  const [params, setParams] = useSearchParams();
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  const classId = params.get('c') ?? classes.data?.[0]?.id;
  const cls = classes.data?.find((c) => c.id === classId);
  const students = useStudents(cls?.id);
  const local = useTeamsStore((s) => s.byClass);
  const setLocal = useTeamsStore((s) => s.set);
  const [teams, setTeams] = useState<TeamDef[]>([]);
  const [brush, setBrush] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const persist = canPersistTeams(ds);
  const bulk = useBulkCreateStudents();
  const [resetFor, setResetFor] = useState<{ id: string; name: string } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string; username?: string } | null>(null);
  const allUsers = useSchoolUsers();
  const [addOpen, setAddOpen] = useState(false);
  const [paste, setPaste] = useState('');
  const [slips, setSlips] = useState<{ list: AccountSlip[]; title: string } | null>(null);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [cards, setCards] = useState<LoginCard[] | null>(null);
  const [order, setOrder] = useState<NameOrder>(readOrder);
  const [find, setFind] = useState('');
  const [mascotFor, setMascotFor] = useState<{ id: string; name: string } | null>(null);
  const mascots = useClassMascots(cls?.id).data;
  const ranks = rankMap(useSite().ranks);
  /** Việc cấp tài khoản: chỉ giáo viên chủ nhiệm và quản trị. */
  const mine = user.role === 'admin' || cls?.teacherId === user.id;
  /** Xoá khỏi lớp: em đang hỏi, em vừa xoá (để hoàn tác), danh sách đã xoá. */
  const [removing, setRemoving] = useState<{ id: string; name: string }[] | null>(null);
  const [gone, setGone] = useState<{ classId: string; ids: string[]; text: string } | null>(null);
  const [binOpen, setBinOpen] = useState(false);
  const bin = useRemovedStudents(mine ? cls?.id : undefined).data ?? [];
  const undo = useRestoreToClass();
  const names = useMemo(() => parseNameList(paste), [paste]);
  const preview = useMemo(() => (cls ? generateStudentAccounts(names, cls.name, (allUsers.data ?? []).map((u) => u.username ?? ''), (students.data?.length ?? 0) + 1) : []), [names, cls, allUsers.data, students.data]);

  useEffect(() => {
    if (!cls) return;
    const t = teamsFor(cls, local);
    const base = t.length ? t : defaultTeams(4, `t-${cls.id}`);
    const padded = base.length >= 4 ? base : [...base, ...defaultTeams(4, `t-${cls.id}-x`).slice(base.length)];
    setTeams(padded);
    setBrush(padded[0]?.id ?? null);
    setMsg('');
    setPicked(new Set());
    setFind('');
    setGone(null);
    // chỉ nạp lại khi đổi lớp
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cls?.id]);

  const teamOf = useMemo(() => { const m: Record<string, TeamDef> = {}; teams.forEach((t) => t.studentIds.forEach((id) => (m[id] = t))); return m; }, [teams]);
  const edit = (next: TeamDef[]) => { setTeams(next); setMsg(''); };
  const tap = (sid: string) => {
    if (!brush) return;
    const cur = teamOf[sid];
    edit(teams.map((t) => ({ ...t, studentIds: t.studentIds.filter((x) => x !== sid).concat(t.id === brush && cur?.id !== brush ? [sid] : []) })));
  };
  const count = Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, teams.length));
  const setCount = (n: number) => {
    if (!cls) return;
    if (n <= teams.length) { edit(teams.slice(0, n)); if (brush && !teams.slice(0, n).some((t) => t.id === brush)) setBrush(teams[0]?.id ?? null); }
    else {
      const used = new Set(teams.map((t) => t.id));
      const extra = defaultTeams(n, `t-${cls.id}-y`).slice(teams.length).map((t, k) => (used.has(t.id) ? { ...t, id: `${t.id}-${Date.now()}-${k}` } : t));
      edit([...teams, ...extra]);
    }
  };
  /** Chọn nhiều em rồi xếp cùng lúc vào một tổ (hoặc bỏ khỏi tổ). */
  const togglePick = (sid: string) => setPicked((p) => { const n = new Set(p); if (n.has(sid)) n.delete(sid); else n.add(sid); return n; });
  const moveMany = (teamId: string | null) => {
    const ids = picked;
    edit(teams.map((t) => ({ ...t, studentIds: t.studentIds.filter((x) => !ids.has(x)).concat(t.id === teamId ? Array.from(ids) : []) })));
    setPicked(new Set());
  };
  const roster = useMemo(() => sortByVnName(students.data ?? [], order), [students.data, order]);
  const needle = foldVietnamese(find);
  const shown = needle ? roster.filter((s) => foldVietnamese(`${s.name} ${s.username ?? ''}`).includes(needle)) : roster;
  const sortBy = (o: NameOrder) => { setOrder(o); try { localStorage.setItem(ORDER_KEY, o); } catch { /* máy không cho lưu */ } };
  const pet = useMemo(() => new Map((mascots ?? []).map((m): [string, ClassMascot] => [m.userId, m])), [mascots]);
  /** "Chọn tất cả" chỉ tính các em đang hiện khi đang tìm; em đã chọn trước đó vẫn giữ. */
  const shownPicked = shown.filter((s) => picked.has(s.id)).length;
  const pickShown = (on: boolean) => setPicked((p) => { const n = new Set(p); for (const s of shown) if (on) n.add(s.id); else n.delete(s.id); return n; });
  const unassigned = roster.filter((s) => !teamOf[s.id]).map((s) => s.id);
  const autoSplit = () => {
    const ids = (students.data ?? []).map((s) => s.id);
    edit(teams.map((t, i) => ({ ...t, studentIds: ids.filter((_, j) => j % teams.length === i) })));
  };
  const saveTeams = async () => {
    if (!cls) return;
    setLocal(cls.id, teams);
    if (persist) {
      try { await persistTeams(ds, cls, teams); setMsg('Đã lưu tổ vào dữ liệu lớp.'); } catch (e) { setMsg(e instanceof Error ? e.message : 'Không lưu được.'); }
    } else setMsg('Đã lưu tổ trên máy này. Khi mở lớp trực tiếp, chọn “Chia đội → Theo tổ của lớp” để dùng.');
  };

  /** Sửa danh sách em trong tổ ở cả bản đang mở lẫn bản lưu trên máy này. */
  const patchTeams = (fix: (t: TeamDef) => TeamDef) => {
    setTeams((x) => x.map(fix));
    if (cls && local[cls.id]) setLocal(cls.id, local[cls.id].map(fix));
  };
  const removed = (who: { id: string; name: string }[]) => {
    const ids = new Set(who.map((w) => w.id));
    setRemoving(null);
    setPicked((p) => new Set([...p].filter((x) => !ids.has(x))));
    patchTeams((t) => ({ ...t, studentIds: t.studentIds.filter((x) => !ids.has(x)) }));
    undo.reset();
    if (cls) setGone({ classId: cls.id, ids: [...ids], text: `Đã xoá ${who.length === 1 ? who[0].name : `${who.length} em`} khỏi lớp ${cls.name}.` });
  };
  const broughtBack = (rows: { id: string; teamId?: string }[]) => {
    const ids = new Set(rows.map((r) => r.id));
    patchTeams((t) => ({ ...t, studentIds: [...t.studentIds.filter((x) => !ids.has(x)), ...rows.filter((r) => r.teamId === t.id).map((r) => r.id)] }));
    setGone(null);
  };

  if (slips) return <SlipSheet slips={slips.list} title={slips.title} onBack={() => setSlips(null)} />;
  if (cards) return <LoginCardSheet cards={cards} onBack={() => setCards(null)} />;
  if (classes.isLoading) return <Loading />;
  if (!classes.data?.length) return <div className="tc-page"><Empty icon="team" title="Chưa có lớp nào" /></div>;

  return (
    <div className="tc-page">
      <PageHead title="Lớp học" sub="Danh sách học sinh và tổ thi đua dùng trong lớp trực tiếp." actions={<>
        {cls && mine ? <Btn kind="primary" icon="plus" onClick={() => setAddOpen(true)}>Thêm học sinh</Btn> : null}
        {cls && mine && roster.length ? <Btn onClick={() => setCardsOpen(true)} data-testid="roster-cards">Thẻ QR</Btn> : null}
        {cls ? <Link className="tc-btn" to={`/lop/${cls.id}/so-do`} data-testid="open-so-do">Sơ đồ lớp</Link> : null}
        {cls ? <Link className="tc-btn" to={`/lop/${cls.id}/ban-do-kien-thuc`}>Bản đồ kiến thức</Link> : null}
        <Seg label="Chọn lớp" value={cls?.id ?? ''} onChange={(v) => setParams({ c: v })} options={classes.data.map((c) => ({ value: c.id, label: `Lớp ${c.name}` }))} />
      </>} />
      {cls ? (
        <div className="tc-classes">
          <section className="tc-card">
            <header className="tc-card__head">
              <h2>Lớp {cls.name} · {students.data?.length ?? cls.studentIds.length} học sinh</h2>
              {roster.length || bin.length ? (
                <span className="tc-row tc-small">
                  {bin.length ? <Btn size="sm" kind="ghost" onClick={() => setBinOpen(true)} data-testid="roster-bin">Đã xoá ({bin.length})</Btn> : null}
                  {roster.length ? <label className="tc-row"><input type="checkbox" checked={shownPicked > 0 && shownPicked === shown.length} ref={(el) => { if (el) el.indeterminate = shownPicked > 0 && shownPicked < shown.length; }} onChange={(e) => pickShown(e.target.checked)} disabled={!shown.length} data-testid="roster-pick-all" /> {needle ? `Chọn ${shown.length} em đang hiện` : 'Chọn tất cả'}</label> : null}
                  {unassigned.length ? <Btn size="sm" kind="ghost" onClick={() => setPicked(new Set(unassigned))}>Chọn {unassigned.length} em chưa có tổ</Btn> : null}
                </span>
              ) : null}
            </header>
            {roster.length > 1 ? (
              <div className="lv-bar">
                <input className="tc-input lv-bar__find" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Tìm tên học sinh…" aria-label="Tìm học sinh trong lớp" data-testid="roster-find" />
                <span className="lv-bar__sort"><span className="tc-small tc-muted">Xếp theo</span>
                  <Seg<NameOrder> label="Xếp danh sách theo" value={order} onChange={sortBy} options={[{ value: 'ten', label: 'Tên' }, { value: 'ho', label: 'Họ' }]} /></span>
                {needle ? <span className="tc-small tc-muted" role="status">Thấy {shown.length}/{roster.length} em</span> : null}
              </div>
            ) : null}
            {gone && gone.classId === cls.id ? (
              <div className={cx('tc-alert lv-gone', undo.error ? 'tc-alert--error' : 'tc-alert--ok')} role="status" data-testid="roster-gone">
                <span>{undo.error ? `Chưa hoàn tác được. ${undo.error.message}` : gone.text}</span>
                <span className="tc-row">
                  <Btn size="sm" icon="retry" disabled={undo.isPending} onClick={() => undo.mutate({ classId: gone.classId, studentIds: gone.ids }, { onSuccess: broughtBack })} data-testid="roster-undo">{undo.isPending ? 'Đang đưa lại…' : 'Hoàn tác'}</Btn>
                  <Btn size="sm" kind="ghost" onClick={() => setGone(null)}>Đóng</Btn>
                </span>
              </div>
            ) : null}
            {picked.size > 0 && (
              <div className="tc-movebar" data-testid="team-movebar">
                <strong>Đã chọn {picked.size} em · xếp vào:</strong>
                <div className="tc-movebar__teams">
                  {teams.map((t) => <button key={t.id} type="button" className="tc-movebar__team" style={{ background: t.color }} onClick={() => moveMany(t.id)}>{t.name}</button>)}
                </div>
                <span className="tc-row">
                  <Btn size="sm" onClick={() => moveMany(null)}>Bỏ khỏi tổ</Btn>
                  <Btn size="sm" kind="ghost" onClick={() => setPicked(new Set())}>Bỏ chọn</Btn>
                  {mine ? <Btn size="sm" kind="danger" icon="trash" onClick={() => setRemoving(roster.filter((s) => picked.has(s.id)).map((s) => ({ id: s.id, name: s.name })))} data-testid="roster-remove-many">Xoá khỏi lớp</Btn> : null}
                </span>
              </div>
            )}
            {students.isLoading ? <Loading /> : !(students.data ?? []).length ? (
              <p className="tc-muted" style={{ padding: '0 16px 16px' }}>Lớp chưa có học sinh. {mine ? <>Bấm <strong>Thêm học sinh</strong> rồi dán danh sách họ tên để tạo tài khoản và in phiếu.</> : 'Giáo viên chủ nhiệm thêm học sinh vào lớp.'}</p>
            ) : (
              <ul className="tc-roster">
                {shown.map((s) => {
                  const t = teamOf[s.id];
                  const m = pet.get(s.id);
                  const rank = m ? rankState(m.stars, ranks).now : undefined;
                  return (
                    <li key={s.id} className={cx(picked.has(s.id) && 'is-picked')}>
                      <input type="checkbox" className="tc-rosterpick" checked={picked.has(s.id)} onChange={() => togglePick(s.id)} aria-label={`Chọn ${s.name}`} />
                      <button type="button" className={cx('tc-rostercard', brush && 'is-brush')} onClick={() => tap(s.id)} style={t ? { borderColor: t.color } : undefined} title={brush ? 'Chạm để xếp vào tổ đang chọn' : undefined}>
                        {m ? <span className="lv-face" style={{ background: s.avatarColor }}><DressedMascot id={m.companion} coat={m.skin} outfit={m.outfit} size={50} title="" /></span> : <Avatar mascot={s.avatarMascot} color={s.avatarColor} size={44} />}
                        <span><strong>{s.name}</strong><small className="tc-muted">{s.username} · bạn {m ? m.name ?? mascotName(m.companion) : mascotName(s.avatarMascot)}</small>{m ? <small className="tc-muted">{m.stars} sao{rank ? ` · hạng ${rank.name}` : ''}</small> : null}</span>
                        {t ? <span className="tc-teamtag" style={{ background: t.color }}>{t.name}</span> : <span className="tc-muted tc-small">Chưa có tổ</span>}
                      </button>
                      <div className="tc-rosteracts">
                        <Link className="tc-btn tc-btn--sm" to={`/hoc-sinh/${s.id}`} aria-label={`Hồ sơ ${s.name}`}>Hồ sơ</Link>
                        <Btn size="sm" onClick={() => setMascotFor({ id: s.id, name: s.name })} aria-label={`Linh vật của ${s.name}`} data-testid="roster-mascot">Linh vật</Btn>
                        {mine ? <Btn size="sm" icon="pencil" title="Sửa tên" onClick={() => setRenaming({ id: s.id, name: s.name, username: s.username })} aria-label={`Sửa tên ${s.name}`} data-testid="roster-rename" /> : null}
                        {mine ? <Btn size="sm" onClick={() => setResetFor({ id: s.id, name: s.name })} aria-label={`Cấp lại mật khẩu ${s.name}`} title="Cấp lại mật khẩu" data-testid="roster-reset-pw">Mật khẩu</Btn> : null}
                        {mine ? <Btn size="sm" icon="trash" className="lv-del" title="Xoá khỏi lớp" onClick={() => setRemoving([{ id: s.id, name: s.name }])} aria-label={`Xoá ${s.name} khỏi lớp`} data-testid="roster-remove" /> : null}
                      </div>
                    </li>
                  );
                })}
                {!shown.length ? <li className="tc-muted">Không có em nào khớp “{find.trim()}”.</li> : null}
              </ul>
            )}
          </section>

          <section className="tc-card tc-stack">
            <header className="tc-card__head">
              <h2>Tổ thi đua</h2>
              <label className="tc-row tc-small">Số tổ
                <select className="tc-input tc-input--sm" value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="Số tổ" data-testid="team-count">
                  {Array.from({ length: MAX_TEAMS - MIN_TEAMS + 1 }, (_, i) => i + MIN_TEAMS).map((n) => <option key={n} value={n}>{n} tổ</option>)}
                </select>
              </label>
            </header>
            <p className="tc-muted tc-small">Chọn một tổ rồi chạm vào học sinh để xếp vào (chạm lần nữa để bỏ ra). Muốn xếp nhiều em một lúc: tích ô bên trái tên các em rồi chọn tổ ở thanh phía trên danh sách.</p>
            {teams.map((t, i) => (
              <div key={t.id} className={cx('tc-teamed', brush === t.id && 'is-brush')} style={{ borderLeftColor: t.color }}>
                <div className="tc-row">
                  <input type="radio" name="brush" checked={brush === t.id} onChange={() => setBrush(t.id)} aria-label={`Chọn ${t.name} để xếp học sinh`} />
                  <input className="tc-input" value={t.name} onChange={(e) => edit(teams.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} aria-label="Tên tổ" />
                </div>
                <div className="tc-swatches" role="group" aria-label="Màu tổ">
                  {TEAM_COLORS.map((c) => <button key={c} type="button" aria-pressed={t.color === c} aria-label={`Màu ${c}`} style={{ background: c }} onClick={() => edit(teams.map((x, j) => (j === i ? { ...x, color: c } : x)))} />)}
                </div>
                <div className="tc-chips">
                  {t.studentIds.map((id) => { const s = students.data?.find((x) => x.id === id); return s ? <span key={id} className="tc-chip tc-chip--student"><Avatar mascot={s.avatarMascot} color={s.avatarColor} size={18} />{s.name}</span> : null; })}
                  {!t.studentIds.length ? <span className="tc-muted tc-small">Chưa có thành viên</span> : null}
                </div>
              </div>
            ))}
            <div className="tc-row tc-wrap">
              <Btn onClick={autoSplit}>Chia đều tự động</Btn>
              <Btn kind="primary" onClick={() => void saveTeams()}>Lưu tổ</Btn>
            </div>
            {msg ? <div className="tc-alert tc-alert--ok"><span>{msg}</span></div> : null}
            {!persist ? <p className="tc-muted tc-small">Nguồn dữ liệu hiện chưa có chức năng lưu lớp, nên tổ được lưu trên trình duyệt này và gửi vào phiên trực tiếp bằng lệnh chia đội.</p> : null}
          </section>
        </div>
      ) : null}
      {cardsOpen && cls ? <LoginCardsDialog cls={cls} students={roster} onClose={() => setCardsOpen(false)} onIssued={(list) => { setCardsOpen(false); setCards(list); }} /> : null}
      {mascotFor ? <Suspense fallback={null}><LinhVatDialog who={mascotFor} onClose={() => setMascotFor(null)} /></Suspense> : null}
      {removing && cls ? <RemoveStudentsDialog cls={cls} who={removing} admin={user.role === 'admin'} onClose={() => setRemoving(null)} onDone={removed} /> : null}
      {binOpen && cls ? <RemovedStudentsDialog cls={cls} list={bin} onClose={() => setBinOpen(false)} onBack={broughtBack} /> : null}
      {renaming ? <RenameStudentDialog who={renaming} onClose={() => setRenaming(null)} /> : null}
      {resetFor ? <ResetPasswordDialog who={resetFor} onClose={() => setResetFor(null)} onDone={(s) => { setResetFor(null); setSlips({ list: [s], title: `mat-khau-${s.username}` }); }} /> : null}
      <Dialog open={addOpen} onClose={() => setAddOpen(false)} title={`Thêm học sinh vào lớp ${cls?.name ?? ''}`} wide
        footer={<><Btn onClick={() => setAddOpen(false)}>Hủy</Btn><Btn kind="primary" icon="plus" disabled={!names.length || bulk.isPending || !cls} onClick={() => cls && bulk.mutate({ classId: cls.id, names }, { onSuccess: (list) => { setPaste(''); setAddOpen(false); setSlips({ list, title: `tai-khoan-${cls.name}` }); } })}>{bulk.isPending ? 'Đang tạo…' : `Tạo ${names.length || ''} tài khoản & in phiếu`}</Btn></>}>
        <div className="tc-stack">
          <ErrorNote error={bulk.error} />
          <Field label="Dán danh sách “Họ tên” (mỗi dòng một em)" help="Dán thẳng cột từ Excel / Word được — STT, dòng tiêu đề và cột thừa tự bỏ. Mật khẩu tự sinh, chỉ hiện một lần trên phiếu.">
            <textarea className="tc-input" rows={8} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Nguyễn Minh An\nTrần Bảo Ngọc\nLê Đức Anh'} />
          </Field>
          {preview.length ? (
            <div>
              <p className="tc-muted">{preview.length} em · tên đăng nhập dự kiến:</p>
              <div className="tc-chips">{preview.map((a) => <span key={a.username} className="tc-chip" title={a.name}>{a.name} → <strong>{a.username}</strong></span>)}</div>
            </div>
          ) : null}
        </div>
      </Dialog>
    </div>
  );
}
