/** /nop-bai — hộp nộp bài của các lớp và tìm bài đã nộp (docs/NOP_BAI.md). */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { dropState, newDropBox, type DropBox, type Profile } from '@openedu/contracts';
import { useDropBoxes } from '@openedu/data';
import { Btn, Empty, ErrorNote, Loading, PageHead } from '../../components/common';
import { NewsBar } from '../../components/NewsBar';
import { ClassPicker, useClassPick, useRoster } from '../../lib/assess';
import { cx } from '../../lib/format';
import { fold } from '../../lib/nav';
import { useTodayWork } from '../../lib/todayWork';
import { MoHopDialog } from './MoHop';
import { SoanHop } from './SoanHop';
import { TheHop } from './TheHop';
import { TimBai } from './TimBai';
import { NotReady, useNow } from './lib';
import './nopbai.css';

const ORDER = { mo: 0, 'sap-mo': 1, 'chua-mo': 2, dong: 3 } as const;

export default function NopBai({ user }: { user: Profile }) {
  const { list: classes, cls, classId, setClassId, classes: cq } = useClassPick(user);
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') === 'tim' ? 'tim' : 'hop';
  const old = sp.get('cat') === '1';
  const setP = (k: string, v: string | null) => setSp((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const q = useDropBoxes(classId || null, old);
  const now = useNow();
  const nav = useNavigate();
  const { roster } = useRoster(cls);
  const news = useTodayWork().news.drop;
  const [find, setFind] = useState('');
  const [tag, setTag] = useState('');
  const [making, setMaking] = useState(false);
  const [opening, setOpening] = useState<DropBox[] | null>(null);
  const boxes = useMemo(() => q.data?.boxes ?? [], [q.data]);
  const tags = useMemo(() => [...new Set(boxes.flatMap((b) => b.tags))].sort((a, b) => a.localeCompare(b, 'vi')), [boxes]);
  const words = fold(find).split(/\s+/).filter(Boolean);
  const shown = boxes.filter((b) => { const t = fold(`${b.title} ${b.tags.join(' ')} ${b.note}`); return words.every((x) => t.includes(x)) && (!tag || b.tags.includes(tag)); })
    .sort((a, b) => ORDER[dropState(a, now)] - ORDER[dropState(b, now)] || b.createdAt.localeCompare(a.createdAt));

  // Bấm từ Giao bài mới (?moi=1): mở luôn hộp tạo.
  useEffect(() => { if (sp.get('moi') && cls) { setMaking(true); setSp((p) => { const n = new URLSearchParams(p); n.delete('moi'); return n; }, { replace: true }); } }, [sp, cls?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (cq.isLoading) return <Loading />;
  return (
    <div className="tc-page nb-page">
      <PageHead title="Hộp nộp bài" sub="Học sinh gửi ảnh, PDF, ghi âm khi thầy/cô mở hộp. Tệp nằm trên Google Drive của trường." actions={<>
        {tab === 'hop' ? <ClassPicker list={classes} value={classId} onChange={setClassId} /> : null}
        <Btn kind="primary" icon="plus" disabled={!cls || q.data?.missing} onClick={() => setMaking(true)} data-testid="nb-new">Tạo hộp</Btn>
      </>} />
      {q.data ? <NotReady list={q.data} user={user} /> : null}
      <div className="tc-tabs" role="tablist" aria-label="Hộp nộp bài">
        <button type="button" role="tab" aria-selected={tab === 'hop'} onClick={() => setP('tab', null)}>Các hộp</button>
        <button type="button" role="tab" aria-selected={tab === 'tim'} onClick={() => setP('tab', 'tim')} data-testid="nb-tab-find">Tìm bài đã nộp</button>
      </div>
      {tab === 'tim' ? <TimBai classes={classes} /> : <>
        <NewsBar news={news} classId={classId} classes={classes} to={(id) => `/nop-bai?lop=${encodeURIComponent(id)}`} what="bài mới" />
        {boxes.length > 5 || old || tags.length > 1 ? (
          <div className="tc-filters">
            <input className="tc-input tc-filters__search" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Tìm hộp theo tên, nhãn" aria-label="Tìm hộp" />
            {tags.map((t) => <button key={t} type="button" className={cx('tc-chip', 'tc-chip--btn', tag === t && 'is-on')} aria-pressed={tag === t} onClick={() => setTag(tag === t ? '' : t)}>{t}</button>)}
          </div>
        ) : null}
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
        {q.isLoading ? <Loading /> : shown.length ? <ul className="tc-card tc-card--flush tc-list">{shown.map((b) => <TheHop key={b.id} box={b} now={now} grade={cls?.grade} roster={roster} onOpen={() => setOpening([b])} />)}</ul>
          : boxes.length ? <Empty icon="search" title="Không có hộp nào khớp" />
            : old ? <Empty icon="image" title="Chưa rút hộp nào">Hộp dùng xong, thầy/cô mở hộp rồi bấm Rút lại. Bài đã nộp vẫn giữ và vẫn tìm được.</Empty>
              : <Empty icon="image" title={cls ? `Lớp ${cls.name} chưa có hộp nộp bài` : 'Chưa có lớp nào'}>{cls ? 'Bấm Tạo hộp, đặt tên rồi mở cho học sinh gửi ảnh, PDF hoặc ghi âm.' : null}</Empty>}
        <p className="nb-old"><button type="button" className="tc-linkbtn" onClick={() => setP('cat', old ? null : '1')} data-testid="nb-old">{old ? '← Về các hộp đang dùng' : 'Xem các hộp đã rút'}</button></p>
      </>}
      {making && cls ? <SoanHop value={newDropBox(cls.id)} classes={classes} knownTags={tags} onClose={() => setMaking(false)} onSaved={(saved, open) => {
        setMaking(false);
        if (open) setOpening(saved); else if (saved.length === 1) nav(`/nop-bai/${saved[0].id}`);
      }} /> : null}
      {opening ? <MoHopDialog boxes={opening} onClose={() => { const one = opening.length === 1 ? opening[0] : null; setOpening(null); if (one) nav(`/nop-bai/${one.id}`); }} /> : null}
    </div>
  );
}
