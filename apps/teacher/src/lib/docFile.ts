/**
 * Tệp thầy/cô chọn (Word, Excel, PDF, ảnh, chữ) → FileDoc để đọc ma trận, bản đặc tả, đề — docs/DE_TU_TEP.md.
 * Word, Excel, PDF có chữ: máy đọc ngay trên trình duyệt. Ảnh và PDF quét: gửi AI chép chữ (cần khoá AI ở máy chủ).
 */
import type { DataSource } from '@openedu/contracts';
import type { FileDoc } from '@openedu/data/import';
import type { ImportLib } from '../pages/itembank/lib';
import { pdfToImages, pdfToPages } from './pdfPages';

export const DOC_ACCEPT = '.docx,.doc,.xlsx,.xls,.pdf,.txt,image/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Nhiều hơn thì gần như chắc chắn chọn nhầm tệp (đề thường 2–6 trang). */
export const DOC_MAX_PAGES = 20;
export const DOC_MAX_FILES = 12;
const MAX_BYTES = 30 * 1024 * 1024;

export type ReadAbout = 'ma-tran' | 'de';
export const isImageFile = (f: File): boolean => /^image\//.test(f.type) || /\.(?:jpe?g|png|webp|heic|heif|bmp|gif)$/i.test(f.name);

/** Đọc lại cùng một tệp (thêm tệp đáp án, đổi lớp) thì không đọc từ đầu, không tốn thêm lượt AI. */
const cache = new WeakMap<File, Map<ReadAbout, FileDoc>>();

export async function readDocFile(lib: ImportLib, ds: DataSource, f: File, about: ReadAbout, onStep: (t: string) => void): Promise<FileDoc> {
  const hit = cache.get(f)?.get(about);
  if (hit) return hit;
  if (f.size > MAX_BYTES) throw new Error(`Tệp “${f.name}” nặng quá 30 MB. Thầy/cô chọn tệp nhỏ hơn nhé.`);
  const kind = lib.docKind(f.name, f.type);
  let doc: FileDoc;
  const ai = async (img: File): Promise<FileDoc> => lib.aiReadDoc(ds, await lib.prepareAiFile(img), about);
  if (kind === 'image') {
    onStep(`AI đang chép chữ trong ảnh “${f.name}”…`);
    doc = await ai(f);
  } else if (kind === 'pdf') {
    const { pages, total } = await pdfToPages(f, DOC_MAX_PAGES, lib.pdfPage, (p, n) => onStep(`Đang đọc “${f.name}”: trang ${p}/${n}…`));
    const scans = new Map<number, FileDoc>();
    if (pages.some((p) => !p)) {
      const imgs = await pdfToImages(f, undefined, { max: DOC_MAX_PAGES, only: (p) => !pages[p - 1] });
      const nos = pages.flatMap((p, i) => (p ? [] : [i]));
      for (const [k, img] of imgs.entries()) {
        onStep(`Trang ${nos[k]! + 1} là ảnh quét: AI đang chép chữ (${k + 1}/${imgs.length})…`);
        scans.set(nos[k]!, await ai(img));
        if (scans.get(nos[k]!)!.demo) break;
      }
    }
    const blocks: FileDoc['blocks'] = [];
    let run: Parameters<ImportLib['layoutPages']>[0] = [];
    const flush = (): void => { if (run.length) blocks.push(...lib.tidyBlocks(lib.layoutPages(run))); run = []; };
    pages.forEach((p, i) => { if (p) run.push(p); else { flush(); blocks.push(...(scans.get(i)?.blocks ?? [])); } });
    flush();
    doc = { blocks, notes: total > DOC_MAX_PAGES ? [`Tệp có ${total} trang: máy chỉ đọc ${DOC_MAX_PAGES} trang đầu.`] : [], source: scans.size ? 'ai' : 'pdf', ...([...scans.values()].some((d) => d.demo) ? { demo: true } : {}) };
  } else {
    onStep(`Đang đọc “${f.name}”…`);
    doc = lib.readDocBytes(new Uint8Array(await f.arrayBuffer()), f.name, f.type);
  }
  if (!doc.blocks.some((b) => b.kind === 'table' || b.text.trim())) throw new Error(`Tệp “${f.name}” không có chữ nào để đọc.`);
  const m = cache.get(f) ?? new Map<ReadAbout, FileDoc>();
  m.set(about, doc);
  cache.set(f, m);
  return doc;
}

export async function readDocFiles(lib: ImportLib, ds: DataSource, files: File[], about: ReadAbout, onStep: (t: string) => void): Promise<FileDoc> {
  const list: { name: string; doc: FileDoc }[] = [];
  for (const f of files) {
    const doc = await readDocFile(lib, ds, f, about, onStep);
    // bản demo: mọi ảnh đều ra cùng một bản mẫu, lấy một lần
    if (!doc.demo || !list.some((x) => x.doc.demo)) list.push({ name: f.name, doc });
  }
  return lib.mergeDocs(list);
}
