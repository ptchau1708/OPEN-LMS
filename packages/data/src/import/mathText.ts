/**
 * Công thức toán trong tệp đề → MỘT cách viết trên một dòng, để máy đọc, so đáp án và hiện cho học sinh (docs/DE_TU_TEP.md):
 *   phân số a/b · hỗn số "5 6/1000" · nhân × · chia : · mũ m², cm³ · độ ° · số thập phân dấu phẩy giữ nguyên.
 * Nguồn: chữ gõ tay, kí tự Unicode (½, ²), LaTeX (\frac{3}{4}), công thức Word (OMML), trường EQ của Word cũ, phông Symbol, phông TCVN3 (.VnTime).
 * THUẦN: không DOM, không ném lỗi.
 */

/* ---------------- XML nhỏ (chỉ cho công thức và bảng Word) ---------------- */
export interface XNode { name: string; attrs: string; children: XNode[]; text: string }

/** Đọc một đoạn XML thành cây. Thẻ lệch thì bỏ qua, không ném lỗi. */
export function parseXml(xml: string): XNode {
  const root: XNode = { name: '#root', attrs: '', children: [], text: '' };
  const stack: XNode[] = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w:.-]*)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1]!;
    if (m[5] !== undefined) { top.children.push({ name: '#text', attrs: '', children: [], text: m[5] }); continue; }
    if (!m[2]) continue;
    if (m[1]) {
      for (let i = stack.length - 1; i > 0; i--) if (stack[i]!.name === m[2]) { stack.length = i; break; }
      continue;
    }
    const n: XNode = { name: m[2], attrs: m[3] ?? '', children: [], text: '' };
    top.children.push(n);
    if (!m[4]) stack.push(n);
  }
  return root;
}

export const xAttr = (n: XNode | undefined, name: string): string | undefined => n?.attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*"([^"]*)"`))?.[1];
const child = (n: XNode, name: string): XNode | undefined => n.children.find((c) => c.name === name);
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unescapeXml = (s: string): string => s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (all, e: string) => {
  if (e[0] !== '#') return ENT[e] ?? all;
  const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});

/* ---------------- mảnh ghép ---------------- */
const SUP: Record<string, string> = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
/** "2" → "²". Không phải chữ số → giữ nguyên dạng ^(…). "o" viết trên cao = độ. */
export function superscript(s: string): string {
  const t = s.trim();
  if (!t) return '';
  if (/^\d+$/.test(t)) return [...t].map((c) => SUP[c]).join('');
  if (/^[oO°]$/.test(t)) return '°';
  return t.length === 1 ? `^${t}` : `^(${t})`;
}

/** Bỏ khoảng trắng nhóm nghìn: "1 000" → "1000". */
export const joinThousands = (s: string): string => s.replace(/(\d)[   ](?=\d{3}(?!\d))/g, '$1');

/** Tử / mẫu có phép tính thì đặt trong ngoặc. */
const part = (s: string): string => {
  const t = joinThousands(s.trim());
  return /^[\p{L}\p{N}.,²³…?]+$/u.test(t) || /^\([^()]*\)$/.test(t) ? t : `(${t})`;
};
export const fraction = (num: string, den: string): string => (num.trim() && den.trim() ? `${part(num)}/${part(den)}` : `${num}${den}`);

/** Nối hai mảnh: số nguyên đứng ngay trước phân số là hỗn số → phải có khoảng trắng. */
export function glueMath(a: string, b: string): string {
  return /\d$/.test(a) && /^\d+\/\d/.test(b) ? `${a} ${b}` : a + b;
}

