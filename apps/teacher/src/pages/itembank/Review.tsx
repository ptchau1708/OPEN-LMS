import { Fragment, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { cleanEvidence, hintLeak, itemSkill, PASSAGE_GENRE_LABEL, TEXT_STRUCTURE_LABEL, passageError, passageWords, qpackError, quoteBlock, READING_SKILL_LABEL, type Grade, type Item, type ItemBase, type Passage, type PassageEvidence, type PassageGenre, type QPack, type SubjectId, subjectInGrade, subjectOptionsFor } from '@openedu/contracts';
import { qpackResolveTopics, useCurrentUser, useDataSource, useItems, usePassages, useQPacks, useSavePassage, useSaveQPack, withTermTag, type Term } from '@openedu/data';
import { packDraftFor, PackFields, type PackDraft } from '../qpack/packs';
import { Btn, Dialog, Empty } from '../../components/common';
import { ItemPreview, ItemStudio, TypeBadge } from '../../components/items';
import { cx } from '../../lib/format';
import type { DraftItem as Draft, DraftPassage } from '@openedu/data/import';
import { errText, type ImportLib } from './lib';
import { SkillPicker } from './SkillPicker';
import { SubjectOptions } from '../../components/SubjectOptions';
import { useFocusGrade } from '../../lib/focusGrade';

type Status = 'ready' | 'missing-answer' | 'review';

interface Row {
  d: Draft;
  selected: boolean;
  saved?: boolean;
  error?: string;
}

const DIFF: { value: NonNullable<ItemBase['difficulty']>; label: string }[] = [
  { value: 'nhan-biet', label: 'Nhận biết' },
  { value: 'ket-noi', label: 'Kết nối' },
  { value: 'van-dung', label: 'Vận dụng' },
];
const STATUS_TEXT: Record<Status | 'saved', string> = { ready: 'Sẵn sàng', 'missing-answer': 'Thiếu đáp án', review: 'Cần xem lại', saved: 'Đã lưu' };
const AI_ANSWER_TAG = 'dap-an-ai';
const SOURCE_TEXT: Record<string, string> = { text: 'văn bản dán', xlsx: 'tệp Excel', docx: 'tệp Word', ai: 'AI', manual: 'gõ nhanh' };

/** Khoá gói của một câu (tên gói ghi trong tệp); null = câu không thuộc gói nào trong tệp. */
const groupKey = (d: Draft): string | null => (d.pack?.title ? titleKey(d.pack.title) : null);

/** Gói ghi trong tệp (dòng "Tên gói:" / cột Tên gói): mỗi gói một bản nháp sửa được. */
interface FileGroup { key: string; on: boolean; open: boolean; draft: PackDraft; unknown: string[]; saved?: QPack; /** Tệp có ghi mạch cho gói. */ topicsGiven: boolean; /** Trùng tên gói đã có mà vẫn muốn tạo gói mới. */ fresh?: boolean }
const titleKey = (t: string): string => t.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

function initGroups(drafts: Draft[]): FileGroup[] {
  const by = new Map<string, Draft[]>();
  for (const d of drafts) {
    const k = groupKey(d);
    if (k) by.set(k, [...(by.get(k) ?? []), d]);
  }
  return [...by.entries()].map(([key, ds]) => {
    const base = packDraftFor(ds.map((d) => d.item));
    const res = qpackResolveTopics([...new Set(ds.flatMap((d) => d.pack?.topics ?? []))], base.subject, base.grade);
    const draft: PackDraft = { ...base, title: ds[0]!.pack!.title, topics: res.topics.length ? res.topics : base.topics.length ? base.topics : readingTopics(ds, base) };
    return { key, on: true, open: false, draft, unknown: res.unknown, topicsGiven: res.topics.length > 0 };
  });
}

/** Gói cho các câu KHÔNG ghi tên gói trong tệp (mạch ghi trong tệp — nếu có — điền sẵn). */
function initLoose(drafts: Draft[]): { on: boolean; draft: PackDraft; unknown: string[] } {
  const loose = drafts.filter((d) => !groupKey(d));
  const draft = packDraftFor(loose.map((d) => d.item));
  const raw = [...new Set(loose.flatMap((d) => d.pack?.topics ?? []))];
  const res = raw.length ? qpackResolveTopics(raw, draft.subject, draft.grade) : { topics: [], unknown: [] };
  const sameSet = loose.length > 1 && new Set(loose.map((d) => `${d.item.subject}:${d.item.grade}`)).size === 1;
  const topics = res.topics.length ? res.topics : draft.topics.length ? draft.topics : readingTopics(loose, draft);
  // Tệp xuất ra rồi tải lên lại để cập nhật câu cũ: không tự gom thành gói mới.
  return { on: raw.length > 0 || (sameSet && !loose.every((d) => d.updatesExisting)), draft: { ...draft, topics }, unknown: res.unknown };
}

/** Gói có câu đọc hiểu mà chưa có mạch → mạch "Đọc" (nếu môn / lớp có mạch này). */
function readingTopics(ds: Draft[], base: PackDraft): string[] {
  return ds.some((d) => d.passage) ? qpackResolveTopics(['Đọc'], base.subject, base.grade).topics : [];
}

/** Màn hình soát chung cho mọi cách thêm nhanh: kiểm tra, sửa, gắn thẻ, lưu nhiều câu một lần. */
export function ReviewScreen({ lib, drafts, notes, onClose, onBack, onSaved, onAssignPack }: {
  lib: ImportLib;
  drafts: Draft[];
  notes?: string[];
  onClose: () => void;
  onBack: () => void;
  /** n câu đã lưu; packs: các gói vừa lưu / cập nhật. */
  onSaved?: (n: number, packs: QPack[]) => void;
  onAssignPack?: (p: QPack) => void;
}) {
  const ds = useDataSource();
  const savePack = useSaveQPack();
  const savePassage = useSavePassage();
  // Bài đọc (đọc hiểu) đọc từ tệp: sửa được; lưu sau khi lưu câu, giữ thứ tự câu.
  const [passages, setPassages] = useState<Record<string, { draft: DraftPassage; saved?: Passage }>>(() => {
    const out: Record<string, { draft: DraftPassage }> = {};
    for (const d of drafts) if (d.passage && !out[d.passage.key]) out[d.passage.key] = { draft: d.passage };
    return out;
  });
  const patchPassage = (key: string, patch: Partial<DraftPassage>): void => setPassages((m) => (m[key] ? { ...m, [key]: { ...m[key], draft: { ...m[key].draft, ...patch } } } : m));
  // Gói ghi trong tệp (nhiều gói một tệp được) + một gói cho các câu còn lại (tên chủ đề / bài, 1–3 mạch). Câu vẫn nằm trong ngân hàng.
  const [groups, setGroups] = useState<FileGroup[]>(() => initGroups(drafts));
  // Câu không ghi tên gói: bật sẵn khi cùng môn, cùng lớp (một bộ câu theo chủ đề) hoặc tệp có ghi mạch; nhập lẫn nhiều môn / lớp thì để thầy/cô tự bật.
  const [loose0] = useState(() => initLoose(drafts));
  const [asPack, setAsPack] = useState(loose0.on);
  const [packDraft, setPackDraft] = useState<PackDraft>(loose0.draft);
  const [pack, setPack] = useState<QPack | null>(null);
  const patchGroup = (key: string, fn: (g: FileGroup) => FileGroup): void => setGroups((gs) => gs.map((g) => (g.key === key ? fn(g) : g)));
  const qc = useQueryClient();
  const bank = useItems();
  const bankPassages = usePassages(undefined, { enabled: drafts.some((d) => !!d.passage) }).data;
  const me = useCurrentUser().data;
  const packList = useQPacks().data;
  /** Gói của thầy/cô đã có cùng tên, môn, lớp: mặc định thêm câu vào gói đó, không tạo gói trùng. */
  const sameGroup = (g: FileGroup): QPack | undefined => packList?.find((p) => titleKey(p.title) === titleKey(g.draft.title) && p.subject === g.draft.subject && p.grade === g.draft.grade && !!me && p.createdBy === me.id);
  const [rows, setRows] = useState<Row[]>(() => drafts.map((d) => ({ d, selected: true })));
  const [focus, setFocus] = useState<string | null>(drafts[0]?.rowId ?? null);
  const [skipDup, setSkipDup] = useState(true);
  const [detail, setDetail] = useState<Row | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; failed: number } | null>(null);
  // Lưu xong câu thì còn lưu các gói / bài đọc: chưa xong mà đóng trang là mất gói, nên vẫn tính là đang lưu.
  const [packing, setPacking] = useState<{ done: number; total: number } | null>(null);
  // Môn / lớp chung của các câu (đọc từ đề hoặc mặc định) → hiện sẵn ở hàng "Đặt cho … câu đã chọn".
  const [bulk, setBulk] = useState<{ subject: SubjectId | ''; grade: Grade | 0; difficulty: ItemBase['difficulty'] | ''; term: Term | 0; skills: string[] }>(() => {
    const one = <T,>(vals: T[]): T | undefined => (vals.length && vals.every((v) => v === vals[0]) ? vals[0] : undefined);
    return { subject: one(drafts.map((d) => d.item.subject)) ?? '', grade: one(drafts.map((d) => d.item.grade)) ?? 0, difficulty: '', term: 0, skills: [] };
  });
  const bulkSubject = bulk.subject || focusRowSubject(drafts, focus);
  const focusGrade = useFocusGrade().grade;
  const bulkGrade = (bulk.grade || drafts.find((d) => d.rowId === focus)?.item.grade || focusGrade) as Grade;

  const status = (r: Row): Status => lib.draftStatus(r.d);
  const dups = useMemo(() => {
    // Câu "cập nhật" (có Mã câu) không tính là trùng với chính nó — findDuplicate bỏ qua cùng id.
    const marks = lib.markDuplicates(rows.map((r) => r.d.item), (bank.data ?? []).filter((b) => !rows.some((r) => r.saved && r.d.item.id === b.id)), {
      drafts: rows.map((r) => (r.d.passage ? passages[r.d.passage.key]?.draft.body : null)), bank: bankPassages,
    });
    return Object.fromEntries(rows.map((r, i) => [r.d.rowId, marks[i]]));
  }, [rows, bank.data, bankPassages, passages, lib]);
  const isBlockedDup = (r: Row): boolean => skipDup && !!dups[r.d.rowId] && !r.d.updatesExisting;
  const canSave = (r: Row): boolean => !r.saved && r.selected && status(r) === 'ready' && !isBlockedDup(r);

  const pending = rows.filter((r) => !r.saved);
  const counts = { ready: 0, 'missing-answer': 0, review: 0 } as Record<Status, number>;
  pending.forEach((r) => { counts[status(r)]++; });
  const dupCount = pending.filter((r) => dups[r.d.rowId]).length;
  const toSave = rows.filter(canSave);
  const selectedPending = pending.filter((r) => r.selected);
  const blocked = selectedPending.length - toSave.length;
  const focusRow = rows.find((r) => r.d.rowId === focus) ?? null;
  const busy = !!packing || (!!progress && progress.done < progress.total);
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent): void => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);
  const anyDemo = rows.some((r) => r.d.demo);

  const patch = (rowId: string, fn: (d: Draft) => Draft): void => setRows((rs) => rs.map((r) => (r.d.rowId === rowId ? { ...r, d: fn(r.d), error: undefined } : r)));
  const setItem = (rowId: string, item: Item): void => patch(rowId, (d) => ({ ...d, item }));
  const setAll = (selected: boolean): void => setRows((rs) => rs.map((r) => (r.saved ? r : { ...r, selected })));
  const selectReady = (): void => setRows((rs) => rs.map((r) => (r.saved ? r : { ...r, selected: status(r) === 'ready' && !isBlockedDup(r) })));

  const applyBulk = (): void => {
    setRows((rs) => rs.map((r) => {
      if (r.saved || !r.selected) return r;
      const it = { ...r.d.item } as Item;
      if (bulk.subject) it.subject = bulk.subject;
      if (bulk.grade) it.grade = bulk.grade;
      if (bulk.difficulty) it.difficulty = bulk.difficulty;
      if (bulk.term) it.tags = withTermTag(it.tags, bulk.term);
      if (bulk.skills.length) it.skills = [...new Set([...(it.skills ?? []), ...bulk.skills])];
      return { ...r, d: { ...r.d, item: it } };
    }));
  };

  const looseRows = rows.filter((r) => !groupKey(r.d));
  const groupRows = (key: string): Row[] => rows.filter((r) => groupKey(r.d) === key);
  const liveGroups = groups.filter((g) => groupRows(g.key).length > 0);
  const packOn = (asPack && looseRows.length > 0) || liveGroups.some((g) => g.on);
  const packBad = (() => {
    for (const [key, ps] of Object.entries(passages)) {
      if (!rows.some((r) => r.d.passage?.key === key)) continue;
      const e = passageError({ title: ps.draft.title || 'Bài đọc', body: ps.draft.body, itemIds: [], topics: [] });
      if (e) return `Bài đọc “${ps.draft.title || '…'}”: ${e}`;
    }
    for (const g of liveGroups) {
      if (!g.on) continue;
      const e = qpackError({ ...g.draft, itemIds: ['x'] });
      if (e) return `Gói “${g.draft.title || '…'}”: ${e}`;
    }
    return asPack && looseRows.length ? qpackError({ ...packDraft, itemIds: ['x'] }) : null;
  })();
  /** Gói, bài đọc chưa lưu được (mất mạng…) dù câu đã lưu — cho bấm lưu lại. */
  const packsLeft = [...Object.entries(passages).filter(([key, ps]) => !ps.saved && rows.some((r) => r.saved && r.d.passage?.key === key)), ...liveGroups.filter((g) => g.on && !g.saved && groupRows(g.key).some((r) => r.saved)), ...(asPack && !pack && looseRows.some((r) => r.saved) ? [null] : [])].length;
  const save = async (onlyPacks = false): Promise<void> => {
    const list = onlyPacks ? [] : rows.filter(canSave);
    if ((!list.length && !onlyPacks) || packBad) return;
    const savedId = new Map(rows.filter((r) => r.saved).map((r) => [r.d.rowId, r.d.item.id] as const));
    const groupsOn = groups.filter((g) => g.on && !(onlyPacks && g.saved));
    const passagesOn = Object.entries(passages).filter(([, ps]) => !(onlyPacks && ps.saved));
    const packTotal = passagesOn.length + groupsOn.length + (asPack && looseRows.length ? 1 : 0);
    if (packTotal) setPacking({ done: 0, total: packTotal });
    const packDone = (): void => setPacking((p) => (p ? { ...p, done: p.done + 1 } : p));
    if (!onlyPacks) setProgress({ done: 0, total: list.length, failed: 0 });
    let i = 0;
    let done = 0;
    let failed = 0;
    const worker = async (): Promise<void> => {
      while (i < list.length) {
        const r = list[i++];
        const it = { ...r.d.item, tags: (r.d.item.tags ?? []).filter((t) => t !== AI_ANSWER_TAG) } as Item;
        if (!it.tags?.length) delete it.tags;
        try {
          const saved = await ds.saveItem(it);
          savedId.set(r.d.rowId, saved.id);
          setRows((rs) => rs.map((x) => (x.d.rowId === r.d.rowId ? { ...x, saved: true, selected: false, error: undefined, d: { ...x.d, item: saved } } : x)));
        } catch (e) {
          failed++;
          setRows((rs) => rs.map((x) => (x.d.rowId === r.d.rowId ? { ...x, error: errText(e) } : x)));
        }
        done++;
        setProgress({ done, total: list.length, failed });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    void qc.invalidateQueries({ queryKey: ['items'] });
    void qc.invalidateQueries({ queryKey: ['itemsByIds'] });
    const saved: QPack[] = [];
    const idsOf = (list: Row[]): string[] => [...new Set(list.map((r) => savedId.get(r.d.rowId)).filter((x): x is string => !!x))].slice(0, 100);
    const put = async (old: QPack | null | undefined, d: PackDraft, ids: string[]): Promise<QPack | undefined> => {
      if (!ids.length) return undefined;
      try {
        const p = await savePack.mutateAsync({
          ...(old ? { id: old.id } : {}), title: d.title.trim(), subject: d.subject, grade: d.grade, topics: d.topics, itemIds: ids,
          ...(d.note.trim() ? { note: d.note.trim() } : {}),
        });
        saved.push(p);
        return p;
      } catch { return undefined; /* lỗi hiện ở savePack.error */ }
    };
    for (const [key, ps] of passagesOn) {
      const its = rows.filter((r) => r.d.passage?.key === key);
      const ids = [...new Set([...(ps.saved?.itemIds ?? []), ...its.map((r) => savedId.get(r.d.rowId)).filter((x): x is string => !!x)])];
      if (!ids.length) { packDone(); continue; }
      const base = packDraftFor(its.map((r) => r.d.item));
      try {
        const p = await savePassage.mutateAsync({
          ...(ps.saved ? { id: ps.saved.id } : {}), title: ps.draft.title.trim() || 'Bài đọc', genre: ps.draft.genre, body: ps.draft.body,
          ...(ps.draft.author?.trim() ? { author: ps.draft.author.trim() } : {}), ...(ps.draft.glossary?.length ? { glossary: ps.draft.glossary } : {}),
          ...(ps.draft.background?.trim() ? { background: ps.draft.background.trim() } : ps.saved?.background ? { background: ps.saved.background } : {}),
          ...(ps.saved?.warmup ? { warmup: true } : {}),
          // Đợt 3: bản dễ / bản vừa, sơ đồ ý, ảnh (link), luyện đọc to — từ tệp; lưu lại lần nữa thì giữ phần đã soạn ở trang bài đọc
          ...(ps.draft.simpleBody ?? ps.saved?.simpleBody ? { simpleBody: ps.draft.simpleBody ?? ps.saved?.simpleBody } : {}),
          ...(ps.draft.midBody ?? ps.saved?.midBody ? { midBody: ps.draft.midBody ?? ps.saved?.midBody } : {}),
          ...(ps.draft.organizer ?? ps.saved?.organizer ? { organizer: ps.draft.organizer ?? ps.saved?.organizer } : {}),
          ...(ps.draft.image ?? ps.saved?.image ? { image: ps.draft.image ?? ps.saved?.image } : {}),
          ...(ps.draft.fluency || ps.saved?.fluency ? { fluency: true } : {}),
          ...(ps.saved?.guide ? { guide: ps.saved.guide } : {}), ...(ps.saved?.modelAudio ? { modelAudio: ps.saved.modelAudio } : {}),
          subject: base.subject, grade: base.grade, topics: qpackResolveTopics(['Đọc'], base.subject, base.grade).topics, itemIds: ids.slice(0, 30),
          evidence: evidenceForSave(ps.draft, ps.saved, its.flatMap((r) => (savedId.get(r.d.rowId) && r.d.evidence ? [[savedId.get(r.d.rowId)!, r.d.evidence] as const] : []))),
        });
        setPassages((m) => ({ ...m, [key]: { ...m[key]!, saved: p } }));
      } catch { /* lỗi hiện ở savePassage.error */ }
      packDone();
    }
    for (const g of groupsOn) {
      const old = g.saved ?? (g.fresh ? undefined : sameGroup(g));
      const ids = idsOf(groupRows(g.key));
      const p = await put(old, old && !g.saved ? { ...g.draft, topics: g.topicsGiven || g.open || !old.topics.length ? g.draft.topics : old.topics, note: g.draft.note || (old.note ?? '') } : g.draft,
        old && ids.length ? [...new Set([...old.itemIds, ...ids])].slice(0, 100) : ids);
      if (p) patchGroup(g.key, (x) => ({ ...x, saved: p }));
      packDone();
    }
    if (asPack) {
      const p = await put(pack, packDraft, idsOf(looseRows));
      if (p) setPack(p);
    }
    setPacking(null);
    onSaved?.(done - failed, saved);
  };
  const savedPacks = [...liveGroups.map((g) => g.saved).filter((x): x is QPack => !!x), ...(pack ? [pack] : [])];

  const allSaved = rows.length > 0 && rows.every((r) => r.saved);
  const savedCount = rows.filter((r) => r.saved).length;

  return (
    <Dialog
      open
      onClose={busy ? () => undefined : onClose}
      title="Soát câu hỏi trước khi lưu"
      full
      footer={
        <>
          <span className="tc-small tc-muted tc-qb-footnote">
            {progress ? (
              <span className="tc-row" role="status">
                <span className="tc-progress tc-qb-progress"><i style={{ width: `${Math.round((packing && progress.done >= progress.total ? packing.done / packing.total : progress.done / progress.total) * 100)}%` }} /></span>
                {progress.done < progress.total ? `Đang lưu ${progress.done}/${progress.total}…` : packing ? `Đã lưu câu. Đang lưu ${Object.keys(passages).length ? 'bài đọc / gói' : 'gói'} ${Math.min(packing.done + 1, packing.total)}/${packing.total} — chưa đóng trang.` : `Đã lưu ${progress.total - progress.failed}/${progress.total} câu${progress.failed ? ` — ${progress.failed} câu lỗi (xem dòng đỏ)` : ''}.`}
              </span>
            ) : blocked > 0 ? `${blocked} câu đã chọn chưa lưu được (thiếu đáp án / cần xem lại${skipDup ? ' / trùng' : ''}).` : 'Chỉ câu "Sẵn sàng" mới lưu được.'}
          </span>
          {allSaved && !busy && packsLeft && !packBad ? (
            <>
              <Btn onClick={onClose} data-testid="qb-done">Đóng</Btn>
              <Btn kind="primary" icon="check" onClick={() => void save(true)} data-testid="qb-pack-retry">Lưu lại {packsLeft} {Object.keys(passages).length ? 'bài đọc / gói' : 'gói'} chưa lưu được</Btn>
            </>
          ) : allSaved && !busy ? (
            savedPacks.length === 1 && onAssignPack ? <>
              <Btn onClick={onClose} data-testid="qb-done">Xong</Btn>
              <Btn kind="primary" icon="check" onClick={() => onAssignPack(savedPacks[0]!)} data-testid="qb-pack-assign">Giao gói “{savedPacks[0]!.title}” cho học sinh</Btn>
            </> : <Btn kind="primary" onClick={onClose} data-testid="qb-done">{savedPacks.length > 1 ? `Xong — đã lưu ${savedPacks.length} gói` : Object.values(passages).some((x) => x.saved) ? 'Xong — xem ở mục Đọc hiểu' : 'Xong — xem trong ngân hàng'}</Btn>
          ) : (
            <>
              <Btn onClick={onBack} disabled={busy || savedCount > 0}>Quay lại</Btn>
              <Btn onClick={onClose} disabled={busy}>{savedCount ? 'Đóng' : 'Hủy'}</Btn>
              <Btn kind="primary" icon="check" onClick={() => void save()} disabled={busy || toSave.length === 0 || !!packBad} data-testid="qb-save" title={packBad ?? undefined}>
                {busy ? 'Đang lưu…' : packOn ? `Lưu ${toSave.length} câu + ${liveGroups.filter((g) => g.on).length + (asPack && looseRows.length ? 1 : 0) > 1 ? `${liveGroups.filter((g) => g.on).length + (asPack && looseRows.length ? 1 : 0)} gói câu hỏi` : 'gói câu hỏi'}` : `Lưu ${toSave.length} câu vào ngân hàng`}
              </Btn>
            </>
          )}
        </>
      }
    >
      <div className="tc-qb-review">
        <div className="tc-qb-review__main">
          {notes?.length ? <div className="tc-alert tc-alert--info tc-qb-notes" role="status" data-testid="qb-review-notes"><span>{notes.join(' ')}</span></div> : null}
          <div className="tc-qb-summary">
            <span className="tc-chip tc-chip--ok">{STATUS_TEXT.ready}: {counts.ready}</span>
            <span className={cx('tc-chip', counts['missing-answer'] > 0 && 'tc-chip--warn')}>{STATUS_TEXT['missing-answer']}: {counts['missing-answer']}</span>
            <span className={cx('tc-chip', counts.review > 0 && 'tc-chip--danger')}>{STATUS_TEXT.review}: {counts.review}</span>
            {dupCount ? <span className="tc-chip tc-chip--warn">Trùng: {dupCount}</span> : null}
            {savedCount ? <span className="tc-chip tc-chip--ok">Đã lưu: {savedCount}</span> : null}
            {anyDemo ? <span className="tc-chip tc-qb-demo">bản mẫu (demo)</span> : null}
            <span className="tc-ebar__spacer" />
            <label className="tc-switch" title="Câu trùng: cùng lời dẫn và cùng nội dung. Chỉ chung lời dẫn thì vẫn được lưu."><input type="checkbox" checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} /> Bỏ qua câu trùng</label>
          </div>

          <section className={cx('tc-card tc-card--flat tc-qb-pack', packOn && 'is-on')} aria-label="Gói câu hỏi" data-testid="qb-pack">
            {liveGroups.length ? (
              <div className="tc-qb-groups" data-testid="qb-groups">
                <strong>Gói ghi trong tệp ({liveGroups.length})</strong> <span className="tc-small tc-muted">— lưu câu là tạo luôn gói để giao cho học sinh; từng câu vẫn nằm trong ngân hàng.</span>
                <ul className="tc-qb-grouplist">
                  {liveGroups.map((g) => {
                    const n = groupRows(g.key).length;
                    const err = g.on ? qpackError({ ...g.draft, itemIds: ['x'] }) : null;
                    const same = g.on && !g.saved ? sameGroup(g) : undefined;
                    return (
                      <li key={g.key} className={cx('tc-qb-group', g.on && 'is-on', err && 'is-bad')} data-testid="qb-group">
                        <div className="tc-qb-group__head">
                          <label className="tc-switch"><input type="checkbox" checked={g.on} onChange={(e) => patchGroup(g.key, (x) => ({ ...x, on: e.target.checked }))} aria-label={`Lưu gói ${g.draft.title}`} /> <strong>{g.draft.title}</strong></label>
                          <span className="tc-small tc-muted">{n} câu</span>
                          {g.draft.topics.map((t) => <span key={t} className="tc-chip">{t}</span>)}
                          {err ? <span className="tc-small tc-warn" role="status">{err}</span> : g.saved ? <span className="tc-chip tc-chip--ok">Đã lưu gói</span> : null}
                          <span className="tc-ebar__spacer" />
                          {g.saved && onAssignPack ? <Btn size="sm" icon="check" onClick={() => onAssignPack(g.saved!)}>Giao gói này</Btn> : null}
                          <Btn size="sm" kind="ghost" icon="pencil" aria-expanded={g.open} onClick={() => patchGroup(g.key, (x) => ({ ...x, open: !x.open }))} data-testid="qb-group-edit">Sửa tên, mạch</Btn>
                        </div>
                        {same ? (
                          <label className="tc-switch tc-small" data-testid="qb-group-same"><input type="checkbox" checked={!g.fresh} onChange={(e) => patchGroup(g.key, (x) => ({ ...x, fresh: !e.target.checked }))} /> Thầy/cô đã có gói này ({same.itemIds.length} câu): cập nhật gói đó, không tạo gói trùng tên</label>
                        ) : null}
                        {g.unknown.length ? <p className="tc-small tc-warn">Mạch không có trong danh mục {g.draft.subject ? `môn, lớp ${g.draft.grade}` : ''}: {g.unknown.join('; ')} — chọn lại ở “Sửa tên, mạch”.</p> : null}
                        {g.open || err ? <PackFields value={g.draft} onChange={(v) => patchGroup(g.key, (x) => ({ ...x, draft: v }))} items={groupRows(g.key).map((r) => r.d.item)} idPrefix={`qb-group-${liveGroups.indexOf(g)}`} /> : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {looseRows.length ? (
              <>
                <label className="tc-switch">
                  <input type="checkbox" checked={asPack} onChange={(e) => setAsPack(e.target.checked)} data-testid="qb-pack-on" />
                  <strong>{liveGroups.length ? `Lưu ${looseRows.length} câu còn lại (không ghi tên gói) thành một gói` : 'Lưu thành một gói câu hỏi'}</strong>
                  {!liveGroups.length ? <span className="tc-small tc-muted">— để giao cho học sinh ôn luyện; từng câu vẫn nằm trong ngân hàng, dùng riêng cho việc khác.</span> : null}
                </label>
                {asPack ? (
                  <>
                    {pack ? <p className="tc-small tc-alert tc-alert--ok" role="status"><span>Đã lưu gói “{pack.title}” ({pack.itemIds.length} câu). Lưu thêm câu thì gói tự cập nhật.</span></p> : null}
                    {loose0.unknown.length ? <p className="tc-small tc-warn">Mạch không có trong danh mục: {loose0.unknown.join('; ')} — chọn lại bên dưới.</p> : null}
                    <PackFields value={packDraft} onChange={setPackDraft} items={looseRows.map((r) => r.d.item)} idPrefix="qb-pack" />
                    {asPack && qpackError({ ...packDraft, itemIds: ['x'] }) ? <p className="tc-small tc-warn" role="status">{qpackError({ ...packDraft, itemIds: ['x'] })}</p> : null}
                  </>
                ) : null}
              </>
            ) : null}
            {savePack.error ? <p className="tc-small tc-warn" role="alert">Chưa lưu được gói: {errText(savePack.error)}</p> : null}
            {savePassage.error ? <p className="tc-small tc-warn" role="alert">Chưa lưu được bài đọc: {errText(savePassage.error)}</p> : null}
          </section>

          <div className="tc-qb-bulk tc-card tc-card--flat">
            <span className="tc-small"><strong>Đặt cho {selectedPending.length} câu đã chọn:</strong></span>
            <select className="tc-input tc-input--sm" aria-label="Môn cho các câu đã chọn" value={bulk.subject} onChange={(e) => setBulk({ ...bulk, subject: e.target.value as SubjectId | '', skills: [] })}>
              <option value="">Môn…</option>{subjectOptionsFor(bulk.grade, [bulk.subject]).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select className="tc-input tc-input--sm" aria-label="Lớp cho các câu đã chọn" value={bulk.grade} onChange={(e) => { const g = Number(e.target.value) as Grade | 0; setBulk({ ...bulk, grade: g, skills: [], ...(g && bulk.subject && !subjectInGrade(bulk.subject, g) ? { subject: '' as const } : {}) }); }}>
              <option value={0}>Lớp…</option>{[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>Lớp {g}</option>)}
            </select>
            <select className="tc-input tc-input--sm" aria-label="Mức độ cho các câu đã chọn" value={bulk.difficulty ?? ''} onChange={(e) => setBulk({ ...bulk, difficulty: e.target.value as ItemBase['difficulty'] | '' })}>
              <option value="">Mức độ…</option>{DIFF.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
            <select className="tc-input tc-input--sm" aria-label="Học kì cho các câu đã chọn" value={bulk.term} onChange={(e) => setBulk({ ...bulk, term: Number(e.target.value) as Term | 0 })}>
              <option value={0}>Học kì…</option><option value={1}>Học kì 1</option><option value={2}>Học kì 2</option>
            </select>
            {bulkSubject ? (
              <SkillPicker subject={bulkSubject} grade={bulkGrade} value={bulk.skills} onChange={(skills) => setBulk({ ...bulk, skills })} compact />
            ) : null}
            <Btn size="sm" onClick={applyBulk} disabled={!selectedPending.length || (!bulk.subject && !bulk.grade && !bulk.difficulty && !bulk.term && !bulk.skills.length)}>Áp dụng</Btn>
            <span className="tc-ebar__spacer" />
            <Btn size="sm" kind="ghost" onClick={() => setAll(true)}>Chọn tất cả</Btn>
            <Btn size="sm" kind="ghost" onClick={() => setAll(false)}>Bỏ chọn</Btn>
            <Btn size="sm" kind="ghost" onClick={selectReady}>Chỉ chọn câu sẵn sàng</Btn>
            <a className="tc-small" href="/ki-nang" target="_blank" rel="noreferrer" title="Xem, thêm, sửa kĩ năng; xuất danh mục kĩ năng ra Excel">Danh mục kĩ năng ↗</a>
          </div>

          {!rows.length ? <Empty icon="puzzle" title="Không đọc được câu hỏi nào">Thầy/cô quay lại, kiểm tra nội dung rồi thử lại nhé.</Empty> : (
            <ol className="tc-qb-rows" aria-label="Các câu đọc được">
              {rows.map((r, idx) => {
                const st = r.saved ? 'saved' : status(r);
                const dup = dups[r.d.rowId];
                const reasons = r.saved ? [] : lib.draftReasons(r.d);
                const aiAnswer = (r.d.item.tags ?? []).includes(AI_ANSWER_TAG);
                const pk = r.d.passage?.key;
                const firstOfPassage = !!pk && rows[idx - 1]?.d.passage?.key !== pk;
                return (
                  <Fragment key={r.d.rowId}>
                  {firstOfPassage && passages[pk!] ? (
                    <li className="tc-qb-passage" data-testid="qb-passage">
                      <PassageCard
                        value={passages[pk!]!.draft}
                        saved={passages[pk!]!.saved}
                        count={rows.filter((x) => x.d.passage?.key === pk).length}
                        onChange={(patch) => patchPassage(pk!, patch)}
                        onDrop={() => setRows((rs) => rs.map((x) => (x.d.passage?.key === pk ? { ...x, d: { ...x.d, passage: undefined } } : x)))}
                      />
                    </li>
                  ) : null}
                  <li key={r.d.rowId} className={cx('tc-qb-row', `is-${st}`, pk && 'is-in-passage', focus === r.d.rowId && 'is-focus', r.error && 'is-error')} onFocusCapture={() => setFocus(r.d.rowId)} onClick={() => setFocus(r.d.rowId)} data-testid="qb-row">
                    <div className="tc-qb-row__head">
                      <input type="checkbox" aria-label={`Chọn câu ${idx + 1}`} checked={r.selected} disabled={r.saved} onChange={(e) => setRows((rs) => rs.map((x) => (x.d.rowId === r.d.rowId ? { ...x, selected: e.target.checked } : x)))} />
                      <strong className="tc-qb-row__num">{idx + 1}</strong>
                      <span className={cx('tc-chip', st === 'ready' || st === 'saved' ? 'tc-chip--ok' : st === 'missing-answer' ? 'tc-chip--warn' : 'tc-chip--danger')} data-testid="qb-status">{STATUS_TEXT[st]}</span>
                      <TypeBadge type={r.d.item.type} />
                      {lib.isTrueFalse(r.d.item) ? <span className="tc-chip">Đúng – Sai</span> : null}
                      {r.d.updatesExisting ? <span className="tc-chip" title="Dòng có Mã câu của một câu trong ngân hàng">Cập nhật câu đã có</span> : null}
                      {dup && !r.d.updatesExisting ? <span className="tc-chip tc-chip--warn" title={dup.startsWith('bank:') ? 'Ngân hàng đã có câu cùng lời dẫn, cùng nội dung' : `Trùng với câu ${Number(dup.slice(6)) + 1} trong danh sách này`}>{dup.startsWith('bank:') ? 'Trùng ngân hàng' : `Trùng câu ${Number(dup.slice(6)) + 1}`}</span> : null}
                      {r.d.demo ? <span className="tc-chip tc-qb-demo">bản mẫu (demo)</span> : null}
                      {itemSkill(r.d.item) ? <span className={cx('dh-kn', `dh-kn--${itemSkill(r.d.item)}`)} data-testid="qb-skill">{READING_SKILL_LABEL[itemSkill(r.d.item)!]}</span> : null}
                      {r.d.evidence?.blocks.length ? <span className="dh-kn dh-kn--ev" data-testid="qb-evidence" title={r.d.evidence.quote ? `“${r.d.evidence.quote}”` : undefined}>📍 {r.d.passage?.genre === 'tho' ? 'khổ' : 'đoạn'} {r.d.evidence.blocks.join(', ')}</span> : null}
                      <span className="tc-ebar__spacer" />
                      {!r.saved ? (
                        <>
                          {r.d.review && !lib.checkItem(r.d.item).problems.length ? <Btn size="sm" onClick={() => patch(r.d.rowId, (d) => ({ ...d, review: undefined }))}>Đã xem, giữ câu này</Btn> : null}
                          <Btn size="sm" kind="ghost" icon="pencil" onClick={() => setDetail(r)}>Sửa chi tiết</Btn>
                          <Btn size="sm" kind="ghost" icon="trash" aria-label={`Bỏ câu ${idx + 1}`} onClick={() => setRows((rs) => rs.filter((x) => x.d.rowId !== r.d.rowId))} />
                        </>
                      ) : null}
                    </div>
                    {r.saved ? <p className="tc-qb-row__saved">{r.d.item.prompt.text}</p> : (
                      <>
                        <InlineEditor item={r.d.item} lib={lib} onChange={(it) => setItem(r.d.rowId, it)} />
                        <HelpEditor item={r.d.item} onChange={(it) => setItem(r.d.rowId, it)} />
                        <div className="tc-qb-row__meta">
                          <select className="tc-input tc-input--sm" aria-label="Môn" value={r.d.item.subject} onChange={(e) => setItem(r.d.rowId, { ...r.d.item, subject: e.target.value as SubjectId, skills: [] } as Item)}>
                            <SubjectOptions grade={r.d.item.grade} present={[r.d.item.subject]} />
                          </select>
                          <select className="tc-input tc-input--sm" aria-label="Lớp" value={r.d.item.grade} onChange={(e) => setItem(r.d.rowId, { ...r.d.item, grade: Number(e.target.value) as Grade } as Item)}>
                            {[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>Lớp {g}</option>)}
                          </select>
                          <select className="tc-input tc-input--sm" aria-label="Mức độ" value={r.d.item.difficulty ?? ''} onChange={(e) => setItem(r.d.rowId, { ...r.d.item, difficulty: (e.target.value || undefined) as ItemBase['difficulty'] } as Item)}>
                            <option value="">Mức độ…</option>{DIFF.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                          </select>
                          <SkillPicker subject={r.d.item.subject} grade={r.d.item.grade} value={r.d.item.skills ?? []} onChange={(skills) => setItem(r.d.rowId, { ...r.d.item, skills } as Item)} compact />
                        </div>
                      </>
                    )}
                    {reasons.length || aiAnswer || r.error ? (
                      <ul className="tc-qb-row__notes">
                        {r.error ? <li className="is-error">Chưa lưu được: {r.error}</li> : null}
                        {aiAnswer && !r.saved ? <li>Đề gốc không ghi đáp án — đáp án do AI tự giải, thầy/cô kiểm tra lại nhé.</li> : null}
                        {reasons.map((t, i) => <li key={i}>{t}</li>)}
                      </ul>
                    ) : null}
                    {r.d.raw && st === 'review' && r.d.source !== 'xlsx' ? <details className="tc-qb-raw"><summary>Xem chữ gốc</summary><pre>{r.d.raw}</pre></details> : null}
                    {r.d.source === 'xlsx' && r.d.raw ? <span className="tc-muted tc-small">{r.d.raw}</span> : null}
                  </li>
                  </Fragment>
                );
              })}
            </ol>
          )}
        </div>
        <aside className="tc-qb-review__side" aria-label="Xem trước">
          {focusRow ? (
            <>
              <p className="tc-small tc-muted">Xem trước câu {rows.indexOf(focusRow) + 1} · nguồn: {SOURCE_TEXT[focusRow.d.source] ?? focusRow.d.source}</p>
              {lib.checkItem(focusRow.d.item).problems.length ? <Empty icon="eye" title="Chưa xem trước được">Sửa các lỗi của câu này trước.</Empty> : <ItemPreview key={`${focusRow.d.rowId}:${focusRow.d.item.type}`} item={focusRow.d.item} compact />}
            </>
          ) : <Empty icon="eye" title="Chọn một câu để xem trước" />}
        </aside>
      </div>
      {detail ? (
        <DetailEditor
          item={rows.find((x) => x.d.rowId === detail.d.rowId)?.d.item ?? detail.d.item}
          onClose={() => setDetail(null)}
          onDone={(it) => { setItem(detail.d.rowId, it); setDetail(null); }}
        />
      ) : null}
    </Dialog>
  );
}

function focusRowSubject(drafts: Draft[], focus: string | null): SubjectId | '' {
  return drafts.find((d) => d.rowId === focus)?.item.subject ?? drafts[0]?.item.subject ?? '';
}

function DetailEditor({ item, onClose, onDone }: { item: Item; onClose: () => void; onDone: (it: Item) => void }) {
  const [draft, setDraft] = useState<Item>(item);
  return (
    <Dialog open onClose={onClose} title="Sửa chi tiết câu hỏi" full footer={<><Btn onClick={onClose}>Hủy</Btn><Btn kind="primary" onClick={() => onDone(draft)}>Xong</Btn></>}>
      <ItemStudio item={draft} onChange={setDraft} />
    </Dialog>
  );
}

/** Phần thêm của bài đọc đọc được từ tệp (Đợt 3). */
function extras(p: DraftPassage): string[] {
  return [
    p.simpleBody ? 'bản dễ' : '', p.midBody ? 'bản vừa' : '', p.organizer ? `sơ đồ ý (${TEXT_STRUCTURE_LABEL[p.organizer.kind].toLowerCase()})` : '',
    p.image ? 'ảnh minh hoạ' : '', p.fluency ? 'luyện đọc to' : '',
  ].filter(Boolean);
}

/** Bài đọc đọc từ tệp — sửa tên, nguồn, thể loại, nội dung, chú giải ngay ở màn hình soát. */
function PassageCard({ value, saved, count, onChange, onDrop }: { value: DraftPassage; saved?: Passage; count: number; onChange: (p: Partial<DraftPassage>) => void; onDrop: () => void }) {
  const [open, setOpen] = useState(false);
  const gloss = (value.glossary ?? []).map((g) => `${g.term}: ${g.meaning}`).join('\n');
  const setGloss = (t: string): void => onChange({
    glossary: t.split('\n').map((l) => l.match(/^[-*•]?\s*([^:：]{1,60}?)\s*[:：]\s*(.+)$/)).filter((m): m is RegExpMatchArray => !!m).map((m) => ({ term: m[1]!.trim(), meaning: m[2]!.trim() })),
  });
  return (
    <div className="tc-qb-passage__card">
      <div className="tc-qb-passage__head">
        <span className="tc-chip tc-chip--ok" aria-hidden="true">📖 Bài đọc</span>
        <strong>{value.title || 'Bài đọc'}</strong>
        <span className="tc-small tc-muted">{PASSAGE_GENRE_LABEL[value.genre]} · {passageWords(value)} chữ · {count} câu hỏi{value.author ? ` · ${value.author}` : ''}</span>
        {extras(value).length ? <span className="tc-small" data-testid="qb-passage-extras">+ {extras(value).join(' · ')}</span> : null}
        {saved ? <span className="tc-chip tc-chip--ok">Đã lưu bài đọc</span> : null}
        <span className="tc-ebar__spacer" />
        <Btn size="sm" kind="ghost" icon="pencil" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="qb-passage-edit">{open ? 'Thu gọn' : 'Sửa bài đọc'}</Btn>
        {!saved ? <Btn size="sm" kind="ghost" icon="close" onClick={onDrop} title="Các câu sẽ lưu như câu thường, không có bài đọc">Bỏ bài đọc</Btn> : null}
      </div>
      {open ? (
        <div className="tc-qb-passage__form">
          <div className="tc-grid2 tc-grid2--tight">
            <label className="tc-field"><span className="tc-field__label">Tên bài đọc</span><input className="tc-input" value={value.title} maxLength={150} onChange={(e) => onChange({ title: e.target.value })} /></label>
            <label className="tc-field"><span className="tc-field__label">Tác giả / nguồn</span><input className="tc-input" value={value.author ?? ''} maxLength={200} placeholder="Theo …" onChange={(e) => onChange({ author: e.target.value })} /></label>
          </div>
          <label className="tc-field"><span className="tc-field__label">Thể loại</span>
            <select className="tc-input" value={value.genre} onChange={(e) => onChange({ genre: e.target.value as PassageGenre })}>
              {(Object.keys(PASSAGE_GENRE_LABEL) as PassageGenre[]).map((g) => <option key={g} value={g}>{PASSAGE_GENRE_LABEL[g]}</option>)}
            </select>
          </label>
          <label className="tc-field"><span className="tc-field__label">Nội dung — văn xuôi: mỗi đoạn một dòng; thơ: mỗi câu thơ một dòng, các khổ cách một dòng trống</span>
            <textarea className="tc-input" rows={8} value={value.body} onChange={(e) => onChange({ body: e.target.value })} />
          </label>
          <label className="tc-field"><span className="tc-field__label">Chú giải từ khó (mỗi dòng: từ: nghĩa)</span>
            <textarea className="tc-input" rows={2} defaultValue={gloss} onBlur={(e) => setGloss(e.target.value)} />
          </label>
          <label className="tc-field"><span className="tc-field__label">Em cần biết — kiến thức nền (không bắt buộc)</span>
            <textarea className="tc-input" rows={2} maxLength={600} value={value.background ?? ''} onChange={(e) => onChange({ background: e.target.value })} data-testid="qb-passage-bg" />
          </label>
        </div>
      ) : (
        <>
          {value.background?.trim() ? <p className="tc-qb-passage__peek"><b>💡 Em cần biết:</b> {value.background}</p> : null}
          <p className="tc-qb-passage__peek">{value.body.split('\n').filter(Boolean).slice(0, 2).join(' ')}{value.body.split('\n').filter(Boolean).length > 2 ? ' …' : ''}</p>
        </>
      )}
    </div>
  );
}

/** Bằng chứng để lưu vào bài đọc: giữ bằng chứng đã có, thêm của câu vừa lưu; câu trích chưa có đoạn thì tự tìm đoạn. */
function evidenceForSave(draft: DraftPassage, saved: Passage | undefined, add: readonly (readonly [string, PassageEvidence])[]): Record<string, PassageEvidence> {
  const out: Record<string, PassageEvidence> = { ...(saved?.evidence ?? {}) };
  for (const [id, e] of add) {
    const at = !e.blocks.length && e.quote ? quoteBlock(draft, e.quote) : 0;
    out[id] = at ? { ...e, blocks: [at] } : e;
  }
  return cleanEvidence({ body: draft.body, genre: draft.genre, itemIds: Object.keys(out), evidence: out });
}

/** Hướng dẫn / gợi ý cách làm (không đáp án) + đáp án / lời giải chi tiết của một câu, sửa ngay trong bảng soát. */
function HelpEditor({ item, onChange }: { item: Item; onChange: (it: Item) => void }) {
  const has = [item.hint?.trim() ? 'có gợi ý' : '', item.explanation?.trim() ? 'có lời giải' : ''].filter(Boolean).join(', ');
  const leak = hintLeak(item);
  const set = (k: 'hint' | 'explanation', v: string): void => {
    const next = { ...item } as Item;
    if (v.trim()) next[k] = v; else delete next[k];
    onChange(next);
  };
  return (
    <details className="tc-qb-help2">
      <summary className="tc-small">Hướng dẫn & lời giải <span className={cx('tc-muted', leak && 'tc-warn')}>({leak ? 'gợi ý có thể lộ đáp án' : has || 'chưa có'})</span></summary>
      <div className="tc-qb-help2__grid">
        <label className="tc-field">
          <span className="tc-field__label">Hướng dẫn / gợi ý cách làm (không ghi đáp án)</span>
          <textarea className="tc-input" rows={2} value={item.hint ?? ''} placeholder="Vd: Chu vi = (dài + rộng) × 2" onChange={(e) => set('hint', e.target.value)} />
        </label>
        <label className="tc-field">
          <span className="tc-field__label">Đáp án / lời giải chi tiết</span>
          <textarea className="tc-input" rows={3} value={item.explanation ?? ''} placeholder="Viết từng bước, mỗi bước một dòng" onChange={(e) => set('explanation', e.target.value)} />
        </label>
      </div>
    </details>
  );
}

const L = (i: number): string => String.fromCharCode(65 + i);

/** Sửa nhanh ngay trong bảng: đề + lựa chọn + đáp án (Trắc nghiệm, Nhiều đáp án, Điền đáp án). Dạng khác: "Sửa chi tiết". */
function InlineEditor({ item, onChange, lib }: { item: Item; onChange: (it: Item) => void; lib: ImportLib }) {
  const prompt = (
    <textarea className="tc-input tc-qb-prompt" rows={Math.min(6, Math.max(1, Math.ceil(item.prompt.text.length / 90), item.prompt.text.split('\n').length))} value={item.prompt.text} aria-label="Câu hỏi" placeholder="Câu hỏi" onChange={(e) => onChange({ ...item, prompt: { ...item.prompt, text: e.target.value } } as Item)} />
  );
  if (item.type === 'MCQ' || item.type === 'MCQ_MULTIPLE') {
    const multi = item.type === 'MCQ_MULTIPLE';
    const opts = item.payload.options;
    const correct = multi ? item.key?.correct ?? [] : item.key?.correct ? [item.key.correct] : [];
    const tf = lib.isTrueFalse(item);
    const emit = (options: typeof opts, corr: string[]): void => {
      const ids = new Set(options.map((o) => o.id));
      const c = corr.filter((x) => ids.has(x));
      if (multi) onChange({ ...item, payload: { ...item.payload, options }, key: { ...item.key, correct: c } } as Item);
      else onChange({ ...item, payload: { ...item.payload, options }, key: { ...item.key, correct: c[0] ?? '' } } as Item);
    };
    const nextId = (): string => { for (let i = 0; i < 26; i++) { const id = String.fromCharCode(97 + i); if (!opts.some((o) => o.id === id)) return id; } return `o${opts.length + 1}`; };
    return (
      <div className="tc-qb-edit">
        {prompt}
        <div className={cx('tc-qb-opts', tf && 'tc-qb-opts--tf')} role="group" aria-label="Lựa chọn">
          {opts.map((o, i) => {
            const on = correct.includes(o.id);
            return (
              <span key={o.id} className={cx('tc-qb-opt', on && 'is-correct')}>
                <label className="tc-qb-opt__mark" title="Đánh dấu đáp án đúng">
                  <input type={multi ? 'checkbox' : 'radio'} checked={on} aria-label={`Đáp án đúng là ${L(i)}`} onChange={() => emit(opts, multi ? (on ? correct.filter((x) => x !== o.id) : [...correct, o.id]) : [o.id])} />
                  {L(i)}
                </label>
                {tf ? <span className="tc-qb-opt__tf">{o.text}</span> : (
                  <>
                    <input className="tc-input tc-input--sm" value={o.text ?? ''} aria-label={`Lựa chọn ${L(i)}`} onChange={(e) => emit(opts.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)), correct)} />
                    {opts.length > 2 ? <button type="button" className="tc-qb-x" aria-label={`Xoá lựa chọn ${L(i)}`} onClick={() => emit(opts.filter((x) => x.id !== o.id), correct)}>×</button> : null}
                  </>
                )}
              </span>
            );
          })}
          {!tf && opts.length < 6 ? <Btn size="sm" kind="ghost" icon="plus" onClick={() => emit([...opts, { id: nextId(), text: '' }], correct)}>Lựa chọn</Btn> : null}
          {!tf ? (
            <label className="tc-switch tc-small" title="Cho phép chọn nhiều đáp án đúng">
              <input type="checkbox" checked={multi} onChange={(e) => {
                if (e.target.checked) onChange({ ...item, type: 'MCQ_MULTIPLE', payload: { ...item.payload, options: opts }, key: { correct } } as Item);
                else onChange({ ...item, type: 'MCQ', payload: { ...item.payload, options: opts }, key: { correct: correct[0] ?? '' } } as Item);
              }} /> Nhiều đáp án
            </label>
          ) : null}
        </div>
      </div>
    );
  }
  if (item.type === 'SHORT_ANSWER') {
    const acc = item.key?.accepted ?? [];
    return (
      <div className="tc-qb-edit">
        {prompt}
        <div className="tc-qb-opts">
          <label className="tc-qb-answer">
            <span className="tc-small">Đáp án đúng</span>
            <input className="tc-input tc-input--sm" defaultValue={acc.join('; ')} key={acc.join('\u0000')} placeholder="Ví dụ: 24 (nhiều cách viết: 0,5; 1/2)" aria-label="Đáp án đúng" onBlur={(e) => {
              const list = e.target.value.split(/\s*;\s*/).map((x) => x.trim()).filter(Boolean);
              const numeric = list.length > 0 && list.every((a) => /^-?\d+(?:[.,]\d+)?$/.test(a));
              const { inputMode: _m, ...rest } = item.payload;
              onChange({ ...item, payload: { ...rest, ...(numeric ? { inputMode: 'numeric' as const } : {}) }, key: { ...item.key, accepted: list } } as Item);
            }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          </label>
          <label className="tc-qb-answer tc-qb-answer--unit">
            <span className="tc-small">Đơn vị</span>
            <input className="tc-input tc-input--sm" value={item.payload.unit ?? ''} placeholder="cm, kg…" aria-label="Đơn vị" onChange={(e) => { const { unit: _u, ...rest } = item.payload; onChange({ ...item, payload: { ...rest, ...(e.target.value.trim() ? { unit: e.target.value } : {}) } } as Item); }} />
          </label>
        </div>
      </div>
    );
  }
  return (
    <div className="tc-qb-edit">
      {prompt}
      <p className="tc-small tc-muted">{summary(item)} — bấm "Sửa chi tiết" để sửa thẻ và đáp án.</p>
    </div>
  );
}

function summary(item: Item): string {
  if (item.type === 'ORDERING') {
    const by = new Map(item.payload.items.map((c) => [c.id, c.text ?? '']));
    return `Thứ tự đúng: ${(item.key?.order ?? []).map((id) => by.get(id)).join(' → ')}`;
  }
  if (item.type === 'MATCHING') {
    const right = new Map(item.payload.right.map((c) => [c.id, c.text ?? '']));
    return item.payload.left.map((l) => `${l.text} – ${right.get(item.key?.pairs?.[l.id] ?? '') ?? '?'}`).join(' · ');
  }
  if (item.type === 'FILL_IN_PASSAGE') return item.payload.passage;
  return '';
}
