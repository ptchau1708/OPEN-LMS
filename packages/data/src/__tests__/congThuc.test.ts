// Nhận dạng các cách viết công thức toán trong tệp Word, PDF, chữ gõ, LaTeX, ảnh (docs/DE_TU_TEP.md).
import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { eqFieldToText, fromTcvn3, looksTcvn3, ommlToText, tidyMath } from '../import/mathText';
import { layoutPage, layoutPages, type PdfPage, type PdfRule, type PdfToken } from '../import/pdfLayout';
import { docxToBlocks } from '../import/docx';
import { docFromDocx, docKind } from '../import/docFile';

describe('chữ gõ tay, Unicode, LaTeX', () => {
  it.each([
    ['24,5 x 3,4', '24,5 × 3,4'], ['24,5*3,4', '24,5 × 3,4'], ['24,5X3,4', '24,5 × 3,4'], ['(32 + 18) x 20 : 2', '(32 + 18) × 20 : 2'],
    ['41,04÷1,8', '41,04 : 1,8'], ['13 / 100', '13/100'], ['5 6 / 1000', '5 6/1000'], ['15/1 000', '15/1000'],
    ['½', '1/2'], ['2½', '2 1/2'], ['³⁄₄', '3/4'], ['5³⁄₄', '5 3/4'],
    ['26,5 cm2', '26,5 cm²'], ['26,5cm^2', '26,5cm²'], ['3 m3', '3 m³'], ['5 km2 8 ha', '5 km² 8 ha'], ['30oC', '30 °C'], ['37º', '37°'],
    ['\\frac{3}{4}', '3/4'], ['$2\\frac{1}{2}$', '2 1/2'], ['\\dfrac{13}{100} \\times 5', '13/100 × 5'], ['12 \\div 3', '12 : 3'], ['5^{2}', '5²'], ['90^\\circ', '90°'],
  ])('%s → %s', (a, b) => expect(tidyMath(a).trim()).toBe(b));
  it.each(['Hình hộp có 6 mặt', 'x + 5 = 12', 'Tìm x biết x : 3 = 4', 'Ngày 20/11/2026', 'lớp 5A2', 'm 2 cách', 'https://vd.vn/a/b', 'Xe chạy 3 x', 'Bạn Lan có 5 cm vải'])('không đụng vào: %s', (s) => expect(tidyMath(s)).toBe(s));
  it('chữ Ð (eth) trong PDF, Word cũ thành Đ', () => expect(tidyMath('ÐÁP ÁN, Ðúng ghi ð')).toBe('ĐÁP ÁN, Đúng ghi đ'));
  it('phông .VnTime (TCVN3) đổi sang chữ Unicode; chữ Unicode thường thì giữ', () => {
    const cu = 'C©u 1: Sè thËp ph©n gåm n¨m ®¬n vÞ, b¶y phÇn m­êi viÕt lµ:';
    expect(looksTcvn3(cu)).toBe(true);
    expect(fromTcvn3(cu)).toBe('Câu 1: Số thập phân gồm năm đơn vị, bảy phần mười viết là:');
    expect(tidyMath(cu)).toBe('Câu 1: Số thập phân gồm năm đơn vị, bảy phần mười viết là:');
    expect(looksTcvn3('Diện tích 5 m² và 3 × 4, góc 90°')).toBe(false);
  });
});

/* ---------------- Word ---------------- */
const frac = (a: string, b: string) => `<m:f><m:num><m:r><m:t>${a}</m:t></m:r></m:num><m:den><m:r><m:t>${b}</m:t></m:r></m:den></m:f>`;
const mr = (s: string) => `<m:r><m:t>${s}</m:t></m:r>`;
const wr = (s: string, pr = '') => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${s}</w:t></w:r>`;
const wp = (inner: string, pr = '') => `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ''}${inner}</w:p>`;
const docx = (body: string, extra: Record<string, string> = {}) => zipSync(Object.fromEntries(Object.entries({
  '[Content_Types].xml': '<Types/>',
  'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="w" xmlns:m="m"><w:body>${body}</w:body></w:document>`, ...extra,
}).map(([k, v]) => [k, strToU8(v)])));
const lines = (body: string, extra?: Record<string, string>) => docxToBlocks(docx(body, extra), { numbering: true }).blocks.map((b) => (b.kind === 'line' ? b.text : b.grid.cells.map((r) => r.map((c) => c.text).join('|')).join(' / ')));