/* ---------------- công thức Word (OMML) ---------------- */
function omml(n: XNode): string {
  const all = (x: XNode | undefined): string => (x ? x.children.map(omml).reduce(glueMath, '') : '');
  switch (n.name) {
    case '#text': return '';
    case 'm:t': return unescapeXml(n.children.map((c) => c.text).join(''));
    case 'w:t': return unescapeXml(n.children.map((c) => c.text).join(''));
    case 'm:f': {
      const type = xAttr(child(child(n, 'm:fPr') ?? n, 'm:type'), 'm:val');
      const a = all(child(n, 'm:num'));
      const b = all(child(n, 'm:den'));
      return type === 'noBar' ? `${a} ${b}` : fraction(a, b);
    }
    case 'm:sSup': return `${all(child(n, 'm:e'))}${superscript(all(child(n, 'm:sup')))}`;
    case 'm:sSub': return `${all(child(n, 'm:e'))}${all(child(n, 'm:sub'))}`;
    case 'm:sSubSup': return `${all(child(n, 'm:e'))}${all(child(n, 'm:sub'))}${superscript(all(child(n, 'm:sup')))}`;
    case 'm:rad': return `√${part(all(child(n, 'm:e')))}`;
    case 'm:d': {
      const pr = child(n, 'm:dPr');
      const beg = xAttr(pr && child(pr, 'm:begChr'), 'm:val') ?? '(';
      const end = xAttr(pr && child(pr, 'm:endChr'), 'm:val') ?? ')';
      return `${beg}${n.children.filter((c) => c.name === 'm:e').map(all).join('; ')}${end}`;
    }
    case 'm:m': return n.children.filter((c) => c.name === 'm:mr').map((r) => r.children.filter((c) => c.name === 'm:e').map(all).join('    ')).join('\n');
    case 'm:eqArr': return n.children.filter((c) => c.name === 'm:e').map(all).join('\n');
    default: return /Pr$/.test(n.name) ? '' : all(n);
  }
}
/** Nội dung bên trong <m:oMath>…</m:oMath> → chữ một dòng. */
export function ommlToText(xml: string): string {
  try {
    return omml({ ...parseXml(xml), name: 'm:oMath' });
  } catch {
    return '';
  }
}

/** Trường EQ của Word cũ: "EQ \f(3;4)" → "3/4"; "\s\up5(2)" → mũ; "\r(9)" → √9. */
export function eqFieldToText(code: string): string {
  let s = code.replace(/^\s*eq\s*/i, '');
  for (let i = 0; i < 8; i++) {
    const before = s;
    s = s.replace(/\\f\s*\(([^()\\;]*?)\s*[;,]\s*([^()\\;]*)\)/gi, (_m, a: string, b: string) => ` ${fraction(a, b)} `)
      .replace(/\\s\s*\\up\s*\d*\s*\(([^()\\]*)\)/gi, (_m, a: string) => superscript(a))
      .replace(/\\s\s*\\do\s*\d*\s*\(([^()\\]*)\)/gi, '$1')
      .replace(/\\r\s*\(\s*(?:[^()\\;]*;)?([^()\\]*)\)/gi, (_m, a: string) => `√${part(a)}`)
      .replace(/\\(?:b|x|a|o|d|i|l)(?:\s*\\\w+\d*)*\s*\(([^()\\]*)\)/gi, '$1');
    if (s === before) break;
  }
  return s.replace(/\\[a-z]+\d*/gi, '').replace(/\s{2,}/g, ' ').trim();
}

