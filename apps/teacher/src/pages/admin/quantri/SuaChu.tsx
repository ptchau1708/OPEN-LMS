/** Giao diện → Sửa chữ: tìm câu chữ trong danh sách lấy từ hai app, viết câu mới. Cả trang này không bị thay chữ (data-chu-goc). */
import { useMemo, useState } from 'react';
import words from 'virtual:chu-goc';
import { SITE_LIMITS, type SiteWord, type SiteWords } from '@openedu/contracts';
import { foldVietnamese, useCurrentUser } from '@openedu/data';
import { Btn, Empty, Field, Seg } from '../../../components/common';
import { useDraftState } from '../../../lib/useDraftState';
import { SaveBar } from './chung';
import type { TabProps } from './GiaoDien';

type App = 'hs' | 'gv';
const SHOW = 40;
/** Lưu xong phần nhập được lấy lại từ đầu: nhớ đang xem app nào. */
let lastApp: App = 'hs';
const clean = (l: SiteWord[] | undefined) => (l ?? []).filter((w) => w.to.trim() && w.to.trim() !== w.from).map((w) => ({ from: w.from, to: w.to.trim() }));
const tidy = (v: SiteWords): SiteWords => ({ ...(clean(v.hs).length ? { hs: clean(v.hs) } : {}), ...(clean(v.gv).length ? { gv: clean(v.gv) } : {}) });

export default function SuaChu({ value, act, save }: TabProps<'words'>) {
  const me = useCurrentUser().data?.id ?? '';
  const [v, setV, draft] = useDraftState<SiteWords>(`qt-words:${me}`, () => value ?? {}, { strict: true });
  const [app, setApp] = useState<App>(lastApp);
  const [q, setQ] = useState('');
  const [own, setOwn] = useState('');
  const list = v[app] ?? [];
  const set = (from: string, to: string | null) => setV((o) => {
    const l = o[app] ?? [];
    return { ...o, [app]: to === null ? l.filter((w) => w.from !== from) : l.some((w) => w.from === from) ? l.map((w) => (w.from === from ? { from, to } : w)) : [...l, { from, to }] };
  });
  const folded = useMemo(() => words[app].map((w) => ({ w, f: foldVietnamese(w) })), [app]);
  const hits = useMemo(() => {
    const f = foldVietnamese(q.trim());
    if (f.length < 2) return [];
    return folded.filter((x) => x.f.includes(f)).map((x) => x.w);
  }, [folded, q]);
  const out = tidy(v);
  const dirty = JSON.stringify(out) !== JSON.stringify(tidy(value ?? {}));
  const go = async (x: SiteWords | null) => { if (await save('words', x)) draft.clear(); };
  const row = (from: string, k: string) => {
    const cur = list.find((w) => w.from === from)?.to ?? '';
    return (
      <li key={k} className="qt-word" data-testid="wd-row">
        <span className="qt-word__from">{from}</span>
        <input className="tc-input tc-input--sm" value={cur} maxLength={SITE_LIMITS.word} placeholder="Viết lại thành…" aria-label={`Chữ mới cho “${from}”`} onChange={(e) => set(from, e.target.value)} />
        {list.some((w) => w.from === from) ? <Btn size="sm" kind="ghost" icon="close" aria-label={`Giữ nguyên “${from}”`} title="Giữ chữ gốc" onClick={() => set(from, null)} /> : null}
      </li>
    );
  };
  const full = (v.hs?.length ?? 0) + (v.gv?.length ?? 0) >= SITE_LIMITS.words;
  return (
    <section className="tc-card tc-stack" data-chu-goc="">
      <div className="tc-row tc-wrap">
        <Seg<App> label="App" value={app} onChange={(a) => { lastApp = a; setApp(a); setQ(''); }} options={[{ value: 'hs', label: 'App học sinh, phụ huynh' }, { value: 'gv', label: 'App giáo viên' }]} />
        <input type="search" className="tc-input qt-grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Gõ vài chữ đang thấy trên màn hình" aria-label="Tìm câu chữ" data-testid="wd-search" />
      </div>
      {q.trim().length >= 2 ? (
        hits.length ? <>
          <ul className="qt-words" data-testid="wd-hits">{hits.slice(0, SHOW).map((w) => row(w, `h-${w}`))}</ul>
          {hits.length > SHOW ? <p className="tc-small tc-muted">Còn {hits.length - SHOW} câu nữa. Gõ thêm chữ để thu hẹp.</p> : null}
        </> : (
          <Empty icon="search" title="Không thấy câu này trong danh sách">
            <p className="tc-muted">Có thể câu có tên hoặc số thay đổi ở giữa. Chép đúng từng chữ đang thấy vào ô dưới đây.</p>
            <div className="tc-row tc-wrap qt-own"><Field label="Chữ gốc"><input className="tc-input" value={own} maxLength={SITE_LIMITS.word} onChange={(e) => setOwn(e.target.value)} data-testid="wd-own" /></Field><Btn icon="plus" disabled={!own.trim() || full} onClick={() => { set(own.normalize('NFC').replace(/\s+/g, ' ').trim(), ''); setOwn(''); setQ(''); }}>Thêm</Btn></div>
          </Empty>
        )
      ) : null}
      <h2 className="ad-h2">Đang đổi {clean(list).length} chỗ</h2>
      {list.length ? <ul className="qt-words" data-testid="wd-list">{list.map((w, i) => row(w.from, `l-${i}`))}</ul> : <p className="tc-muted qt-tight">Chưa sửa câu nào ở app này.</p>}
      {full ? <p className="tc-small tc-warn">Đã đủ {SITE_LIMITS.words} câu, không thêm được nữa.</p> : null}
      <SaveBar act={act} dirty={dirty} saved={!!value} draft={draft} onSave={() => void go(Object.keys(out).length ? out : null)} onReset={() => void go(null)} />
      <p className="tc-small tc-muted">Chỗ nào có đúng cả cụm chữ gốc thì đổi hết, ở mọi trang. Nội dung thầy cô soạn (câu hỏi, bài giảng) sửa ở trang soạn.</p>
    </section>
  );
}
