import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Icon } from '@openedu/ui';
import { hintLeak, uid, subjectInGrade, subjectOptionsFor, type QPack } from '@openedu/contracts';
import { ACTIVITY_TYPES, SUBJECTS, type Grade, type Item, type ItemType, type SubjectId } from '@openedu/contracts';
import { itemTopics, qpackTopicsFor, useCurrentUser, useDataSource, useDeleteItem, useItems, useLessons, usePassages, useQPacks, useSaveItem } from '@openedu/data';
import { useClasses } from '../lib/focusGrade';
import { Btn, ConfirmBar, Empty, ErrorNote, FoldBtn, Loading, PageHead, Seg } from '../components/common';
import { HintExplain, PackDialog, PackList } from './qpack/packs';
import { SampleContent } from './admin/Admin';
import { ItemPreview, ItemStudio, newItemOfType, TypeBadge, TypePickerDialog } from '../components/items';
import { cx, relTime, shorten } from '../lib/format';
import { exportBankXlsx, QuickAddDialog } from './itembank/QuickAdd';
import { GameSetupDialog } from './live/GameSetup';
import { ArenaPoolDialog } from './arena/ArenaPoolDialog';
import { byFocus, useFocusGrade } from '../lib/focusGrade';

/** Hiện từng phần cho nhẹ máy và dễ cuộn: 40 câu đầu, mỗi lần bấm "Xem thêm" 100 câu nữa. */
const FIRST_ROWS = 40;
const MORE_ROWS = 100;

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
  // Lọc thêm (trên máy): mạch kiến thức, gợi ý / lời giải, thuộc gói nào.
  const [topic, setTopic] = useState('');
  const [help, setHelp] = useState<'' | 'full' | 'no-hint' | 'no-expl'>('');
  const [inPack, setInPack] = useState('');
  // Điện thoại: ô lọc sau nút "Lọc", nút ít dùng sau nút "Thêm".
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [actsOpen, setActsOpen] = useState(false);
  const [shown, setShown] = useState(FIRST_ROWS);
  useEffect(() => { setShown(FIRST_ROWS); }, [subject, grade, type, search, topic, help, inPack]);
  // load: đang tải / không tải được câu đầy đủ → chưa hiện xem trước, chưa cho sửa.
  const [open, setOpen] = useState<{ item: Item; mode: 'view' | 'edit'; isNew?: boolean; load?: 'busy' | { error: unknown } } | null>(null);
  const [typePick, setTypePick] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [quick, setQuick] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [play, setPlay] = useState(false);
  const [rowDel, setRowDel] = useState<string | null>(null);
  const [bulkDel, setBulkDel] = useState<null | 'ask' | { done: number; total: number; failed: string[] }>(null);
  const me = useCurrentUser().data;
  const [arena, setArena] = useState(false);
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
  // Câu đọc hiểu (thuộc một bài đọc) để riêng ở mục Đọc hiểu — không hiện lẫn ở đây.
  const passages = usePassages({});
  const inPassage = useMemo(() => new Set((passages.data ?? []).flatMap((p) => p.itemIds)), [passages.data]);
  // Chờ danh sách bài đọc (lỗi thì thôi) để câu đọc hiểu không hiện thoáng qua rồi biến mất.
  const bank = useMemo(() => (q.data && !passages.isPending ? q.data.filter((it) => !inPassage.has(it.id)) : undefined), [q.data, passages.isPending, inPassage]);
  const hiddenReading = bank ? (q.data?.length ?? 0) - bank.length : 0;
  const topicOptions = useMemo(() => (subject && grade ? qpackTopicsFor(subject, grade) : [...new Set((bank ?? []).flatMap(itemTopics))].sort((a, b) => a.localeCompare(b, 'vi'))), [subject, grade, bank]);
  const list = useMemo(() => {
    const byTime = bank ? [...bank].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')) : [];
    const f = byTime.filter((it) =>
      (!topic || itemTopics(it).includes(topic))
      && (!help || (help === 'full' ? !!it.hint?.trim() && !!it.explanation?.trim() : help === 'no-hint' ? !it.hint?.trim() : !it.explanation?.trim()))
      && (!inPack || (inPack === 'none' ? !packOf.has(it.id) : (packOf.get(it.id) ?? []).includes(inPack))));
    return grade ? f : byFocus(f, focus, (it) => it.grade);
  }, [bank, grade, focus, topic, help, inPack, packOf]);
  const moreFilters = !!(topic || help || inPack);
  const filterLabel = [grade ? `Lớp ${grade}` : 'Mọi lớp', subject && SUBJECTS[subject].name, type && ACTIVITY_TYPES.find((t) => t.type === type)?.label].filter(Boolean).join(', ')
    + (moreFilters ? ` +${[topic, help, inPack].filter(Boolean).length}` : '');

  const close = () => { setOpen(null); setConfirm(false); save.reset(); };
  const doSave = () => open && save.mutate(open.item, { onSuccess: (it) => setOpen({ item: it, mode: 'view' }) });
  /**
   * Mở câu trong danh sách. Danh sách không kèm đáp án nên tải câu đầy đủ trước; không tải được thì báo lỗi,
   * KHÔNG mở khung sửa — sửa câu thiếu đáp án rồi lưu là mất đáp án cũ.
   */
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
        failed.push(`“${shorten(list.find((x) => x.id === id)?.prompt.text ?? id, 50)}”: ${e instanceof Error ? e.message : String(e)}`);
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
      <PageHead title="Ngân hàng câu hỏi" sub="Câu hỏi dùng chung cho bài giảng, luyện tập, lớp trực tiếp. Gom câu thành gói để giao cho học sinh ôn." actions={<>
        <FoldBtn open={actsOpen} onToggle={() => setActsOpen((o) => !o)} testId="qb-acts">Thêm</FoldBtn>
        <div className={cx('tc-fold', actsOpen && 'is-open')}>
        <Link className="tc-btn tc-btn--ghost" to="/ki-nang" title="Xem, thêm, sửa, xoá kĩ năng; xuất danh mục kĩ năng ra Excel" data-testid="qb-skills"><Icon name="puzzle" size={16} /><span>Danh mục kĩ năng</span></Link>
        <Btn icon="upload" onClick={() => void doExport()} disabled={!list.length || exporting} title="Xuất các câu đang hiện (theo bộ lọc) ra Excel, cùng mẫu với nhập">{exporting ? 'Đang xuất…' : 'Xuất ra Excel'}</Btn>
        <Btn icon="plus" onClick={() => setQuick(true)} data-testid="qb-open">Thêm nhanh nhiều câu</Btn>
        </div>
        <Btn kind="primary" icon="plus" onClick={() => setTypePick(true)}>Tạo hoạt động</Btn>
      </>} />
      {toast ? <div className={cx('tc-alert tc-bank__toast', toast.error ? 'tc-alert--error' : 'tc-alert--ok')} role="status"><span>{toast.text}</span><Btn size="sm" kind="ghost" icon="close" aria-label="Đóng thông báo" onClick={() => setToast(null)} /></div> : null}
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
          <select className="tc-input" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Mạch kiến thức" data-testid="qb-filter-topic">
            <option value="">Mọi mạch kiến thức</option>
            {topicOptions.map((t) => <option key={t} value={t}>{t}</option>)}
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
          {moreFilters ? <Btn size="sm" kind="ghost" icon="close" onClick={() => { setTopic(''); setHelp(''); setInPack(''); }}>Bỏ lọc thêm</Btn> : null}
        </div>
      ) : null}
      {view === 'packs' ? (
        <PackList subject={subject || undefined} grade={grade || undefined} onAssign={(p) => nav(`/giao-bai?goi=${encodeURIComponent(p.id)}`)} onEdit={(p) => setPack({ pack: p })} onNew={() => setView('items')} />
      ) : null}
      {view === 'items' && list.length ? (
        <div className="tc-qbbar" data-testid="qb-bar">
          <label className="tc-row tc-small"><input type="checkbox" checked={list.length > 0 && list.every((it) => picked.includes(it.id))} onChange={(e) => setPicked(e.target.checked ? Array.from(new Set([...picked, ...list.map((it) => it.id)])) : picked.filter((id) => !list.some((it) => it.id === id)))} data-testid="qb-pick-all" /> {list.length > shown ? `Chọn cả ${list.length} câu (gồm câu chưa hiện)` : 'Chọn tất cả câu đang hiện'}</label>
          {picked.length ? <>
            <strong className="tc-small">Đã chọn {picked.length} câu</strong>
            <Btn size="sm" kind="ghost" onClick={() => setPicked([])}>Bỏ chọn</Btn>
            <span className="tc-ebar__spacer" />
            <Btn kind="danger" icon="trash" disabled={!!bulkDel} onClick={() => setBulkDel('ask')} data-testid="qb-del-picked">Xoá {picked.length} câu</Btn>
            <Btn icon="trophy" disabled={!me || !myClasses.length} onClick={() => setArena(true)} data-testid="qb-arena" title="Thêm câu vào bộ câu Đấu trường của lớp (Đấu 1–1, Leo tháp) hoặc mở giải đấu loại trực tiếp">Đưa vào Đấu trường</Btn>
            <Btn icon="play" disabled={!me} onClick={() => setPlay(true)} data-testid="qb-play" title="Thi đua trực tiếp trên lớp: kiểu Kahoot, Quizizz hoặc thẻ giấy">Chơi trực tiếp</Btn>
            <Btn kind="primary" icon="check" disabled={!me} onClick={() => setPack({ items: picked.map((id) => (q.data ?? []).find((it) => it.id === id)).filter((x): x is Item => !!x) })} data-testid="qb-assign" title="Gom các câu đã chọn thành một gói (tên chủ đề / bài, mạch kiến thức) rồi giao cho học sinh ôn luyện">Tạo gói / giao cho học sinh ({picked.length} câu)</Btn>
          </> : <span className="tc-muted tc-small">Tích ô trước mỗi câu để gom thành gói giao cho học sinh, chơi trực tiếp hoặc xoá nhiều câu.</span>}
          {bulkDel === 'ask' ? (
            <div className="tc-w100">
              <ConfirmBar
                text={`Xoá ${picked.length} câu đã chọn?${picked.some((id) => usage[id]) ? ` Có ${picked.filter((id) => usage[id]).length} câu đang dùng trong bài giảng — slide đó sẽ báo thiếu câu hỏi.` : ''} Không hoàn tác được.`}
                confirmLabel={`Xoá ${picked.length} câu`}
                onCancel={() => setBulkDel(null)}
                onConfirm={() => void deleteMany([...picked])}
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
                  {SUBJECTS[it.subject]?.name} · Lớp {it.grade}{usage[it.id] ? ` · ${usage[it.id].length} bài` : ''}
                  {it.hint?.trim() || it.explanation?.trim() ? (
                    <span className="qb-flags">
                      {it.hint?.trim() ? <span className={cx('qb-flag', hintLeak(it) && 'is-warn')} title={hintLeak(it) ? 'Gợi ý có thể đang lộ đáp án' : 'Có hướng dẫn / gợi ý cách làm'}>Gợi ý</span> : null}
                      {it.explanation?.trim() ? <span className="qb-flag" title="Có đáp án / lời giải chi tiết">Lời giải</span> : null}
                    </span>
                  ) : null}
                </span>
              </button>
              <span className="tc-qbrow__acts">
                <Btn size="sm" kind="ghost" icon="pencil" title="Sửa câu này" aria-label={`Sửa câu: ${shorten(it.prompt.text, 50)}`} onClick={() => void openFull(it, 'edit')} data-testid="qb-row-edit" />
                <Btn size="sm" kind="ghost" icon="trash" title="Xoá câu này" aria-label={`Xoá câu: ${shorten(it.prompt.text, 50)}`} onClick={() => setRowDel(rowDel === it.id ? null : it.id)} data-testid="qb-row-del" />
              </span>
              {rowDel === it.id ? (
                <div className="tc-qbrow__confirm">
                  <ConfirmBar text={usage[it.id] ? `Câu này đang dùng trong ${usage[it.id].length} bài giảng — xoá thì slide đó báo thiếu câu hỏi. Vẫn xoá?` : 'Xoá câu hỏi này? Không hoàn tác được.'} confirmLabel="Xoá" busy={del.isPending} onCancel={() => setRowDel(null)} onConfirm={() => deleteOne(it)} />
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
                  {open.item.skill ? <><dt>Yêu cầu cần đạt</dt><dd>{open.item.skill}</dd></> : null}
                  <dt>Dùng trong</dt><dd>{usage[open.item.id]?.join(', ') || 'Chưa dùng trong bài giảng nào'}</dd>
                  {open.item.updatedAt ? <><dt>Cập nhật</dt><dd>{relTime(open.item.updatedAt)}</dd></> : null}
                </dl>
              </>
            ) : (
              <ItemStudio item={open.item} onChange={(it) => setOpen({ ...open, item: it })} />
            )}
            <ErrorNote error={save.error ?? del.error} />
          </div>
          <footer className="tc-drawer__foot">
            {open.mode === 'view' ? (
              confirm ? (
                <ConfirmBar text={usage[open.item.id] ? `Đang dùng trong ${usage[open.item.id].length} bài giảng — xóa thì slide đó báo thiếu câu hỏi. Vẫn xóa?` : 'Xóa hoạt động này?'} busy={del.isPending} onCancel={() => setConfirm(false)} onConfirm={() => del.mutate(open.item.id, { onSuccess: close })} />
              ) : (
                <>
                  <Btn kind="danger" icon="trash" onClick={() => setConfirm(true)}>Xóa</Btn>
                  <span className="tc-ebar__spacer" />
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
      {play && me ? <GameSetupDialog user={me} items={picked.map((id) => (q.data ?? []).find((it) => it.id === id)).filter((x): x is Item => !!x)} onClose={() => setPlay(false)} /> : null}
      {arena && me ? <ArenaPoolDialog classes={myClasses} items={picked.map((id) => (q.data ?? []).find((it) => it.id === id)).filter((x): x is Item => !!x)} onClose={() => setArena(false)} onDone={(text) => { setArena(false); setToast({ text }); }} /> : null}
      {pack ? <PackDialog items={pack.items} pack={pack.pack} onClose={() => setPack(null)} onSaved={packSaved} /> : null}
      <QuickAddDialog
        open={quick}
        onClose={() => setQuick(false)}
        initial={{ ...(subject ? { subject } : {}), ...(grade ? { grade } : {}) }}
        onSaved={(n, ps) => n > 0 && setToast({ text: ps.length > 1 ? `Đã lưu ${n} câu vào ngân hàng và ${ps.length} gói: ${ps.map((p) => `“${p.title}”`).join(', ')}.` : ps[0] ? `Đã lưu ${n} câu vào ngân hàng và gói “${ps[0].title}”.` : `Đã lưu ${n} câu vào ngân hàng.` })}
        onAssignPack={(p) => { setQuick(false); nav(`/giao-bai?goi=${encodeURIComponent(p.id)}`); }}
      />
      <TypePickerDialog open={typePick} onClose={() => setTypePick(false)} onPick={(t) => { setTypePick(false); setOpen({ item: newItemOfType(t, grade || focus, subject || undefined), mode: 'edit', isNew: true }); }} />
    </div>
  );
}
