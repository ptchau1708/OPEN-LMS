/**
 * Phân quyền (docs/PHAN_QUYEN.md): học sinh được vào chức năng, ứng dụng, trang học nào; giáo viên được dùng mục nào.
 * Quản trị: theo lớp, học sinh cả trường, giáo viên. Chủ nhiệm: lớp mình. Giáo viên cùng dạy: chỉ ứng dụng, trang học mình thêm.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router';
import { accessState, appKey, pageKey, STUDENT_FEATURES, TEACHER_FEATURES, type AccessBoard, type AccessGroup, type AccessState, type Profile } from '@openedu/contracts';
import { buildPageTree, flattenTree, foldVietnamese, useAccessBoard, useClassPages, useSchoolUsers, useSetAccess } from '@openedu/data';
import { Btn, Dialog, Empty, ErrorNote, Loading, PageHead, Seg } from '../components/common';
import { ClassPicker, useClassPick, useRoster } from '../lib/assess';
import { cx } from '../lib/format';
import '../styles/admin.css';
import '../styles/phan-quyen.css';

type Tab = 'lop' | 'truong' | 'gv';
type Choice = 'mo' | 'mot-so' | 'tat';
interface Person { id: string; name: string }
interface Row { key: string; label: string; text: string; depth?: number }
interface Section { id: string; title: string; note?: string; rows: Row[] }

const GV_ALL = 'Mọi giáo viên';
const names = (l: Person[]) => l.map((p) => p.name).join(', ');

/** Đang chọn mức nào. Lớp chưa có em nào thì theo mức chung. */
function choiceOf(s: AccessState, total: number): Choice {
  if (!total) return s.base ? 'mo' : 'tat';
  if (s.allowed.length === total && s.base) return 'mo';
  return !s.allowed.length && !s.base ? 'tat' : 'mot-so';
}

/** Một dòng nói rõ ai đang vào được. */
export function stateText(who: AccessGroup['who'], s: AccessState, people: Person[]): string {
  if (s.schoolOff) return 'Quản trị đang tắt với học sinh cả trường.';
  const c = choiceOf(s, people.length);
  const unit = who === 'truong-gv' ? 'giáo viên' : 'em';
  if (c === 'mo') return who === 'lop' ? 'Cả lớp vào được.' : who === 'truong-hs' ? 'Học sinh vào được, trừ lớp nào thầy/cô đã tắt.' : 'Mọi giáo viên dùng được.';
  if (c === 'tat') return who === 'lop' ? 'Cả lớp không vào được.' : who === 'truong-hs' ? 'Không học sinh nào vào được.' : 'Không giáo viên nào dùng được.';
  const yes = people.filter((p) => s.allowed.includes(p.id));
  const no = people.filter((p) => !s.allowed.includes(p.id));
  if (!no.length) return `Cả ${people.length} ${unit} vào được.`;
  if (yes.length && yes.length <= 3 && yes.length <= no.length) return `Chỉ ${names(yes)}.`;
  return no.length <= 3 ? `Trừ ${names(no)}.` : `${yes.length} trên ${people.length} ${unit} được dùng.`;
}

export default function PhanQuyen({ user }: { user: Profile }) {
  const admin = user.role === 'admin';
  const [sp, setSp] = useSearchParams();
  const raw = sp.get('the');
  const tab: Tab = admin && (raw === 'truong' || raw === 'gv') ? raw : 'lop';
  const setTab = (t: Tab) => setSp((p) => { const n = new URLSearchParams(p); n.set('the', t); n.delete('muc'); return n; }, { replace: true });
  return (
    <div className="tc-page pq-page">
      <PageHead title="Phân quyền" sub={admin ? 'Chọn học sinh và giáo viên được dùng phần nào. Mặc định mọi thứ đều mở.' : 'Chọn học sinh của lớp được vào phần nào. Mặc định mọi thứ đều mở.'} />
      {admin ? <Seg label="Phân quyền cho" value={tab} onChange={setTab} options={[{ value: 'lop', label: 'Theo lớp' }, { value: 'truong', label: 'Học sinh cả trường' }, { value: 'gv', label: 'Giáo viên' }]} /> : null}
      {tab === 'lop' ? <ClassPart user={user} focus={sp.get('muc')} /> : <SchoolPart key={tab} who={tab === 'gv' ? 'truong-gv' : 'truong-hs'} focus={sp.get('muc')} />}
    </div>
  );
}

