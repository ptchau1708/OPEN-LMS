/**
 * Tệp PDF → ảnh JPEG từng trang (pdf.js bản "legacy" cho máy cũ, tải lười chỉ khi chọn PDF, ~1,5 MB).
 * Dùng ở Chụp bài làm trên giấy: mỗi trang PDF thành một ảnh bài làm (rồi nén như ảnh chụp);
 * và khi tải ma trận / đề lên từ PDF: lấy chữ, vị trí và đường kẻ của từng trang (docs/DE_TU_TEP.md).
 */
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

type PdfLib = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let libPromise: Promise<PdfLib> | null = null;

function loadPdfLib(): Promise<PdfLib> {
  libPromise ??= (async () => {
    const [lib, worker] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url') as Promise<{ default: string }>,
    ]);
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  })().catch((e) => {
    libPromise = null;
    throw e;
  });
  return libPromise;
}

export const PDF_MAX_PAGES = 200;

export function isPdf(f: File): boolean {
  return f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
}

async function openPdf(file: File): Promise<{ lib: PdfLib; doc: PDFDocumentProxy }> {
  const lib = await loadPdfLib();
  try {
    return { lib, doc: await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise };
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    throw new Error(/password/i.test(m) ? `Tệp “${file.name}” có mật khẩu — thầy/cô bỏ mật khẩu rồi tải lại.` : `Không đọc được tệp PDF “${file.name}”.`);
  }
}

/** Mỗi trang: chữ kèm vị trí và đường kẻ (`build` dựng thành trang), hoặc null khi trang là ảnh quét / phông không đọc được. */
export async function pdfToPages<T>(file: File, max: number, build: (width: number, height: number, items: readonly unknown[], ops: { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> }, OPS: Record<string, number>) => T, onPage?: (page: number, pages: number) => void): Promise<{ pages: (T | null)[]; total: number }> {
  const { lib, doc } = await openPdf(file);
  const pages: (T | null)[] = [];
  try {
    const n = Math.min(doc.numPages, max);
    for (let i = 1; i <= n; i++) {
      onPage?.(i, n);
      const page = await doc.getPage(i);
      const v = page.getViewport({ scale: 1 });
      const items = (await page.getTextContent()).items as { str?: string }[];
      const text = items.map((x) => x.str ?? '').join('').replace(/\s+/g, '');
      const bad = (text.match(/[\u0000-\u0008\uE000-\uF8FF\uFFFD]/g) ?? []).length;
      pages.push(text.length >= 20 && bad <= text.length * 0.1 ? build(v.width, v.height, items, await page.getOperatorList(), lib.OPS as unknown as Record<string, number>) : null);
      page.cleanup();
    }
    return { pages, total: doc.numPages };
  } finally {
    void doc.destroy();
  }
}

/**
 * Đọc PDF, vẽ từng trang (cạnh dài ≈ 2000 px) thành ảnh JPEG. `onPage(i, n)` báo tiến độ.
 * opts.onImage: nhận từng trang ngay khi vẽ xong (không gom lại); trả false thì dừng. opts.max: chỉ lấy bấy nhiêu trang đầu.
 */
export async function pdfToImages(file: File, onPage?: (page: number, pages: number) => void, opts: { max?: number; only?: (page: number) => boolean; onImage?: (img: File) => boolean } = {}): Promise<File[]> {
  const { doc } = await openPdf(file);
  const n = Math.min(doc.numPages, opts.max ?? PDF_MAX_PAGES);
  const base = file.name.replace(/\.pdf$/i, '');
  const out: File[] = [];
  try {
    for (let i = 1; i <= n; i++) {
      if (opts.only && !opts.only(i)) continue;
      onPage?.(i, opts.max ? doc.numPages : n);
      const page = await doc.getPage(i);
      const v1 = page.getViewport({ scale: 1 });
      const scale = Math.min(3, 2000 / Math.max(v1.width, v1.height));
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Máy không vẽ được trang PDF.');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
      page.cleanup();
      if (!blob) throw new Error('Máy không đổi được trang PDF thành ảnh.');
      const img = new File([blob], `${base}-trang-${i}.jpg`, { type: 'image/jpeg' });
      canvas.width = canvas.height = 0;
      if (!opts.onImage) out.push(img); else if (!opts.onImage(img)) break;
    }
  } finally {
    void doc.destroy();
  }
  return out;
}
