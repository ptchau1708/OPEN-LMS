/** Nói thay gõ: ghép lời máy nghe được vào chữ em đang viết, đổi lời đọc dấu câu thành dấu. Thuần, có bài thử. */
const VI: [string, string][] = [
  ['chấm xuống dòng', '.\n'], ['dấu chấm phẩy', ';'], ['dấu hai chấm', ':'], ['dấu chấm hỏi', '?'], ['dấu hỏi chấm', '?'], ['dấu chấm than', '!'], ['dấu chấm cảm', '!'],
  ['dấu ba chấm', '…'], ['dấu phẩy', ','], ['dấu chấm', '.'], ['xuống dòng', '\n'], ['gạch đầu dòng', '\n- '], ['mở ngoặc kép', ' “'], ['đóng ngoặc kép', '” '],
];
const EN: [string, string][] = [['question mark', '?'], ['exclamation mark', '!'], ['full stop', '.'], ['new line', '\n'], ['comma', ','], ['colon', ':']];
/** Em đang viết VỀ dấu câu ("tác dụng của dấu phẩy") thì để nguyên chữ. */
const ABOUT = new Set(['của', 'dùng', 'là', 'một', 'các', 'những', 'đặt', 'điền', 'bằng', 'loại', 'có', 'và', 'thêm', 'viết', 'thiếu', 'hai', 'ba', 'hoặc', 'với', 'tên', 'the', 'a']);

function spokenMarks(said: string, lang: string): string {
  const table = lang.startsWith('en') ? EN : VI;
  const words = said.split(' ');
  const low = words.map((w) => w.toLowerCase());
  let out = '';
  for (let i = 0; i < words.length;) {
    const hit = i > 0 && ABOUT.has(low[i - 1]!) ? undefined : table.find(([p]) => p.split(' ').every((w, k) => low[i + k] === w));
    if (hit) { out += hit[1]; i += hit[0].split(' ').length; } else { out += ` ${words[i]}`; i++; }
  }
  return out;
}

/** `text`: chữ đã có; `said`: câu vừa nói. Thêm vào cuối, tự cách chữ, viết hoa đầu câu. */
export function joinSpoken(text: string, said: string, lang: string = 'vi-VN'): string {
  const add = spokenMarks(said.normalize('NFC').replace(/\s+/g, ' ').trim(), lang);
  if (!add.trim() && !add.includes('\n')) return text;
  const head = text.replace(/[ \t]+$/, '');
  const all = `${head}${add}`
    .replace(/[ \t]+([,.;:?!…”])/g, '$1').replace(/([“]) +/g, '$1').replace(/[ \t]*\n[ \t]*/g, '\n').replace(/\n-(?=\S)/g, '\n- ').replace(/[ \t]{2,}/g, ' ').replace(/^ +|[ \t]+$/g, '');
  // Chỉ viết hoa trong phần vừa thêm, không đụng chữ em đã viết.
  const from = Math.min(head.length, all.length);
  return all.slice(0, from) + all.slice(from).replace(/\p{Ll}/gu, (c, at: number) => {
    const before = all.slice(0, from + at);
    return /(^|[.?!…]\s+|\n(- )?|[.?!…:]\s*“)$/.test(before.length ? before : '') || !before.trim() ? c.toUpperCase() : c;
  });
}
