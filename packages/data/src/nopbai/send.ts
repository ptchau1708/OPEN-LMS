/**
 * Gửi một lần nộp. Tệp đi THẲNG từ máy của em lên Google Drive; không đi thẳng được (trình duyệt, mạng trường chặn) thì gửi
 * qua máy chủ OPEN-EDU. Đã nộp hay chưa là do máy chủ nhìn trên Drive rồi trả lời, không dựa vào máy của em.
 */
import type { DropJob } from '@openedu/contracts';

export interface DropWire {
  begin(job: DropJob): Promise<{ itemId: string; uploads: { id: string; url: string }[] }>;
  direct(url: string, file: DropJob['files'][number], onBytes: (n: number) => void): Promise<void>;
  relay(fileId: string, file: DropJob['files'][number]): Promise<void>;
  /** Trả các tệp máy chủ chưa thấy trên Drive. */
  finish(itemId: string, thumbs: Record<string, string>): Promise<string[]>;
  /** Lần trước trên máy này gửi thẳng không được: lần sau đi đường kia luôn. */
  directOk(): boolean;
  setDirectOk(ok: boolean): void;
}

/** Lần nộp dở không còn dùng được nữa: phải bắt đầu lại. */
const gone = (e: unknown) => /từ đầu/.test(e instanceof Error ? e.message : '');

export async function sendDrop(w: DropWire, job: DropJob, onProgress: (part: number) => void = () => undefined): Promise<void> {
  const total = job.files.reduce((n, f) => n + f.blob.size, 0) || 1;
  const sent = new Map<number, number>();
  const tell = () => onProgress(Math.min(0.97, [...sent.values()].reduce((a, b) => a + b, 0) / total));
  const thumbs = () => Object.fromEntries((job.ids ?? []).map((id, i) => [id, job.files[i].thumb]).filter((x): x is [string, string] => !!x[1]));

  let left: string[] | null = null;
  if (job.itemId) {
    try {
      left = await w.finish(job.itemId, thumbs()); // gửi tiếp lần dở: tệp nào đã lên thì thôi
    } catch (e) {
      if (!gone(e)) throw e;
      job.itemId = undefined;
    }
  }
  if (!job.itemId) {
    const b = await w.begin(job);
    job.itemId = b.itemId;
    job.ids = b.uploads.map((u) => u.id);
    if (w.directOk()) {
      const queue = b.uploads.map((u, i) => ({ u, i }));
      // Hai tệp một lúc: mạng 4G ở nhà vẫn chạy đều, máy yếu không bị đứng.
      await Promise.all([0, 1].map(async () => {
        for (let x = queue.shift(); x; x = queue.shift()) {
          const { u, i } = x;
          await w.direct(u.url, job.files[i], (n) => { sent.set(i, n); tell(); }).catch(() => undefined);
        }
      }));
      left = await w.finish(job.itemId, thumbs());
      if (left.length === job.ids.length) w.setDirectOk(false);
    } else left = job.ids;
  }
  if (left?.length) {
    for (const id of left) {
      const i = job.ids!.indexOf(id);
      if (i < 0) throw new Error('Lần nộp này bị lẫn tệp. Em nộp lại từ đầu nhé.');
      sent.set(i, 0); tell();
      await w.relay(id, job.files[i]);
      sent.set(i, job.files[i].blob.size); tell();
    }
    left = await w.finish(job.itemId, thumbs());
    if (left.length) throw new Error('Kho bài nộp chưa nhận đủ tệp. Em bấm Gửi lại nhé.');
  }
  onProgress(1);
}
