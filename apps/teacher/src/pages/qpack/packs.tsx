/**
 * Gói câu hỏi (app GV) — docs/GOI_CAU_HOI.md.
 *   PackFields      tên gói (chủ đề / bài / nhóm bài), môn, lớp, 1–3 mạch kiến thức (từ dữ liệu mạch kiến thức), ghi chú
 *   PackDialog      tạo gói từ các câu đã chọn / sửa gói (thứ tự câu, bỏ câu, thêm câu từ ngân hàng)
 *   PackList        danh sách gói ở Ngân hàng câu hỏi: Giao · Sửa · Chia sẻ · Xoá (gói của người khác: Giao · Xem)
 *   PackViewDialog  xem gói thầy cô khác chia sẻ (không sửa)
 *   QPackSettingsFields  cài đặt khi giao: thời gian, số lần, gợi ý, xem đáp án
 * Câu trong gói vẫn là câu của ngân hàng: dùng riêng cho bài giảng, trò chơi, đấu trường… như trước.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  bankOwnerOf,
  canEditBank,
  hintLeak,
  qpackDefaultMinutes,
  qpackError,
  readingMinutes,
  QPACK_MAX_TOPICS,
  QPACK_REVEAL_HELP,
  QPACK_REVEAL_LABEL,
  SPELLING_LABEL,
  SUBJECTS,
  subjectInGrade,
  subjectOptionsFor,
  type Grade,
  type Item,
  type QPack,
  type QPackReveal,
  type QPackSettings,
  type SubjectId,
} from '@openedu/contracts';
import { qpackSuggestTopics, qpackTopicsFor, useCurrentUser, useDataSource, useDeleteQPack, useItemsByIds, usePassages, useQPacks, useSaveQPack } from '@openedu/data';
import { Btn, ConfirmBar, Dialog, Empty, ErrorNote, Field, GroupField, Loading, Seg } from '../../components/common';
import { ItemPickerDialog, ItemPreview, TypeBadge } from '../../components/items';
import { ShareBadge, ShareDialog } from '../../components/share';
import { SpellingPick } from '../../components/SpellingPick';
import { cx, relTime, shorten } from '../../lib/format';
import { exportPackWord } from '../itembank/xuat';
import './qpack.css';

export interface PackDraft {
  title: string;
  subject: SubjectId;
  grade: Grade;
  topics: string[];
  note: string;
}

/** Môn / lớp nhiều câu nhất; mạch gợi ý theo kĩ năng của câu. */
const withTopics = (d: PackDraft, topics?: string[]): PackDraft => (d.topics.length || !topics?.length ? d : { ...d, topics: [...topics] });

export function packDraftFor(items: Item[], title = ''): PackDraft {
  const top = <K extends 'subject' | 'grade'>(k: K, dflt: Item[K]): Item[K] => {
    const c = new Map<Item[K], number>();
    items.forEach((it) => c.set(it[k], (c.get(it[k]) ?? 0) + 1));
    return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? dflt;
  };
  const subject = top('subject', 'toan' as SubjectId);
  const grade = top('grade', 5 as Grade);
  const avail = new Set(qpackTopicsFor(subject, grade));
  const topics = qpackSuggestTopics(items.filter((it) => it.subject === subject && it.grade === grade), QPACK_MAX_TOPICS).filter((t) => avail.has(t));
  return { title: title || `${topics[0] ?? SUBJECTS[subject]?.name ?? 'Ôn tập'} — ôn tập`, subject, grade, topics, note: '' };
}

/** Thống kê gợi ý / lời giải của các câu trong gói. */
function HelpStats({ items }: { items: Item[] }) {
  const hint = items.filter((it) => it.hint?.trim()).length;
  const expl = items.filter((it) => it.explanation?.trim()).length;
  const leaks = items.filter((it) => hintLeak(it)).length;
  return (
    <p className="tc-small qp-stats" data-testid="qp-help-stats">
      <span className="tc-chip">{items.length} câu</span>
      <span className={cx('tc-chip', hint === items.length ? 'tc-chip--ok' : '')}>Có hướng dẫn / gợi ý: {hint}/{items.length}</span>
      <span className={cx('tc-chip', expl === items.length ? 'tc-chip--ok' : 'tc-chip--warn')}>Có lời giải chi tiết: {expl}/{items.length}</span>
      {leaks ? <span className="tc-chip tc-chip--warn" title="Gợi ý của các câu này có vẻ ghi luôn đáp án">Gợi ý lộ đáp án: {leaks}</span> : null}
    </p>
  );
}

