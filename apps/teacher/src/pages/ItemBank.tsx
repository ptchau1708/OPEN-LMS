import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Icon } from '@openedu/ui';
import { canEditBank, hintLeak, uid, SKILL_BY_CODE, skillShort, subjectInGrade, subjectOptionsFor, type ItemPlace, type PlaceResult, type QPack } from '@openedu/contracts';
import { ACTIVITY_TYPES, SUBJECTS, type Grade, type Item, type ItemType, type SubjectId } from '@openedu/contracts';
import { itemTerm, itemTopics, qpackTopicsFor, skillsFitting, TERM_LABEL, termsFromPacks, termTagOf, useBankAuthors, useBankUsage, useCurrentUser, useDataSource, useDeleteItem, useItems, useLessons, usePassages, useQPacks, useSaveItem, useSetItemPlaces, withPlace, withTermTag, type Term } from '@openedu/data';
import { useClasses } from '../lib/focusGrade';
import { Btn, ConfirmBar, Empty, ErrorNote, FoldBtn, Loading, PageHead, Seg } from '../components/common';
import { HintExplain, PackDialog, PackList } from './qpack/packs';
import { SampleContent } from './admin/Admin';
import { ItemPreview, ItemStudio, newItemOfType, TypeBadge, TypePickerDialog } from '../components/items';
import { ShareBadge, ShareDialog, usedByOthers } from '../components/share';
import { cx, relTime, shorten } from '../lib/format';
import { exportBankXlsx, QuickAddDialog } from './itembank/QuickAdd';
import { MoveDialog } from './itembank/MoveDialog';
import { SkillPicker } from './itembank/SkillPicker';
import { GameSetupDialog } from './live/GameSetup';
import { ArenaPoolDialog } from './arena/ArenaPoolDialog';
import { byFocus, useFocusGrade } from '../lib/focusGrade';

/** Hiện từng phần cho nhẹ máy và dễ cuộn: 40 câu đầu, mỗi lần bấm "Xem thêm" 100 câu nữa. */
const FIRST_ROWS = 40;
const MORE_ROWS = 100;

/** Đổi môn hoặc lớp trong khung sửa: bỏ kĩ năng của môn, lớp cũ để câu không nằm sai mạch. */
const fitSkills = (old: Item, it: Item): Item =>
  it.skills?.length && (it.subject !== old.subject || it.grade !== old.grade) ? { ...it, skills: skillsFitting(it.skills, it.subject, it.grade) } as Item : it;

const termText = (it: Item, fromPacks: ReadonlyMap<string, Term>): string => {
  const t = itemTerm(it, fromPacks);
  return t ? `${TERM_LABEL[t]}${termTagOf(it) === undefined ? ' (theo tên gói)' : ''}` : 'Chưa xếp';
};

