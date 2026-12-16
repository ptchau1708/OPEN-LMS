/**
 * In bài đọc cho học sinh đọc trên giấy (đọc trên giấy hiểu tốt hơn trên màn hình một chút, rõ nhất với văn bản
 * thông tin): bản đầy đủ, bản vừa hoặc bản dễ, kèm ảnh minh hoạ, Em cần biết, chú giải, ô dự đoán, sơ đồ ý để điền, dòng tự đặt câu hỏi.
 * Route: /doc-hieu/:id/in?ban=de|vua&so-do=1&anh=0
 */
import { useParams, useSearchParams } from 'react-router';
import {
  passageBlocks, passageImageSrc, passageText, passageVersions, PASSAGE_GENRE_LABEL, PASSAGE_VERSION_LABEL, TEXT_STRUCTURE_LABEL, TEXT_STRUCTURE_SIGNALS,
  type Passage, type PassageVersion,
} from '@openedu/contracts';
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
  const have = passageVersions(p);
  const want: PassageVersion = sp.get('ban') === 'de' ? 'simple' : sp.get('ban') === 'vua' ? 'mid' : 'full';
  const version: PassageVersion = have.includes(want) ? want : 'full';
  const img = passageImageSrc(p);
  const withImg = !!img && sp.get('anh') !== '0';
  const withOrg = sp.get('so-do') === '1' && !!p.organizer;
  const withGuide = sp.get('huong-dan') !== '0' && !!p.guide;
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v === null) n.delete(k); else n.set(k, v); setSp(n, { replace: true }); };
  return (
    <div className="dh-print">
      <div className="tc-noprint">
        <PageHead title={`In bài đọc — ${p.title}`} sub="Bản in cho học sinh đọc trên giấy. Chọn phần kèm theo rồi bấm In." />
        <div className="tc-row tc-wrap dh-print__bar">
          {have.length > 1 ? (
            <span className="tc-row tc-wrap" role="radiogroup" aria-label="In bản">
              <span className="tc-small">In:</span>
              {[...have].reverse().map((v) => (
                <label key={v} className="tc-check">
                  <input type="radio" name="print-ver" checked={version === v} onChange={() => set('ban', v === 'simple' ? 'de' : v === 'mid' ? 'vua' : null)} data-testid={`print-${v}`} /> {PASSAGE_VERSION_LABEL[v]}
                </label>
              ))}
            </span>
          ) : null}
          {img ? <label className="tc-check"><input type="checkbox" checked={withImg} onChange={(e) => set('anh', e.target.checked ? null : '0')} data-testid="print-img" /> Kèm ảnh minh hoạ</label> : null}
          {p.guide ? <label className="tc-check"><input type="checkbox" checked={withGuide} onChange={(e) => set('huong-dan', e.target.checked ? null : '0')} /> Kèm hướng dẫn đọc</label> : null}
          {p.organizer ? <label className="tc-check"><input type="checkbox" checked={withOrg} onChange={(e) => set('so-do', e.target.checked ? '1' : null)} data-testid="print-org" /> Kèm sơ đồ ý để điền</label> : null}
          <Btn kind="primary" icon="check" onClick={() => window.print()} data-testid="print-go">In</Btn>
        </div>
      </div>
      <PrintSheet p={p} version={version} img={withImg ? img : undefined} withGuide={withGuide} withOrg={withOrg} />
    </div>
  );
}

function PrintSheet({ p, version, img, withGuide, withOrg }: { p: Passage; version: PassageVersion; img?: string; withGuide: boolean; withOrg: boolean }) {
  const blocks = passageBlocks({ body: passageText(p, version), genre: p.genre });
  const poem = p.genre === 'tho';
  const stops = new Set(Object.keys(p.guide?.mainIdeas ?? {}).map(Number));
  const o = p.organizer;
  return (
    <article className="dh-paper" data-testid="print-sheet">
      <p className="dh-paper__kicker">Bài đọc · {PASSAGE_GENRE_LABEL[p.genre]}{version !== 'full' ? ` · ${PASSAGE_VERSION_LABEL[version].toLowerCase()}` : ''} · Lớp {p.grade}</p>
      <h1 className="dh-paper__title">{p.title}</h1>
      <p className="dh-paper__name">Họ và tên: ……………………………………… Lớp: ………</p>
      {withGuide && p.guide?.predict ? <p className="dh-paper__box">🔮 Đọc tên bài, em đoán bài nói về: …………………………………………………………………………</p> : null}
      {p.background ? <p className="dh-paper__bg"><b>Em cần biết:</b> {p.background}</p> : null}
      {img && !img.startsWith('emoji:') ? <figure className="dh-paper__fig"><img src={img} alt={`Tranh minh hoạ bài ${p.title}`} data-testid="print-image" /></figure> : null}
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
