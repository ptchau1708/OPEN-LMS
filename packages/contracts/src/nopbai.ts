/** Nộp bài: hộp nộp bài nhận ảnh, PDF, âm thanh; tệp gốc nằm trên Google Drive của trường (SQL 46, docs/NOP_BAI.md). */

export type DropKind = 'anh' | 'pdf' | 'am-thanh';
export const DROP_KINDS: { key: DropKind; label: string; accept: string; maxBytes: number }[] = [
  { key: 'anh', label: 'Ảnh', accept: 'image/*', maxBytes: 8 * 1024 * 1024 },
  { key: 'pdf', label: 'PDF', accept: '.pdf,application/pdf', maxBytes: 25 * 1024 * 1024 },
  { key: 'am-thanh', label: 'Âm thanh', accept: '.mp3,.m4a,.aac,.wav,.ogg,.webm,audio/*', maxBytes: 25 * 1024 * 1024 },
];
export const DROP_MAX_FILES = 10;
export const DROP_MAX_TAGS = 8;

const BY_EXT: Record<string, { kind: DropKind; mime: string }> = {
  jpg: { kind: 'anh', mime: 'image/jpeg' }, jpeg: { kind: 'anh', mime: 'image/jpeg' }, png: { kind: 'anh', mime: 'image/png' }, webp: { kind: 'anh', mime: 'image/webp' },
  heic: { kind: 'anh', mime: 'image/heic' }, heif: { kind: 'anh', mime: 'image/heic' },
  pdf: { kind: 'pdf', mime: 'application/pdf' },
  mp3: { kind: 'am-thanh', mime: 'audio/mpeg' }, m4a: { kind: 'am-thanh', mime: 'audio/mp4' }, aac: { kind: 'am-thanh', mime: 'audio/aac' }, wav: { kind: 'am-thanh', mime: 'audio/wav' },
  ogg: { kind: 'am-thanh', mime: 'audio/ogg' }, oga: { kind: 'am-thanh', mime: 'audio/ogg' }, webm: { kind: 'am-thanh', mime: 'audio/webm' },
};
const BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic', 'application/pdf': 'pdf',
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'aac', 'audio/x-aac': 'aac', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
  'audio/vnd.wave': 'wav', 'audio/ogg': 'ogg', 'audio/webm': 'webm', 'video/webm': 'webm',
};
/** Loại tệp theo kiểu máy báo, không rõ thì theo đuôi tên. null = không nhận (video, Word…). */
export function dropKindOf(name: string, mime = ''): { kind: DropKind; mime: string } | null {
  const m = mime.split(';')[0].trim().toLowerCase();
  const ext = /\.([a-z0-9]{2,5})$/i.exec(name.trim())?.[1].toLowerCase() ?? '';
  return BY_EXT[BY_MIME[m] ?? (m === '' || m === 'application/octet-stream' ? ext : '')] ?? null;
}

export interface DropFile { id: string; pos: number; kind: DropKind; name: string; mime: string; size: number; /** Địa chỉ ảnh xem nhỏ (đã kí, dùng được một giờ). */ thumb?: string }

/** Một đợt mở. studentIds rỗng = cả lớp; closesAt null = mở tới khi thầy/cô đóng. */
export interface DropRound { id: string; no: number; name: string; studentIds: string[]; opensAt: string; closesAt: string | null; /** Số em đã nộp trong đợt. */ sent: number }

/** Lần nộp mới nhất của một em trong hộp. */
export interface DropWho { id: string; name: string; roundId: string | null; at: string }

export interface DropBoxInput {
  id?: string; classId: string; title: string; note: string; subject: string | null; tags: string[]; kinds: DropKind[]; maxFiles: number;
  /** Trong một đợt, em được nộp lại nhiều lần. */
  resend: boolean; archived: boolean;
}
export interface DropBox extends DropBoxInput {
  id: string; className: string; createdBy: string | null; createdByName: string | null; createdAt: string;
  /** Đợt mới nhất ở đầu. */
  rounds: DropRound[];
  /** Số em đã nộp (mọi đợt), số bài, số em của lớp. */
  sent: number; items: number; students: number; lastAt: string | null;
  /** Em nào đã nộp, em nộp sau đứng trước. Không có = máy chủ không gửi kèm (hộp đóng đã lâu, hoặc chưa chạy SQL 54): hỏi riêng khi cần. */
  who?: DropWho[];
  /** Giờ máy chủ lúc trả lời. */
  now?: string;
}

