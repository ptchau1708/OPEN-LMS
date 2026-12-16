import {
  cleanPeerNote, cleanPeerRating, FLUENCY_KEEP_AUDIO, fluencyRate, type FluencyRead, type FluencyRating, type MainIdeaAnswer, type PassageVersion, type PeerReview, type ReadingNote,
} from '@openedu/contracts';

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0) || 0;
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
const scale = (v: unknown): 1 | 2 | 3 | undefined => ([1, 2, 3].includes(Number(v)) ? (Number(v) as 1 | 2 | 3) : undefined);
/** 'simple' | 'mid' | 'full' (giá trị lạ → 'full'). */
export const versionOf = (v: unknown): PassageVersion => (v === 'simple' || v === 'mid' ? v : 'full');
/** Bạn nghe chấm (SQL 37 › peer_id / peer_rating / peer_note). */
export function peerOf(r: Row): PeerReview | undefined {
  const id = str(r.peerId);
  const rating = cleanPeerRating(r.peerRating);
  if (!id || !rating) return undefined;
  const note = cleanPeerNote(r.peerNote);
  return { id, ...(str(r.peerName) ? { name: str(r.peerName) } : {}), rating, ...(note ? { note } : {}) };
}

/** Đuôi tệp + kiểu nội dung (bỏ tham số ;codecs=… — kho chỉ nhận kiểu gốc). */
export function audioKind(type: string): { ext: string; contentType: string } {
  const t = (type || 'audio/webm').split(';')[0]!.trim().toLowerCase();
  const ext = t.includes('ogg') ? 'ogg' : t.includes('mp4') || t.includes('m4a') || t.includes('aac') ? 'm4a' : t.includes('mpeg') ? 'mp3' : t.includes('wav') ? 'wav' : 'webm';
  return { ext, contentType: t.startsWith('audio/') ? t : 'audio/webm' };
}
export const AUDIO_MAX_BYTES = 10 * 1024 * 1024;
export { FLUENCY_KEEP_AUDIO };

export function fluencyOf(r: Row): FluencyRead {
  const seconds = num(r.seconds);
  const syllables = num(r.syllables);
  const errors = r.errors === null || r.errors === undefined ? undefined : num(r.errors);
  const rating = (r.rating ?? {}) as Row;
  const rt: FluencyRating = { ...(scale(rating.ngat) ? { ngat: scale(rating.ngat) } : {}), ...(scale(rating.cam) ? { cam: scale(rating.cam) } : {}) };
  return {
    id: String(r.id), studentId: String(r.studentId ?? ''), ...(str(r.studentName) ? { studentName: str(r.studentName) } : {}),
    passageId: String(r.passageId ?? ''), ...(str(r.passageTitle) ? { passageTitle: str(r.passageTitle) } : {}),
    ...([1, 2, 3, 4, 5].includes(Number(r.grade)) ? { grade: Number(r.grade) as FluencyRead['grade'] } : {}),
    ...(str(r.assignmentId) ? { assignmentId: str(r.assignmentId) } : {}),
    version: versionOf(r.version), seconds, syllables, rate: r.rate !== undefined ? num(r.rate) : fluencyRate(syllables, seconds),
    ...(str(r.audioPath) ? { audioPath: str(r.audioPath) } : {}), ...(str(r.audioUrl) ? { audioUrl: str(r.audioUrl) } : {}),
    ...(scale(r.self) ? { self: scale(r.self) } : {}),
    ...(errors !== undefined ? { errors, correctRate: r.correctRate !== undefined ? num(r.correctRate) : fluencyRate(Math.max(0, syllables - errors), seconds) } : {}),
    ...(Object.keys(rt).length ? { rating: rt } : {}), ...(str(r.comment) ? { comment: str(r.comment) } : {}),
    ...(str(r.gradedAt) ? { gradedAt: str(r.gradedAt) } : {}), ...(peerOf(r) ? { peer: peerOf(r) } : {}), createdAt: String(r.createdAt ?? new Date().toISOString()),
  };
}

export function noteOf(r: Row | null | undefined): ReadingNote | null {
  if (!r || typeof r !== 'object' || !r.passageId) return null;
  const mi: Record<string, MainIdeaAnswer> = {};
  for (const [k, v] of Object.entries((r.mainIdeas ?? {}) as Row)) {
    const x = (v ?? {}) as Row;
    mi[k] = { ...(str(x.pick) ? { pick: str(x.pick) } : {}), ...(typeof x.ok === 'boolean' ? { ok: x.ok } : {}), ...(str(x.text) ? { text: str(x.text) } : {}) };
  }
  const org = r.organizer as Row | undefined;
  return {
    studentId: String(r.studentId ?? ''), ...(str(r.studentName) ? { studentName: str(r.studentName) } : {}), passageId: String(r.passageId),
    ...(str(r.assignmentId) ? { assignmentId: str(r.assignmentId) } : {}), version: versionOf(r.version),
    ...(str(r.prediction) ? { prediction: str(r.prediction) } : {}),
    ...(['dung', 'gan', 'khac'].includes(String(r.predictCheck)) ? { predictCheck: r.predictCheck as ReadingNote['predictCheck'] } : {}),
    ...(Object.keys(mi).length ? { mainIdeas: mi } : {}),
    ...(org && typeof org === 'object' ? { organizer: { correct: num(org.correct), total: num(org.total), tries: Math.max(1, num(org.tries)) } } : {}),
    ...(str(r.ownQuestion) ? { ownQuestion: str(r.ownQuestion) } : {}), ...(str(r.updatedAt) ? { updatedAt: str(r.updatedAt) } : {}),
  };
}
