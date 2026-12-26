import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DROP_KINDS, SUBJECT_LIST, type ClassInfo, type DropFind, type DropKind } from '@openedu/contracts';
import { useDropAction, useDropBoxes, useDropFind } from '@openedu/data';
import { Btn, ConfirmBar, DateInput, Empty, ErrorNote, FoldBtn, Loading } from '../../components/common';
import { cx, fmtDateTime } from '../../lib/format';
import { itemTitle, Thumb } from './lib';
import { XemBai } from './XemBai';

const PAGE = 30;
const dayIso = (day: string, plus = 0) => { const d = new Date(`${day}T00:00`); d.setDate(d.getDate() + plus); return Number.isNaN(d.getTime()) ? undefined : d.toISOString(); };

/** Tìm trong mọi bài đã nộp của các lớp mình dạy. Bộ lọc nằm trên địa chỉ trang: quay lại vẫn còn. */
export function TimBai({ classes }: { classes: ClassInfo[] }) {
  const [sp, setSp] = useSearchParams();
  const g = (k: string) => sp.get(k) ?? '';
  const [text, setText] = useState(g('q'));
  const [fold, setFold] = useState(false);
  const [view, setView] = useState<number | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [ask, setAsk] = useState(false);
  const act = useDropAction();
  const set = (p: Record<string, string>) => {
    setPicked([]);
    setSp((x) => { const n = new URLSearchParams(x); n.delete('trang'); for (const [k, v] of Object.entries(p)) if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  };
  const page = Math.max(1, Number(g('trang')) || 1);
  const filter: DropFind = {
    q: g('q') || undefined, classId: g('o-lop') || undefined, kind: (g('loai') || undefined) as DropKind | undefined, subject: g('mon') || undefined, tag: g('nhan') || undefined,
    from: g('tu') ? dayIso(g('tu')) : undefined, to: g('den') ? dayIso(g('den'), 1) : undefined, limit: PAGE, offset: (page - 1) * PAGE,
  };
  const q = useDropFind(filter);
  const boxes = [...(useDropBoxes(g('o-lop') || null, false).data?.boxes ?? []), ...(useDropBoxes(g('o-lop') || null, true).data?.boxes ?? [])];
  const tags = [...new Set(boxes.flatMap((b) => b.tags))].sort((a, b) => a.localeCompare(b, 'vi'));
  const subjects = SUBJECT_LIST.filter((s) => boxes.some((b) => b.subject === s.id) || g('mon') === s.id);
  const rows = q.data?.rows ?? [];
  const total = q.data?.total ?? 0;
  const used = ['q', 'o-lop', 'loai', 'mon', 'nhan', 'tu', 'den'].filter((k) => g(k)).length;
  const pick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <section className="tc-stack">
      <form className="tc-filters" onSubmit={(e) => { e.preventDefault(); set({ q: text.trim() }); }}>
        <input className="tc-input tc-filters__search" type="search" value={text} onChange={(e) => { setText(e.target.value); if (!e.target.value) set({ q: '' }); }} placeholder="Tên em, tên hộp, nhãn, lời nhắn" aria-label="Tìm bài đã nộp" data-testid="nb-q" />
        <Btn type="submit" kind="primary" icon="search" data-testid="nb-find">Tìm</Btn>
        <FoldBtn open={fold} onToggle={() => setFold(!fold)} icon="settings">Lọc{used > 1 ? ` (${used})` : ''}</FoldBtn>
        <div className={cx('tc-fold', fold && 'is-open')}>
          {classes.length > 1 ? <select className="tc-input" value={g('o-lop')} onChange={(e) => set({ 'o-lop': e.target.value })} aria-label="Lớp"><option value="">Mọi lớp</option>{classes.map((c) => <option key={c.id} value={c.id}>Lớp {c.name}</option>)}</select> : null}
          <select className="tc-input" value={g('loai')} onChange={(e) => set({ loai: e.target.value })} aria-label="Loại tệp" data-testid="nb-kind"><option value="">Mọi loại tệp</option>{DROP_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
          {subjects.length ? <select className="tc-input" value={g('mon')} onChange={(e) => set({ mon: e.target.value })} aria-label="Môn"><option value="">Mọi môn</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select> : null}
          {tags.length ? <select className="tc-input" value={g('nhan')} onChange={(e) => set({ nhan: e.target.value })} aria-label="Nhãn"><option value="">Mọi nhãn</option>{tags.map((t) => <option key={t}>{t}</option>)}</select> : null}
          <label className="nb-day">Từ <DateInput className="tc-input" type="date" value={g('tu')} max={g('den') || undefined} onChange={(e) => set({ tu: e.target.value })} /></label>
          <label className="nb-day">Đến <DateInput className="tc-input" type="date" value={g('den')} min={g('tu') || undefined} onChange={(e) => set({ den: e.target.value })} /></label>
        </div>
        {used ? <button type="button" className="tc-linkbtn" onClick={() => { setText(''); set({ q: '', 'o-lop': '', loai: '', mon: '', nhan: '', tu: '', den: '' }); }}>Bỏ lọc</button> : null}
      </form>
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {q.isLoading ? <Loading /> : !rows.length ? <Empty icon="search" title={used ? 'Không tìm thấy bài nào' : 'Chưa có bài nào được nộp'}>{used ? 'Thử bớt chữ hoặc bỏ lọc. Gõ không dấu cũng tìm được.' : null}</Empty> : <>
        <div className="tc-row tc-wrap">
          <span className="tc-small tc-muted" data-testid="nb-total">{total} bài{total > PAGE ? `, đang xem ${(page - 1) * PAGE + 1} đến ${(page - 1) * PAGE + rows.length}` : ''}</span>
          {picked.length ? ask ? <ConfirmBar text={`Xoá ${picked.length} bài đã chọn? Tệp sẽ vào thùng rác Google Drive.`} confirmLabel="Xoá" busy={act.isPending} onCancel={() => setAsk(false)} onConfirm={() => act.mutate({ do: 'removeItems', ids: picked }, { onSuccess: () => { setPicked([]); setAsk(false); } })} />
            : <><Btn size="sm" kind="danger" icon="trash" onClick={() => setAsk(true)}>Xoá {picked.length} bài đã chọn</Btn><button type="button" className="tc-linkbtn" onClick={() => setPicked([])}>Bỏ chọn</button></> : null}
        </div>
        <ErrorNote error={act.error} />
        <ul className={cx('nb-grid', q.isPlaceholderData && 'is-old')} data-testid="nb-results">
          {rows.map((r, i) => (
            <li key={r.id} className={cx('nb-card', picked.includes(r.id) && 'is-picked')}>
              <button type="button" className="nb-card__open" onClick={() => setView(i)} data-testid="nb-item"><Thumb files={r.files} /><strong>{itemTitle(r)}</strong></button>
              <Link to={`/nop-bai/${r.boxId}`} className="tc-small">{r.boxTitle}</Link>
              <small className="tc-muted">Lớp {r.className} · {fmtDateTime(r.sentAt)}</small>
              <label className="nb-pick"><input type="checkbox" checked={picked.includes(r.id)} onChange={() => pick(r.id)} aria-label={`Chọn bài của ${itemTitle(r)}`} /></label>
            </li>
          ))}
        </ul>
        {total > PAGE ? <div className="tc-more">
          <Btn icon="back" disabled={page < 2} onClick={() => set({ trang: String(page - 1) })}>Trang trước</Btn>
          <span className="tc-small">Trang {page}/{Math.ceil(total / PAGE)}</span>
          <Btn icon="next" disabled={page * PAGE >= total} onClick={() => set({ trang: String(page + 1) })}>Trang sau</Btn>
        </div> : null}
      </>}
      {view !== null && rows[view] ? <XemBai items={rows} index={view} onIndex={setView} onClose={() => setView(null)} /> : null}
    </section>
  );
}
