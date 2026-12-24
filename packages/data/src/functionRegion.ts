/**
 * Cho Edge Function chạy ở cùng vùng với cơ sở dữ liệu.
 *
 * Mặc định Supabase chạy hàm ở vùng gần người gọi (từ Việt Nam là Seoul), trong khi mỗi lần gọi hàm phải hỏi cơ sở dữ
 * liệu nhiều lượt nối tiếp: hàm ở xa cơ sở dữ liệu thì mỗi lượt mất vài trăm mili giây. Chọn vùng bằng tham số trên địa
 * chỉ (?forceFunctionRegion=…) chứ không bằng header x-region, vì header lạ làm trình duyệt phải hỏi CORS trước.
 * docs/TOC_DO.md
 */
export const DEFAULT_FUNCTION_REGION = 'ap-south-1';

/** region 'auto' = để Supabase tự chọn. Địa chỉ không phải Edge Function trên supabase.co thì giữ nguyên. */
export function withFunctionRegion(input: RequestInfo | URL, region: string = DEFAULT_FUNCTION_REGION): RequestInfo | URL {
  if (region === 'auto' || (typeof input !== 'string' && !(input instanceof URL))) return input;
  const s = String(input);
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1\//i.test(s)) return input;
  const u = new URL(s);
  if (!u.searchParams.has('forceFunctionRegion')) u.searchParams.set('forceFunctionRegion', region);
  return u.href;
}
