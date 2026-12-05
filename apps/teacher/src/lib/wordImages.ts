/**
 * Tải ảnh trong đề về để nhúng vào Word: mọi định dạng (webp, svg…) chuyển thành PNG, cạnh dài ≤ 1400 px.
 * Ảnh lỗi / bị chặn CORS → bỏ qua (đếm để báo GV).
 */
import type { PaperDoc } from '@openedu/data';

export interface LoadedImage { data: Uint8Array; type: 'png' | 'jpg'; width: number; height: number }

export function paperImageUrls(papers: PaperDoc[]): string[] {
  const out = new Set<string>();
  for (const p of papers) {
    for (const part of p.parts) {
      for (const q of part.questions) {
        if (q.image) out.add(q.image);
        if (q.kind === 'item') for (const b of q.blocks) if (b.k === 'options') for (const o of b.opts) if (o.image) out.add(o.image);
      }
    }
  }
  return [...out];
}

async function loadOne(url: string): Promise<LoadedImage | null> {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) return null;
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k));
  const h = Math.max(1, Math.round(bmp.height * k));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const out = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/png'));
  if (!out) return null;
  return { data: new Uint8Array(await out.arrayBuffer()), type: 'png', width: w, height: h };
}

export async function loadWordImages(urls: string[]): Promise<{ images: Record<string, LoadedImage>; failed: number }> {
  const images: Record<string, LoadedImage> = {};
  let failed = 0;
  await Promise.all(urls.map(async (u) => {
    try {
      const img = await loadOne(u);
      if (img) images[u] = img; else failed++;
    } catch {
      failed++;
    }
  }));
  return { images, failed };
}
