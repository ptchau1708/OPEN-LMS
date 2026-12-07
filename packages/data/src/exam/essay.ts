/**
 * Câu tự luận dài trong đề kiểm tra (GV chấm tay) — kiểm tra, làm sạch (thuần). docs/PHASE6_EXAM.md §7
 */
import { ESSAY_FILE_MAX_BYTES, ESSAY_MAX_FILES, ESSAY_TEXT_MAX, type ExamEssay, type ExamEssayFile, type Item } from '@openedu/contracts';

export const ESSAY_MAX = 5;

export function newEssay(n: number): ExamEssay {
  return { id: `tl${Date.now().toString(36)}${n}`, prompt: '', points: 2, allowText: true, allowFiles: true, lines: 8 };
}

/**
 * Câu tự luận từ một câu "Trả lời viết" (OPEN_RESPONSE) của ngân hàng / đọc hiểu: đề bài, hướng dẫn chấm = đáp án mẫu + ý cần có,
 * số dòng kẻ. `passageTitle`: câu thuộc bài đọc → nhắc tên bài đọc trong đề.
 */
export function essayFromItem(item: Item, n: number, passageTitle?: string): ExamEssay {
  const k = item.type === 'OPEN_RESPONSE' ? item.key : null;
  const p = item.type === 'OPEN_RESPONSE' ? item.payload : {};
  const guide = [k?.sample ? `Đáp án mẫu: ${k.sample}` : '', k?.criteria ? `Ý cần có / cách cho điểm: ${k.criteria}` : '', item.explanation?.trim() ?? '']
    .filter(Boolean).join('\n');
  const img = item.prompt.image && !item.prompt.image.startsWith('emoji:') ? item.prompt.image : undefined;
  return {
    ...newEssay(n),
    prompt: `${passageTitle ? `(Dựa vào bài đọc “${passageTitle}”) ` : ''}${item.prompt.text}`.slice(0, 4000),
    ...(guide ? { guide: guide.slice(0, 4000) } : {}),
    ...(img ? { image: img } : {}),
    points: 1,
    lines: Math.max(3, Math.min(20, (p.lines ?? 3) * 2)),
    allowFiles: false,
  };
}

/** Lỗi cấu hình câu tự luận (tiếng Việt), rỗng = hợp lệ. */
export function essayErrors(essays: ExamEssay[] | undefined): string[] {
  const out: string[] = [];
  const list = essays ?? [];
  if (list.length > ESSAY_MAX) out.push(`Tối đa ${ESSAY_MAX} câu tự luận dài.`);
  list.forEach((e, i) => {
    const n = `Câu tự luận ${i + 1}`;
    if (!e.prompt.trim()) out.push(`${n}: chưa có đề bài.`);
    if (e.prompt.length > 4000) out.push(`${n}: đề bài dài quá 4000 kí tự.`);
    if (!(e.points > 0) || e.points > 10 || Math.abs(e.points * 4 - Math.round(e.points * 4)) > 1e-9) out.push(`${n}: điểm phải từ 0,25 đến 10 (bội 0,25).`);
    if (!e.allowText && !e.allowFiles) out.push(`${n}: cho học sinh gõ bài hoặc tải ảnh / PDF (ít nhất một cách).`);
  });
  return out;
}

/** Câu tự luận gửi xuống máy HS: bỏ hướng dẫn chấm. */
export function publicEssays(essays: ExamEssay[] | undefined): Omit<ExamEssay, 'guide'>[] {
  return (essays ?? []).map(({ guide: _g, ...e }) => { void _g; return e; });
}

export function essayFileKind(type: string, name: string): ExamEssayFile['kind'] | null {
  if (type === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  if (type.startsWith('image/')) return 'image';
  return null;
}

/** Làm sạch bài tự luận của HS; ném lỗi tiếng Việt khi sai. */
export function cleanEssayAnswer(e: Omit<ExamEssay, 'guide'>, a: { text?: string; files: ExamEssayFile[] }): { text?: string; files: ExamEssayFile[] } {
  const text = (a.text ?? '').slice(0, ESSAY_TEXT_MAX);
  const files = (a.files ?? []).filter((f) => f && (f.kind === 'image' || f.kind === 'pdf') && typeof f.url === 'string');
  if (text.trim() && !e.allowText) throw Object.assign(new Error('Câu này chỉ nộp bằng ảnh / PDF.'), { friendly: true });
  if (files.length && !e.allowFiles) throw Object.assign(new Error('Câu này chỉ gõ bài trên máy.'), { friendly: true });
  if (files.length > ESSAY_MAX_FILES) throw Object.assign(new Error(`Mỗi câu tối đa ${ESSAY_MAX_FILES} tệp.`), { friendly: true });
  if (files.some((f) => f.bytes > ESSAY_FILE_MAX_BYTES)) throw Object.assign(new Error('Mỗi tệp tối đa 10 MB.'), { friendly: true });
  return { ...(text.trim() ? { text } : {}), files: files.map((f) => ({ ...(f.path ? { path: f.path } : {}), url: f.url, name: String(f.name).slice(0, 120), kind: f.kind, bytes: Math.max(0, Math.round(f.bytes)) })) };
}

/** Điểm GV cho câu tự luận: 0..điểm câu, bội 0,25. */
export function cleanEssayPoints(points: number, max: number): number {
  if (!Number.isFinite(points)) throw Object.assign(new Error('Điểm không hợp lệ.'), { friendly: true });
  const p = Math.round(points * 4) / 4;
  if (p < 0 || p > max + 1e-9) throw Object.assign(new Error(`Điểm câu này từ 0 đến ${String(max).replace('.', ',')}.`), { friendly: true });
  return p;
}
