/**
 * Thay chữ trên màn hình theo danh sách quản trị đặt (docs/QUAN_TRI.md, mục Sửa chữ). Chạy ngay trên trang đã vẽ:
 * một cụm chữ khớp NGUYÊN CẢ CỤM thì đổi; chữ em gõ, ô soạn thảo, công thức thì không đụng.
 * React chỉ ghi lại chữ khi nội dung của nó đổi, nên thay xong thì chữ giữ nguyên cho tới lần đổi sau.
 */
const ATTRS = ['aria-label', 'title', 'placeholder', 'alt'] as const;
const SKIP = 'textarea, script, style, .katex, [contenteditable], [data-chu-goc]';
export const plain = (s: string): string => s.normalize('NFC').replace(/\s+/g, ' ').trim();

let map = new Map<string, string>();
let seen: MutationObserver | null = null;
/** Chữ gốc của những chỗ đã thay, để bỏ thay được. */
const was = new Map<Text, { from: string; to: string }>();
const done = new WeakMap<Element, Record<string, string>>();

function text(n: Text): void {
  const v = n.nodeValue ?? '';
  // Chữ mình vừa thay: để yên (kể cả khi chữ mới lại trùng một chữ gốc khác).
  if (was.get(n)?.to === v) return;
  const to = map.get(plain(v));
  if (to === undefined || n.parentElement?.closest(SKIP)) return;
  const now = `${/^\s*/.exec(v)![0]}${to}${/\s*$/.exec(v)![0]}`;
  if (now === v) return;
  was.set(n, { from: v, to: now });
  n.nodeValue = now;
}
function attrs(e: Element): void {
  for (const a of ATTRS) {
    const v = e.getAttribute(a);
    if (v && done.get(e)?.[a] === v) continue;
    const to = v ? map.get(plain(v)) : undefined;
    if (to === undefined || to === v || e.closest(SKIP)) continue;
    done.set(e, { ...done.get(e), [a]: to });
    e.setAttribute(a, to);
  }
}
function walk(n: Node): void {
  if (n.nodeType === Node.TEXT_NODE) { text(n as Text); return; }
  if (n.nodeType !== Node.ELEMENT_NODE) return;
  const w = document.createTreeWalker(n, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let c: Node | null = n; c; c = w.nextNode()) if (c.nodeType === Node.TEXT_NODE) text(c as Text); else attrs(c as Element);
}

export function replaceWords(rules: { from: string; to: string }[]): void {
  seen?.disconnect();
  for (const [n, w] of was) if (n.isConnected && n.nodeValue === w.to) n.nodeValue = w.from;
  was.clear();
  map = new Map(rules.filter((r) => plain(r.from) && r.to.trim()).map((r) => [plain(r.from), r.to.trim()]));
  if (!map.size) return;
  walk(document.body);
  seen = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') text(m.target as Text);
      else attrs(m.target as Element);
    }
    // Trang đổi liên tục: bỏ những chỗ đã rời màn hình cho nhẹ máy.
    if (was.size > 500) for (const n of was.keys()) if (!n.isConnected) was.delete(n);
  });
  seen.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
}
