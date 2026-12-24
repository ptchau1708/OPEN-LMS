/** Supabase trả tối đa 1000 dòng mỗi lần hỏi, xin nhiều hơn cũng bị cắt mà không báo → đọc nối từng trang. */
export const PAGE_ROWS = 1000;

interface Page<E> { data: unknown; error: E | null }

/**
 * Đọc tới `max` dòng. Câu hỏi phải có thứ tự không trùng (thêm khóa chính vào cuối .order) để các trang không lặp / sót dòng.
 * readRows(200, (a, b) => q.range(a, b))
 */
export async function readRows<E>(max: number, page: (from: number, to: number) => PromiseLike<Page<E>>): Promise<{ data: Record<string, unknown>[]; error: E | null }> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; from < max; from += PAGE_ROWS) {
    const to = Math.min(from + PAGE_ROWS, max) - 1;
    const { data, error } = await page(from, to);
    if (error) return { data: out, error };
    const rows = (data ?? []) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < to - from + 1) break;
  }
  return { data: out, error: null };
}
