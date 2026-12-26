/**
 * Tệp PDF → ảnh JPEG từng trang (pdf.js bản "legacy" cho máy cũ, tải lười chỉ khi chọn PDF, ~1,5 MB).
 * Dùng ở Chụp bài làm trên giấy: mỗi trang PDF thành một ảnh bài làm (rồi nén như ảnh chụp).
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

/**
 * Đọc PDF, vẽ từng trang (cạnh dài ≈ 2000 px) thành ảnh JPEG. `onPage(i, n)` báo tiến độ.
 * opts.onImage: nhận từng trang ngay khi vẽ xong (không gom lại); trả false thì dừng. opts.max: chỉ lấy bấy nhiêu trang đầu.
 */
export async function pdfToImages(file: File, onPage?: (page: number, pages: number) => void, opts: { max?: number; onImage?: (img: File) => boolean } = {}): Promise<File[]> {
  const lib = await loadPdfLib();
  let doc: PDFDocumentProxy;
  try {
    doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    throw new Error(/password/i.test(m) ? `Tệp “${file.name}” có mật khẩu — thầy/cô bỏ mật khẩu rồi tải lại.` : `Không đọc được tệp PDF “${file.name}”.`);
  }
  const n = Math.min(doc.numPages, opts.max ?? PDF_MAX_PAGES);
  const base = file.name.replace(/\.pdf$/i, '');
  const out: File[] = [];
  try {
    for (let i = 1; i <= n; i++) {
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
