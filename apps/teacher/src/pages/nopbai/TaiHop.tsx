/** Tải cả hộp nộp bài: mỗi em một thư mục, kèm bảng Excel em nào đã nộp, chưa nộp. */
import { useRef, useState } from 'react';
import { fmtBytes, type DataSource, type DropBox, type DropItem } from '@openedu/contracts';
import { bridge, getDropSource, useDataSource } from '@openedu/data';
import { Btn, ErrorNote } from '../../components/common';
import { fmtDateTime } from '../../lib/format';
import { downloadBytes, loadImportLib, todayStamp } from '../itembank/lib';
import { EXT } from './XemBai';

export interface BoxRows { sent: { id: string; name: string; items: DropItem[] }[]; missing: { id: string; name: string }[] }

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Một tệp nén tối đa chừng này để máy yếu vẫn tạo được; nhiều hơn thì chia phần. */
const PART_BYTES = 120 * 1024 * 1024;

const sizeOf = (r: BoxRows): { files: number; bytes: number } => {
  const all = r.sent.flatMap((s) => s.items.flatMap((i) => i.files));
  return { files: all.length, bytes: all.reduce((n, f) => n + (f.size || 0), 0) };
};

function listBytes(box: Pick<DropBox, 'title' | 'className'>, roundName: string, r: BoxRows, lost: ReadonlyMap<string, number> = new Map()): Uint8Array {
  const rows = [
    ...r.sent.map((s) => ({ name: s.name, cells: ['Đã nộp', s.items.length, fmtDateTime(s.items[0]!.sentAt), s.items.reduce((n, i) => n + i.files.length, 0), s.items.map((i) => i.note.trim()).filter(Boolean).join(' / '), ...(lost.size ? [lost.get(s.id) ?? 0] : [])] })),
    ...r.missing.map((s) => ({ name: s.name, cells: ['Chưa nộp', 0, '', 0, '', ...(lost.size ? [0] : [])] })),
  ];
  return bridge.writeXlsx([{
    name: 'Nộp bài',
    rows: [[box.title], [`Lớp ${box.className}${roundName ? ` · ${roundName}` : ''} · đã nộp ${r.sent.length}/${rows.length} em`], [],
      ['STT', 'Họ và tên', 'Tình trạng', 'Số lần nộp', 'Nộp lúc', 'Số tệp', 'Lời nhắn', ...(lost.size ? ['Tệp chưa tải được'] : [])],
      ...rows.map((x, i) => [i + 1, x.name, ...x.cells])],
    header: 3, widths: [6, 28, 12, 11, 18, 8, 40, 18],
  }]);
}

async function boxZips(ds: DataSource, box: DropBox, roundName: string, r: BoxRows, onDone: (n: number) => void, stop: () => boolean): Promise<{ zips: Uint8Array[]; lost: number }> {
  const [lib, src] = [await loadImportLib(), await getDropSource(ds)];
  const used = new Set<string>();
  const jobs = r.sent.flatMap((s) => {
    const base = lib.safeFileName(s.name);
    let dir = base;
    for (let i = 2; used.has(dir.toLowerCase()); i++) dir = `${base} ${i}`;
    used.add(dir.toLowerCase());
    return s.items.flatMap((i) => i.files.map((f, k) => {
      const no = box.rounds.find((x) => x.id === i.roundId)?.no;
      const at = `${box.rounds.length > 1 && no ? `dot ${no} ` : ''}${s.items.length > 1 ? `lan ${i.turn} ` : ''}`;
      return { who: s.id, file: f, path: `${dir}/${at}${String(k + 1).padStart(2, '0')} ${lib.safeFileName(f.name.replace(/\.[a-z0-9]{2,5}$/i, ''), 60)}.${EXT[f.mime] ?? 'bin'}` };
    }));
  });
  const data = new Map<string, Uint8Array>();
  const lost = new Map<string, number>();
  let next = 0; let done = 0;
  const zips: Uint8Array[] = [];
  // Ba tệp một lúc; tệp lỗi thử lại một lần rồi ghi vào bảng, không bỏ cả hộp.
  const flush = () => { if (data.size) { zips.push(lib.buildZip([...data].map(([path, bytes]) => ({ path, data: bytes, store: true })))); data.clear(); } };
  while (next < jobs.length) {
    if (stop()) return { zips: [], lost: 0 };
    const part = jobs.slice(next, next + 3); next += 3;
    const got = await Promise.all(part.map(async (j) => {
      for (let k = 0; ; k++) {
        try { return new Uint8Array(await (await src.file(j.file)).arrayBuffer()); } catch { if (k || stop()) return null; }
      }
    }));
    part.forEach((j, k) => { const b = got[k]; if (b) data.set(j.path, b); else lost.set(j.who, (lost.get(j.who) ?? 0) + 1); });
    done += part.length;
    onDone(done);
    if ([...data.values()].reduce((n, b) => n + b.length, 0) > PART_BYTES) flush();
  }
  if (lost.size && [...lost.values()].reduce((a, b) => a + b, 0) === jobs.length) throw new Error('Chưa tải được tệp nào từ kho của trường. Thầy/cô kiểm tra mạng rồi thử lại.');
  data.set('Danh sach nop bai.xlsx', listBytes(box, roundName, r, lost));
  flush();
  return { zips, lost: [...lost.values()].reduce((a, b) => a + b, 0) };
}

