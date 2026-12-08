/**
 * In bài đọc cho học sinh đọc trên giấy (đọc trên giấy hiểu tốt hơn trên màn hình một chút, rõ nhất với văn bản
 * thông tin): bản đầy đủ hoặc bản dễ, kèm Em cần biết, chú giải, ô dự đoán, sơ đồ ý để điền, dòng tự đặt câu hỏi.
 * Route: /doc-hieu/:id/in?ban=de&so-do=1
 */
import { useParams, useSearchParams } from 'react-router';
import { passageBlocks, passageText, PASSAGE_GENRE_LABEL, TEXT_STRUCTURE_LABEL, TEXT_STRUCTURE_SIGNALS, type Passage } from '@openedu/contracts';
import { usePassage } from '@openedu/data';
import { shuffleFixed } from '@openedu/activity-engine/reading';
import { Btn, ErrorNote, Loading, PageHead } from '../../components/common';
import './dochieu.css';

export default function PassagePrint() {
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const q = usePassage(id);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorNote error={q.error ?? new Error('Không tìm thấy bài đọc này.')} />;
  const p = q.data;
  const simple = sp.get('ban') === 'de' && !!p.simpleBody?.trim();
  const withOrg = sp.get('so-do') === '1' && !!p.organizer;
  const withGuide = sp.get('huong-dan') !== '0' && !!p.guide;
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v === null) n.delete(k); else n.set(k, v); setSp(n, { replace: true }); };
  return (
    <div className="dh-print">
      <div className="tc-noprint">
        <PageHead title={`In bài đọc — ${p.title}`} sub="Bản in cho học sinh đọc trên giấy. Chọn phần kèm theo rồi bấm In." />
        <div className="tc-row tc-wrap dh-print__bar">
          {p.simpleBody?.trim() ? (
            <label className="tc-check"><input type="checkbox" checked={simple} onChange={(e) => set('ban', e.target.checked ? 'de' : null)} data-testid="print-simple" /> In bản dễ</label>
          ) : null}
          {p.guide ? <label className="tc-check"><input type="checkbox" checked={withGuide} onChange={(e) => set('huong-dan', e.target.checked ? null : '0')} /> Kèm hướng dẫn đọc</label> : null}
          {p.organizer ? <label className="tc-check"><input type="checkbox" checked={withOrg} onChange={(e) => set('so-do', e.target.checked ? '1' : null)} data-testid="print-org" /> Kèm sơ đồ ý để điền</label> : null}
          <Btn kind="primary" icon="check" onClick={() => window.print()} data-testid="print-go">In</Btn>
        </div>
      </div>
      <PrintSheet p={p} simple={simple} withGuide={withGuide} withOrg={withOrg} />
    </div>
  );
}

function PrintSheet({ p, simple, withGuide, withOrg }: { p: Passage; simple: boolean; withGuide: boolean; withOrg: boolean }) {
  const blocks = passageBlocks({ body: passageText(p, simple ? 'simple' : 'full'), genre: p.genre });
  const poem = p.genre === 'tho';
  const stops = new Set(Object.keys(p.guide?.mainIdeas ?? {}).map(Number));
  const o = p.organizer;
  return (
    <article className="dh-paper" data-testid="print-sheet">
      <p className="dh-paper__kicker">Bài đọc · {PASSAGE_GENRE_LABEL[p.genre]}{simple ? ' · bản dễ' : ''} · Lớp {p.grade}</p>
      <h1 className="dh-paper__title">{p.title}</h1>
      <p className="dh-paper__name">Họ và tên: ……………………………………… Lớp: ………</p>
      {withGuide && p.guide?.predict ? <p className="dh-paper__box">🔮 Đọc tên bài, em đoán bài nói về: …………………………………………………………………………</p> : null}
      {p.background ? <p className="dh-paper__bg"><b>Em cần biết:</b> {p.background}</p> : null}
      <ol className="dh-paper__blocks">
        {blocks.map((b) => (
          <li key={b.no}>
            <span className="dh-paper__no">{b.no}</span>
            <div>
              {poem ? b.lines.map((l, i) => <p key={i} className="dh-paper__line">{l}</p>) : <p>{b.lines[0]}</p>}
              {withGuide && stops.has(b.no) ? <p className="dh-paper__stop">✍️ {poem ? 'Khổ' : 'Đoạn'} {b.no} nói về: ………………………………………………………………</p> : null}
            </div>
          </li>
        ))}
      </ol>
      {p.author ? <p className="dh-paper__author">({p.author})</p> : null}
      {p.glossary?.length ? (
        <section className="dh-paper__gloss"><b>Giải nghĩa từ khó</b>
          <ul>{p.glossary.map((g) => <li key={g.term}><b>{g.term}</b>: {g.meaning}</li>)}</ul>
        </section>
      ) : null}
      {withOrg && o ? (
        <section className="dh-paper__org">
          <b>Sơ đồ ý — {TEXT_STRUCTURE_LABEL[o.kind]}</b> <span>(từ báo hiệu: {TEXT_STRUCTURE_SIGNALS[o.kind].join(', ')})</span>
          {o.kind === 'trinh-tu' ? (
            <>
              <p>Em viết số thứ tự (1, 2, 3…) vào ô trước mỗi việc:</p>
              <ul className="dh-paper__check">{shuffleFixed(o.steps ?? [], `${p.id}:tt`).map((x) => <li key={x}>☐ {x}</li>)}</ul>
            </>
          ) : o.kind === 'so-sanh' ? (
            <>
              <p>Em xếp các đặc điểm vào bảng:</p>
              <p className="dh-paper__chips">{shuffleFixed((o.traits ?? []).map((t) => t.text), `${p.id}:ss`).join(' · ')}</p>
              <table className="dh-paper__table"><thead><tr><th>Chỉ {o.sides?.[0]}</th><th>Cả hai</th><th>Chỉ {o.sides?.[1]}</th></tr></thead><tbody><tr><td /><td /><td /></tr></tbody></table>
            </>
          ) : (
            <>
              <p>Em nối nguyên nhân với kết quả:</p>
              <table className="dh-paper__table"><tbody>
                {(o.pairs ?? []).map((x, i) => <tr key={i}><td>{x.cause}</td><td className="dh-paper__dots">•&nbsp;&nbsp;&nbsp;&nbsp;•</td><td>{shuffleFixed((o.pairs ?? []).map((y) => y.effect), `${p.id}:nn`)[i]}</td></tr>)}
              </tbody></table>
            </>
          )}
        </section>
      ) : null}
      {withGuide && p.guide?.ownQuestion ? <p className="dh-paper__box">❓ Em tự đặt một câu hỏi về bài: …………………………………………………………………………</p> : null}
    </article>
  );
}
