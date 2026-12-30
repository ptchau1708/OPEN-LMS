/** Hook hộp nộp bài (khoá bắt đầu bằng 'nopbai'). */
import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dropState, type DriveInfo, type DropBox, type DropBoxInput, type DropFile, type DropFind, type DropJob, type DropSource, type DropWho } from '@openedu/contracts';
import { requestGoogleCode } from '../export/gis';
import { DRIVE_SCOPES } from '../gdrive/drive';
import { useDataSource } from '../react';
import { dropNow } from './clock';
import { getDropSource } from './source';

/** Lúc hộp đang mở, danh sách tự mới sau mỗi khoảng này. */
const LIVE_MS = 15_000;

function useDrop() {
  const ds = useDataSource();
  return { ds, run: async <T,>(f: (s: DropSource) => Promise<T>): Promise<T> => f(await getDropSource(ds)) };
}

/** Có hộp đang mở thì danh sách tự mới (em nộp là thấy tên), chậm hơn trang của hộp cho nhẹ. */
export function useDropBoxes(classId: string | null, archived = false) {
  const { run } = useDrop();
  return useQuery({
    queryKey: ['nopbai', 'list', classId ?? '', archived], queryFn: () => run((s) => s.list(classId, archived)), staleTime: 10_000,
    refetchInterval: (q) => (q.state.data?.boxes.some((b) => dropState(b, dropNow()) === 'mo') ? LIVE_MS * 2 : false),
  });
}
/** Em nào đã nộp hộp này. Danh sách hộp thường gửi kèm; hộp đóng đã lâu thì hỏi riêng khi `on`. */
export function useDropWho(box: Pick<DropBox, 'id' | 'who' | 'items'>, on: boolean): { who: DropWho[] | undefined; error: unknown; retry: () => void } {
  const { run } = useDrop();
  const q = useQuery({
    queryKey: ['nopbai', 'who', box.id, box.items], enabled: on && !box.who, staleTime: 30_000,
    queryFn: () => run(async (s) => {
      if (!box.items) return [];
      const known = (await s.get(box.id)).who;
      if (known) return known;
      // Chưa chạy SQL 54: suy ra từ các lần nộp (mới nhất ở đầu).
      const seen = new Map<string, DropWho>();
      for (const i of (await s.find({ boxId: box.id, limit: 200 })).rows) if (!seen.has(i.studentId)) seen.set(i.studentId, { id: i.studentId, name: i.studentName, roundId: i.roundId, at: i.sentAt });
      return [...seen.values()];
    }),
  });
  return { who: box.who ?? q.data, error: box.who ? null : q.error, retry: () => void q.refetch() };
}
/** Hộp đang mở thì số em đã nộp tự cập nhật. */
export function useDropBox(id: string | undefined) {
  const { run } = useDrop();
  return useQuery({ queryKey: ['nopbai', 'box', id], queryFn: () => run((s) => s.get(id!)), enabled: !!id, staleTime: 5_000, refetchInterval: (q) => (q.state.data && dropState(q.state.data, dropNow()) === 'mo' ? LIVE_MS : false) });
}
export function useDropFind(f: DropFind, opts: { enabled?: boolean; live?: boolean } = {}) {
  const { run } = useDrop();
  return useQuery({
    queryKey: ['nopbai', 'find', f], queryFn: () => run((s) => s.find(f)), enabled: opts.enabled ?? true, staleTime: 5_000,
    placeholderData: keepPreviousData, refetchInterval: opts.live ? LIVE_MS : false,
  });
}
/** Trang nộp bài tự mới 30 giây một lần (live); chỗ khác chỉ hỏi khi mở trang. */
export function useMyDrops(enabled = true, live = true) {
  const { run } = useDrop();
  return useQuery({ queryKey: ['nopbai', 'mine'], queryFn: () => run((s) => s.mine()), enabled, staleTime: live ? 10_000 : 60_000, refetchInterval: live ? LIVE_MS * 2 : false });
}

type Act =
  | { do: 'save'; box: DropBoxInput } | { do: 'open'; id: string; o: Parameters<DropSource['open']>[1] } | { do: 'close'; id: string }
  | { do: 'until'; id: string; closesAt: string | null } | { do: 'remove'; id: string } | { do: 'removeItems'; ids: string[] };