export function PackFields({ value, onChange, items, idPrefix = 'qp' }: { value: PackDraft; onChange: (v: PackDraft) => void; items?: Item[]; idPrefix?: string }) {
  const avail = useMemo(() => qpackTopicsFor(value.subject, value.grade), [value.subject, value.grade]);
  const suggested = useMemo(() => new Set(items ? qpackSuggestTopics(items, QPACK_MAX_TOPICS) : []), [items]);
  const [free, setFree] = useState('');
  const toggle = (t: string) => onChange({ ...value, topics: value.topics.includes(t) ? value.topics.filter((x) => x !== t) : [...value.topics, t].slice(0, QPACK_MAX_TOPICS) });
  const full = value.topics.length >= QPACK_MAX_TOPICS;
  return (
    <div className="tc-stack qp-fields">
      <Field label="Tên gói (chủ đề / bài / nhóm bài)">
        <input className="tc-input" value={value.title} maxLength={150} placeholder="Vd: Bài 12. Số thập phân — ôn tập" onChange={(e) => onChange({ ...value, title: e.target.value })} data-testid={`${idPrefix}-title`} />
      </Field>
      <div className="tc-grid2 tc-grid2--tight">
        <Field label="Môn">
          <select className="tc-input" value={value.subject} onChange={(e) => onChange({ ...value, subject: e.target.value as SubjectId, topics: [] })}>
            {subjectOptionsFor(value.grade, [value.subject]).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Lớp">
          <select className="tc-input" value={value.grade} onChange={(e) => { const g = Number(e.target.value) as Grade; onChange({ ...value, grade: g, topics: [], ...(subjectInGrade(value.subject, g) ? {} : { subject: 'toan' as SubjectId }) }); }}>
            {[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>Lớp {g}</option>)}
          </select>
        </Field>
      </div>
      <GroupField label={`Mạch kiến thức (chọn 1–${QPACK_MAX_TOPICS})`} help={avail.length ? 'Lấy từ danh mục mạch kiến thức của môn, lớp. ★ = gợi ý theo kĩ năng của các câu.' : 'Môn, lớp này chưa có danh mục mạch kiến thức — gõ tên chủ đề.'}>
        {avail.length ? (
          <div className="qp-topics" data-testid={`${idPrefix}-topics`}>
            {avail.map((t) => {
              const on = value.topics.includes(t);
              return (
                <button key={t} type="button" className={cx('qp-topic', on && 'is-on')} aria-pressed={on} disabled={!on && full} onClick={() => toggle(t)}>
                  {suggested.has(t) ? <span aria-hidden="true">★ </span> : null}{t}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="tc-row tc-wrap">
            {value.topics.map((t) => <span key={t} className="tc-chip">{t} <button type="button" className="qp-x" aria-label={`Bỏ ${t}`} onClick={() => toggle(t)}>×</button></span>)}
            {!full ? <>
              <input className="tc-input tc-input--sm" value={free} placeholder="Tên chủ đề" aria-label="Tên chủ đề" onChange={(e) => setFree(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && free.trim()) { e.preventDefault(); toggle(free.trim()); setFree(''); } }} />
              <Btn size="sm" disabled={!free.trim()} onClick={() => { toggle(free.trim()); setFree(''); }}>Thêm</Btn>
            </> : null}
          </div>
        )}
      </GroupField>
      <Field label="Ghi chú (chỉ thầy/cô thấy)">
        <input className="tc-input" value={value.note} maxLength={2000} placeholder="Vd: dùng cho tuần 12, ôn trước kiểm tra giữa kì" onChange={(e) => onChange({ ...value, note: e.target.value })} />
      </Field>
      {items?.length ? <HelpStats items={items} /> : null}
    </div>
  );
}

/** Tạo gói từ câu đã chọn hoặc sửa gói có sẵn. onSaved(gói, 'assign') → sang trang Giao bài. */
export function PackDialog({ items: initial, pack, initialTitle, initialTopics, onClose, onSaved }: {
  items?: Item[];
  /** Tên gói gợi ý (vd. tên bài đọc). */
  initialTitle?: string;
  /** Mạch dùng khi không gợi ý được mạch từ kĩ năng của câu (vd. "Đọc" cho bài đọc hiểu). */
  initialTopics?: string[];
  pack?: QPack;
  onClose: () => void;
  onSaved: (p: QPack, then: 'stay' | 'assign') => void;
}) {
  const save = useSaveQPack();
  // Câu chọn từ ngân hàng (initial) chưa kèm đáp án → vẫn tải câu đầy đủ để xem đáp án và soát gợi ý lộ đáp án.
  const loaded = useItemsByIds(initial ? initial.map((it) => it.id) : pack?.itemIds);
  const [ids, setIds] = useState<string[]>(() => pack?.itemIds ?? (initial ?? []).map((it) => it.id));
  const [extra, setExtra] = useState<Record<string, Item>>({});
  // Tiếng Việt: thêm cả một bài đọc (mọi câu của bài, đúng thứ tự) vào gói.
  const [psgIds, setPsgIds] = useState<string[]>([]);
  const psgLoaded = useItemsByIds(psgIds);
  const byId: Record<string, Item> = useMemo(() => ({ ...Object.fromEntries((initial ?? []).map((it) => [it.id, it])), ...(loaded.data ?? {}), ...(psgLoaded.data ?? {}), ...extra }), [loaded.data, psgLoaded.data, initial, extra]);
  const items = ids.map((id) => byId[id]).filter((x): x is Item => !!x);
  const [draft, setDraft] = useState<PackDraft | null>(() => (pack ? { title: pack.title, subject: pack.subject, grade: pack.grade, topics: [...pack.topics], note: pack.note ?? '' } : initial?.length ? withTopics(packDraftFor(initial, initialTitle), initialTopics) : null));
  const [pick, setPick] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => { if (!draft && items.length) setDraft(packDraftFor(items)); }, [draft, items]);
  const move = (i: number, d: -1 | 1) => setIds((xs) => { const n = [...xs]; const j = i + d; if (j < 0 || j >= n.length) return xs; [n[i], n[j]] = [n[j]!, n[i]!]; return n; });
  const bad = draft ? qpackError({ ...draft, itemIds: ids }) : 'Đang tải…';
  const go = (then: 'stay' | 'assign') => draft && save.mutate(
    { ...(pack ? { id: pack.id } : {}), title: draft.title.trim(), subject: draft.subject, grade: draft.grade, topics: draft.topics, itemIds: ids, ...(draft.note.trim() ? { note: draft.note.trim() } : {}) },
    { onSuccess: (p) => onSaved(p, then) },
  );
  const mixed = items.filter((it) => draft && (it.subject !== draft.subject || it.grade !== draft.grade)).length;
  const tv = draft?.subject === 'tieng-viet';
  const passages = usePassages(draft ? { subject: 'tieng-viet', grade: draft.grade } : {}, { enabled: tv });
  const addPassage = (pid: string) => {
    const p = passages.data?.find((x) => x.id === pid);
    if (!p) return;
    setPsgIds((xs) => [...new Set([...xs, ...p.itemIds])]);
    setIds((xs) => [...xs, ...p.itemIds.filter((id) => !xs.includes(id))]);
  };
  return (
    <Dialog open full title={pack ? `Sửa gói “${pack.title}”` : `Tạo gói câu hỏi (${ids.length} câu)`} onClose={onClose} footer={<>
      <span className="tc-small tc-muted qp-foot">{bad && draft ? bad : pack?.assigned ? `Gói đang được giao ${pack.assigned} lần — sửa câu thì lần làm MỚI dùng danh sách mới.` : 'Câu trong gói vẫn nằm trong ngân hàng, dùng riêng cho việc khác như trước.'}</span>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn disabled={!!bad || save.isPending} onClick={() => go('stay')} data-testid="qp-save">{save.isPending ? 'Đang lưu…' : 'Lưu gói'}</Btn>
      <Btn kind="primary" icon="check" disabled={!!bad || save.isPending} onClick={() => go('assign')} data-testid="qp-save-assign">Lưu và giao cho học sinh</Btn>
    </>}>
      {!draft ? <Loading /> : (
        <div className="qp-dialog">
          <div className="qp-dialog__form">
            <PackFields value={draft} onChange={setDraft} items={items} />
            {mixed ? <p className="tc-small tc-warn">Có {mixed} câu khác môn / lớp của gói — vẫn giữ trong gói được.</p> : null}
            <ErrorNote error={save.error} />
          </div>
          <div className="qp-dialog__items">
            <div className="tc-row">
              <strong>Câu trong gói ({ids.length})</strong>
              <span className="tc-ebar__spacer" />
              {tv && passages.data?.length ? (
                <select className="tc-input tc-input--sm qp-addpsg" value="" onChange={(e) => addPassage(e.target.value)} aria-label="Thêm cả bài đọc vào gói" data-testid="qp-add-passage">
                  <option value="">+ Thêm bài đọc…</option>
                  {passages.data.map((p) => <option key={p.id} value={p.id} disabled={p.itemIds.every((id) => ids.includes(id))}>📖 {p.title} ({p.itemIds.length} câu)</option>)}
                </select>
              ) : null}
              <Btn size="sm" icon="plus" onClick={() => setPick(true)} data-testid="qp-add-item">Thêm câu từ ngân hàng</Btn>
            </div>
            {pack && loaded.isLoading ? <Loading /> : !ids.length ? <Empty icon="puzzle" title="Gói chưa có câu nào">Thêm câu từ ngân hàng.</Empty> : (
              <ol className="qp-items" data-testid="qp-items">
                {ids.map((id, i) => {
                  const it = byId[id];
                  return (
                    <li key={id} className={cx(preview === id && 'is-open')}>
                      <div className="qp-items__row">
                        <b className="qp-items__no">{i + 1}</b>
                        {it ? <TypeBadge type={it.type} /> : null}
                        <button type="button" className="qp-items__text" onClick={() => setPreview(preview === id ? null : id)} aria-expanded={preview === id}>
                          {it ? shorten(it.prompt.text, 110) : <span className="tc-muted">Câu không còn trong ngân hàng ({id})</span>}
                        </button>
                        {it ? <span className="qp-items__flags">{it.hint?.trim() ? <span className="tc-chip" title={it.hint}>Gợi ý</span> : null}{it.explanation?.trim() ? <span className="tc-chip" title={it.explanation}>Lời giải</span> : null}</span> : null}
                        <Btn size="sm" kind="ghost" aria-label={`Đưa câu ${i + 1} lên`} disabled={i === 0} onClick={() => move(i, -1)}>↑</Btn>
                        <Btn size="sm" kind="ghost" aria-label={`Đưa câu ${i + 1} xuống`} disabled={i === ids.length - 1} onClick={() => move(i, 1)}>↓</Btn>
                        <Btn size="sm" kind="ghost" icon="close" aria-label={`Bỏ câu ${i + 1} khỏi gói`} onClick={() => setIds((xs) => xs.filter((x) => x !== id))} />
                      </div>
                      {preview === id && it ? (
                        <div className="qp-items__preview">
                          <ItemPreview item={it} compact />
                          <HintExplain item={it} />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      )}
      <ItemPickerDialog open={pick} onClose={() => setPick(false)} grade={draft?.grade} subject={draft?.subject} onPick={(it) => { setPick(false); setExtra((x) => ({ ...x, [it.id]: it })); setIds((xs) => (xs.includes(it.id) ? xs : [...xs, it.id])); }} />
    </Dialog>
  );
}

/** Gợi ý + lời giải của một câu (xem ở GV). */
export function HintExplain({ item }: { item: Item }) {
  const leak = hintLeak(item);
  return (
    <dl className="tc-dl qp-he">
      <dt>Hướng dẫn / gợi ý cách làm</dt>
      <dd className="qp-pre">{item.hint?.trim() || <span className="tc-muted">Chưa có</span>}{leak ? <span className="tc-warn tc-small"> — có thể lộ đáp án (“{leak}”)</span> : null}</dd>
      <dt>Đáp án / lời giải chi tiết</dt>
      <dd className="qp-pre">{item.explanation?.trim() || <span className="tc-muted">Chưa có</span>}</dd>
    </dl>
  );
}

/* ---------------- lọc gói ---------------- */
export interface PackFilter {
  q: string;
  topic: string;
  /** me: của tôi; me-shared / me-private: của tôi đã chia sẻ / để riêng; others: thầy cô khác; hoặc mã một thầy cô. */
  owner: '' | 'me' | 'me-shared' | 'me-private' | 'others' | string;
  status: '' | 'assigned' | 'free';
  size: '' | 's' | 'm' | 'l' | 'xl';
  sort: 'new' | 'name' | 'size' | 'used';
}
export const EMPTY_PACK_FILTER: PackFilter = { q: '', topic: '', owner: '', status: '', size: '', sort: 'new' };
const SIZE_LABEL: Record<Exclude<PackFilter['size'], ''>, string> = { s: 'Dưới 10 câu', m: '10–20 câu', l: '21–40 câu', xl: 'Trên 40 câu' };
const fold = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** Lọc + sắp xếp gói (thuần — dùng ở danh sách gói và kiểm thử). */
export function filterPacks(list: QPack[], f: PackFilter, meId?: string): QPack[] {
  const q = fold(f.q.trim());
  const inSize = (n: number) => !f.size || (f.size === 's' ? n < 10 : f.size === 'm' ? n >= 10 && n <= 20 : f.size === 'l' ? n > 20 && n <= 40 : n > 40);
  const out = list.filter((p) =>
    (!q || fold([p.title, p.topics.join(' '), p.note ?? '', p.createdByName ?? ''].join(' ')).includes(q))
    && (!f.topic || p.topics.includes(f.topic))
    && (!f.owner || (f.owner === 'others' ? p.createdBy !== meId : !f.owner.startsWith('me') ? p.createdBy === f.owner : p.createdBy === meId && (f.owner === 'me' || !!p.shared === (f.owner === 'me-shared'))))
    && (!f.status || (f.status === 'assigned' ? (p.assigned ?? 0) > 0 : !(p.assigned ?? 0)))
    && inSize(p.itemIds.length));
  const by: Record<PackFilter['sort'], (a: QPack, b: QPack) => number> = {
    new: (a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
    name: (a, b) => a.title.localeCompare(b.title, 'vi', { numeric: true }),
    size: (a, b) => b.itemIds.length - a.itemIds.length,
    used: (a, b) => (b.assigned ?? 0) - (a.assigned ?? 0) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
  };
  return [...out].sort(by[f.sort]);
}

function PackFilterBar({ all, value, onChange, meId, shown, onShare, shareCount }: { all: QPack[]; value: PackFilter; onChange: (f: PackFilter) => void; meId?: string; shown: number; onShare: () => void; shareCount: number }) {
  const topics = useMemo(() => [...new Set(all.flatMap((p) => p.topics))].sort((a, b) => a.localeCompare(b, 'vi')), [all]);
  const owners = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of all) if (p.createdBy && p.createdBy !== meId) m.set(p.createdBy, p.createdByName ?? 'Thầy/cô khác');
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'vi'));
  }, [all, meId]);
  const set = <K extends keyof PackFilter>(k: K, v: PackFilter[K]) => onChange({ ...value, [k]: v });
  const dirty = JSON.stringify({ ...value, sort: 'new' }) !== JSON.stringify(EMPTY_PACK_FILTER);
  return (
    <div className="tc-filters tc-card tc-card--flat qp-filter" role="search" aria-label="Lọc gói câu hỏi" data-testid="qp-filter">
      <input className="tc-input tc-filters__search" placeholder="Tìm gói: tên, mạch, ghi chú, người tạo…" value={value.q} onChange={(e) => set('q', e.target.value)} aria-label="Tìm gói" data-testid="qp-filter-q" />
      <select className="tc-input" value={value.topic} onChange={(e) => set('topic', e.target.value)} aria-label="Mạch kiến thức" data-testid="qp-filter-topic">
        <option value="">Mọi mạch kiến thức</option>
        {topics.map((t) => <option key={t} value={t}>{t}</option>)}
      </select>
      <select className="tc-input" value={value.owner} onChange={(e) => set('owner', e.target.value)} aria-label="Người tạo" data-testid="qp-filter-owner">
        <option value="">Mọi người tạo</option>
        <option value="me">Gói của tôi</option>
        <option value="me-shared">Gói tôi đã chia sẻ</option>
        <option value="me-private">Gói tôi để riêng</option>
        <option value="others">Gói của thầy/cô khác</option>
        {owners.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      <select className="tc-input" value={value.status} onChange={(e) => set('status', e.target.value as PackFilter['status'])} aria-label="Tình trạng giao" data-testid="qp-filter-status">
        <option value="">Đã giao và chưa giao</option>
        <option value="assigned">Đang được giao</option>
        <option value="free">Chưa giao lần nào</option>
      </select>
      <select className="tc-input" value={value.size} onChange={(e) => set('size', e.target.value as PackFilter['size'])} aria-label="Số câu" data-testid="qp-filter-size">
        <option value="">Mọi số câu</option>
        {(Object.keys(SIZE_LABEL) as (keyof typeof SIZE_LABEL)[]).map((k) => <option key={k} value={k}>{SIZE_LABEL[k]}</option>)}
      </select>
      <select className="tc-input" value={value.sort} onChange={(e) => set('sort', e.target.value as PackFilter['sort'])} aria-label="Sắp xếp" data-testid="qp-filter-sort">
        <option value="new">Mới sửa trước</option>
        <option value="name">Tên A → Z</option>
        <option value="size">Nhiều câu trước</option>
        <option value="used">Giao nhiều trước</option>
      </select>
      <span className="tc-muted tc-small" data-testid="qp-filter-count">{shown}/{all.length} gói</span>
      {dirty ? <Btn size="sm" kind="ghost" icon="close" onClick={() => onChange({ ...EMPTY_PACK_FILTER, sort: value.sort })}>Bỏ lọc</Btn> : null}
      {shareCount > 1 ? <Btn size="sm" icon="team" onClick={onShare} data-testid="qp-share-shown" title="Chia sẻ hoặc để riêng một lần các gói của thầy/cô đang hiện">Chia sẻ {shareCount} gói đang hiện</Btn> : null}
    </div>
  );
}

/** Danh sách gói ở Ngân hàng câu hỏi (môn / lớp theo bộ lọc chung của trang, còn lại lọc ở thanh lọc gói). */
export function PackList({ subject, grade, onEdit, onAssign, onNew, onDone }: { subject?: SubjectId; grade?: Grade; onEdit: (p: QPack) => void; onAssign: (p: QPack) => void; onNew: () => void; onDone: (text: string) => void }) {
  const q = useQPacks({ ...(subject ? { subject } : {}), ...(grade ? { grade } : {}) });
  const me = useCurrentUser().data;
  const del = useDeleteQPack();
  const [ask, setAsk] = useState<string | null>(null);
  const [sharing, setSharing] = useState<QPack[] | null>(null);
  const [view, setView] = useState<QPack | null>(null);
  const [f, setF] = useState<PackFilter>(EMPTY_PACK_FILTER);
  const ds = useDataSource();
  const [saving, setSaving] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<unknown>(null);
  const download = (p: QPack) => { setSaving(p.id); setSaveErr(null); exportPackWord(ds, p).then(onDone, setSaveErr).finally(() => setSaving(null)); };
  const all = useMemo(() => q.data ?? [], [q.data]);
  const shown = useMemo(() => filterPacks(all, f, me?.id), [all, f, me?.id]);
  const mine = shown.filter((p) => me && (me.role === 'admin' || p.createdBy === me.id));
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />;
  if (!all.length) {
    return (
      <Empty icon="book" title={subject || grade ? 'Không có gói của môn / lớp này' : 'Chưa có gói câu hỏi'}>
        Tải câu lên bằng <strong>Thêm nhanh nhiều câu</strong> (ghi <strong>Tên gói</strong> trong tệp mẫu, hoặc bật “Lưu thành một gói”), hoặc tích chọn câu ở thẻ Câu hỏi rồi bấm <strong>Tạo gói / giao cho học sinh</strong>.
        <div className="tc-row qp-empty-act"><Btn icon="plus" onClick={onNew}>Tạo gói từ ngân hàng</Btn></div>
      </Empty>
    );
  }
  return (
    <>
      <PackFilterBar all={all} value={f} onChange={setF} meId={me?.id} shown={shown.length} shareCount={mine.length} onShare={() => setSharing(mine)} />
      <ErrorNote error={del.error ?? saveErr} />
      {!shown.length ? <Empty icon="search" title="Không có gói phù hợp">Bỏ bớt điều kiện lọc nhé.</Empty> : (
        <ul className="tc-list tc-card tc-card--flush qp-list" data-testid="qp-list">
          {shown.map((p) => { const own = canEditBank(me, bankOwnerOf(p)); return (
            <li key={p.id} className="qp-row" data-testid="qp-row">
              <div className="qp-row__main">
                <span className="tc-row tc-wrap"><strong>{p.title}</strong><ShareBadge owner={bankOwnerOf(p)} name={p.createdByName} shared={p.shared} meId={me?.id} /></span>
                <span className="tc-row tc-wrap qp-row__chips">
                  {p.topics.map((t) => <button key={t} type="button" className={cx('tc-chip qp-chipbtn', f.topic === t && 'is-on')} title="Lọc theo mạch này" onClick={() => setF({ ...f, topic: f.topic === t ? '' : t })}>{t}</button>)}
                </span>
                <span className="tc-small tc-muted">
                  {SUBJECTS[p.subject]?.name} · Lớp {p.grade} · {p.itemIds.length} câu{p.assigned ? ` · đã giao ${p.assigned} lần` : ' · chưa giao'}
                  {p.createdBy && p.createdBy === me?.id ? ' · của tôi' : ''}{p.updatedAt ? ` · ${relTime(p.updatedAt)}` : ''}
                </span>
                {p.note ? <span className="tc-small tc-muted qp-row__note">{p.note}</span> : null}
              </div>
              <span className="tc-row qp-row__acts">
                <Btn size="sm" kind="primary" icon="check" onClick={() => onAssign(p)} data-testid="qp-assign">Giao</Btn>
                {own ? <>
                <Btn size="sm" icon="pencil" onClick={() => onEdit(p)} data-testid="qp-edit">Sửa</Btn>
                <Btn size="sm" icon="team" onClick={() => setSharing([p])} data-testid="qp-share">Chia sẻ</Btn>
                <Btn size="sm" icon="download" disabled={saving === p.id} onClick={() => download(p)} title="Tải gói về máy: tệp Word có đáp án, lời giải; sửa rồi tải lên lại được" data-testid="qp-download">{saving === p.id ? 'Đang tạo…' : 'Tải về'}</Btn>
                <Btn size="sm" kind="ghost" icon="trash" aria-label={`Xoá gói ${p.title}`} disabled={!!p.assigned} title={p.assigned ? 'Gói đang được giao — xoá bài giao trước' : 'Xoá gói (câu hỏi vẫn còn trong ngân hàng)'} onClick={() => setAsk(p.id)} />
                </> : <Btn size="sm" icon="eye" onClick={() => setView(p)} data-testid="qp-view">Xem</Btn>}
              </span>
              {ask === p.id ? (
                <div className="tc-w100">
                  <ConfirmBar text={`Xoá gói “${p.title}”? Các câu hỏi vẫn còn trong ngân hàng.`} confirmLabel="Xoá gói" busy={del.isPending} onCancel={() => setAsk(null)} onConfirm={() => del.mutate(p.id, { onSuccess: () => setAsk(null) })} />
                </div>
              ) : null}
            </li>
          ); })}
        </ul>
      )}
      {sharing ? <ShareDialog kind="goi" title={sharing.length === 1 ? `Chia sẻ gói “${sharing[0].title}”` : undefined} rows={sharing.map((p) => ({ id: p.id, owner: bankOwnerOf(p), shared: p.shared }))} onClose={() => setSharing(null)} onDone={(text) => { setSharing(null); onDone(text); }} /> : null}
      {view ? <PackViewDialog pack={view} onClose={() => setView(null)} onAssign={() => { setView(null); onAssign(view); }} /> : null}
    </>
  );
}

/** Xem gói thầy cô khác chia sẻ: đủ câu, gợi ý, lời giải; không sửa. */
export function PackViewDialog({ pack, onClose, onAssign }: { pack: QPack; onClose: () => void; onAssign: () => void }) {
  const q = useItemsByIds(pack.itemIds);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Dialog open full title={pack.title} onClose={onClose} footer={<>
      <span className="tc-small tc-muted qp-foot">{pack.createdByName ? `Gói của ${pack.createdByName}` : 'Gói của thầy/cô khác'}: thầy/cô giao và dùng được, chỉ người soạn mới sửa, xoá.</span>
      <Btn onClick={onClose}>Đóng</Btn>
      <Btn kind="primary" icon="check" onClick={onAssign}>Giao gói này</Btn>
    </>}>
      <p className="tc-small tc-muted">{SUBJECTS[pack.subject]?.name} · Lớp {pack.grade} · {pack.itemIds.length} câu · {pack.topics.join(', ')}{pack.note ? ` · ${pack.note}` : ''}</p>
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {q.isLoading ? <Loading /> : (
        <ol className="qp-items" data-testid="qp-view-items">
          {pack.itemIds.map((id, i) => {
            const it = q.data?.[id];
            return (
              <li key={id} className={cx(open === id && 'is-open')}>
                <div className="qp-items__row">
                  <b className="qp-items__no">{i + 1}</b>
                  {it ? <TypeBadge type={it.type} /> : null}
                  <button type="button" className="qp-items__text" disabled={!it} onClick={() => setOpen(open === id ? null : id)} aria-expanded={open === id}>
                    {it ? shorten(it.prompt.text, 110) : <span className="tc-muted">Câu không còn trong ngân hàng</span>}
                  </button>
                </div>
                {open === id && it ? <div className="qp-items__preview"><ItemPreview item={it} compact /><HintExplain item={it} /></div> : null}
              </li>
            );
          })}
        </ol>
      )}
    </Dialog>
  );
}

/* ---------------- cài đặt giao bài ---------------- */
type AttemptsMode = 'one' | 'five' | 'many' | 'custom';
const modeOf = (n: number): AttemptsMode => (n === 1 ? 'one' : n === 5 ? 'five' : n === 0 ? 'many' : 'custom');

/** Mô tả ngắn: "15 phút · 3 lần · có gợi ý · đáp án: trước lần làm cuối". */
export function qpackSettingsText(s: QPackSettings): string {
  return [
    s.timeLimitMin > 0 ? `${s.timeLimitMin} phút mỗi lần` : 'không giới hạn thời gian',
    s.maxAttempts > 0 ? `${s.maxAttempts} lần làm` : 'làm không giới hạn',
    s.showHints ? 'có gợi ý' : 'không gợi ý',
    `đáp án: ${QPACK_REVEAL_LABEL[s.reveal].toLowerCase()}`,
    ...(s.spelling ? [`chính tả: ${SPELLING_LABEL[s.spelling].toLowerCase()}`] : []),
  ].join(' · ');
}

export function QPackSettingsFields({ value, onChange, questions, reading, spellItems }: {
  value: QPackSettings;
  onChange: (s: QPackSettings) => void;
  questions?: number;
  /** Gói có bài đọc: tổng số chữ + lớp → nhắc khi đặt giờ quá gắt. */
  reading?: { syllables: number; grade: Grade };
  /** Câu Tiếng Việt của gói: có câu gõ chữ thì cho chọn cách chấm chính tả. */
  spellItems?: Item[];
}) {
  const needMin = reading && reading.syllables > 0 ? readingMinutes(reading.syllables, reading.grade, questions ?? 0) : 0;
  const [mode, setMode] = useState<AttemptsMode>(() => modeOf(value.maxAttempts));
  const setAttempts = (m: AttemptsMode) => {
    setMode(m);
    const n = m === 'one' ? 1 : m === 'five' ? 5 : m === 'many' ? 0 : value.maxAttempts > 1 && value.maxAttempts !== 5 ? value.maxAttempts : 3;
    onChange({ ...value, maxAttempts: n, ...(n === 1 && value.reveal === 'before-last' ? { reveal: 'after-all' as const } : {}) });
  };
  const noLimit = value.timeLimitMin === 0;
  const revealHelp = value.reveal === 'before-last' && value.maxAttempts === 0 ? 'Làm không giới hạn: em xem được sau mỗi lần nộp.' : QPACK_REVEAL_HELP[value.reveal];
  return (
    <div className="tc-stack qp-settings" data-testid="qp-settings">
      <GroupField label="Thời gian làm bài (cho cả bài, mỗi lần làm)" help={questions ? `Gợi ý cho ${questions} câu: ${qpackDefaultMinutes(questions)} phút. Hết giờ máy tự nộp.` : 'Hết giờ máy tự nộp.'}>
        <div className="tc-row tc-wrap">
          <input className="tc-input qp-num" type="number" min={1} max={180} disabled={noLimit} value={noLimit ? '' : value.timeLimitMin} aria-label="Số phút mỗi lần làm"
            onChange={(e) => onChange({ ...value, timeLimitMin: Math.max(1, Math.min(180, Math.round(Number(e.target.value) || 1))) })} data-testid="qp-minutes" />
          <span className="tc-small">phút</span>
          <label className="tc-switch tc-small"><input type="checkbox" checked={noLimit} onChange={(e) => onChange({ ...value, timeLimitMin: e.target.checked ? 0 : qpackDefaultMinutes(questions ?? 10) })} /> Không giới hạn thời gian</label>
        </div>
        {needMin && !noLimit && value.timeLimitMin < needMin ? (
          <p className="tc-small tc-warn" data-testid="qp-time-warn">
            Bài có bài đọc khoảng {reading!.syllables} chữ: em đọc chậm cần khoảng {needMin} phút để đọc kĩ và làm {questions ?? ''} câu. Đọc trên màn hình chậm và khó hơn trên giấy —
            nên cho ít nhất {needMin} phút hoặc không giới hạn thời gian.
            <button type="button" className="tc-linkbtn" onClick={() => onChange({ ...value, timeLimitMin: Math.min(180, needMin) })}>Đặt {Math.min(180, needMin)} phút</button>
          </p>
        ) : null}
      </GroupField>
      <GroupField label="Số lần làm">
        <div className="tc-row tc-wrap">
          <Seg label="Chọn số lần làm" value={mode} onChange={setAttempts} options={[{ value: 'one', label: '1 lần' }, { value: 'five', label: '5 lần' }, { value: 'many', label: 'Nhiều lần (không giới hạn)' }, { value: 'custom', label: 'Tùy chọn' }]} />
          {mode === 'custom' ? <>
            <input className="tc-input qp-num" type="number" min={2} max={50} value={value.maxAttempts} aria-label="Số lần làm tùy chọn"
              onChange={(e) => onChange({ ...value, maxAttempts: Math.max(2, Math.min(50, Math.round(Number(e.target.value) || 2))) })} data-testid="qp-attempts" />
            <span className="tc-small">lần</span>
          </> : null}
        </div>
      </GroupField>
      <label className="tc-switch"><input type="checkbox" checked={value.showHints} onChange={(e) => onChange({ ...value, showHints: e.target.checked })} data-testid="qp-hints" /> Cho xem gợi ý cách làm khi làm bài</label>
      <Field label="Cho xem đáp án + lời giải chi tiết" help={revealHelp}>
        <select className="tc-input" value={value.reveal} onChange={(e) => onChange({ ...value, reveal: e.target.value as QPackReveal })} data-testid="qp-reveal">
          {(Object.keys(QPACK_REVEAL_LABEL) as QPackReveal[]).map((r) => (
            <option key={r} value={r} disabled={r === 'before-last' && value.maxAttempts === 1}>{QPACK_REVEAL_LABEL[r]}{r === 'before-last' && value.maxAttempts === 1 ? ' (cần từ 2 lần làm)' : ''}</option>
          ))}
        </select>
      </Field>
      {spellItems?.length || value.spelling ? <SpellingPick value={value.spelling} onChange={(spelling) => { const next = { ...value, spelling }; if (!spelling) delete next.spelling; onChange(next); }} items={spellItems} /> : null}
    </div>
  );
}