describe('công thức trong Word', () => {
  it('phân số, hỗn số, căn, mũ, ngoặc (Equation)', () => {
    expect(ommlToText(frac('13', '100'))).toBe('13/100');
    expect(ommlToText(mr('5') + frac('6', '1000'))).toBe('5 6/1000');
    expect(ommlToText(frac('3+4', '7'))).toBe('(3+4)/7');
    expect(ommlToText('<m:sSup><m:e><m:r><m:t>cm</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup>')).toBe('cm²');
    expect(ommlToText(`<m:d><m:e>${frac('1', '2')}${mr('+')}${frac('1', '3')}</m:e></m:d>`)).toBe('(1/2+1/3)');
  });
  it('trường EQ của Word cũ', () => {
    expect(eqFieldToText(' EQ \\f(3;4) ')).toBe('3/4');
    expect(eqFieldToText('eq 2\\f(1,2)')).toBe('2 1/2');
  });
  it('công thức xen giữa chữ, số mũ định dạng chữ nhỏ, đánh số tự động', () => {
    const num = `<w:numbering><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="Câu %1."/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="upperLetter"/><w:lvlText w:val="%2."/></w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="1"/></w:num></w:numbering>`;
    const n = (l: number) => `<w:numPr><w:ilvl w:val="${l}"/><w:numId w:val="7"/></w:numPr>`;
    expect(lines(
      wp(`${wr('Phân số ')}<m:oMath>${frac('615', '100')}</m:oMath>${wr(' viết thành hỗn số là:')}`, n(0))
      + wp(`<m:oMath>${mr('6')}${frac('15', '100')}</m:oMath>`, n(1)) + wp(wr('26 cm') + wr('2', '<w:vertAlign w:val="superscript"/>'), n(1)) + wp(wr('Câu tiếp theo'), n(0)),
      { 'word/numbering.xml': num },
    )).toEqual(['Câu 1. Phân số 615/100 viết thành hỗn số là:', 'A. 6 15/100', 'B. 26 cm²', 'Câu 2. Câu tiếp theo']);
  });
  it('bảng có ô gộp ngang, gộp dọc: trải ra đủ cột', () => {
    const tc = (s: string, pr = '') => `<w:tc>${pr ? `<w:tcPr>${pr}</w:tcPr>` : ''}${wp(s ? wr(s) : '')}</w:tc>`;
    const out = lines(`<w:tbl><w:tr>${tc('Mạch', '<w:vMerge w:val="restart"/>')}${tc('Mức 1', '<w:gridSpan w:val="2"/>')}</w:tr><w:tr>${tc('', '<w:vMerge/>')}${tc('TN')}${tc('TL')}</w:tr></w:tbl>`);
    expect(out).toEqual(['Mạch|Mức 1|Mức 1 / Mạch|TN|TL']);
  });
  it('công thức MathType không đọc được chữ → đếm để báo', () => {
    const doc = docFromDocx(docx(wp(`${wr('Tính ')}<w:r><w:object><o:OLEObject ProgID="Equation.DSMT4"/></w:object></w:r>`)));
    expect(doc.notes.join(' ')).toMatch(/MathType/);
  });
});

/* ---------------- PDF ---------------- */
const W = (s: string) => s.length * 5;
const T = (s: string, x: number, y: number, h = 11): PdfToken => ({ s, x, y, w: W(s) * (h / 11), h });
const page = (tokens: PdfToken[], rules: PdfRule[] = []): PdfPage => ({ width: 595, height: 842, tokens, rules });
const bar = (x1: number, x2: number, y: number): PdfRule => ({ x1, y1: y, x2, y2: y });
const texts = (p: PdfPage) => layoutPage(p).map((b) => (b.kind === 'line' ? b.text : b.grid.cells.map((r) => r.map((c) => c.text).join('|')).join(' / ')));

