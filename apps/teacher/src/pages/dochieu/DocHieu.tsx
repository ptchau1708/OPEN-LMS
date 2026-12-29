/**
 * Đọc hiểu (app GV) — mục RIÊNG cho bài đọc + câu hỏi đọc hiểu Tiếng Việt, không lẫn với ngân hàng câu hỏi các môn.
 * docs/DOC_HIEU.md
 *   - Danh sách bài đọc: lọc lớp, thể loại, độ dài, tìm; xem như học sinh; sửa; tạo gói & giao; xoá.
 *   - Tải lên từ Word / dán đề (mẫu Word đọc hiểu); soạn bài đọc mới (nội dung, chú giải, câu hỏi theo thứ tự).
 *   - Mức độ từng câu (M1 Nhận biết · M2 Kết nối · M3 Vận dụng): xem số câu mỗi mức, đổi mức ngay trong danh sách câu.
 *   - Đợt 2 (Dot2Fields.tsx): bản dễ (bài đọc hai mức), luyện đọc to + giọng mẫu, hướng dẫn đọc, sơ đồ ý; in bài đọc.
 *   - Hỗ trợ đọc: "Em cần biết" (kiến thức nền), khởi động từ ngữ, bằng chứng từng câu (đoạn + câu trích),
 *     kĩ năng đọc từng câu (Tìm thông tin · Suy luận · Hiểu ý, tổng hợp · Đánh giá, liên hệ) + nhắc khi bộ câu lệch.
 */
import { useEffect, useMemo, useState } from 'react';
import { FluencyField, GuideField, ImageField, OrganizerField, SimpleField, type Dot2State, type PassageImage } from './Dot2Fields';
import { useNavigate, useSearchParams } from 'react-router';
import {
  bankOwnerOf,
  canEditBank,
  cleanEvidence,
  readingSetup,
  READING_MODE_LABEL,
  READING_MODES,
  type ReadingModeKey,
  cleanGuide,
  cleanOrganizer,
  organizerError,
  EXAM_LEVEL_HINT,
  EXAM_LEVELS,
  foldQuote,
  itemSkill,
  PASSAGE_BACKGROUND_MAX,
  quoteBlock,
  READING_SKILL_HINT,
  READING_SKILL_LABEL,
  READING_SKILL_SHORT,
  READING_SKILLS,
  skillCounts,
  skillWarnings,
  withSkillTag,
  WARMUP_MAX_PAIRS,
  type PassageEvidence,
  type ReadingSkill,
  PASSAGE_GENRE_LABEL,
  PASSAGE_LENGTH_LABEL,
  passageBlocks,
  passageError,
  passageLength,
  passageWords,
  type ExamLevel,
  type Grade,
  type Item,
  type ItemType,
  type Passage,
  type PassageGenre,
  type PassageLength,
  type QPack,
} from '@openedu/contracts';
import { itemLevel, levelCounts, qpackResolveTopics, setItemLevel, useCurrentUser, useDataSource, getDocHieuService, useDeleteItem, useDeletePassage, useItemsByIds, usePassages, useSaveItem, useSavePassage } from '@openedu/data';
import { assistFromSetup, PassageView, ReadingGate } from '@openedu/activity-engine/reading';
import { KidShell } from '@openedu/ui';
import { Btn, ConfirmBar, Dialog, Empty, ErrorNote, Field, Loading, PageHead, Seg } from '../../components/common';
import { ItemPickerDialog, ItemPreview, ItemStudio, newItemOfType, TypeBadge, TypePickerDialog } from '../../components/items';
import { useFocusGrade } from '../../lib/focusGrade';
import { cx, relTime, shorten } from '../../lib/format';
import { QuickAddDialog } from '../itembank/QuickAdd';
import { exportPassagesWord } from '../itembank/xuat';
import { ShareBadge, ShareDialog } from '../../components/share';
import { HintExplain, PackDialog } from '../qpack/packs';
import '../qpack/qpack.css';
import './dochieu.css';

/** Mức của câu: 1/2/3, hoặc null khi chưa ghi. */
const levelOf = (it: Item): ExamLevel | null => { const l = itemLevel(it); return l.inferred ? null : l.level; };

/** Số câu mỗi mức của một bài đọc (thẻ nhỏ). */
function LevelCounts({ items, testId }: { items: Item[]; testId?: string }) {
  if (!items.length) return null;
  const c = levelCounts(items);
  return (
    <span className="dh-lv-counts" data-testid={testId} title="Số câu theo mức độ (Thông tư 27)">
      {EXAM_LEVELS.map((l) => <span key={l} className={cx('dh-lv', `dh-lv--${l}`, !c[l] && 'is-zero')}>M{l} {c[l]}</span>)}
      {c.none ? <span className="dh-lv dh-lv--none">Chưa có mức {c.none}</span> : null}
    </span>
  );
}

/** Số câu mỗi kĩ năng đọc (thẻ nhỏ). */
function SkillCounts({ items, testId }: { items: Item[]; testId?: string }) {
  if (!items.length) return null;
  const c = skillCounts(items);
  return (
    <span className="dh-kn-counts" data-testid={testId} title="Số câu theo kĩ năng đọc (khung PIRLS)">
      {READING_SKILLS.map((k) => <span key={k} className={cx('dh-kn', `dh-kn--${k}`, !c[k] && 'is-zero')} title={READING_SKILL_HINT[k]}>{READING_SKILL_SHORT[k]} {c[k]}</span>)}
      {c.none ? <span className="dh-kn dh-kn--none">Chưa gắn {c.none}</span> : null}
    </span>
  );
}

