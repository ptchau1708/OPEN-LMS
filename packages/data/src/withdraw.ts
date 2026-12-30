/** Rút lại / hiện lại ôn thi, đề kiểm tra, bài viết (SQL 54). Bài giảng và gói câu hỏi: withdrawAssignment (SQL 51); hộp nộp bài: cất hộp. */
import type { V2Client } from './supabase/client';

/** Bản ghi sau khi rút (on) hoặc hiện lại. Rút hai lần thì giữ giờ rút đầu. */
export function pulled<T extends { withdrawnAt?: string }>(x: T, on: boolean, now: Date): T {
  const next = { ...x };
  if (!on) delete next.withdrawnAt;
  else next.withdrawnAt ??= now.toISOString();
  return next;
}

export async function callWithdraw(sb: V2Client, kind: 'onthi' | 'exam' | 'work', id: string, on: boolean): Promise<void> {
  const { error } = await sb.rpc('given_withdraw', { p_kind: kind, p_id: id, p_on: on });
  if (!error) return;
  if (error.code === 'PGRST202' || error.code === '42883') throw new Error('Phần này cần chạy tệp SQL 54 trên Supabase trước.');
  if (error.code === '42501' && /[À-ỹ]/.test(error.message)) throw new Error(error.message);
  throw new Error(`${on ? 'Chưa rút được bài' : 'Chưa hiện lại được bài'}. Kiểm tra mạng rồi thử lại.`);
}