/* ---------------- phông cũ ---------------- */
/** Kí tự phông Symbol (Word để ở vùng riêng U+F0xx). */
const SYMBOL: Record<string, string> = {
  '\uf0b4': '×', '\uf0b8': ':', '\uf02d': '−', '\uf02b': '+', '\uf03d': '=', '\uf03c': '<', '\uf03e': '>', '\uf0a3': '≤', '\uf0b3': '≥', '\uf0b9': '≠',
  '\uf0b0': '°', '\uf0b7': '•', '\uf0d0': '∠', '\uf0b1': '±', '\uf0bb': '≈', '\uf0e8': '→', '\uf0ae': '→', '\uf070': 'π', '\uf028': '(', '\uf029': ')', '\uf02f': '/', '\uf0d7': '×', '\uf0a8': '☐', '\uf06f': '☐', '\uf0fc': '✓', '\uf0fe': '☑',
};
const TCVN: Record<string, string> = {
  'µ': 'à', '¸': 'á', '¶': 'ả', '·': 'ã', '¹': 'ạ', '¨': 'ă', '»': 'ằ', '¾': 'ắ', '¼': 'ẳ', '½': 'ẵ', 'Æ': 'ặ', '©': 'â', 'Ç': 'ầ', 'Ê': 'ấ', 'È': 'ẩ', 'É': 'ẫ', 'Ë': 'ậ',
  '®': 'đ', 'Ì': 'è', 'Ð': 'é', 'Î': 'ẻ', 'Ï': 'ẽ', 'Ñ': 'ẹ', 'ª': 'ê', 'Ò': 'ề', 'Õ': 'ế', 'Ó': 'ể', 'Ô': 'ễ', 'Ö': 'ệ', '×': 'ì', 'Ý': 'í', 'Ø': 'ỉ', 'Ü': 'ĩ', 'Þ': 'ị',
  'ß': 'ò', 'ã': 'ó', 'á': 'ỏ', 'â': 'õ', 'ä': 'ọ', '«': 'ô', 'å': 'ồ', 'è': 'ố', 'æ': 'ổ', 'ç': 'ỗ', 'é': 'ộ', '¬': 'ơ', 'ê': 'ờ', 'í': 'ớ', 'ë': 'ở', 'ì': 'ỡ', 'î': 'ợ',
  'ï': 'ù', 'ó': 'ú', 'ñ': 'ủ', 'ò': 'ũ', 'ô': 'ụ', '\u00ad': 'ư', 'õ': 'ừ', 'ø': 'ứ', 'ö': 'ử', '÷': 'ữ', 'ù': 'ự', 'ú': 'ỳ', 'ý': 'ý', 'û': 'ỷ', 'ü': 'ỹ', 'þ': 'ỵ',
  '¡': 'Ă', '¢': 'Â', '§': 'Đ', '£': 'Ê', '¤': 'Ô', '¥': 'Ơ', '¦': 'Ư',
};
/** Cả đoạn gõ bằng phông .VnTime (TCVN3): có ®, ¸, µ, ­… dày đặc mà không có chữ Việt Unicode nào. */
export function looksTcvn3(s: string): boolean {
  if (/[\u1ea0-\u1ef9ăđơư]/i.test(s)) return false;
  const hits = (s.match(/[®¸µ¶·¹¨»¾¼½©ª«¬\u00ad§¦¤£¡¢]/g) ?? []).length;
  return hits >= 6 && hits / Math.max(1, s.replace(/\s/g, '').length) > 0.04;
}
export const fromTcvn3 = (s: string): string => s.replace(/[\u00a1-\u00ff]/g, (c) => TCVN[c] ?? c);

/* ---------------- chữ gõ tay, Unicode, LaTeX ---------------- */
const VULGAR: Record<string, string> = {
  '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5', '⅙': '1/6', '⅚': '5/6', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅐': '1/7', '⅑': '1/9', '⅒': '1/10',
};
const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SUBS = '₀₁₂₃₄₅₆₇₈₉';
const UNIT_SQ = '(?:km|hm|dam|dm|cm|mm|m)';

function latex(s: string): string {
  if (!s.includes('\\') && !/\^\s*\{/.test(s) && !/\$[^$\n]+\$/.test(s)) return s;
  let t = s.replace(/\\[()[\]]/g, '').replace(/\$\$?([^$\n]+)\$\$?/g, '$1');
  for (let i = 0; i < 6; i++) {
    const b = t;
    t = t.replace(/(\d)\s*\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_m, d: string, a: string, c: string) => `${d} ${fraction(a, c)}`)
      .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_m, a: string, c: string) => fraction(a, c))
      .replace(/\\(?:text|mathrm|mathbf|textbf|operatorname)\s*\{([^{}]*)\}/g, '$1')
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, (_m, a: string) => `√${part(a)}`)
      .replace(/\^\s*\{\s*\\?(?:circ)?\s*\}/g, '°')
      .replace(/\^\s*\{([^{}]*)\}/g, (_m, a: string) => superscript(a.replace(/\\circ/, 'o')));
    if (t === b) break;
  }
  return t.replace(/\^\s*\\circ/g, '°').replace(/\s*\\(?:times|cdot)\s*/g, ' × ').replace(/\s*\\div\s*/g, ' : ').replace(/\\(?:dots|ldots|cdots)/g, '…')
    .replace(/\s*\\leq?\b\s*/g, ' ≤ ').replace(/\s*\\geq?\b\s*/g, ' ≥ ').replace(/\s*\\neq?\b\s*/g, ' ≠ ').replace(/\\%/g, '%').replace(/\\[,;:! ]/g, ' ').replace(/\\(?:left|right)\b/g, '');
}