export type DropState = 'mo' | 'sap-mo' | 'dong' | 'chua-mo';
export const DROP_STATE_LABEL: Record<DropState, string> = { mo: 'Đang mở', 'sap-mo': 'Hẹn giờ mở', dong: 'Đã đóng', 'chua-mo': 'Chưa mở lần nào' };

/** Đợt đang mở hoặc đang hẹn. Mỗi lúc chỉ có một đợt như vậy (SQL 46 đóng đợt cũ khi mở đợt mới). */
export function dropRoundNow(box: Pick<DropBox, 'rounds'>, now = Date.now()): DropRound | null {
  return box.rounds.find((r) => !r.closesAt || Date.parse(r.closesAt) > now) ?? null;
}
export function dropState(box: Pick<DropBox, 'rounds'>, now = Date.now()): DropState {
  const r = dropRoundNow(box, now);
  if (r) return Date.parse(r.opensAt) > now ? 'sap-mo' : 'mo';
  return box.rounds.length ? 'dong' : 'chua-mo';
}

/** Ai đã nộp, ai chưa, tính theo đợt đang mở (hoặc đợt gần nhất đã mở). */
export interface DropRollCall {
  round: DropRound;
  /** Đã nộp trong đợt này; em không còn trong lớp vẫn có mặt. */
  sent: DropWho[];
  /** Chưa nộp đợt này nhưng đã nộp ở đợt trước. */
  earlier: DropWho[];
  missing: { id: string; name: string }[];
  /** Số em phải nộp trong đợt. */
  total: number;
}
/** null = hộp chưa mở đợt nào. `students`: các em của lớp, theo thứ tự muốn hiện. */
export function dropRollCall(box: Pick<DropBox, 'rounds'>, who: DropWho[], students: { id: string; name: string }[], now = Date.now()): DropRollCall | null {
  const round = box.rounds.find((r) => Date.parse(r.opensAt) <= now);
  if (!round) return null;
  const due = students.filter((s) => !round.studentIds.length || round.studentIds.includes(s.id));
  const isDue = new Set(due.map((s) => s.id));
  // Hộp chỉ mở một đợt: mọi bài đều của đợt đó.
  const inRound = (w: DropWho) => box.rounds.length < 2 || w.roundId === round.id;
  const sent = who.filter(inRound);
  const earlier = who.filter((w) => !inRound(w) && isDue.has(w.id));
  const has = new Set([...sent, ...earlier].map((w) => w.id));
  return { round, sent, earlier, missing: due.filter((s) => !has.has(s.id)), total: due.length };
}

/** null = ổn; ngược lại là câu nhắc cho thầy/cô. */
export function dropBoxProblem(b: DropBoxInput): string | null {
  if (!b.title.trim()) return 'Đặt tên cho hộp nộp bài.';
  if (b.title.trim().length > 160) return 'Tên dài quá 160 chữ.';
  if (!b.kinds.length) return 'Chọn ít nhất một loại tệp.';
  if (b.tags.length > DROP_MAX_TAGS) return `Mỗi hộp tối đa ${DROP_MAX_TAGS} nhãn.`;
  return null;
}
export const newDropBox = (classId: string): DropBoxInput => ({ classId, title: '', note: '', subject: null, tags: [], kinds: ['anh', 'pdf', 'am-thanh'], maxFiles: 5, resend: true, archived: false });

/** Một lần nộp, trong kết quả tìm của thầy/cô. */
export interface DropItem {
  id: string; boxId: string; boxTitle: string; subject: string | null; roundId: string | null; classId: string; className: string;
  studentId: string; studentName: string; turn: number; note: string; sentAt: string; files: DropFile[];
}
export interface DropFind {
  /** Tên em, tên hộp, nhãn, lời nhắn, tên tệp; gõ không dấu cũng ra. */
  q?: string; classId?: string; boxId?: string; roundId?: string; studentId?: string; subject?: string; tag?: string; kind?: DropKind;
  /** ISO; to không tính. */
  from?: string; to?: string; limit?: number; offset?: number;
}

