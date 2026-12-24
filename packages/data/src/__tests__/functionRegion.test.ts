import { describe, expect, it } from 'vitest';
import { withFunctionRegion } from '../functionRegion';

const FN = 'https://abc.supabase.co/functions/v1/';

describe('chọn vùng chạy Edge Function', () => {
  it('gắn vùng vào địa chỉ hàm, giữ tham số và đường dẫn con', () => {
    expect(withFunctionRegion(FN + 'grade')).toBe(FN + 'grade?forceFunctionRegion=ap-south-1');
    expect(withFunctionRegion(new URL(FN + 'lti/authorize?a=1'), 'eu-west-1')).toBe(FN + 'lti/authorize?a=1&forceFunctionRegion=eu-west-1');
  });
  it('không đụng địa chỉ khác, vùng đã chọn sẵn, hoặc khi đặt auto', () => {
    for (const u of ['https://abc.supabase.co/rest/v1/lessons', 'http://127.0.0.1:54321/functions/v1/grade', FN + 'grade?forceFunctionRegion=us-east-1']) expect(withFunctionRegion(u)).toBe(u);
    expect(withFunctionRegion(FN + 'grade', 'auto')).toBe(FN + 'grade');
  });
});
