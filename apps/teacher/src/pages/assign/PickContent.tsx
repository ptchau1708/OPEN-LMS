/** Ô chọn nội dung ở trang Giao bài mới: tìm, lọc theo khối, môn, mạch…, xếp gợi ý theo việc lớp đang cần (packages/data/src/assignPick.ts). */
import { useMemo, useState } from 'react';
import { subjectLabelFor, type Grade, type SubjectId } from '@openedu/contracts';
import {
  buildExamStats, examSpan, pickFacets, pickList, pickRow, PICK_SIZE_LABEL, useAssignments, useClassExamStats, useClassHeatmap, useSchoolSettings, weakTopics,
  type PickContext, type PickFilter, type PickReason, type PickSort, type PickTarget,
} from '@openedu/data';
import { Icon } from '@openedu/ui';
import { Btn } from '../../components/common';
import { cx } from '../../lib/format';

export interface PickItem extends PickTarget { sub: string }
const PAGE = 30;

/** Bài đã giao cho lớp, mạch lớp còn yếu, học kì đang học. Chưa tải được số liệu thì vẫn lọc, chỉ không có gợi ý. */
function usePickContext(classId: string, subject: SubjectId | undefined, on: boolean): PickContext {
  const given = useAssignments({ classId: classId || undefined });
  const heat = useClassHeatmap(on ? classId || undefined : undefined, subject);
  const exams = useClassExamStats(classId || undefined, on);
  const terms = useSchoolSettings().data?.terms;
  return useMemo(() => {
    const m = new Map<string, { at: string; times: number }>();
    for (const a of given.data ?? []) { const x = m.get(a.targetId); m.set(a.targetId, { at: x && x.at > a.openAt ? x.at : a.openAt, times: (x?.times ?? 0) + 1 }); }
    const hk = examSpan('hoc-ki', new Date(), terms)!.label.startsWith('Học kì II ') ? '2' : '1';
    return { given: m, weak: weakTopics(heat.data, exams.data ? buildExamStats(exams.data).topics : []), hk };
  }, [given.data, heat.data, exams.data, terms]);
}

const TONE: Record<PickReason['id'], string> = { yeu: 'is-weak', hk: '', moi: '', 'da-giao': 'is-given' };