/** Mọi việc thầy/cô làm với hộp nộp bài. */
export function useDropAction() {
  const { run } = useDrop();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: Act) => run<DropBox | number>((s) => {
      switch (a.do) {
        case 'save': return s.save(a.box);
        case 'open': return s.open(a.id, a.o);
        case 'close': return s.close(a.id);
        case 'until': return s.until(a.id, a.closesAt);
        case 'remove': return s.remove(a.id);
        case 'removeItems': return s.removeItems(a.ids);
      }
    }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ['nopbai'] }),
  });
}

export function useSendDrop() {
  const { run } = useDrop();
  const qc = useQueryClient();
  const [part, setPart] = useState(0);
  const m = useMutation({
    mutationFn: (job: DropJob) => { setPart(0); return run((s) => s.send(job, setPart)); },
    onSettled: () => void qc.invalidateQueries({ queryKey: ['nopbai'] }),
  });
  return { ...m, part };
}
export function useRemoveMyDrop() {
  const { run } = useDrop();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => run((s) => s.removeMine(id)), onSettled: () => void qc.invalidateQueries({ queryKey: ['nopbai', 'mine'] }) });
}

/** Tải tệp gốc rồi trả địa chỉ dùng được cho <img>, <audio>. null = chưa chọn tệp. */
export function useDropFile(f: Pick<DropFile, 'id' | 'mime'> | null) {
  const { run } = useDrop();
  const q = useQuery({ queryKey: ['nopbai', 'file', f?.id], queryFn: () => run((s) => s.file(f!)), enabled: !!f, staleTime: Infinity, gcTime: 5 * 60_000, retry: 1 });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!q.data) { setUrl(null); return; }
    const u = URL.createObjectURL(q.data);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [q.data]);
  return { url: q.data ? url : null, blob: q.data ?? null, isPending: q.isPending, error: q.error, refetch: q.refetch };
}

// ---------- Quản trị: kho Google Drive ----------
export function useDriveInfo(enabled = true) {
  const { run } = useDrop();
  return useQuery({ queryKey: ['nopbai', 'drive'], queryFn: () => run((s) => s.drive()), enabled, staleTime: 60_000, retry: 1 });
}
export function useDriveAction() {
  const { ds, run } = useDrop();
  const qc = useQueryClient();
  const put = (i: DriveInfo) => { qc.setQueryData(['nopbai', 'drive'], i); void qc.invalidateQueries({ queryKey: ['nopbai', 'list'] }); };
  const connect = useMutation({
    mutationFn: async (o: { change?: boolean; loginHint?: string } = {}) => {
      const code = ds.mode === 'demo' ? 'demo' : await requestGoogleCode(DRIVE_SCOPES, { loginHint: o.loginHint });
      return run((s) => s.connectDrive({ code, ...(o.change ? { change: true } : {}) }));
    },
    onSuccess: put,
  });
  const disconnect = useMutation({ mutationFn: () => run((s) => s.disconnectDrive()), onSuccess: put });
  const test = useMutation({ mutationFn: () => run((s) => s.testDrive()) });
  const carry = useMutation({ mutationFn: () => run((s) => s.carryDrive()), onSettled: () => qc.invalidateQueries({ queryKey: ['nopbai', 'drive'] }) });
  return { connect, disconnect, test, carry };
}

const PAGE = 200;
/** Mọi bài trong một hộp (thầy/cô): lấy hết các trang để ghép với danh sách lớp. */
export function useDropBoxItems(boxId: string | undefined, live = false) {
  const { run } = useDrop();
  return useQuery({
    queryKey: ['nopbai', 'items', boxId], enabled: !!boxId, staleTime: 5_000, refetchInterval: live ? LIVE_MS : false,
    queryFn: () => run(async (s) => {
      const first = await s.find({ boxId, limit: PAGE });
      const rows = first.rows;
      while (rows.length < Math.min(first.total, 3000)) {
        const next = await s.find({ boxId, limit: PAGE, offset: rows.length });
        if (!next.rows.length) break;
        rows.push(...next.rows);
      }
      return [...new Map(rows.map((r) => [r.id, r])).values()];
    }),
  });
}