describe('bố cục PDF', () => {
  it('phân số xếp tầng, hỗn số, số mũ', () => {
    expect(texts(page([T('Phân số', 60, 700), T('615', 102, 706), T('100', 102, 692), T('viết là', 122, 700)], [bar(101, 118, 703)]))).toEqual(['Phân số 615/100 viết là']);
    expect(texts(page([T('A. 6', 60, 700), T('15', 83, 706), T('100', 81, 692)], [bar(80, 97, 703)]))).toEqual(['A. 6 15/100']);
    expect(texts(page([T('26,5 cm', 60, 700), T('2', 95.2, 705, 7)]))).toEqual(['26,5 cm²']);
  });
  it('gạch chân dưới chữ không bị coi là phân số', () => {
    expect(texts(page([T('Phần I', 60, 700), T('Câu 1', 60, 684)], [bar(60, 90, 698)]))).toEqual(['Phần I', 'Câu 1']);
  });
  it('bảng kẻ ô → đủ hàng, cột', () => {
    const v = (x: number): PdfRule => ({ x1: x, y1: 600, x2: x, y2: 660 });
    const h = (y: number) => bar(60, 300, y);
    expect(texts(page([T('Câu', 70, 642), T('1', 160, 642), T('2', 240, 642), T('Đáp án', 70, 612), T('B', 160, 612), T('C', 240, 612)], [v(60), v(140), v(220), v(300), h(600), h(630), h(660)]))).toEqual(['Câu|1|2 / Đáp án|B|C']);
  });
  it('số trang, đầu trang lặp lại bị bỏ', () => {
    const p = (n: number) => page([T('Trường Tiểu học Hoa Sen', 60, 800), T(`Câu ${n}. Tính`, 60, 700), T(`Trang ${n}`, 280, 30)]);
    expect(layoutPages([p(1), p(2), p(3)]).map((b) => (b.kind === 'line' ? b.text : '')).filter(Boolean)).toEqual(['Câu 1. Tính', 'Câu 2. Tính', 'Câu 3. Tính']);
  });
});

it('nhận loại tệp theo đuôi và kiểu', () => {
  expect([docKind('a.DOCX'), docKind('a.xlsx'), docKind('a.pdf'), docKind('a.jpg'), docKind('a.HEIC'), docKind('a.txt'), docKind('a.doc'), docKind('a.zip'), docKind('khongduoi', 'image/png')])
    .toEqual(['docx', 'xlsx', 'pdf', 'image', 'image', 'text', 'doc', 'other', 'image']);
});

/* ---------------- máy chủ: AI chép chữ trong ảnh ---------------- */
const FN = new URL('../../../../supabase/functions/ai-gateway/read.ts', import.meta.url).href;
const { handleReadText } = await import(/* @vite-ignore */ FN) as { handleReadText: (i: Record<string, unknown>, d: Record<string, unknown>) => Promise<{ text: string }> };
describe('ai-gateway read_text', () => {
  const img = { fileBase64: 'iVBORw0KGgo'.padEnd(200, 'A'), mimeType: 'image/png', about: 'de' };
  const deps = (text: string, quota = true) => { const calls: { json: boolean; file?: unknown; user: string }[] = []; return { calls, complete: async (r: { json: boolean; user: string }) => { calls.push(r); return { text, provider: 'thu' }; }, takeQuota: async () => quota, quotaMessage: 'Hết lượt AI hôm nay.' }; };
  it('gửi kèm tệp, bỏ khung mã quanh chữ', async () => {
    const d = deps('```text\nCâu 1. Tính 1/2 + 1/3\n```');
    expect((await handleReadText(img, d)).text).toBe('Câu 1. Tính 1/2 + 1/3');
    expect(d.calls[0]!.json).toBe(false);
    expect(d.calls[0]!.file).toBeTruthy();
  });
  it('hết lượt thì không gọi AI; tệp sai loại bị từ chối; AI không đọc được thì báo', async () => {
    const d = deps('x', false);
    await expect(handleReadText(img, d)).rejects.toThrow('Hết lượt');
    expect(d.calls).toHaveLength(0);
    await expect(handleReadText({ ...img, mimeType: 'text/html' }, deps('Câu 1. Tính'))).rejects.toThrow();
    await expect(handleReadText(img, deps(' '))).rejects.toThrow('không đọc được chữ');
  });
});
