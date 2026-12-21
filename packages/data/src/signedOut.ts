/**
 * Bỏ dữ liệu của người vừa thoát khỏi bộ nhớ đệm và báo cho App vẽ lại màn hình đăng nhập.
 *
 * Đặt "me" = null TRÊN truy vấn đang có (App đang theo dõi nó nên vẽ lại ngay), rồi bỏ các truy vấn khác.
 * KHÔNG dùng qc.clear(): nó bỏ truy vấn cũ mà không báo người theo dõi → App giữ hồ sơ cũ, giao diện còn nguyên
 * và mọi trang mở sau đó bị máy chủ từ chối (lỗi "không đăng xuất được" ở app giáo viên, 12/2026).
 */
import type { QueryClient } from '@tanstack/react-query';

export const ME_KEY = ['me'] as const;

export function dropSession(qc: QueryClient): void {
  qc.setQueryData(ME_KEY, null);
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== ME_KEY[0] });
}

/**
 * fetch cho Supabase client: Edge Function trả 401 thì hỏi lại máy chủ phiên còn sống không (verify = auth.getUser()).
 * Phiên đã bị thu hồi ở máy khác → thư viện tự bỏ phiên và báo SIGNED_OUT → app về màn hình đăng nhập, thay vì báo
 * "Phiên đăng nhập đã hết hạn" mãi trong khi giao diện vẫn như đang đăng nhập. Nhiều 401 cùng lúc chỉ hỏi một lần.
 */
export function makeSessionFetch(base: () => typeof fetch, verify: () => Promise<unknown>): typeof fetch {
  let checking = false;
  return async (input, init) => {
    const res = await base()(input, init);
    if (res.status === 401 && !checking && urlOf(input).includes('/functions/v1/')) {
      checking = true;
      void verify().catch(() => undefined).finally(() => { checking = false; });
    }
    return res;
  };
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}
