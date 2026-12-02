/**
 * Lỗi khi gọi Edge Function → câu báo tiếng Việt.
 * - FunctionsHttpError (máy chủ trả lỗi): câu tiếng Việt nằm trong body { error }.
 * - FunctionsFetchError (không tới được máy chủ: mất mạng, hoặc trình duyệt chặn vì CORS_ORIGINS thiếu địa chỉ app):
 *   nói rõ là bài đã lưu, không bảo em "kiểm tra mạng" khi máy vẫn có mạng.
 */
export interface FnErrorText {
  /** Máy chủ trả lỗi nhưng không có câu tiếng Việt. */
  fallback: string;
  /** Máy đang mất mạng. */
  offline: string;
  /** Có mạng nhưng không tới được máy chủ. */
  unreachable: string;
}

export const SUBMIT_TEXT: FnErrorText = {
  fallback: 'Chưa nộp được bài. Em bấm Nộp bài lần nữa nhé.',
  offline: 'Máy em đang mất mạng. Các câu đã làm vẫn được lưu; có mạng lại em bấm Nộp bài nhé.',
  unreachable: 'Chưa kết nối được máy chấm bài. Các câu đã làm vẫn được lưu; em đợi một lát rồi bấm Nộp bài, nếu vẫn lỗi em báo thầy/cô nhé.',
};

const VI = /[à-ỹ]/i;

export async function fnErrorText(error: unknown, t: FnErrorText): Promise<string> {
  const e = error as { name?: string; message?: string; context?: unknown } | null;
  if (e?.name === 'FunctionsFetchError') {
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    return online ? t.unreachable : t.offline;
  }
  const ctx = e?.context as { json?: () => Promise<unknown>; clone?: () => { json: () => Promise<unknown> } } | undefined;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = (await (ctx.clone ? ctx.clone().json() : ctx.json())) as { error?: unknown } | null;
      const msg = typeof body?.error === 'string' ? body.error : '';
      if (msg && VI.test(msg)) return msg;
    } catch { /* body không phải JSON */ }
  }
  return e?.message && VI.test(e.message) ? e.message : t.fallback;
}

/** Ném lỗi "thân thiện" (UI hiện nguyên câu). */
export async function fnError(error: unknown, t: FnErrorText): Promise<Error> {
  return Object.assign(new Error(await fnErrorText(error, t)), { friendly: true });
}