export default function ItemBank() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  // ?xem=goi: mở thẻ Gói câu hỏi (vd từ trang Giao bài).
  const view: 'items' | 'packs' = params.get('xem') === 'goi' ? 'packs' : 'items';
  const setView = (v: 'items' | 'packs') => setParams((p) => { const n = new URLSearchParams(p); if (v === 'packs') n.set('xem', 'goi'); else n.delete('xem'); return n; }, { replace: true });
  const [pack, setPack] = useState<{ items?: Item[]; pack?: QPack } | null>(null);
  const packs = useQPacks();
  const [subject, setSubject] = useState<SubjectId | ''>('');
  const focus = useFocusGrade().grade;
  // Mặc định: khối ưu tiên (lớp 5); "Mọi lớp" xem hết, khối ưu tiên vẫn đứng đầu.
  const [grade, setGrade] = useState<Grade | 0>(focus);
  const [type, setType] = useState<ItemType | ''>('');
  const [search, setSearch] = useState('');
  // Lọc thêm (trên máy): học kì, mạch kiến thức, kĩ năng, gợi ý / lời giải, thuộc gói nào.
  const [term, setTerm] = useState<'' | '1' | '2' | 'none'>('');
  const [skill, setSkill] = useState('');
  const [topic, setTopic] = useState('');
  const [help, setHelp] = useState<'' | 'full' | 'no-hint' | 'no-expl'>('');
  const [inPack, setInPack] = useState('');
  // Câu của ai: của tôi (đã chia sẻ / để riêng), thầy cô khác chia sẻ, hoặc mã một thầy cô.
  const [whose, setWhose] = useState<'' | 'me' | 'me-shared' | 'me-private' | 'others' | string>('');
  // Điện thoại: ô lọc sau nút "Lọc", nút ít dùng sau nút "Thêm".
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [actsOpen, setActsOpen] = useState(false);
  const [shown, setShown] = useState(FIRST_ROWS);
  useEffect(() => { setShown(FIRST_ROWS); }, [subject, grade, type, search, term, topic, skill, help, inPack, whose]);
  // load: đang tải / không tải được câu đầy đủ → chưa hiện xem trước, chưa cho sửa.
  const [open, setOpen] = useState<{ item: Item; mode: 'view' | 'edit'; isNew?: boolean; load?: 'busy' | { error: unknown } } | null>(null);
  const [typePick, setTypePick] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [quick, setQuick] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean; undo?: ItemPlace[] } | null>(null);
  const [moving, setMoving] = useState(false);
  const undoMove = useSetItemPlaces();
  const [picked, setPicked] = useState<string[]>([]);
  const [play, setPlay] = useState(false);
  const [rowDel, setRowDel] = useState<string | null>(null);
  const [bulkDel, setBulkDel] = useState<null | 'ask' | { done: number; total: number; failed: string[] }>(null);
  const me = useCurrentUser().data;
  const [arena, setArena] = useState(false);
  const [sharing, setSharing] = useState<Item[] | null>(null);
  const authors = useBankAuthors();
  const canEdit = (it: Item) => canEditBank(me, it.ownerId);
  const myClasses = useClasses(me && me.role !== 'admin' ? me.id : undefined).data ?? [];
  const ds = useDataSource();
  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const q = useItems({ ...(subject ? { subject } : {}), ...(grade ? { grade } : {}), ...(type ? { type } : {}), ...(search.trim() ? { search: search.trim() } : {}) });
  const lessons = useLessons();
  const save = useSaveItem();
  const del = useDeleteItem();
  const usage = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const l of lessons.data ?? []) for (const s of l.slides) {
      const ids = [s.itemId, ...(s.video?.questions ?? []).map((x) => x.itemId)].filter(Boolean) as string[];
      ids.forEach((id) => { (m[id] = m[id] ?? []).includes(l.title) || m[id].push(l.title); });
    }
    return m;
  }, [lessons.data]);
  const packOf = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of packs.data ?? []) for (const id of p.itemIds) m.set(id, [...(m.get(id) ?? []), p.id]);
    return m;
  }, [packs.data]);
  const packTerms = useMemo(() => termsFromPacks(packs.data ?? []), [packs.data]);
  // Câu đọc hiểu (thuộc một bài đọc) để riêng ở mục Đọc hiểu — không hiện lẫn ở đây.
  const passages = usePassages({});
  const inPassage = useMemo(() => new Set((passages.data ?? []).flatMap((p) => p.itemIds)), [passages.data]);
  // Chờ danh sách bài đọc (lỗi thì thôi) để câu đọc hiểu không hiện thoáng qua rồi biến mất.
  const bank = useMemo(() => (q.data && !passages.isPending ? q.data.filter((it) => !inPassage.has(it.id)) : undefined), [q.data, passages.isPending, inPassage]);
  const hiddenReading = bank ? (q.data?.length ?? 0) - bank.length : 0;
  const topicOptions = useMemo(() => (subject && grade ? qpackTopicsFor(subject, grade) : [...new Set((bank ?? []).flatMap(itemTopics))].sort((a, b) => a.localeCompare(b, 'vi'))), [subject, grade, bank]);
  // Kĩ năng để lọc: những kĩ năng đang có câu (theo môn, lớp, mạch đang chọn), xếp theo mạch.
  const skillGroups = useMemo(() => {
    const n = new Map<string, number>();
    for (const it of bank ?? []) for (const c of it.skills ?? []) n.set(c, (n.get(c) ?? 0) + 1);
    const m = new Map<string, { code: string; label: string }[]>();
    for (const [code, count] of [...n].sort((a, b) => a[0].localeCompare(b[0]))) {
      const s = SKILL_BY_CODE[code];
      if (topic && s?.topic !== topic) continue;
      const g = `${subject ? '' : `${s ? SUBJECTS[s.subject].name : 'Khác'} – `}${s?.topic || 'Khác'}${grade ? '' : ` (lớp ${s?.grade ?? '?'})`}`;
      m.set(g, [...(m.get(g) ?? []), { code, label: `${skillShort(code)} (${count})` }]);
    }
    return [...m];
  }, [bank, topic, subject, grade]);
  const list = useMemo(() => {
    const byTime = bank ? [...bank].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')) : [];
    const f = byTime.filter((it) =>
      (!term || (term === 'none' ? !itemTerm(it, packTerms) : itemTerm(it, packTerms) === Number(term)))
      && (!topic || itemTopics(it).includes(topic))
      && (!skill || (skill === 'none' ? !it.skills?.length : !!it.skills?.includes(skill)))
      && (!help || (help === 'full' ? !!it.hint?.trim() && !!it.explanation?.trim() : help === 'no-hint' ? !it.hint?.trim() : !it.explanation?.trim()))
      && (!inPack || (inPack === 'none' ? !packOf.has(it.id) : (packOf.get(it.id) ?? []).includes(inPack)))
      && (!whose || (whose === 'others' ? !!it.ownerId && it.ownerId !== me?.id : whose.startsWith('me') ? it.ownerId === me?.id && (whose === 'me' || (!!it.shared || !!it.sharedByPack) === (whose === 'me-shared')) : it.ownerId === whose)));
    return grade ? f : byFocus(f, focus, (it) => it.grade);
  }, [bank, grade, focus, term, packTerms, topic, skill, help, inPack, packOf, whose, me?.id]);
  const otherAuthors = useMemo(() => {
    const n = new Map<string, number>();
    for (const it of bank ?? []) if (it.ownerId && it.ownerId !== me?.id) n.set(it.ownerId, (n.get(it.ownerId) ?? 0) + 1);
    return [...n].map(([id, count]) => ({ id, count, name: authors.nameOf(id) ?? 'Thầy/cô khác' })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [bank, me?.id, authors]);
  const hiddenPicked = useMemo(() => { const seen = new Set(list.map((it) => it.id)); return picked.filter((id) => !seen.has(id)).length; }, [list, picked]);
  const more = [term, topic, skill, help, inPack, whose].filter(Boolean).length;
  const moreFilters = more > 0;
  const filterLabel = [grade ? `Lớp ${grade}` : 'Mọi lớp', subject && SUBJECTS[subject].name, type && ACTIVITY_TYPES.find((t) => t.type === type)?.label].filter(Boolean).join(', ')
    + (moreFilters ? ` +${more}` : '');
  // Đổi môn, lớp, dạng là tải danh sách khác: nhớ các câu đã thấy để câu tích ở bộ lọc trước không rơi mất khi chuyển, gom gói, chơi.
  const seen = useRef(new Map<string, Item>());
  useEffect(() => { for (const it of q.data ?? []) seen.current.set(it.id, it); }, [q.data]);
  const pickedItems = () => {
    const now = new Map((q.data ?? []).map((it) => [it.id, it]));
    return picked.map((id) => now.get(id) ?? seen.current.get(id)).filter((x): x is Item => !!x);
  };
  // Câu của thầy cô khác chỉ để dùng: xoá, chuyển, chia sẻ chỉ tính câu của mình.
  const editPicked = picked.length ? pickedItems().filter(canEdit) : [];
  const lockedPicked = picked.length ? pickedItems().length - editPicked.length : 0;
  const shownIds = bulkDel === 'ask' && hiddenPicked ? new Set(list.map((it) => it.id)) : null;
  const hiddenEdit = shownIds ? editPicked.filter((it) => !shownIds.has(it.id)).length : 0;
  const delUsage = useBankUsage('cau', rowDel ? [rowDel] : confirm && open ? [open.item.id] : bulkDel === 'ask' ? editPicked.map((it) => it.id) : []);
  const usedText = usedByOthers(delUsage.data);
  const usedWarn = usedText ? ` ${usedText}, xoá thì chỗ đó mất câu.` : '';

  const close = () => { setOpen(null); setConfirm(false); save.reset(); };
  const doSave = () => open && save.mutate(open.item, { onSuccess: (it) => setOpen({ item: it, mode: 'view' }) });
  /**
   * Mở câu trong danh sách. Danh sách không kèm đáp án nên tải câu đầy đủ trước; không tải được thì báo lỗi,
   * KHÔNG mở khung sửa — sửa câu thiếu đáp án rồi lưu là mất đáp án cũ.
   */
  // ?cau=…, ?sua-goi=…: mở thẳng một câu, một gói để sửa (vd từ Quản trị → Nội dung toàn trường).
  const wantItem = params.get('cau');
  const wantPack = params.get('sua-goi');
  const dropParam = (k: string) => setParams((p) => { const n = new URLSearchParams(p); n.delete(k); return n; }, { replace: true });
  useEffect(() => {
    if (!wantItem) return;
    dropParam('cau');
    void ds.getItem(wantItem).then((it) => (it ? setOpen({ item: it, mode: 'edit' }) : setToast({ text: 'Không tìm thấy câu này. Có thể câu vừa bị xoá.', error: true })), () => setToast({ text: 'Chưa mở được câu này. Thầy/cô thử lại nhé.', error: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantItem]);
  useEffect(() => {
    if (!wantPack || !packs.data) return;
    dropParam('sua-goi');
    const p = packs.data.find((x) => x.id === wantPack);
    if (p) setPack({ pack: p }); else setToast({ text: 'Không tìm thấy gói này. Có thể gói vừa bị xoá.', error: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantPack, packs.data]);
  const openFull = async (it: Item, mode: 'view' | 'edit') => {
    setConfirm(false);
    save.reset();
    setOpen({ item: it, mode, load: 'busy' });
    const done = (r: { item: Item } | { load: { error: unknown } }) => setOpen((o) => (o?.item === it && o.load === 'busy' ? { ...o, load: undefined, ...r } : o));
    try {
      const full = await ds.getItem(it.id);
      if (!full) throw new Error('Câu này không còn trong ngân hàng (có thể vừa bị xoá ở máy khác).');
      done({ item: full });
    } catch (error) {
      done({ load: { error } });
    }
  };
  /** Nhân bản: mở bản sao (id mới) ở chế độ sửa, chưa lưu. */
  const duplicate = (it: Item) => {
    const copy = JSON.parse(JSON.stringify(it)) as Item;
    delete copy.updatedAt;
    // Bản sao là câu mới của mình, để riêng.
    delete copy.ownerId; delete copy.shared; delete copy.sharedByPack;
    // Câu gốc xếp học kì theo tên gói: bản sao chưa nằm trong gói nào nên ghi luôn học kì.
    const t = itemTerm(it, packTerms);
    if (t) copy.tags = withTermTag(copy.tags, t);
    setConfirm(false);
    setOpen({ item: { ...copy, id: uid('it'), prompt: { ...copy.prompt, text: `${copy.prompt.text} (bản sao)` } } as Item, mode: 'edit', isNew: true });
  };
  /** Xoá nhiều câu đã chọn (lần lượt; câu không xoá được — của người khác — báo lại). */
  const deleteMany = async (ids: string[]) => {
    const failed: string[] = [];
    const failedIds = new Set<string>();
    let done = 0;
    setBulkDel({ done, total: ids.length, failed });
    for (const id of ids) {
      try {
        await del.mutateAsync(id);
      } catch (e) {
        failedIds.add(id);
        failed.push(`“${shorten(seen.current.get(id)?.prompt.text ?? id, 50)}”: ${e instanceof Error ? e.message : String(e)}`);
      }
      done++;
      setBulkDel({ done, total: ids.length, failed: [...failed] });
    }
    setPicked((p) => p.filter((id) => !ids.includes(id) || failedIds.has(id)));
    if (open && ids.includes(open.item.id) && !failedIds.has(open.item.id)) setOpen(null);
    setBulkDel(null);
    setToast(failed.length
      ? { text: `Đã xoá ${ids.length - failed.length}/${ids.length} câu. Không xoá được ${failed.length} câu — ${failed[0]}`, error: true }
      : { text: `Đã xoá ${ids.length} câu.` });
  };
  /** Câu đang mở (xem hoặc sửa dở) theo chỗ xếp mới, kẻo bấm Lưu sau đó lại ghi đè chỗ cũ. */
  const placeOpen = (rows: ItemPlace[]) => {
    for (const p of rows) { const it = seen.current.get(p.id); if (it) seen.current.set(p.id, withPlace(it, p)); }
    setOpen((o) => {
      const p = o && o.load !== 'busy' && rows.find((r) => r.id === o.item.id);
      return o && p ? { ...o, item: withPlace(o.item, p) } : o;
    });
  };
  /** Chuyển xong: báo số câu, vẫn chọn sẵn các câu còn trong danh sách (để chuyển tiếp, gom gói) và cho hoàn tác. */
  const moved = (r: PlaceResult, plan: { next: ItemPlace[]; before: ItemPlace[] }, what: string) => {
    setMoving(false);
    const ok = new Set(r.done);
    // Câu sang môn, lớp khác thì không còn trong danh sách đang lọc: bỏ chọn, kẻo nút bên dưới đếm cả câu không thấy.
    const gone = new Set(plan.next.filter((p) => ok.has(p.id) && ((subject && p.subject !== subject) || (grade && p.grade !== grade))).map((p) => p.id));
    if (gone.size) setPicked((p) => p.filter((id) => !gone.has(id)));
    setToast({
      text: `Đã chuyển ${r.done.length} câu${what ? ` (${what})` : ''}.${r.denied.length ? ` ${r.denied.length} câu không chuyển được vì không do thầy/cô soạn.` : ''}`,
      error: r.denied.length > 0,
      ...(r.done.length ? { undo: plan.before.filter((b) => ok.has(b.id)) } : {}),
    });
    placeOpen(plan.next.filter((p) => ok.has(p.id)));
  };
  const undo = (rows: ItemPlace[]) => undoMove.mutate(rows, {
    onSuccess: (r) => {
      const ok = new Set(r.done);
      placeOpen(rows.filter((x) => ok.has(x.id)));
      setToast({ text: `Đã trả ${r.done.length} câu về chỗ cũ.${r.denied.length ? ` ${r.denied.length} câu không trả lại được vì đã bị xoá.` : ''}`, error: r.denied.length > 0 });
    },
    onError: (e) => setToast({ text: e instanceof Error ? e.message : String(e), error: true }),
  });
  const deleteOne = (it: Item) => del.mutate(it.id, {
    onSuccess: () => { setRowDel(null); setPicked((p) => p.filter((x) => x !== it.id)); if (open?.item.id === it.id) setOpen(null); setToast({ text: 'Đã xoá câu hỏi.' }); },
    onError: (e) => { setRowDel(null); setToast({ text: e instanceof Error ? e.message : String(e), error: true }); },
  });
  const packSaved = (p: QPack, then: 'stay' | 'assign') => {
    setPack(null);
    setPicked([]);
    if (then === 'assign') { nav(`/giao-bai?goi=${encodeURIComponent(p.id)}`); return; }
    setView('packs');
    setToast({ text: `Đã lưu gói “${p.title}” (${p.itemIds.length} câu). Bấm “Giao” để giao cho học sinh.` });
  };
  const doExport = async () => {
    setExporting(true);
    try {
      const r = await exportBankXlsx(await ds.getItems(list.map((it) => it.id)));
      setToast({ text: `Đã xuất ${r.exported} câu ra Excel${r.skipped ? ` — ${r.skipped} hoạt động dạng khác (kéo thả, có ảnh trong lựa chọn…) chưa xuất được bằng mẫu Excel` : ''}. Sửa trong Excel rồi "Thêm nhanh → Từ tệp" để cập nhật.` });
    } catch (e) {
      setToast({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className={cx('tc-page tc-bank', open && 'has-drawer')}>
      <PageHead title="Ngân hàng câu hỏi" sub="Câu thầy/cô soạn chỉ mình thầy/cô thấy; bấm Chia sẻ để thầy cô trong trường cùng dùng. Gom câu thành gói để giao cho học sinh ôn." actions={<>
        <FoldBtn open={actsOpen} onToggle={() => setActsOpen((o) => !o)} testId="qb-acts">Thêm</FoldBtn>
        <div className={cx('tc-fold', actsOpen && 'is-open')}>
        <Link className="tc-btn tc-btn--ghost" to="/ki-nang" title="Xem, thêm, sửa, xoá kĩ năng; xuất danh mục kĩ năng ra Excel" data-testid="qb-skills"><Icon name="puzzle" size={16} /><span>Danh mục kĩ năng</span></Link>
        <Btn icon="upload" onClick={() => void doExport()} disabled={!list.length || exporting} title="Xuất các câu đang hiện (theo bộ lọc) ra Excel, cùng mẫu với nhập">{exporting ? 'Đang xuất…' : 'Xuất ra Excel'}</Btn>
        <Btn icon="plus" onClick={() => setQuick(true)} data-testid="qb-open">Thêm nhanh nhiều câu</Btn>
        </div>
        <Btn kind="primary" icon="plus" onClick={() => setTypePick(true)}>Tạo hoạt động</Btn>
      </>} />
      {toast ? <div className={cx('tc-alert tc-bank__toast', toast.error ? 'tc-alert--error' : 'tc-alert--ok')} role="status"><span>{toast.text}</span>{toast.undo ? <Btn size="sm" disabled={undoMove.isPending} onClick={() => undo(toast.undo!)} data-testid="qb-undo">{undoMove.isPending ? 'Đang trả lại…' : 'Hoàn tác'}</Btn> : null}<Btn size="sm" kind="ghost" icon="close" aria-label="Đóng thông báo" onClick={() => setToast(null)} /></div> : null}
      <div className="qb-tabs">
        <Seg label="Xem" value={view} onChange={setView} options={[{ value: 'items', label: 'Câu hỏi' }, { value: 'packs', label: `Gói câu hỏi${packs.data ? ` (${packs.data.length})` : ''}` }]} />
      </div>
      <div className="tc-filters tc-card tc-card--flat">
        {view === 'items' ? <input className="tc-input tc-filters__search" placeholder="Tìm theo đề bài, kĩ năng, thẻ…" value={search} onChange={(e) => setSearch(e.target.value)} /> : null}
        <FoldBtn open={filtersOpen} onToggle={() => setFiltersOpen((o) => !o)} testId="qb-filters">Lọc: {filterLabel}</FoldBtn>
        <div className={cx('tc-fold', filtersOpen && 'is-open')}>
        <select className="tc-input" value={subject} onChange={(e) => setSubject(e.target.value as SubjectId | '')} aria-label="Môn"><option value="">Mọi môn</option>{subjectOptionsFor(grade, [subject]).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select className="tc-input" value={grade} onChange={(e) => { const g = Number(e.target.value) as Grade | 0; setGrade(g); if (g && subject && !subjectInGrade(subject, g)) setSubject(''); }} aria-label="Lớp"><option value={0}>Mọi lớp</option>{[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>Lớp {g}</option>)}</select>
        {view === 'items' ? <select className="tc-input" value={type} onChange={(e) => setType(e.target.value as ItemType | '')} aria-label="Dạng"><option value="">Mọi dạng</option>{ACTIVITY_TYPES.map((t) => <option key={t.type} value={t.type}>{t.label}{t.isNew ? ' (mới)' : ''}</option>)}</select> : null}
        </div>
        <span className="tc-muted tc-small" data-testid="qb-count">{view === 'items' && bank ? (moreFilters ? `${list.length}/${bank.length} câu` : `${bank.length} câu`) : ''}</span>
        {view === 'items' && hiddenReading > 0 ? <Link className="tc-small" to="/doc-hieu" data-testid="qb-dochieu-link" title="Câu hỏi đọc hiểu (có bài đọc) để riêng ở mục Đọc hiểu">+ {hiddenReading} câu đọc hiểu ở mục Đọc hiểu</Link> : null}
      </div>
      {view === 'items' ? (
        <div className={cx('tc-filters tc-card tc-card--flat qb-more tc-foldcard', filtersOpen && 'is-open')} role="group" aria-label="Lọc thêm">
          <select className="tc-input" value={term} onChange={(e) => setTerm(e.target.value as typeof term)} aria-label="Học kì" data-testid="qb-filter-term">
            <option value="">Cả hai học kì</option>
            <option value="1">Học kì 1</option>
            <option value="2">Học kì 2</option>
            <option value="none">Chưa xếp học kì</option>
          </select>
          <select className="tc-input" value={topic} onChange={(e) => { setTopic(e.target.value); setSkill(''); }} aria-label="Mạch kiến thức" data-testid="qb-filter-topic">
            <option value="">Mọi mạch kiến thức</option>
            {topicOptions.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select className="tc-input" value={skill} onChange={(e) => setSkill(e.target.value)} aria-label="Kĩ năng" data-testid="qb-filter-skill">
            <option value="">Mọi kĩ năng</option>
            <option value="none">Chưa gắn kĩ năng</option>
            {skill && skill !== 'none' && !skillGroups.some(([, l]) => l.some((s) => s.code === skill)) ? <option value={skill}>{skillShort(skill)}</option> : null}
            {skillGroups.map(([g, l]) => <optgroup key={g} label={g}>{l.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}</optgroup>)}
          </select>
          <select className="tc-input" value={help} onChange={(e) => setHelp(e.target.value as typeof help)} aria-label="Gợi ý và lời giải" data-testid="qb-filter-help">
            <option value="">Có / chưa có gợi ý, lời giải</option>
            <option value="full">Có đủ gợi ý và lời giải</option>
            <option value="no-hint">Chưa có hướng dẫn / gợi ý</option>
            <option value="no-expl">Chưa có lời giải chi tiết</option>
          </select>
          <select className="tc-input" value={inPack} onChange={(e) => setInPack(e.target.value)} aria-label="Thuộc gói" data-testid="qb-filter-pack">
            <option value="">Mọi câu (trong gói và ngoài gói)</option>
            <option value="none">Chưa thuộc gói nào</option>
            {(packs.data ?? []).filter((p) => (!subject || p.subject === subject) && (!grade || p.grade === grade)).map((p) => <option key={p.id} value={p.id}>Gói: {p.title}</option>)}
          </select>
          <select className="tc-input" value={whose} onChange={(e) => setWhose(e.target.value)} aria-label="Câu của ai" data-testid="qb-filter-owner">
            <option value="">Câu của mọi người</option>
            <option value="me">Câu của tôi</option>
            <option value="me-shared">Câu tôi đã chia sẻ</option>
            <option value="me-private">Câu tôi để riêng</option>
            <option value="others">Câu của thầy/cô khác</option>
            {whose && !whose.startsWith('me') && whose !== 'others' && !otherAuthors.some((a) => a.id === whose) ? <option value={whose}>{authors.nameOf(whose) ?? 'Thầy/cô khác'}</option> : null}
            {otherAuthors.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.count})</option>)}
          </select>
          {moreFilters ? <Btn size="sm" kind="ghost" icon="close" onClick={() => { setTerm(''); setTopic(''); setSkill(''); setHelp(''); setInPack(''); setWhose(''); }}>Bỏ lọc thêm</Btn> : null}
        </div>
      ) : null}
      {view === 'packs' ? (
        <PackList subject={subject || undefined} grade={grade || undefined} onAssign={(p) => nav(`/giao-bai?goi=${encodeURIComponent(p.id)}`)} onEdit={(p) => setPack({ pack: p })} onNew={() => setView('items')} onDone={(text) => setToast({ text })} />
      ) : null}
      {view === 'items' && list.length ? (
        <div className="tc-qbbar" data-testid="qb-bar">
          <label className="tc-row tc-small"><input type="checkbox" checked={list.length > 0 && list.every((it) => picked.includes(it.id))} onChange={(e) => setPicked(e.target.checked ? Array.from(new Set([...picked, ...list.map((it) => it.id)])) : picked.filter((id) => !list.some((it) => it.id === id)))} data-testid="qb-pick-all" /> {list.length > shown ? `Chọn cả ${list.length} câu (gồm câu chưa hiện)` : 'Chọn tất cả câu đang hiện'}</label>
          {picked.length ? <>
            <strong className="tc-small">Đã chọn {picked.length} câu</strong>
            {hiddenPicked ? <span className="tc-small tc-warn" role="status" data-testid="qb-hidden-picked">{hiddenPicked} câu không hiện vì bộ lọc</span> : null}
            <Btn size="sm" kind="ghost" onClick={() => setPicked([])}>Bỏ chọn</Btn>
            <span className="tc-ebar__spacer" />
            {lockedPicked ? <span className="tc-small tc-muted" data-testid="qb-locked-picked">{lockedPicked} câu của thầy/cô khác: chỉ dùng</span> : null}
            {editPicked.length ? <>
            <Btn kind="danger" icon="trash" disabled={!!bulkDel} onClick={() => setBulkDel('ask')} data-testid="qb-del-picked">Xoá {editPicked.length} câu</Btn>
            <Btn icon="team" disabled={!!bulkDel} onClick={() => setSharing(editPicked)} data-testid="qb-share" title="Cho thầy cô trong trường cùng dùng, hoặc để riêng">Chia sẻ</Btn>
            <Btn icon="next" disabled={!!bulkDel} onClick={() => setMoving(true)} data-testid="qb-move" title="Đổi học kì, kĩ năng, môn, lớp hoặc mức độ của các câu đã chọn">Chuyển kĩ năng, học kì</Btn>
            </> : null}
            <Btn icon="trophy" disabled={!me || !myClasses.length} onClick={() => setArena(true)} data-testid="qb-arena" title="Thêm câu vào bộ câu Đấu trường của lớp (Đấu 1–1, Leo tháp) hoặc mở giải đấu loại trực tiếp">Đưa vào Đấu trường</Btn>
            <Btn icon="play" disabled={!me} onClick={() => setPlay(true)} data-testid="qb-play" title="Thi đua trực tiếp trên lớp: kiểu Kahoot, Quizizz hoặc thẻ giấy">Chơi trực tiếp</Btn>
            <Btn kind="primary" icon="check" disabled={!me} onClick={() => setPack({ items: pickedItems() })} data-testid="qb-assign" title="Gom các câu đã chọn thành một gói (tên chủ đề / bài, mạch kiến thức) rồi giao cho học sinh ôn luyện">Tạo gói / giao cho học sinh ({picked.length} câu)</Btn>
          </> : <span className="tc-muted tc-small">Tích ô trước mỗi câu để gom thành gói giao cho học sinh, chia sẻ, chuyển kĩ năng, học kì, chơi trực tiếp hoặc xoá nhiều câu.</span>}
          {bulkDel === 'ask' ? (
            <div className="tc-w100">
              <ConfirmBar
                text={`Xoá ${editPicked.length} câu đã chọn?${lockedPicked ? ` ${lockedPicked} câu của thầy/cô khác giữ nguyên.` : ''}${hiddenEdit ? ` Trong đó ${hiddenEdit} câu đang bị bộ lọc ẩn đi.` : ''}${usedWarn}${editPicked.some((it) => usage[it.id]) ? ` Có ${editPicked.filter((it) => usage[it.id]).length} câu đang dùng trong bài giảng — slide đó sẽ báo thiếu câu hỏi.` : ''} Không hoàn tác được.`}
                confirmLabel={`Xoá ${editPicked.length} câu`}
                onCancel={() => setBulkDel(null)}
                onConfirm={() => void deleteMany(editPicked.map((it) => it.id))}
              />
            </div>
          ) : bulkDel ? <span className="tc-small" role="status">Đang xoá {bulkDel.done}/{bulkDel.total}…</span> : null}
        </div>
      ) : null}
      {view === 'packs' ? null : q.isLoading || (q.data && !bank) ? <Loading /> : !list.length ? (
        subject || grade || type || search.trim() || moreFilters ? <Empty icon="puzzle" title="Không có câu phù hợp">Bỏ bớt bộ lọc hoặc tạo câu mới.</Empty> : (
          <div className="tc-stack">
            <Empty icon="puzzle" title="Ngân hàng câu hỏi đang trống">Bấm <strong>Tạo hoạt động</strong> để soạn từng câu, <strong>Thêm nhanh nhiều câu</strong> để dán / nhập từ Excel{me?.role === 'admin' && ds.mode !== 'demo' ? ', hoặc nạp bộ câu hỏi mẫu ngay bên dưới' : '. Quản trị trường có thể nạp bộ câu hỏi mẫu'}.</Empty>
            {me?.role === 'admin' && ds.mode !== 'demo' ? <SampleContent /> : null}
          </div>
        )
      ) : (
        <>
        <ul className="tc-list tc-card tc-card--flush">
          {list.slice(0, shown).map((it) => (
            <li key={it.id} className={cx('tc-qbrow', picked.includes(it.id) && 'is-picked')}>
              <input type="checkbox" className="tc-qbrow__pick" checked={picked.includes(it.id)} onChange={() => togglePick(it.id)} aria-label={`Chọn câu: ${shorten(it.prompt.text, 60)}`} />
              <button type="button" className={cx('tc-listrow', open?.item.id === it.id && 'is-active')} onClick={() => void openFull(it, 'view')}>
                <TypeBadge type={it.type} />
                <span className="tc-listrow__main">{shorten(it.prompt.text, 120)}</span>
                <span className="tc-muted tc-small tc-listrow__meta">
                  {SUBJECTS[it.subject]?.name} · Lớp {it.grade}{itemTerm(it, packTerms) ? ` · HK${itemTerm(it, packTerms)}` : ''}{it.skills?.length ? <span title={it.skills.map(skillShort).join(' · ')}> · {shorten(skillShort(it.skills[0]), 34)}{it.skills.length > 1 ? ` +${it.skills.length - 1}` : ''}</span> : null}{usage[it.id] ? ` · ${usage[it.id].length} bài` : ''}
                  {it.hint?.trim() || it.explanation?.trim() || it.ownerId !== undefined ? (
                    <span className="qb-flags">
                      <ShareBadge owner={it.ownerId} name={authors.nameOf(it.ownerId)} shared={it.shared} sharedByPack={it.sharedByPack} meId={me?.id} />
                      {it.hint?.trim() ? <span className={cx('qb-flag', hintLeak(it) && 'is-warn')} title={hintLeak(it) ? 'Gợi ý có thể đang lộ đáp án' : 'Có hướng dẫn / gợi ý cách làm'}>Gợi ý</span> : null}
                      {it.explanation?.trim() ? <span className="qb-flag" title="Có đáp án / lời giải chi tiết">Lời giải</span> : null}
                    </span>
                  ) : null}
                </span>
              </button>
              {canEdit(it) ? <span className="tc-qbrow__acts">
                <Btn size="sm" kind="ghost" icon="pencil" title="Sửa câu này" aria-label={`Sửa câu: ${shorten(it.prompt.text, 50)}`} onClick={() => void openFull(it, 'edit')} data-testid="qb-row-edit" />
                <Btn size="sm" kind="ghost" icon="trash" title="Xoá câu này" aria-label={`Xoá câu: ${shorten(it.prompt.text, 50)}`} onClick={() => setRowDel(rowDel === it.id ? null : it.id)} data-testid="qb-row-del" />
              </span> : null}
              {rowDel === it.id ? (
                <div className="tc-qbrow__confirm">
                  <ConfirmBar text={`${usage[it.id] ? `Câu này đang dùng trong ${usage[it.id].length} bài giảng — xoá thì slide đó báo thiếu câu hỏi. Vẫn xoá?` : 'Xoá câu hỏi này? Không hoàn tác được.'}${usedWarn}`} confirmLabel="Xoá" busy={del.isPending} onCancel={() => setRowDel(null)} onConfirm={() => deleteOne(it)} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        {list.length > shown ? (
          <div className="tc-more">
            <span className="tc-muted tc-small">Đang hiện {shown}/{list.length} câu</span>
            <Btn onClick={() => setShown(shown + MORE_ROWS)} data-testid="qb-more-rows">Xem thêm {Math.min(MORE_ROWS, list.length - shown)} câu</Btn>
          </div>
        ) : null}
        </>
      )}

      {open ? (
        <aside className={cx('tc-drawer', open.mode === 'edit' && 'tc-drawer--wide')} aria-label="Chi tiết hoạt động">
          <header className="tc-drawer__head">
            <TypeBadge type={open.item.type} />
            <strong>{open.isNew ? 'Hoạt động mới' : open.mode === 'edit' ? 'Sửa hoạt động' : 'Xem trước'}</strong>
            <span className="tc-ebar__spacer" />
            <Btn kind="ghost" icon="close" aria-label="Đóng" onClick={close} />
          </header>
          <div className="tc-drawer__body">
            {open.load === 'busy' ? <Loading label="Đang tải câu hỏi và đáp án…" /> : open.load ? (
              <ErrorNote error={open.load.error} onRetry={() => void openFull(open.item, open.mode)} />
            ) : open.mode === 'view' ? (
              <>
                <ItemPreview key={open.item.id} item={open.item} />
                <HintExplain item={open.item} />
                <dl className="tc-dl">
                  <dt>Môn · lớp</dt><dd>{SUBJECTS[open.item.subject]?.name} · Lớp {open.item.grade}</dd>
                  <dt>Học kì</dt><dd>{termText(open.item, packTerms)}</dd>
                  {open.item.skills?.length ? <><dt>Kĩ năng</dt><dd>{open.item.skills.map((c) => skillShort(c)).join('; ')}</dd></> : null}
                  {open.item.skill ? <><dt>Yêu cầu cần đạt</dt><dd>{open.item.skill}</dd></> : null}
                  <dt>Dùng trong</dt><dd>{usage[open.item.id]?.join(', ') || 'Chưa dùng trong bài giảng nào'}</dd>
                  {open.item.ownerId !== undefined && !open.isNew ? <><dt>Người soạn</dt><dd data-testid="qb-author">{open.item.ownerId === null ? 'Bộ câu chung' : open.item.ownerId === me?.id ? 'Tôi' : authors.nameOf(open.item.ownerId) ?? 'Thầy/cô khác'}</dd></> : null}
                  {open.item.shared !== undefined ? <><dt>Ai dùng được</dt><dd>{open.item.shared ? 'Thầy cô cả trường' : open.item.sharedByPack ? 'Thầy cô cả trường (theo gói đã chia sẻ)' : open.item.ownerId === me?.id ? 'Chỉ mình tôi' : 'Chỉ người soạn'}</dd></> : null}
                  {open.item.updatedAt ? <><dt>Cập nhật</dt><dd>{relTime(open.item.updatedAt)}</dd></> : null}
                </dl>
              </>
            ) : (
              <>
                <div className="tc-qbplace" role="group" aria-label="Xếp trong ngân hàng">
                  <label className="tc-row tc-small">Học kì
                    <select className="tc-input tc-input--sm" value={String(termTagOf(open.item) ?? '')} onChange={(e) => setOpen({ ...open, item: { ...open.item, tags: withTermTag(open.item.tags, e.target.value ? Number(e.target.value) as Term | 0 : undefined) } as Item })} data-testid="qb-edit-term">
                      <option value="">{packTerms.has(open.item.id) ? `Theo gói: ${TERM_LABEL[packTerms.get(open.item.id)!].toLowerCase()}` : 'Chưa xếp'}</option>
                      <option value="1">Học kì 1</option><option value="2">Học kì 2</option>
                      {packTerms.has(open.item.id) || termTagOf(open.item) === 0 ? <option value="0">Không xếp</option> : null}
                    </select>
                  </label>
                  <span className="tc-row tc-small tc-wrap">Kĩ năng <SkillPicker subject={open.item.subject} grade={open.item.grade} value={open.item.skills ?? []} onChange={(skills) => setOpen({ ...open, item: { ...open.item, skills } as Item })} /></span>
                </div>
                <ItemStudio item={open.item} onChange={(it) => setOpen({ ...open, item: fitSkills(open.item, it) })} />
              </>
            )}
            <ErrorNote error={save.error ?? del.error} />
          </div>
          <footer className="tc-drawer__foot">
            {open.mode === 'view' ? (
              !canEdit(open.item) ? (
                <>
                  <span className="tc-small tc-muted">{open.item.ownerId === null ? 'Câu của bộ chung: thầy/cô dùng được, chỉ quản trị sửa, xoá.' : 'Câu của thầy/cô khác: chỉ dùng, không sửa, không xoá được.'}</span>
                  <span className="tc-ebar__spacer" />
                  <Btn kind="primary" icon="check" onClick={() => { setPicked((p) => (p.includes(open.item.id) ? p : [...p, open.item.id])); close(); }} data-testid="qb-use" title="Chọn câu này rồi gom gói, giao bài, chơi trực tiếp">Chọn để dùng</Btn>
                </>
              ) : confirm ? (
                <ConfirmBar text={`${usage[open.item.id] ? `Đang dùng trong ${usage[open.item.id].length} bài giảng — xóa thì slide đó báo thiếu câu hỏi. Vẫn xóa?` : 'Xóa hoạt động này?'}${usedWarn}`} busy={del.isPending} onCancel={() => setConfirm(false)} onConfirm={() => del.mutate(open.item.id, { onSuccess: close })} />
              ) : (
                <>
                  <Btn kind="danger" icon="trash" onClick={() => setConfirm(true)}>Xóa</Btn>
                  <span className="tc-ebar__spacer" />
                  <Btn icon="team" disabled={!!open.load} onClick={() => setSharing([open.item])} data-testid="qb-share-one">Chia sẻ</Btn>
                  <Btn disabled={!!open.load} onClick={() => duplicate(open.item)} title="Tạo một câu mới giống hệt câu này để sửa">Nhân bản câu này</Btn>
                  <Btn kind="primary" icon="pencil" disabled={!!open.load} onClick={() => setOpen({ ...open, mode: 'edit' })}>Sửa</Btn>
                </>
              )
            ) : (
              <>
                <span className="tc-ebar__spacer" />
                <Btn onClick={() => (open.isNew ? close() : void openFull(q.data?.find((x) => x.id === open.item.id) ?? open.item, 'view'))}>Hủy</Btn>
                <Btn kind="primary" onClick={doSave} disabled={save.isPending || !!open.load}>{save.isPending ? 'Đang lưu…' : 'Lưu'}</Btn>
              </>
            )}
          </footer>
        </aside>
      ) : null}
      {play && me ? <GameSetupDialog user={me} items={pickedItems()} onClose={() => setPlay(false)} /> : null}
      {arena && me ? <ArenaPoolDialog classes={myClasses} items={pickedItems()} onClose={() => setArena(false)} onDone={(text) => { setArena(false); setToast({ text }); }} /> : null}
      {sharing ? <ShareDialog kind="cau" rows={sharing.map((it) => ({ id: it.id, owner: it.ownerId, shared: it.shared, sharedByPack: it.sharedByPack }))} onClose={() => setSharing(null)} onDone={(text, x) => { setSharing(null); setToast({ text }); setOpen((o) => (o && x.ids.includes(o.item.id) ? { ...o, item: { ...o.item, shared: x.on } as Item } : o)); }} /> : null}
      {moving ? <MoveDialog items={editPicked} onClose={() => setMoving(false)} onMoved={moved} /> : null}
      {pack ? <PackDialog items={pack.items} pack={pack.pack} onClose={() => setPack(null)} onSaved={packSaved} /> : null}
      <QuickAddDialog
        open={quick}
        onClose={() => setQuick(false)}
        initial={{ ...(subject ? { subject } : {}), ...(grade ? { grade } : {}) }}
        onSaved={(n, ps) => (n > 0 || ps.length > 0) && setToast({ text: n === 0 ? `Đã lưu ${ps.length > 1 ? `${ps.length} gói` : `gói “${ps[0]!.title}”`}.` : ps.length > 1 ? `Đã lưu ${n} câu vào ngân hàng và ${ps.length} gói: ${ps.map((p) => `“${p.title}”`).join(', ')}.` : ps[0] ? `Đã lưu ${n} câu vào ngân hàng và gói “${ps[0].title}”.` : `Đã lưu ${n} câu vào ngân hàng.` })}
        onAssignPack={(p) => { setQuick(false); nav(`/giao-bai?goi=${encodeURIComponent(p.id)}`); }}
      />
      <TypePickerDialog open={typePick} onClose={() => setTypePick(false)} onPick={(t) => { setTypePick(false); setOpen({ item: newItemOfType(t, grade || focus, subject || undefined), mode: 'edit', isNew: true }); }} />
    </div>
  );
}