export function PickContent({ items, targetId, onPick, f, setF, classId, grade, unit }: {
  items: PickItem[]; targetId: string; onPick: (id: string) => void; f: PickFilter; setF: (f: PickFilter) => void; classId: string; grade: Grade; /** 'câu' | 'trang' */ unit?: string;
}) {
  const [sort, setSort] = useState<PickSort>('goi-y');
  const [more, setMore] = useState(() => !!(f.hk || f.given || f.who || f.size));
  const [n, setN] = useState(PAGE);
  const has = items.some((t) => t.subject);
  // Ô lọc nào có ích thì hiện suốt, không biến mất khi đang lọc.
  const many = useMemo(() => ({ grade: new Set(items.map((t) => t.grade)).size > 1, subject: new Set(items.map((t) => t.subject)).size > 1, topic: new Set(items.flatMap((t) => t.topics)).size > 1 }), [items]);
  // Bản đồ kiến thức tính theo môn: lấy môn đang lọc, chưa lọc thì môn có nhiều bài nhất.
  const main = useMemo(() => (f.subject || pickFacets(items, {}, { given: new Map(), weak: new Map() }).subjects[0]?.value) || undefined, [items, f.subject]);
  const ctx = usePickContext(classId, main, has);
  // Khối của lớp chưa có bài nào thì hiện mọi khối, không để trống trơn.
  const noGrade = !!f.grade && !items.some((t) => t.grade === undefined || t.grade === f.grade);
  const use = useMemo<PickFilter>(() => (noGrade ? { ...f, grade: '' } : f), [f, noGrade]);
  const x = useMemo(() => pickFacets(items, use, ctx), [items, use, ctx]);
  const rows = useMemo(() => pickList(items, use, ctx, sort), [items, use, ctx, sort]);
  const picked = items.find((t) => t.id === targetId);
  const shown = [...(picked ? [pickRow(picked, ctx)] : []), ...rows.filter((r) => r.t.id !== targetId)].slice(0, n + (picked ? 1 : 0));
  const put = (v: PickFilter) => { setF({ ...f, ...v }); setN(PAGE); };
  const extra = [use.hk, use.given, use.who, use.size].filter(Boolean).length;
  const filtered = extra > 0 || !!use.subject || !!use.topic || !!use.q?.trim();
  const clear = () => { setF({ grade }); setN(PAGE); };
  const elsewhere = use.grade && use.q?.trim() ? pickList(items, { ...use, grade: '' }, ctx).length - rows.length : 0;
  const opt = (label: string, k: number) => `${label} (${k})`;
  return (
    <div className="tc-stack gb-picker">
      {items.length > 5 ? (
        <>
          <div className="gb-pickfind">
            <input className="tc-input" type="search" value={f.q ?? ''} onChange={(e) => put({ q: e.target.value })} placeholder="Tìm tên bài, mạch kiến thức, số bài…" aria-label="Tìm nội dung" data-testid="assign-find" />
            {has ? <label className="tc-row tc-small">Xếp <select className="tc-input gb-sel" value={sort} onChange={(e) => setSort(e.target.value as PickSort)} aria-label="Xếp nội dung" data-testid="pick-sort"><option value="goi-y">gợi ý cho lớp</option><option value="moi">mới soạn trước</option><option value="ten">theo tên</option><option value="mach">theo mạch</option></select></label> : null}
          </div>
          {has ? (
            <div className="gb-facets" role="group" aria-label="Lọc nội dung">
              {many.grade ? <select className={cx('tc-input', use.grade && 'is-on')} value={use.grade ?? ''} onChange={(e) => put({ grade: e.target.value ? (Number(e.target.value) as Grade) : '', topic: '' })} aria-label="Khối lớp" data-testid="pick-grade"><option value="">Mọi khối</option>{x.grades.map((g) => <option key={g.value} value={g.value}>{opt(`Lớp ${g.value}`, g.n)}</option>)}</select> : null}
              {many.subject || use.subject ? <select className={cx('tc-input', use.subject && 'is-on')} value={use.subject ?? ''} onChange={(e) => put({ subject: e.target.value as SubjectId | '', topic: '' })} aria-label="Môn học" data-testid="pick-subject"><option value="">Mọi môn</option>{x.subjects.map((s) => <option key={s.value} value={s.value}>{opt(subjectLabelFor(s.value, grade), s.n)}</option>)}</select> : null}
              {many.topic || use.topic ? <select className={cx('tc-input', use.topic && 'is-on')} value={use.topic ?? ''} onChange={(e) => put({ topic: e.target.value })} aria-label="Mạch kiến thức" data-testid="pick-topic"><option value="">Mọi mạch kiến thức</option>{x.topics.map((t) => <option key={t.value} value={t.value}>{opt(t.value, t.n)}</option>)}</select> : null}
              <button type="button" className="gb-facetmore" aria-expanded={more} onClick={() => setMore(!more)} data-testid="pick-more">{extra ? `Lọc thêm (${extra})` : 'Lọc thêm'} <Icon name="chevron" size={14} /></button>
              {more ? (
                <span className="gb-facets gb-facets--more">
                  <select className={cx('tc-input', use.given && 'is-on')} value={use.given ?? ''} onChange={(e) => put({ given: e.target.value as PickFilter['given'] })} aria-label="Đã giao cho lớp chưa" data-testid="pick-given"><option value="">Giao rồi và chưa giao</option><option value="chua">{opt('Chưa giao lớp này', x.given.chua)}</option><option value="roi">{opt('Đã giao lớp này', x.given.roi)}</option></select>
                  {x.hks.length ? <select className={cx('tc-input', use.hk && 'is-on')} value={use.hk ?? ''} onChange={(e) => put({ hk: e.target.value as PickFilter['hk'] })} aria-label="Học kì" data-testid="pick-hk"><option value="">Cả hai học kì</option>{x.hks.map((h) => <option key={h.value} value={h.value}>{opt(`Học kì ${h.value === '1' ? 'I' : 'II'}`, h.n)}</option>)}</select> : null}
                  {x.sizes.length > 1 || use.size ? <select className={cx('tc-input', use.size && 'is-on')} value={use.size ?? ''} onChange={(e) => put({ size: e.target.value as PickFilter['size'] })} aria-label="Dài hay ngắn" data-testid="pick-size"><option value="">Dài ngắn đều được</option>{x.sizes.map((s) => <option key={s.value} value={s.value}>{opt(`${PICK_SIZE_LABEL[s.value]} ${unit ?? ''}`.trim(), s.n)}</option>)}</select> : null}
                  {(x.who.minh && x.who.chiaSe) || use.who ? <select className={cx('tc-input', use.who && 'is-on')} value={use.who ?? ''} onChange={(e) => put({ who: e.target.value as PickFilter['who'] })} aria-label="Của ai" data-testid="pick-who"><option value="">Của mọi người</option><option value="minh">{opt('Tôi soạn', x.who.minh)}</option><option value="chia-se">{opt('Được chia sẻ', x.who.chiaSe)}</option></select> : null}
                </span>
              ) : null}
            </div>
          ) : null}
          <p className="tc-small tc-muted gb-count" role="status"><span data-testid="pick-count">{rows.length ? `${rows.length} ${rows.length < items.length ? `trên ${items.length} ` : ''}bài` : 'Không có bài nào khớp'}{noGrade ? `. Chưa có bài nào cho khối ${f.grade}, đang hiện mọi khối` : ''}</span>{filtered ? <button type="button" className="gb-clear" onClick={clear} data-testid="pick-clear">Bỏ lọc</button> : null}</p>
        </>
      ) : null}
      <ul className="gb-pick" role="radiogroup" aria-label="Chọn nội dung">
        {shown.map(({ t, reasons }) => (
          <li key={t.id}><label className={cx(t.id === targetId && 'is-on')} data-testid="assign-target">
            <input type="radio" name="noi-dung" checked={t.id === targetId} onChange={() => onPick(t.id)} />
            <span><strong>{t.title}</strong><small>{(t as PickItem).sub}</small>{reasons.length ? <span className="gb-why">{reasons.map((r) => <i key={r.id} className={TONE[r.id]}>{r.text}</i>)}</span> : null}</span>
          </label></li>
        ))}
        {!rows.length ? <li className="tc-small tc-muted">{use.q?.trim() ? `Không có bài nào khớp “${use.q.trim()}”.` : 'Không có bài nào khớp bộ lọc.'}{use.topic ? ` Thầy/cô bỏ lọc, hoặc vào Ngân hàng câu hỏi chọn câu mạch “${use.topic}” rồi tạo gói.` : ''}</li> : null}
      </ul>
      {rows.length > n ? <Btn size="sm" onClick={() => setN(n + 50)} data-testid="pick-next">Xem thêm ({rows.length - n} bài)</Btn> : null}
      {elsewhere > 0 ? <p className="tc-small"><button type="button" className="gb-clear" onClick={() => put({ grade: '' })} data-testid="pick-elsewhere">Còn {elsewhere} bài khớp ở khối khác, xem luôn</button></p> : null}
    </div>
  );
}