function ClassPart({ user, focus }: { user: Profile; focus: string | null }) {
  const { list, cls, classId, setClassId, classes } = useClassPick(user);
  const board = useAccessBoard(classId || undefined);
  const roster = useRoster(cls);
  const pages = useClassPages(classId || undefined);
  const b = board.data;
  const people = roster.roster;
  const sections = useMemo<Section[]>(() => {
    if (!b) return [];
    const mine = (r: Row) => b.full || b.mine.includes(r.key);
    const corner = accessState(b.rules, { who: 'lop', classId }, 'ung-dung', people.map((p) => p.id));
    const shut = corner.schoolOff || (!corner.base && !corner.allowed.length) ? 'Góc Ứng dụng học đang tắt nên em chưa vào được phần này. Muốn mở, thầy/cô bật Ứng dụng học ở trên.' : undefined;
    return [
      { id: 'chuc-nang', title: 'Chức năng của OPEN-EDU', rows: STUDENT_FEATURES.filter(mine) },
      { id: 'ung-dung', title: 'Ứng dụng ngoài', note: shut, rows: appRows(b).filter(mine) },
      { id: 'trang', title: 'Trang học của lớp', note: shut, rows: flattenTree(buildPageTree(pages.data ?? [])).map(({ page: p, depth }) => ({ key: pageKey(p.id), label: p.title, depth, text: p.hidden ? 'Trang này đang ẩn với cả lớp.' : p.description })).filter(mine) },
    ].filter((s) => s.rows.length);
  }, [b, classId, people, pages.data]);

  if (classes.isLoading) return <Loading />;
  if (classes.error) return <ErrorNote error={classes.error} onRetry={() => void classes.refetch()} />;
  if (!cls) return <Empty icon="team" title="Chưa có lớp">{user.role === 'admin' ? 'Tạo lớp ở mục Quản lí lớp trước.' : 'Nhờ quản trị trường phân công lớp cho thầy/cô.'}</Empty>;
  return (
    <>
      <ClassPicker list={list} value={classId} onChange={setClassId} />
      <ErrorNote error={board.error ?? roster.error ?? pages.error} onRetry={() => { void board.refetch(); void roster.refetch(); void pages.refetch(); }} />
      {b && !b.full ? <div className="tc-alert tc-alert--info"><span>Thầy/cô cùng dạy lớp {cls.name} nên chọn được cho ứng dụng và trang học mình thêm. Các phần khác do giáo viên chủ nhiệm đặt.</span></div> : null}
      {board.error ? null : !b || roster.isLoading || pages.isLoading ? <Loading /> : !sections.length ? (
        <Empty icon="lock" title="Chưa có phần nào thầy/cô chọn được">Khi thầy/cô thêm ứng dụng hoặc trang học cho lớp này, phần đó sẽ hiện ở đây.</Empty>
      ) : <Sections key={classId} group={{ who: 'lop', classId }} board={b} sections={sections} people={people} scope={`lớp ${cls.name}`} focus={focus} />}
    </>
  );
}