/** Nhắc khi bộ câu lệch kĩ năng. */
function SkillWarnings({ items }: { items: Item[] }) {
  const w = items.length ? skillWarnings(skillCounts(items)) : [];
  return w.length ? <ul className="dh-kn-warn" data-testid="dh-skill-warn">{w.map((x) => <li key={x}>{x}</li>)}</ul> : null;
}

/** Mức + kĩ năng đọc của các câu trong thẻ bài đọc (tải câu theo bài). */
function CardLevels({ ids }: { ids: string[] }) {
  const q = useItemsByIds(ids);
  const list = ids.map((id) => q.data?.[id]).filter((x): x is Item => !!x);
  return <><LevelCounts items={list} testId="dh-card-levels" /> <SkillCounts items={list} testId="dh-card-skills" /></>;
}

const fold = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export default function DocHieu() {
  const nav = useNavigate();
  const focus = useFocusGrade().grade;
  const [grade, setGrade] = useState<Grade | ''>(focus);
  const [genre, setGenre] = useState<PassageGenre | ''>('');
  const [len, setLen] = useState<PassageLength | ''>('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'new' | 'name'>('new');
  const list = usePassages(grade ? { grade } : {});
  const del = useDeletePassage();
  const [ask, setAsk] = useState<string | null>(null);
  const [edit, setEdit] = useState<Passage | 'new' | null>(null);
  const [view, setView] = useState<Passage | null>(null);
  const [pack, setPack] = useState<Passage | null>(null);
  const [upload, setUpload] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<unknown>(null);
  const [sharing, setSharing] = useState<Passage | null>(null);
  const me = useCurrentUser().data;
  // ?bai=…: mở thẳng một bài đọc để sửa (vd từ Quản trị → Nội dung toàn trường).
  const ds = useDataSource();
  const [sp, setSp] = useSearchParams();
  const want = sp.get('bai');
  useEffect(() => {
    if (!want) return;
    setSp({}, { replace: true });
    void getDocHieuService(ds).get(want).then(setEdit, () => setToast('Không tìm thấy bài đọc này. Có thể bài vừa bị xoá.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);

  const all = useMemo(() => list.data ?? [], [list.data]);
  const shown = useMemo(() => {
    const f = fold(q.trim());
    const out = all.filter((p) => (!genre || p.genre === genre) && (!len || passageLength(p) === len)
      && (!f || fold([p.title, p.author ?? '', p.body, p.note ?? ''].join(' ')).includes(f)));
    return sort === 'name' ? [...out].sort((a, b) => a.title.localeCompare(b.title, 'vi')) : out;
  }, [all, genre, len, q, sort]);
  const dirty = !!(genre || len || q.trim());
  const mine = shown.filter((p) => canEditBank(me, bankOwnerOf(p)));
  const download = (key: string, ps: Passage[]) => { setSaving(key); setSaveErr(null); exportPassagesWord(ds, ps).then(setToast, setSaveErr).finally(() => setSaving(null)); };

  return (
    <div className="tc-page dh-page">
      <PageHead
        title="Đọc hiểu"
        sub="Bài đọc và câu hỏi đọc hiểu môn Tiếng Việt — để riêng, không lẫn với ngân hàng câu hỏi các môn. Học sinh phải đọc hết bài rồi mới làm câu hỏi; trên điện thoại bài đọc luôn mở lại được."
        actions={<>
          {mine.length > 1 ? <Btn kind="ghost" icon="download" disabled={!!saving} onClick={() => download('tat-ca', mine)} title="Tải các bài đọc đang hiện của thầy/cô về một tệp Word" data-testid="dh-download-all">{saving === 'tat-ca' ? 'Đang tạo tệp…' : `Tải ${mine.length} bài về`}</Btn> : null}
          <Btn icon="pencil" onClick={() => setEdit('new')} data-testid="dh-new">Soạn bài đọc mới</Btn>
          <Btn kind="primary" icon="upload" onClick={() => setUpload(true)} data-testid="dh-upload">Tải lên từ Word / dán đề</Btn>
        </>}
      />
      {toast ? <div className="tc-alert tc-alert--ok tc-bank__toast" role="status"><span>{toast}</span><Btn size="sm" kind="ghost" icon="close" aria-label="Đóng thông báo" onClick={() => setToast(null)} /></div> : null}

      <div className="tc-filters tc-card tc-card--flat" role="search" aria-label="Lọc bài đọc">
        <input className="tc-input tc-filters__search" placeholder="Tìm bài đọc: tên, nội dung, tác giả…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm bài đọc" data-testid="dh-q" />
        <select className="tc-input" value={grade} onChange={(e) => setGrade(e.target.value ? (Number(e.target.value) as Grade) : '')} aria-label="Lớp">
          <option value="">Mọi lớp</option>{[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>Lớp {g}</option>)}
        </select>
        <select className="tc-input" value={genre} onChange={(e) => setGenre(e.target.value as PassageGenre | '')} aria-label="Thể loại" data-testid="dh-genre">
          <option value="">Mọi thể loại</option>{(Object.keys(PASSAGE_GENRE_LABEL) as PassageGenre[]).map((g) => <option key={g} value={g}>{PASSAGE_GENRE_LABEL[g]}</option>)}
        </select>
        <select className="tc-input" value={len} onChange={(e) => setLen(e.target.value as PassageLength | '')} aria-label="Độ dài">
          <option value="">Mọi độ dài</option>{(Object.keys(PASSAGE_LENGTH_LABEL) as PassageLength[]).map((g) => <option key={g} value={g}>{PASSAGE_LENGTH_LABEL[g]}</option>)}
        </select>
        <select className="tc-input" value={sort} onChange={(e) => setSort(e.target.value as 'new' | 'name')} aria-label="Sắp xếp">
          <option value="new">Mới sửa trước</option><option value="name">Tên A → Z</option>
        </select>
        <span className="tc-muted tc-small" data-testid="dh-count">{list.data ? `${shown.length}/${all.length} bài đọc` : ''}</span>
        {dirty ? <Btn size="sm" kind="ghost" icon="close" onClick={() => { setGenre(''); setLen(''); setQ(''); }}>Bỏ lọc</Btn> : null}
      </div>

      <ErrorNote error={del.error ?? saveErr} />
      {list.isLoading ? <Loading /> : list.error ? <ErrorNote error={list.error} onRetry={() => void list.refetch()} /> : !shown.length ? (
        <Empty icon="book" title={dirty || grade ? 'Không có bài đọc phù hợp' : 'Chưa có bài đọc'}>
          Bấm <strong>Tải lên từ Word / dán đề</strong> (có mẫu Word đọc hiểu) hoặc <strong>Soạn bài đọc mới</strong>.
        </Empty>
      ) : (
        <ul className="dh-list" data-testid="dh-list">
          {shown.map((p) => { const own = canEditBank(me, bankOwnerOf(p)); return (
            <li key={p.id} className="dh-card tc-card" data-testid="dh-card">
              <div className="dh-card__main">
                <p className="dh-card__kicker">📖 {PASSAGE_GENRE_LABEL[p.genre]} · Lớp {p.grade} · {passageWords(p)} chữ <ShareBadge owner={bankOwnerOf(p)} name={p.createdByName} shared={p.shared} meId={me?.id} /></p>
                <h3 className="dh-card__title">{p.title}</h3>
                <p className="dh-card__peek">{shorten(passageBlocks(p).map((b) => b.lines.join(' / ')).join(' '), 160)}</p>
                {p.itemIds.length ? <CardLevels ids={p.itemIds} /> : null}
                <p className="tc-small tc-muted">
                  {p.itemIds.length} câu hỏi{p.author ? ` · ${p.author}` : ''}{p.packs ? ` · có trong ${p.packs} gói câu hỏi` : ''}
                  {p.createdBy && p.createdBy === me?.id ? ' · của tôi' : ''}{p.updatedAt ? ` · ${relTime(p.updatedAt)}` : ''}
                </p>
              </div>
              <div className="dh-card__acts">
                <Btn size="sm" kind="primary" icon="check" disabled={!p.itemIds.length} onClick={() => setPack(p)} data-testid="dh-assign" title="Tạo gói câu hỏi từ bài đọc rồi giao cho học sinh">Tạo gói & giao</Btn>
                <Btn size="sm" icon="eye" onClick={() => setView(p)} data-testid="dh-view">Xem như HS</Btn>
                {own ? <Btn size="sm" icon="pencil" onClick={() => setEdit(p)} data-testid="dh-edit">Sửa</Btn> : null}
                {own ? <Btn size="sm" icon="team" onClick={() => setSharing(p)} data-testid="dh-share">Chia sẻ</Btn> : null}
                <Btn size="sm" kind="ghost" icon="book" onClick={() => nav(`/doc-hieu/${encodeURIComponent(p.id)}/in`)} data-testid="dh-print" title="In bài đọc cho học sinh đọc trên giấy">In</Btn>
                {own ? <Btn size="sm" kind="ghost" icon="download" disabled={!!saving} onClick={() => download(p.id, [p])} data-testid="dh-download" title="Tải bài đọc và câu hỏi về tệp Word, sửa rồi tải lên lại được">{saving === p.id ? 'Đang tạo…' : 'Tải về'}</Btn> : null}
                {own ? <Btn size="sm" kind="ghost" icon="trash" aria-label={`Xoá bài đọc ${p.title}`} onClick={() => setAsk(p.id)} /> : null}
              </div>
              {ask === p.id ? (
                <div className="tc-w100">
                  <ConfirmBar text={`Xoá bài đọc “${p.title}”? ${p.itemIds.length} câu hỏi vẫn còn, chuyển về Ngân hàng câu hỏi.`} confirmLabel="Xoá bài đọc" busy={del.isPending} onCancel={() => setAsk(null)} onConfirm={() => del.mutate(p.id, { onSuccess: () => setAsk(null) })} />
                </div>
              ) : null}
            </li>
          ); })}
        </ul>
      )}

      {sharing ? <ShareDialog kind="bai-doc" title={`Chia sẻ bài đọc “${sharing.title}”`} rows={[{ id: sharing.id, owner: bankOwnerOf(sharing), shared: sharing.shared }]} onClose={() => setSharing(null)} onDone={(text) => { setSharing(null); setToast(text); }} /> : null}
      {edit ? <PassageEditor passage={edit === 'new' ? null : edit} defaultGrade={(grade || focus) as Grade} onClose={() => setEdit(null)} onSaved={(p) => { setEdit(null); setToast(`Đã lưu bài đọc “${p.title}” (${p.itemIds.length} câu hỏi).`); }} /> : null}
      {view ? <PreviewDialog passage={view} onClose={() => setView(null)} /> : null}
      {pack ? <PackFromPassage passage={pack} onClose={() => setPack(null)} onSaved={(p, then) => { setPack(null); if (then === 'assign') nav(`/giao-bai/moi?goi=${encodeURIComponent(p.id)}`); else setToast(`Đã tạo gói “${p.title}”. Giao ở trang Giao bài → Gói câu hỏi.`); }} /> : null}
      <QuickAddDialog
        mode="dochieu"
        open={upload}
        onClose={() => setUpload(false)}
        initial={{ subject: 'tieng-viet', ...(grade ? { grade } : {}) }}
        onSaved={(n, ps) => n > 0 && setToast(`Đã lưu ${n} câu hỏi đọc hiểu${ps.length ? ` và ${ps.length} gói câu hỏi` : ''}.`)}
        onAssignPack={(p) => { setUpload(false); nav(`/giao-bai/moi?goi=${encodeURIComponent(p.id)}`); }}
      />
    </div>
  );
}

/** Tạo gói câu hỏi từ một bài đọc (đủ câu, đúng thứ tự). */
function PackFromPassage({ passage, onClose, onSaved }: { passage: Passage; onClose: () => void; onSaved: (p: QPack, then: 'stay' | 'assign') => void }) {
  const items = useItemsByIds(passage.itemIds);
  if (items.isLoading || !items.data) return <Dialog open title="Tạo gói câu hỏi" onClose={onClose}><Loading /></Dialog>;
  const list = passage.itemIds.map((id) => items.data?.[id]).filter((x): x is Item => !!x);
  return <PackDialog items={list} initialTitle={passage.title} initialTopics={qpackResolveTopics(['Đọc'], passage.subject, passage.grade).topics} onClose={onClose} onSaved={onSaved} />;
}

/** Xem như học sinh: bài đọc rồi các câu hỏi. */
function PreviewDialog({ passage, onClose }: { passage: Passage; onClose: () => void }) {
  const items = useItemsByIds(passage.itemIds);
  const [trial, setTrial] = useState(false);
  const [trialKey, setTrialKey] = useState(0);
  // thử theo từng cách đọc (như khi giao bài)
  const [mode, setMode] = useState<ReadingModeKey>('theo-bai');
  const setup = readingSetup({ mode });
  const flu = passage.fluency && setup.fluency ? { grade: passage.grade, history: [], onSave: async () => undefined } : undefined;
  return (
    <Dialog open full title={`Xem như học sinh — ${passage.title}`} onClose={onClose}>
      <div className="tc-row tc-wrap dh-preview__mode">
        <Seg label="Chế độ xem" value={trial ? 'thu' : 'xem'} onChange={(v) => { setTrial(v === 'thu'); setTrialKey((k) => k + 1); }}
          options={[{ value: 'xem', label: 'Bài đọc và câu hỏi' }, { value: 'thu', label: 'Thử các bước đọc như học sinh' }]} />
        <label className="tc-row dh-preview__rm">
          <span className="tc-small">Cách đọc:</span>
          <select className="tc-input" value={mode} onChange={(e) => { setMode(e.target.value as ReadingModeKey); setTrialKey((k) => k + 1); }} aria-label="Thử theo cách đọc" data-testid="dh-try-mode">
            {READING_MODES.filter((m) => m !== 'tuy-chinh').map((m) => <option key={m} value={m}>{READING_MODE_LABEL[m]}</option>)}
          </select>
        </label>
        {trial ? <span className="tc-small tc-muted">Thử thôi — không lưu gì.</span> : null}
      </div>
      <div className="dh-preview">
        <KidShell className="dh-preview__psg" bigText={passage.grade <= 2}>
          {trial ? (
            <ReadingGate key={trialKey} passage={passage} questions={passage.itemIds.length} onDone={() => setTrial(false)} steps={setup.steps} assist={assistFromSetup(setup)}
              guided={{ note: null, onNote: () => undefined }} fluency={flu} />
          ) : <PassageView key={mode} passage={passage} assist={assistFromSetup(setup)} fluency={flu} />}
        </KidShell>
        <div className="dh-preview__qs">
          {items.isLoading ? <Loading /> : passage.itemIds.map((id, i) => {
            const it = items.data?.[id];
            const lv = it ? levelOf(it) : null;
            const sk = it ? itemSkill(it) : undefined;
            const ev = passage.evidence?.[id];
            return it ? (
              <section key={id} className="dh-preview__q">
                <h4>
                  Câu {i + 1} <span className={cx('dh-lv', lv ? `dh-lv--${lv}` : 'dh-lv--none')}>{lv ? `M${lv} · ${EXAM_LEVEL_HINT[lv]}` : 'Chưa có mức'}</span>
                  {sk ? <span className={cx('dh-kn', `dh-kn--${sk}`)}>{READING_SKILL_LABEL[sk]}</span> : null}
                  {ev?.blocks.length ? <span className="dh-kn dh-kn--ev">📍 {passage.genre === 'tho' ? 'khổ' : 'đoạn'} {ev.blocks.join(', ')}</span> : null}
                </h4>
                <ItemPreview item={it} compact />
              </section>
            ) : null;
          })}
        </div>
      </div>
    </Dialog>
  );
}

/** Soạn / sửa bài đọc: nội dung, chú giải, câu hỏi theo thứ tự (soạn câu mới hoặc chọn câu có sẵn). */
function PassageEditor({ passage, defaultGrade, onClose, onSaved }: { passage: Passage | null; defaultGrade: Grade; onClose: () => void; onSaved: (p: Passage) => void }) {
  const save = useSavePassage();
  const saveItem = useSaveItem();
  const delItem = useDeleteItem();
  // Câu của thầy cô khác trong bài đọc của mình: xem được, không sửa.
  const me = useCurrentUser().data;
  const locked = (it: Item) => !canEditBank(me, it.ownerId);
  const [d, setD] = useState({
    title: passage?.title ?? '', author: passage?.author ?? '', genre: passage?.genre ?? ('van-xuoi' as PassageGenre), grade: passage?.grade ?? defaultGrade,
    body: passage?.body ?? '', gloss: (passage?.glossary ?? []).map((g) => `${g.term}: ${g.meaning}`).join('\n'), note: passage?.note ?? '',
    bg: passage?.background ?? '', warm: !!passage?.warmup,
  });
  const [ev, setEv] = useState<Record<string, PassageEvidence>>(() => passage?.evidence ?? {});
  const [d2, setD2] = useState<Dot2State>(() => ({
    simple: passage?.simpleBody ?? '', mid: passage?.midBody ?? '', fluency: !!passage?.fluency, audio: passage?.modelAudio ?? '', audioUrl: passage?.modelAudioUrl ?? '',
    guide: passage?.guide ?? {}, ...(passage?.organizer ? { org: passage.organizer } : {}),
  }));
  const [img, setImg] = useState<PassageImage>(() => ({ path: passage?.image ?? '', url: passage?.imageUrl ?? (passage?.image && !passage.image.startsWith('anh/') ? passage.image : '') }));
  const [evOpen, setEvOpen] = useState<string | null>(null);
  const [ids, setIds] = useState<string[]>(passage?.itemIds ?? []);
  const loaded = useItemsByIds(ids);
  const [extra, setExtra] = useState<Record<string, Item>>({});
  const byId: Record<string, Item> = { ...(loaded.data ?? {}), ...extra };
  const [typePick, setTypePick] = useState(false);
  const [pick, setPick] = useState(false);
  const [studio, setStudio] = useState<{ item: Item; isNew: boolean } | null>(null);
  const [preview, setPreview] = useState(false);
  const glossary = d.gloss.split('\n').map((l) => l.match(/^[-*•]?\s*([^:：]{1,60}?)\s*[:：]\s*(.+)$/)).filter((m): m is RegExpMatchArray => !!m).map((m) => ({ term: m[1]!.trim(), meaning: m[2]!.trim() }));
  const bad = passageError({ title: d.title, body: d.body, itemIds: ids, topics: [], background: d.bg }) ?? (ids.length ? null : 'Thêm ít nhất 1 câu hỏi cho bài đọc.')
    ?? (d2.org ? organizerError(d2.org) : null);
  const move = (i: number, dir: -1 | 1) => setIds((xs) => { const n = [...xs]; const j = i + dir; if (j < 0 || j >= n.length) return xs; [n[i], n[j]] = [n[j]!, n[i]!]; return n; });
  const draftPassage: Passage = {
    id: passage?.id ?? 'preview', title: d.title || 'Bài đọc', author: d.author || undefined, genre: d.genre, body: d.body, subject: 'tieng-viet', grade: d.grade, topics: [], itemIds: ids, glossary,
    ...(d.bg.trim() ? { background: d.bg.trim() } : {}), ...(d.warm ? { warmup: true } : {}),
    ...(d2.simple.trim() ? { simpleBody: d2.simple } : {}), ...(d2.mid.trim() ? { midBody: d2.mid } : {}), ...(d2.fluency ? { fluency: true } : {}), ...(d2.audioUrl ? { modelAudioUrl: d2.audioUrl } : {}),
    ...(img.path ? { image: img.path } : {}), ...(img.url ? { imageUrl: img.url } : {}),
    ...(cleanGuide(d2.guide, passageBlocks({ body: d.body, genre: d.genre }).length) ? { guide: cleanGuide(d2.guide, passageBlocks({ body: d.body, genre: d.genre }).length) } : {}),
    ...(cleanOrganizer(d2.org) ? { organizer: cleanOrganizer(d2.org) } : {}),
  };
  const dBlocks = passageBlocks(draftPassage);
  const unit = d.genre === 'tho' ? 'khổ' : 'đoạn';
  const go = () => save.mutate({
    ...(passage ? { id: passage.id } : {}), title: d.title.trim(), genre: d.genre, body: d.body, subject: passage?.subject ?? 'tieng-viet', grade: d.grade,
    topics: passage?.topics?.length ? passage.topics : qpackResolveTopics(['Đọc'], 'tieng-viet', d.grade).topics, itemIds: ids,
    ...(d.author.trim() ? { author: d.author.trim() } : {}), ...(glossary.length ? { glossary } : {}), ...(d.note.trim() ? { note: d.note.trim() } : {}),
    ...(d.bg.trim() ? { background: d.bg.trim() } : {}), warmup: d.warm && glossary.length >= 2,
    evidence: cleanEvidence({ body: d.body, genre: d.genre, itemIds: ids, evidence: ev }),
    ...(d2.simple.trim() ? { simpleBody: d2.simple } : {}), ...(d2.mid.trim() ? { midBody: d2.mid } : {}), ...(img.path ? { image: img.path } : {}),
    fluency: d2.fluency, ...(d2.fluency && d2.audio ? { modelAudio: d2.audio } : {}),
    guide: cleanGuide(d2.guide, dBlocks.length) ?? {}, ...(cleanOrganizer(d2.org) ? { organizer: cleanOrganizer(d2.org) } : {}),
  }, { onSuccess: onSaved });
  /* bằng chứng của câu: bật / tắt đoạn, câu trích (tự chọn đoạn chứa câu trích khi chưa chọn) */
  const toggleBlock = (id: string, no: number) => setEv((m) => {
    const cur = m[id] ?? { blocks: [] };
    const blocks = cur.blocks.includes(no) ? cur.blocks.filter((x) => x !== no) : [...cur.blocks, no].sort((a, b) => a - b);
    return { ...m, [id]: { ...cur, blocks } };
  });
  const setQuote = (id: string, quote: string) => setEv((m) => {
    const cur = m[id] ?? { blocks: [] };
    const at = quoteBlock(draftPassage, quote);
    return { ...m, [id]: { blocks: !cur.blocks.length && at ? [at] : cur.blocks, ...(quote ? { quote } : {}) } };
  });
  const [lvBusy, setLvBusy] = useState<string | null>(null);
  const changeLevel = (it: Item, lv: ExamLevel) => {
    setLvBusy(it.id);
    saveItem.mutate(setItemLevel(it, lv), { onSuccess: (x) => setExtra((m) => ({ ...m, [x.id]: x })), onSettled: () => setLvBusy(null) });
  };
  const changeSkill = (it: Item, k: ReadingSkill | undefined) => {
    setLvBusy(it.id);
    saveItem.mutate({ ...it, tags: withSkillTag(it.tags, k) } as Item, { onSuccess: (x) => setExtra((m) => ({ ...m, [x.id]: x })), onSettled: () => setLvBusy(null) });
  };
  const listed = ids.map((id) => byId[id]).filter((x): x is Item => !!x);
  const saveStudio = () => studio && saveItem.mutate(studio.item, {
    onSuccess: (it) => { setExtra((x) => ({ ...x, [it.id]: it })); setIds((xs) => (xs.includes(it.id) ? xs : [...xs, it.id])); setStudio(null); },
  });
  return (
    <Dialog open full title={passage ? `Sửa bài đọc “${passage.title}”` : 'Soạn bài đọc mới'} onClose={onClose} footer={<>
      <span className="tc-small tc-muted qp-foot">{bad ?? 'Câu hỏi của bài đọc lưu riêng ở mục Đọc hiểu, không hiện trong Ngân hàng câu hỏi.'}</span>
      <Btn onClick={() => setPreview((v) => !v)} icon="eye">{preview ? 'Soạn tiếp' : 'Xem như HS'}</Btn>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn kind="primary" icon="check" disabled={!!bad || save.isPending} onClick={go} data-testid="dh-save">{save.isPending ? 'Đang lưu…' : 'Lưu bài đọc'}</Btn>
    </>}>
      {preview ? (
        <KidShell className="dh-preview__psg" bigText={d.grade <= 2}><PassageView passage={draftPassage} /></KidShell>
      ) : (
        <div className="dh-editor">
          <div className="dh-editor__form">
            <Field label="Tên bài đọc"><input className="tc-input" value={d.title} maxLength={150} onChange={(e) => setD({ ...d, title: e.target.value })} data-testid="dh-title" /></Field>
            <div className="tc-grid2 tc-grid2--tight">
              <Field label="Tác giả / nguồn"><input className="tc-input" value={d.author} maxLength={200} placeholder="Theo …" onChange={(e) => setD({ ...d, author: e.target.value })} /></Field>
              <Field label="Lớp">
                <select className="tc-input" value={d.grade} onChange={(e) => setD({ ...d, grade: Number(e.target.value) as Grade })}>{[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>Lớp {g}</option>)}</select>
              </Field>
            </div>
            <Field label="Thể loại">
              <select className="tc-input" value={d.genre} onChange={(e) => setD({ ...d, genre: e.target.value as PassageGenre })}>
                {(Object.keys(PASSAGE_GENRE_LABEL) as PassageGenre[]).map((g) => <option key={g} value={g}>{PASSAGE_GENRE_LABEL[g]}</option>)}
              </select>
            </Field>
            <Field label="Nội dung" help={d.genre === 'tho' ? 'Mỗi câu thơ một dòng; các khổ cách nhau một dòng trống.' : 'Mỗi đoạn một dòng (Enter để sang đoạn mới).'}>
              <textarea className="tc-input dh-body" rows={12} value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} data-testid="dh-body" />
            </Field>
            <p className="tc-small tc-muted">{passageWords(draftPassage)} chữ · {passageBlocks(draftPassage).length} {d.genre === 'tho' ? 'khổ' : 'đoạn'}</p>
            <Field label="Chú giải từ khó (mỗi dòng: từ: nghĩa)" help="Học sinh chạm vào từ trong bài để xem nghĩa và nghe đọc.">
              <textarea className="tc-input" rows={3} value={d.gloss} onChange={(e) => setD({ ...d, gloss: e.target.value })} data-testid="dh-gloss" />
            </Field>
            <label className="tc-check dh-warmcheck">
              <input type="checkbox" checked={d.warm && glossary.length >= 2} disabled={glossary.length < 2} onChange={(e) => setD({ ...d, warm: e.target.checked })} data-testid="dh-warmup" />
              <span>Khởi động từ ngữ trước khi đọc: học sinh nối từ khó với nghĩa {glossary.length < 2 ? '(cần ít nhất 2 từ chú giải)' : `(${Math.min(glossary.length, WARMUP_MAX_PAIRS)} cặp)`}</span>
            </label>
            <Field label="Em cần biết — kiến thức nền (không bắt buộc)" help="2–3 câu giúp học sinh hiểu bối cảnh trước khi đọc (ví dụ: gặt lúa là gì). Hiện trên đầu bài đọc, có nút nghe.">
              <textarea className="tc-input" rows={2} maxLength={PASSAGE_BACKGROUND_MAX} value={d.bg} onChange={(e) => setD({ ...d, bg: e.target.value })} data-testid="dh-background" />
            </Field>
            <ImageField value={img} onChange={setImg} />
            <SimpleField genre={d.genre} body={d.body} value={d2.simple} onChange={(v) => setD2({ ...d2, simple: v })} mid={d2.mid} onMid={(v) => setD2({ ...d2, mid: v })} />
            <FluencyField on={d2.fluency} audioUrl={d2.audioUrl} onToggle={(v) => setD2({ ...d2, fluency: v })} onAudio={(path, url) => setD2({ ...d2, audio: path, audioUrl: url })} />
            <GuideField blocks={dBlocks} unit={unit} value={d2.guide} onChange={(g) => setD2({ ...d2, guide: g })} />
            <OrganizerField value={d2.org} onChange={(o) => setD2((x) => ({ ...x, org: o }))} />
            <Field label="Ghi chú (chỉ thầy/cô thấy)"><input className="tc-input" value={d.note} maxLength={2000} onChange={(e) => setD({ ...d, note: e.target.value })} /></Field>
            <ErrorNote error={save.error} />
            {saveItem.error && !studio ? <ErrorNote error={saveItem.error} /> : null}
          </div>
          <div className="dh-editor__qs">
            <div className="tc-row tc-wrap">
              <strong>Câu hỏi ({ids.length})</strong>
              <LevelCounts items={listed} testId="dh-levels" />
              <SkillCounts items={listed} testId="dh-skills" />
              <span className="tc-ebar__spacer" />
              <Btn size="sm" icon="plus" onClick={() => setTypePick(true)} data-testid="dh-add-new">Soạn câu hỏi mới</Btn>
              <Btn size="sm" onClick={() => setPick(true)}>Chọn câu có sẵn</Btn>
            </div>
            <SkillWarnings items={listed} />
            {!ids.length ? <Empty icon="puzzle" title="Chưa có câu hỏi">Soạn câu hỏi mới hoặc chọn câu có sẵn.</Empty> : (
              <ol className="qp-items" data-testid="dh-items">
                {ids.map((id, i) => {
                  const it = byId[id];
                  const sk = it ? itemSkill(it) : undefined;
                  const e = ev[id];
                  const quoteMissing = !!e?.quote?.trim() && !foldQuote(dBlocks.map((b) => b.lines.join(' ')).join(' ')).includes(foldQuote(e.quote));
                  return (
                    <li key={id}>
                      <div className="qp-items__row">
                        <b className="qp-items__no">{i + 1}</b>
                        {it ? <TypeBadge type={it.type} /> : null}
                        <button type="button" className="qp-items__text" onClick={() => it && setStudio({ item: it, isNew: false })}>{it ? shorten(it.prompt.text, 100) : <span className="tc-muted">Đang tải…</span>}</button>
                        {it ? <span className="qp-items__flags">{it.hint?.trim() ? <span className="tc-chip">Gợi ý</span> : null}{it.explanation?.trim() ? <span className="tc-chip">Lời giải</span> : null}</span> : null}
                        {it ? (
                          <select
                            className={cx('tc-input dh-lvsel', levelOf(it) ? `dh-lv--${levelOf(it)}` : 'dh-lv--none')}
                            value={levelOf(it) ?? ''}
                            disabled={lvBusy === it.id || locked(it)}
                            onChange={(e) => e.target.value && changeLevel(it, Number(e.target.value) as ExamLevel)}
                            aria-label={`Mức độ câu ${i + 1}`}
                            title="Mức độ (đổi là lưu ngay)"
                            data-testid="dh-level"
                          >
                            {!levelOf(it) ? <option value="">Chưa có mức</option> : null}
                            {EXAM_LEVELS.map((l) => <option key={l} value={l}>M{l} · {EXAM_LEVEL_HINT[l]}</option>)}
                          </select>
                        ) : null}
                        {it ? (
                          <select
                            className={cx('tc-input dh-knsel', sk ? `dh-kn--${sk}` : 'dh-kn--none')}
                            value={sk ?? ''}
                            disabled={lvBusy === it.id || locked(it)}
                            onChange={(ev2) => changeSkill(it, (ev2.target.value || undefined) as ReadingSkill | undefined)}
                            aria-label={`Kĩ năng đọc câu ${i + 1}`}
                            title={sk ? READING_SKILL_HINT[sk] : 'Kĩ năng đọc (đổi là lưu ngay)'}
                            data-testid="dh-skill"
                          >
                            <option value="">Chưa gắn kĩ năng</option>
                            {READING_SKILLS.map((k) => <option key={k} value={k}>{READING_SKILL_LABEL[k]}</option>)}
                          </select>
                        ) : null}
                        <Btn size="sm" kind="ghost" aria-label={`Đưa câu ${i + 1} lên`} disabled={i === 0} onClick={() => move(i, -1)}>↑</Btn>
                        <Btn size="sm" kind="ghost" aria-label={`Đưa câu ${i + 1} xuống`} disabled={i === ids.length - 1} onClick={() => move(i, 1)}>↓</Btn>
                        <Btn size="sm" kind="ghost" icon="close" aria-label={`Bỏ câu ${i + 1} khỏi bài đọc`} onClick={() => setIds((xs) => xs.filter((x) => x !== id))} />
                      </div>
                      <div className="dh-ev">
                        <button type="button" className={cx('dh-ev__sum', !!(e?.blocks.length || e?.quote) && 'is-set')} aria-expanded={evOpen === id}
                          onClick={() => setEvOpen(evOpen === id ? null : id)} data-testid="dh-ev-toggle">
                          📍 {e?.blocks.length ? `Bằng chứng: ${unit} ${e.blocks.join(', ')}${e.quote ? ' + câu trích' : ''}` : e?.quote ? 'Bằng chứng: có câu trích' : 'Thêm bằng chứng (đoạn có câu trả lời)'}
                        </button>
                        {evOpen === id ? (
                          <div className="dh-ev__form">
                            <span className="tc-small">{unit === 'khổ' ? 'Khổ' : 'Đoạn'} có câu trả lời:</span>
                            {dBlocks.length ? dBlocks.map((b) => {
                              const on = !!e?.blocks.includes(b.no);
                              return <button key={b.no} type="button" className={cx('dh-ev__chip', on && 'is-on')} aria-pressed={on} onClick={() => toggleBlock(id, b.no)} data-testid="dh-ev-block">{b.no}</button>;
                            }) : <span className="tc-small tc-muted">(chưa có nội dung bài đọc)</span>}
                            <input className="tc-input dh-ev__quote" placeholder="Câu chứa câu trả lời — chép đúng từ bài (không bắt buộc)" value={e?.quote ?? ''} maxLength={300}
                              onChange={(x) => setQuote(id, x.target.value)} aria-label={`Câu trích bằng chứng câu ${i + 1}`} data-testid="dh-ev-quote" />
                            {quoteMissing ? <span className="tc-small tc-warn">Không thấy câu này trong bài — kiểm tra lại chữ.</span> : null}
                            <span className="tc-small tc-muted">Khi bài cho xem gợi ý, học sinh thấy “Câu trả lời ở {unit} …”; câu trích chỉ hiện khi xem đáp án.</span>
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      )}
      <TypePickerDialog open={typePick} onClose={() => setTypePick(false)} onPick={(t: ItemType) => { setTypePick(false); setStudio({ item: newItemOfType(t, d.grade, 'tieng-viet'), isNew: true }); }} />
      <ItemPickerDialog open={pick} onClose={() => setPick(false)} grade={d.grade} subject="tieng-viet" onPick={(it) => { setPick(false); setExtra((x) => ({ ...x, [it.id]: it })); setIds((xs) => (xs.includes(it.id) ? xs : [...xs, it.id])); }} />
      {studio ? (
        <Dialog open full title={studio.isNew ? 'Câu hỏi mới của bài đọc' : locked(studio.item) ? 'Xem câu hỏi' : 'Sửa câu hỏi'} onClose={() => setStudio(null)} footer={!studio.isNew && locked(studio.item) ? <>
          <span className="tc-small tc-muted">Câu của thầy/cô khác: chỉ dùng, không sửa, không xoá được.</span>
          <span className="tc-ebar__spacer" />
          <Btn onClick={() => setStudio(null)}>Đóng</Btn>
        </> : <>
          {!studio.isNew ? <Btn kind="danger" icon="trash" disabled={delItem.isPending} onClick={() => delItem.mutate(studio.item.id, { onSuccess: () => { setIds((xs) => xs.filter((x) => x !== studio.item.id)); setStudio(null); } })}>Xoá câu này</Btn> : null}
          <span className="tc-ebar__spacer" />
          <Btn onClick={() => setStudio(null)}>Hủy</Btn>
          <Btn kind="primary" onClick={saveStudio} disabled={saveItem.isPending} data-testid="dh-item-save">{saveItem.isPending ? 'Đang lưu…' : 'Lưu câu hỏi'}</Btn>
        </>}>
          <div className={cx('dh-studio', d.body && 'has-psg')}>
            {d.body ? <KidShell className="dh-studio__psg" bigText={false}><PassageView passage={draftPassage} headingLevel={3} /></KidShell> : null}
            {!studio.isNew && locked(studio.item) ? <div><ItemPreview item={studio.item} /><HintExplain item={studio.item} /></div> : <ItemStudio item={studio.item} onChange={(it) => setStudio({ ...studio, item: it })} />}
          </div>
          <ErrorNote error={saveItem.error ?? delItem.error} />
        </Dialog>
      ) : null}
    </Dialog>
  );
}
