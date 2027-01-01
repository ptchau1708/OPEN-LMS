import type { LivePaperCard, Profile } from '@openedu/contracts';
import { paperCardCode, paperCardsFor } from '@openedu/data';
import { QrCode } from '@openedu/ui';
import { Btn, Empty, Loading, PageHead } from '../../components/common';
import { PrintPage } from '../../components/PrintPage';
import { ClassPicker, useClassPick, useRoster } from '../../lib/assess';

const PER_SHEET = 2;

function Card({ c }: { c: LivePaperCard }) {
  return (
    <section className="tc-pcard" aria-label={`Thẻ số ${c.card}: ${c.name}`}>
      <span className="tc-pcard__l is-a">A</span>
      <span className="tc-pcard__l is-b">B</span>
      <span className="tc-pcard__l is-c">C</span>
      <span className="tc-pcard__l is-d">D</span>
      <div className="tc-pcard__qr"><QrCode value={paperCardCode(c.card)} size={300} title={`Mã thẻ ${c.card}`} /></div>
      <span className="tc-pcard__who"><b>{c.card}</b><span>{c.name}</span></span>
    </section>
  );
}

/**
 * In thẻ giấy: mỗi em một thẻ. A ở trên, B phải, C dưới, D trái — xoay chữ mình chọn lên trên.
 * Tờ A4 dọc chia đôi đúng giữa, mỗi nửa cắt thêm hai bên: mọi thẻ là hình vuông 148,5 mm, mã nằm chính giữa (số đo ở game.css).
 */
export default function PaperCards({ user }: { user: Profile }) {
  const { list, cls, classId, setClassId, classes } = useClassPick(user);
  const { roster, isLoading } = useRoster(cls);
  const cards = paperCardsFor(roster);
  const sheets = Array.from({ length: Math.ceil(cards.length / PER_SHEET) }, (_, i) => cards.slice(i * PER_SHEET, (i + 1) * PER_SHEET));
  if (classes.isLoading) return <Loading />;
  return (
    <div className="tc-page tc-papercards">
      <PrintPage />
      <div className="tc-noprint">
        <PageHead title="In thẻ giấy" sub="Mỗi học sinh một thẻ theo số thứ tự trong danh sách lớp. In một lần, dùng cho mọi trò chơi chế độ giấy." actions={<>
          <ClassPicker list={list} value={classId} onChange={setClassId} />
          <Btn kind="primary" icon="print" disabled={!cards.length} onClick={() => window.print()}>In {cards.length} thẻ ({sheets.length} tờ)</Btn>
        </>} />
        <div className="tc-alert tc-alert--info"><span>
          In khổ A4 dọc, tỉ lệ <b>100%</b> (không chọn vừa trang giấy), giấy trắng dày nếu có. Cắt theo <b>ba đường nét đứt</b>: một đường ngang chính giữa tờ, hai đường dọc hai bên.
          Các thẻ cắt ra là hình vuông bằng nhau, mỗi cạnh 14,85 cm. Tờ nào cũng giống nhau nên xếp chồng nhiều tờ cắt một lần được.
        </span></div>
        <p className="tc-small tc-muted">Dạy học sinh giơ thẻ thẳng, chữ mình chọn ở phía trên, không che mã. Thêm học sinh mới thì em mới nhận số tiếp theo, thẻ cũ vẫn dùng được.</p>
      </div>
      {isLoading ? <Loading /> : !cards.length ? <Empty title="Lớp chưa có học sinh" /> : (
        <div className="tc-cards" data-testid="paper-cards">
          {sheets.map((two, i) => (
            <div key={i} className="tc-psheet" data-testid="paper-sheet">
              {two.map((c) => <Card key={c.card} c={c} />)}
              <i className="tc-psheet__cut is-mid" aria-hidden="true" />
              <i className="tc-psheet__cut is-left" aria-hidden="true" />
              <i className="tc-psheet__cut is-right" aria-hidden="true" />
              <span className="tc-psheet__note" aria-hidden="true">Cắt theo nét đứt · {cls?.name ? `Lớp ${cls.name.replace(/^lớp\s+/i, '')} · ` : ''}tờ {i + 1}/{sheets.length}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