export function TaiHop({ box, roundName, rows }: { box: DropBox; roundName: string; rows: BoxRows }) {
  const ds = useDataSource();
  const [run, setRun] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState<unknown>(null);
  const stop = useRef(false);
  const { files, bytes } = sizeOf(rows);
  const name = (safe: (s: string, n?: number) => string) => safe(`${box.title}${roundName ? ` ${roundName}` : ''} lop ${box.className}`, 70);
  const list = async () => {
    setMsg(''); setError(null);
    try { const lib = await loadImportLib(); downloadBytes(listBytes(box, roundName, rows), `${name(lib.safeFileName)}.xlsx`, XLSX); } catch (e) { setError(e); }
  };
  const all = async () => {
    stop.current = false;
    setRun(0); setMsg(''); setError(null);
    try {
      const lib = await loadImportLib();
      const r = await boxZips(ds, box, roundName, rows, setRun, () => stop.current);
      if (stop.current) return;
      r.zips.forEach((z, i) => downloadBytes(z, `${name(lib.safeFileName)} ${todayStamp()}${r.zips.length > 1 ? ` phan ${i + 1}` : ''}.zip`, 'application/zip'));
      setMsg(`Đã tải ${files - r.lost}/${files} tệp của ${rows.sent.length} em${r.zips.length > 1 ? `, chia ${r.zips.length} tệp nén` : ''}.${r.lost ? ' Tệp chưa tải được ghi trong bảng danh sách; thầy/cô tải lại sau.' : ''}`);
    } catch (e) { setError(e); } finally { setRun(null); }
  };
  if (!rows.sent.length && !rows.missing.length) return null;
  return (
    <div className="nb-dl">
      {run !== null ? (
        <span className="nb-dl__run" role="status"><progress max={files} value={run} /> Đang tải {run}/{files} tệp <Btn size="sm" onClick={() => { stop.current = true; }}>Dừng</Btn></span>
      ) : <>
        <Btn size="sm" icon="download" onClick={() => void list()} title="Tệp Excel: em nào đã nộp, chưa nộp, nộp lúc nào" data-testid="nb-list-xlsx">Tải danh sách</Btn>
        {files ? <Btn size="sm" icon="download" onClick={() => void all()} title="Tệp nén, mỗi em một thư mục, kèm danh sách" data-testid="nb-zip">Tải cả hộp ({files} tệp, {fmtBytes(bytes)})</Btn> : null}
      </>}
      {msg ? <p className="tc-small tc-ok nb-dl__msg" role="status" data-testid="nb-dl-msg">{msg}</p> : null}
      <ErrorNote error={error} />
    </div>
  );
}