export interface MyDropItem { id: string; turn: number; roundId: string | null; note: string; sentAt: string; files: DropFile[] }
export interface MyDropBox {
  id: string; title: string; note: string; subject: string | null; kinds: DropKind[]; maxFiles: number; resend: boolean; teacherName: string | null;
  state: Exclude<DropState, 'chua-mo'>; roundId: string | null; roundName: string; opensAt: string | null; closesAt: string | null; items: MyDropItem[];
}
/** Em còn phải nộp hộp này: đang mở mà đợt này chưa có bài. */
export const dropTodo = (b: MyDropBox): boolean => b.state === 'mo' && !b.items.some((i) => i.roundId === b.roundId);
export const dropCanSend = (b: MyDropBox): boolean => b.state === 'mo' && (b.resend || dropTodo(b));

/** ready false = chưa nối kho Drive; missing = cơ sở dữ liệu chưa chạy SQL 46. */
export interface DropList { ready: boolean; missing?: boolean; boxes: DropBox[] }
export interface MyDrops { ready: boolean; missing?: boolean; boxes: MyDropBox[] }

/** Tệp đã xử lí xong trên máy của em, sẵn sàng gửi. */
export interface DropUpload { kind: DropKind; name: string; mime: string; blob: Blob; /** JPEG nhỏ, base64 (không có đầu data:). */ thumb?: string }
/** Một lượt gửi. Giữ nguyên đối tượng này để gửi tiếp khi mất mạng giữa chừng. */
export interface DropJob { boxId: string; files: DropUpload[]; note: string; itemId?: string; ids?: string[] }

export interface DriveInfo {
  /** Máy chủ đã có mã ứng dụng Google. */
  configured: boolean; connected: boolean; email: string | null; connectedAt?: string | null; lastOkAt?: string | null; lastError?: string | null;
  files: number; bytes: number; /** Tệp chờ bỏ vào thùng rác Drive. */ trash: number; /** Dung lượng tài khoản Google; không có limit = không giới hạn. */ usage?: number; limit?: number;
  /** Ảnh bài làm ngoài Hộp nộp bài (SQL 55): đã sang Drive, đang chuyển, thử nhiều lần chưa được (máy chủ tự thử lại). Không có = máy chủ chưa có phần này. */
  work?: {
    files: number; bytes: number; waiting: number; failed: number; error?: string | null;
    /** SQL 58: bản đã lên Drive mà còn giữ ở Supabase, lần xoá sắp tới (22 giờ ngày cuối tháng), cả kho Supabase đang dùng / được dùng. */
    kept?: number; keptBytes?: number; clearAt?: string; storeUsed?: number; storeRoom?: number;
  };
  missing?: boolean;
}

export interface DropSource {
  // Thầy/cô
  list(classId: string | null, archived: boolean): Promise<DropList>;
  get(id: string): Promise<DropBox & { ready: boolean }>;
  save(b: DropBoxInput): Promise<DropBox>;
  open(id: string, o: { opensAt?: string | null; closesAt?: string | null; studentIds?: string[]; name?: string }): Promise<DropBox>;
  close(id: string): Promise<DropBox>;
  /** Đổi giờ đóng của đợt đang mở; null = mở tới khi đóng tay. */
  until(id: string, closesAt: string | null): Promise<DropBox>;
  remove(id: string): Promise<number>;
  find(f: DropFind): Promise<{ total: number; rows: DropItem[] }>;
  removeItems(ids: string[]): Promise<number>;
  // Học sinh
  mine(): Promise<MyDrops>;
  /** Gửi (hoặc gửi tiếp) một lần nộp. onProgress: 0…1. */
  send(job: DropJob, onProgress?: (part: number) => void): Promise<void>;
  removeMine(itemId: string): Promise<void>;
  // Ai được xem
  file(f: Pick<DropFile, 'id' | 'mime'>): Promise<Blob>;
  // Quản trị
  drive(): Promise<DriveInfo>;
  connectDrive(o: { code?: string; change?: boolean }): Promise<DriveInfo>;
  disconnectDrive(): Promise<DriveInfo>;
  /** true = máy học sinh gửi thẳng được lên Drive; false = đi qua máy chủ OPEN-EDU. */
  testDrive(): Promise<boolean>;
}