function SchoolPart({ who, focus }: { who: 'truong-hs' | 'truong-gv'; focus: string | null }) {
  const board = useAccessBoard(null);
  const gv = useSchoolUsers({ role: 'teacher' });
  const people = useMemo<Person[]>(() => (who === 'truong-gv' ? (gv.data ?? []).filter((u) => !u.locked).map((u) => ({ id: u.id, name: u.name })) : []), [who, gv.data]);
  // Tài khoản đang khóa không hiện để chọn, nhưng giữ nguyên mức của họ khi lưu.
  const hidden = useMemo(() => (who === 'truong-gv' ? (gv.data ?? []).filter((u) => u.locked).map((u) => u.id) : []), [who, gv.data]);
  const b = board.data;
  const err = board.error ?? (who === 'truong-gv' ? gv.error : null);
  if (err) return <ErrorNote error={err} onRetry={() => { void board.refetch(); void gv.refetch(); }} />;
  if (!b || (who === 'truong-gv' && gv.isLoading)) return <Loading />;
  const sections: Section[] = [
    { id: 'chuc-nang', title: 'Chức năng của OPEN-EDU', rows: who === 'truong-gv' ? TEACHER_FEATURES : STUDENT_FEATURES },
    { id: 'ung-dung', title: 'Ứng dụng của trường', rows: appRows(b) },
  ].filter((s) => s.rows.length);
  return (
    <>
      <p className="tc-muted pq-lead">{who === 'truong-gv'
        ? 'Tổng quan, Lớp học, Giao bài, Chấm bài và Cài đặt luôn mở. Quản trị luôn dùng được mọi mục.'
        : 'Đã tắt ở đây thì các lớp không tự mở lại được. Muốn tắt riêng một lớp, thầy/cô vào phần Theo lớp.'}</p>
      <Sections group={{ who }} board={b} sections={sections} people={people} hidden={hidden} scope={who === 'truong-gv' ? 'giáo viên' : 'cả trường'} focus={focus} />
    </>
  );
}

const appRows = (b: AccessBoard): Row[] => b.apps.map((a) => ({ key: appKey(a.id), label: a.name, text: [a.scope === 'teacher' ? `${a.owner ?? 'Giáo viên'} thêm riêng.` : 'Ứng dụng chung của trường.', a.description].filter(Boolean).join(' ') }));

