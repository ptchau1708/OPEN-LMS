/** Tải câu hỏi về máy: Excel (sửa rồi tải lên lại để cập nhật) hoặc Word (in, gửi đồng nghiệp, soạn tiếp). */
import { useState } from 'react';
import type { DataSource, Item, OnThiSet, Passage, QPack } from '@openedu/contracts';
import { getDocHieuService } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { Dialog, ErrorNote } from '../../components/common';
import { downloadBytes, loadImportLib, todayStamp } from './lib';

export type ExportKind = 'xlsx' | 'docx';

const mediaNote = (n: number): string => (n ? ` ${n} câu có ảnh hoặc âm thanh: tệp chỉ ghi phần chữ.` : '');

/** Câu theo đúng thứ tự đã cho; câu vừa bị xoá thì bỏ. */
async function itemsOf(ds: DataSource, ids: readonly string[]): Promise<Item[]> {
  const by = new Map((await ds.getItems([...ids])).map((it) => [it.id, it]));
  const list = ids.map((id) => by.get(id)).filter((x): x is Item => !!x);
  if (!list.length) throw new Error('Không còn câu hỏi nào để tải. Thầy/cô tải lại trang rồi thử lại.');
  return list;
}

/** Bài đọc của các câu (chưa có mục đọc hiểu thì thôi). */
async function passagesOf(ds: DataSource, ids: readonly string[]): Promise<Passage[]> {
  const want = new Set(ids);
  const list = await getDocHieuService(ds).list({}).catch(() => [] as Passage[]);
  return list.filter((p) => p.itemIds.some((id) => want.has(id)));
}

/** Xuất nhiều câu của ngân hàng (kèm tên gói, mạch). */
export async function exportItems(ds: DataSource, ids: readonly string[], packs: readonly QPack[], kind: ExportKind): Promise<string> {
  const lib = await loadImportLib();
  const items = await itemsOf(ds, ids);
  if (kind === 'xlsx') {
    const r = lib.exportItemsXlsx(items, packs);
    downloadBytes(r.bytes, `ngan-hang-cau-hoi-${todayStamp()}.xlsx`, lib.XLSX_MIME);
    return `Đã tải ${r.exported} câu (Excel).${mediaNote(r.media)} Sửa trong Excel, giữ cột “Mã câu”, rồi vào Thêm nhanh nhiều câu → Từ tệp để cập nhật.`;
  }
  const by = new Map<string, QPack>();
  for (const p of packs) for (const id of p.itemIds) if (!by.has(id)) by.set(id, p);
  const loose = items.filter((it) => !by.has(it.id));
  const have = new Map(items.map((it) => [it.id, it]));
  const r = lib.buildItemsDocx([
    ...(loose.length ? [{ items: loose }] : []),
    ...packs.flatMap((p) => {
      const list = p.itemIds.filter((id) => by.get(id) === p).map((id) => have.get(id)).filter((x): x is Item => !!x);
      return list.length ? [{ pack: p.title, topics: p.topics, subject: p.subject, grade: p.grade, items: list }] : [];
    }),
  ]);
  downloadBytes(r.bytes, `ngan-hang-cau-hoi-${todayStamp()}.docx`, lib.DOCX_MIME);
  return `Đã tải ${r.count} câu (Word).${mediaNote(r.media)}`;
}

export async function exportPackWord(ds: DataSource, p: QPack): Promise<string> {
  const lib = await loadImportLib();
  const [items, passages] = await Promise.all([itemsOf(ds, p.itemIds), passagesOf(ds, p.itemIds)]);
  const r = lib.buildItemsDocx([{ pack: p.title, topics: p.topics, subject: p.subject, grade: p.grade, items, passages }]);
  downloadBytes(r.bytes, `${lib.safeFileName(p.title)}.docx`, lib.DOCX_MIME);
  return `Đã tải gói “${p.title}” (${r.count} câu, Word).${mediaNote(r.media)}`;
}

export async function exportPassagesWord(ds: DataSource, list: readonly Passage[]): Promise<string> {
  const lib = await loadImportLib();
  const ids = list.flatMap((p) => p.itemIds);
  const items = new Map((ids.length ? await ds.getItems(ids) : []).map((it) => [it.id, it]));
  // Danh sách bài đọc có đủ nội dung; ghi từng bài một phần để môn, lớp của bài nào đi với bài đó.
  const r = lib.buildItemsDocx(list.map((p) => ({ subject: p.subject, grade: p.grade, items: p.itemIds.map((id) => items.get(id)).filter((x): x is Item => !!x), passages: [p] })));
  downloadBytes(r.bytes, `${list.length === 1 ? lib.safeFileName(list[0]!.title) : `bai-doc-hieu-${todayStamp()}`}.docx`, lib.DOCX_MIME);
  return `Đã tải ${list.length === 1 ? `bài đọc “${list[0]!.title}”` : `${list.length} bài đọc`} (${r.count} câu hỏi, Word).${r.media ? ' Ảnh minh hoạ và giọng đọc mẫu không nằm trong tệp.' : ''}`;
}

export async function exportOnThiWord(ds: DataSource, s: OnThiSet): Promise<string> {
  const lib = await loadImportLib();
  const [items, passages] = await Promise.all([itemsOf(ds, s.itemIds), passagesOf(ds, s.itemIds)]);
  const r = lib.buildItemsDocx([{ subject: s.subject, grade: s.grade, items, passages }]);
  downloadBytes(r.bytes, `${lib.safeFileName(s.title)}.docx`, lib.DOCX_MIME);
  return `Đã tải bài “${s.title}” (${r.count} câu, Word).${mediaNote(r.media)}`;
}

/** Chọn loại tệp khi tải câu hỏi về. */
export function ExportDialog({ ds, ids, picked, packs, onClose, onDone }: { ds: DataSource; ids: string[]; picked: boolean; packs: readonly QPack[]; onClose: () => void; onDone: (text: string) => void }) {
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const go = (kind: ExportKind) => {
    setBusy(kind); setErr(null);
    exportItems(ds, ids, packs, kind).then(onDone, (e) => { setErr(e); setBusy(null); });
  };
  return (
    <Dialog open title={`Tải ${ids.length} câu hỏi về máy`} onClose={onClose}>
      <p className="tc-small tc-muted">{picked ? 'Các câu thầy/cô đã tích chọn.' : 'Các câu đang hiện theo bộ lọc. Muốn tải ít hơn thì lọc lại, hoặc tích chọn câu trước.'} Tệp có đáp án, hướng dẫn, lời giải và tên gói.</p>
      <div className="qb-export">
        <button type="button" className="tc-card qb-export__opt" disabled={!!busy} onClick={() => go('xlsx')} data-testid="qb-export-xlsx">
          <Icon name="download" size={22} />
          <span><b>{busy === 'xlsx' ? 'Đang tạo tệp…' : 'Tệp Excel'}</b><span className="tc-small tc-muted">Để sửa nhiều câu một lúc: sửa xong tải lên lại, câu cũ được cập nhật.</span></span>
        </button>
        <button type="button" className="tc-card qb-export__opt" disabled={!!busy} onClick={() => go('docx')} data-testid="qb-export-docx">
          <Icon name="download" size={22} />
          <span><b>{busy === 'docx' ? 'Đang tạo tệp…' : 'Tệp Word'}</b><span className="tc-small tc-muted">Để in, gửi đồng nghiệp hoặc soạn tiếp: tải lên lại thì thành câu mới.</span></span>
        </button>
      </div>
      <ErrorNote error={err} />
    </Dialog>
  );
}
