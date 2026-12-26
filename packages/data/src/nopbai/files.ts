/** Tệp em chọn hoặc ghi âm → tệp sẵn sàng gửi: ảnh nén lại (điện thoại chụp 5 MB còn khoảng 0,4 MB), kèm ảnh xem nhỏ. */
import { DROP_KINDS, dropKindOf, type DropKind, type DropUpload } from '@openedu/contracts';
import { compressWorkImage } from '../workImage';

const THUMB_SIDE = 280;
const label = (k: DropKind) => DROP_KINDS.find((x) => x.key === k)!;
const mb = (n: number) => Math.round(n / 1024 / 1024);

export async function prepareDropFile(file: File, allowed: DropKind[]): Promise<DropUpload> {
  const t = dropKindOf(file.name, file.type);
  if (!t) throw new Error(`Chưa nhận được tệp “${file.name}”. Em chọn ảnh, PDF hoặc tệp âm thanh (mp3, m4a) nhé.`);
  const k = label(t.kind);
  if (!allowed.includes(t.kind)) throw new Error(`Hộp này không nhận ${k.label === 'PDF' ? 'PDF' : k.label.toLowerCase()}. Em chọn ${allowed.map((x) => (x === 'pdf' ? 'PDF' : label(x).label.toLowerCase())).join(' hoặc ')} nhé.`);
  if (!file.size) throw new Error(`Tệp “${file.name}” đang trống. Em chọn tệp khác nhé.`);
  if (t.kind === 'anh') {
    const im = await compressWorkImage(file);
    if (!im.blob) throw new Error('Ảnh không mở được. Em chụp lại hoặc chọn ảnh khác nhé.');
    const small = await compressWorkImage(im.url, { maxSide: THUMB_SIDE, quality: 0.6 });
    return { kind: 'anh', name: file.name, mime: 'image/jpeg', blob: im.blob, thumb: small.url.split(',')[1] };
  }
  if (file.size > k.maxBytes) throw new Error(`Tệp “${file.name}” nặng ${mb(file.size)} MB, quá mức ${mb(k.maxBytes)} MB. Em nhờ người lớn giảm dung lượng giúp nhé.`);
  if (t.kind === 'pdf' && !(await file.slice(0, 1024).text()).includes('%PDF')) throw new Error(`Tệp “${file.name}” không phải tệp PDF. Em chọn lại nhé.`);
  return { kind: t.kind, name: file.name, mime: t.mime, blob: file };
}

/** Bản ghi âm ngay trên trang. */
export function recordedDropFile(blob: Blob, no: number): DropUpload {
  const t = dropKindOf('', blob.type) ?? { kind: 'am-thanh' as const, mime: 'audio/webm' };
  return { kind: 'am-thanh', name: `Ghi âm ${no}.${t.mime === 'audio/mp4' ? 'm4a' : t.mime === 'audio/ogg' ? 'ogg' : 'webm'}`, mime: t.mime, blob };
}