function Sections({ group, board, sections, people, hidden = [], scope, focus }: { group: AccessGroup; board: AccessBoard; sections: Section[]; people: Person[]; hidden?: string[]; scope: string; focus: string | null }) {
  const set = useSetAccess();
  const [picking, setPicking] = useState<Row | null>(null);
  const ids = useMemo(() => people.map((p) => p.id), [people]);
  const hit = useRef<HTMLLIElement>(null);
  useEffect(() => { hit.current?.scrollIntoView({ block: 'center' }); }, [focus]);
  const busy = set.isPending ? set.variables?.key : undefined;
  const choose = (r: Row, c: Choice) => { if (c === 'mot-so') { set.reset(); setPicking(r); } else set.mutate({ group, key: r.key, allow: c === 'mo' }); };
  const savePick = (key: string, chosen: string[]) => {
    const v = !chosen.length || chosen.length === people.length ? { group, key, allow: chosen.length > 0 } : { group, key, allowed: [...chosen, ...accessState(board.rules, group, key, hidden).allowed] };
    set.mutate(v, { onSuccess: () => setPicking(null) });
  };
  const all = group.who === 'lop' ? 'Cả lớp' : group.who === 'truong-gv' ? GV_ALL : 'Mở';
  return (
    <>
      {picking ? null : <ErrorNote error={set.error} />}
      {sections.map((s) => (
        <section key={s.id} className="tc-card tc-card--flush pq-card" aria-labelledby={`pq-${s.id}`}>
          <header className="tc-card__head"><h2 id={`pq-${s.id}`}>{s.title}</h2></header>
          {s.note ? <p className="tc-alert tc-alert--warn pq-note">{s.note}</p> : null}
          <ul className="pq-list">
            {s.rows.map((r) => {
              const st = accessState(board.rules, group, r.key, ids);
              const c = st.schoolOff ? 'tat' : choiceOf(st, people.length);
              const opts: { value: Choice; label: string }[] = [{ value: 'mo', label: all }, ...(people.length ? [{ value: 'mot-so' as const, label: group.who === 'truong-gv' ? 'Một số…' : 'Một số em…' }] : []), { value: 'tat', label: 'Tắt' }];
              return (
                <li key={r.key} ref={focus === r.key ? hit : undefined} className={cx('pq-row', c === 'tat' && 'is-off', focus === r.key && 'is-focus')} style={r.depth ? ({ ['--depth' as string]: r.depth } as CSSProperties) : undefined} data-testid={`pq-${r.key}`}>
                  <div className="pq-row__main">
                    <strong>{r.label}</strong>
                    {r.text ? <span className="tc-small tc-muted">{r.text}</span> : null}
                    <span className="pq-row__state" role="status">{busy === r.key ? 'Đang lưu…' : stateText(group.who, st, people)}</span>
                  </div>
                  <fieldset className="pq-row__set" disabled={st.schoolOff || !!busy}>
                    <Seg label={`Ai được vào ${r.label}`} value={c} onChange={(v) => choose(r, v)} options={opts} />
                  </fieldset>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {picking ? (
        <PickDialog title={`Ai được vào ${picking.label}?`} teacher={group.who === 'truong-gv'} scope={scope} people={people}
          state={accessState(board.rules, group, picking.key, ids)} busy={set.isPending} error={set.error} onClose={() => { setPicking(null); set.reset(); }}
          onSave={(chosen) => savePick(picking.key, chosen)} />
      ) : null}
    </>
  );
}

function PickDialog({ title, teacher, scope, people, state, busy, error, onClose, onSave }: { title: string; teacher: boolean; scope: string; people: Person[]; state: AccessState; busy: boolean; error: unknown; onClose: () => void; onSave: (allowed: string[]) => void }) {
  const [sel, setSel] = useState(() => new Set(state.allowed));
  const [find, setFind] = useState('');
  const flip = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const n = people.filter((p) => sel.has(p.id)).length;
  const f = foldVietnamese(find.trim());
  const shown = f ? people.filter((p) => foldVietnamese(p.name).includes(f)) : people;
  const unit = teacher ? 'giáo viên' : 'em';
  // Chọn hết / không chọn ai = đổi luôn mức chung của nhóm (máy chủ cũng tính như vậy).
  const base = n === people.length ? true : n === 0 ? false : state.base;
  return (
    <Dialog open onClose={onClose} title={title}
      footer={<><Btn onClick={onClose}>Hủy</Btn><Btn kind="primary" disabled={busy} onClick={() => onSave(people.filter((p) => sel.has(p.id)).map((p) => p.id))} data-testid="pq-save">{busy ? 'Đang lưu…' : n ? `Lưu, ${n} trên ${people.length} ${unit}` : teacher ? 'Lưu, tắt với mọi giáo viên' : 'Lưu, tắt với cả lớp'}</Btn></>}>
      <div className="tc-stack">
        <ErrorNote error={error} />
        <p>Đánh dấu {unit} được vào. {teacher ? `Giáo viên mới sẽ ${base ? 'dùng được' : 'chưa dùng được'}.` : `Em mới vào ${scope} sẽ ${base ? 'vào được' : 'chưa vào được'}.`}</p>
        {people.length > 12 ? <input className="tc-input" type="search" value={find} placeholder="Tìm tên" aria-label="Tìm tên" onChange={(e) => setFind(e.target.value)} /> : null}
        <label className="tc-row"><input type="checkbox" checked={n === people.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < people.length; }} onChange={(e) => setSel(e.target.checked ? new Set(people.map((p) => p.id)) : new Set())} data-testid="pq-all" /> Chọn hết ({people.length} {unit})</label>
        <ul className="ad-cardlist">
          {shown.map((p) => <li key={p.id}><label><input type="checkbox" checked={sel.has(p.id)} onChange={() => flip(p.id)} /> <span>{p.name}</span></label></li>)}
          {!shown.length ? <li><span className="tc-muted">Không có ai tên như vậy.</span></li> : null}
        </ul>
      </div>
    </Dialog>
  );
}