/**
 * Đưa các cách viết công thức về một kiểu. An toàn cho đề môn khác: chỉ đổi khi hai bên là chữ số / đơn vị đo.
 *   "24,5 x 3,4", "24,5*3,4" → "24,5 × 3,4" · "41,04÷1,8" → "41,04 : 1,8" · "13 / 100" → "13/100" · "15/1 000" → "15/1000"
 *   "½" → "1/2" · "2½" → "2 1/2" · "³⁄₄" → "3/4" · "cm2", "cm^2" → "cm²" · "30 oC", "30°c" → "30 °C" · "\frac{3}{4}" → "3/4"
 */
export function tidyMath(input: string): string {
  let s = String(input ?? '');
  if (!s) return '';
  if (looksTcvn3(s)) s = fromTcvn3(s);
  s = s.normalize('NFC').replace(/[\uf000-\uf0ff]/g, (c) => SYMBOL[c] ?? c)
    // nhiều tệp PDF, Word cũ dùng chữ Ð (eth) thay cho Đ
    .replace(/Ð/g, 'Đ').replace(/ð/g, 'đ');
  s = latex(s);
  s = s
    .replace(/(\d?)([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞⅐⅑⅒])/g, (_m, d: string, f: string) => `${d ? `${d} ` : ''}${VULGAR[f]}`)
    .replace(new RegExp(`(\\d?)([${SUPS}]+)\\s*[⁄∕/]\\s*([${SUBS}]+)`, 'g'), (_m, d: string, a: string, b: string) => `${d ? `${d} ` : ''}${[...a].map((c) => SUPS.indexOf(c)).join('')}/${[...b].map((c) => SUBS.indexOf(c)).join('')}`)
    .replace(/[⁄∕]/g, '/')
    .replace(/(\d)\s*÷\s*(?=[\d(])/g, '$1 : ')
    .replace(/([\d)²³%])[^\S\n]*[xX✕✖⨯∙⋅][^\S\n]*(?=[\d(])/g, '$1 × ')
    .replace(/([\d)])[^\S\n]*\*[^\S\n]*(?=[\d(])/g, '$1 × ')
    .replace(/(\d)[^\S\n]*×[^\S\n]*(?=[\d(])/g, '$1 × ')
    .replace(/(^|[^\d/.,])(\d{1,6})[^\S\n]+\/[^\S\n]*(\d{1,6})(?![\d/])/gm, '$1$2/$3')
    .replace(/(^|[^\d/.,])(\d{1,6})\/[^\S\n]+(\d{1,6})(?![\d/])/gm, '$1$2/$3')
    .replace(/(\d\/)(\d{1,3}(?: \d{3})+)(?!\d)/g, (_m, a: string, b: string) => a + b.replace(/ /g, ''))
    .replace(new RegExp(`(^|[\\s\\d.,(/…])(${UNIT_SQ})\\s*\\^?\\s*([23])(?![\\d\\p{L}/.,]\\d|\\p{L}|\\d)`, 'gmu'), (all, a: string, u: string, p: string) => (/\s/.test(all.slice(a.length + u.length)) && !all.includes('^') ? all : `${a}${u}${p === '2' ? '²' : '³'}`))
    .replace(/(\d)\s*(?:º|˚|∘|°)\s*[cC](?!\p{L})/gu, '$1 °C')
    .replace(/(\d)\s*[oO0]C(?![\p{L}\d])/gu, (all, d: string) => (/0C$/.test(all) && !/\s/.test(all) ? all : `${d} °C`))
    .replace(/(\d)(?:º|˚|∘)/g, '$1°');
  return s;
}
