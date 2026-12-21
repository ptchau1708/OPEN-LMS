/**
 * Google Identity Services (luồng "token" trong trình duyệt): tải script lười, xin access token theo phạm vi.
 * Chỉ dùng khi có VITE_GOOGLE_CLIENT_ID. Token chỉ giữ trong bộ nhớ trang (không lưu xuống máy), hết hạn sau ~1 giờ.
 * ⚠ Chưa thử với Google thật.
 */

const GIS_SRC = 'https://accounts.google.com/gsi/client';

interface TokenResponse { access_token?: string; expires_in?: number; error?: string; error_description?: string; scope?: string }
interface TokenClient { requestAccessToken(opts?: { prompt?: string }): void }
interface CodeResponse { code?: string; scope?: string; error?: string; error_description?: string }
interface CodeClient { requestCode(): void }
interface CodeClientConfig {
  client_id: string; scope: string; ux_mode: 'popup'; callback: (r: CodeResponse) => void;
  error_callback?: (e: { type?: string; message?: string }) => void;
  login_hint?: string; include_granted_scopes?: boolean; select_account?: boolean;
}
interface GoogleNs { accounts: { oauth2: {
  initTokenClient(cfg: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type?: string; message?: string }) => void }): TokenClient;
  initCodeClient(cfg: CodeClientConfig): CodeClient;
} } }

export function googleClientId(): string {
  try {
    const v = (import.meta as unknown as { env?: Record<string, unknown> }).env?.VITE_GOOGLE_CLIENT_ID;
    return typeof v === 'string' ? v.trim() : '';
  } catch {
    return '';
  }
}

let loading: Promise<GoogleNs> | null = null;
function loadGis(): Promise<GoogleNs> {
  const w = window as unknown as { google?: GoogleNs };
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google);
  if (!loading) {
    loading = new Promise<GoogleNs>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = GIS_SRC;
      s.async = true;
      s.onload = () => (w.google?.accounts?.oauth2 ? resolve(w.google) : reject(new Error('Không tải được thư viện đăng nhập Google.')));
      s.onerror = () => reject(new Error('Không tải được thư viện đăng nhập Google (mạng chặn accounts.google.com?).'));
      document.head.appendChild(s);
    });
    loading.catch(() => { loading = null; });
  }
  return loading;
}

export interface GoogleToken { token: string; expiresAt: number; scopes: string[] }

/** Mở cửa sổ Google xin quyền; phải gọi từ một lần bấm của người dùng (trình duyệt chặn cửa sổ bật lên nếu không). */
export async function requestGoogleToken(scopes: readonly string[]): Promise<GoogleToken> {
  const clientId = googleClientId();
  if (!clientId) throw new Error('Chưa cấu hình VITE_GOOGLE_CLIENT_ID.');
  const g = await loadGis();
  return new Promise<GoogleToken>((resolve, reject) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: scopes.join(' '),
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error === 'access_denied' ? 'Thầy/cô chưa cho phép OPEN-EDU truy cập Classroom.' : `Google từ chối: ${r.error_description ?? r.error ?? 'không rõ lí do'}`));
        const granted = (r.scope ?? '').split(' ').filter(Boolean);
        const missing = scopes.filter((s) => granted.length && !granted.includes(s));
        if (missing.length) return reject(new Error('Thầy/cô cần đánh dấu đủ các ô quyền trên màn hình Google rồi bấm Tiếp tục.'));
        resolve({ token: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 - 60_000, scopes: [...scopes] });
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'Cửa sổ Google đã bị đóng trước khi xong.' : e.type === 'popup_failed_to_open' ? 'Trình duyệt chặn cửa sổ bật lên. Cho phép cửa sổ bật lên rồi thử lại.' : e.message ?? 'Không đăng nhập được Google.')),
    });
    client.requestAccessToken();
  });
}

function popupError(e: { type?: string; message?: string }): Error {
  return new Error(e.type === 'popup_closed' ? 'Cửa sổ Google đã bị đóng trước khi xong.' : e.type === 'popup_failed_to_open' ? 'Trình duyệt chặn cửa sổ bật lên. Cho phép cửa sổ bật lên rồi thử lại.' : e.message ?? 'Không đăng nhập được Google.');
}

/**
 * Luồng "code" (cửa sổ bật lên): Google trả một mã dùng một lần; máy chủ đổi mã lấy quyền dài hạn (refresh token)
 * — dùng cho Google Tasks (docs/GOOGLE_TASKS.md). loginHint: email Google bắt buộc → Google chọn sẵn đúng tài khoản.
 * Phải gọi từ một lần bấm của người dùng.
 */
export async function requestGoogleCode(scopes: readonly string[], opts: { loginHint?: string } = {}): Promise<string> {
  const clientId = googleClientId();
  if (!clientId) throw new Error('Chưa cấu hình VITE_GOOGLE_CLIENT_ID.');
  const g = await loadGis();
  return new Promise<string>((resolve, reject) => {
    const client = g.accounts.oauth2.initCodeClient({
      client_id: clientId,
      scope: scopes.join(' '),
      ux_mode: 'popup',
      // Không gộp quyền Classroom đã cấp trước đó: máy chủ chỉ giữ đúng quyền xem việc.
      include_granted_scopes: false,
      ...(opts.loginHint ? { login_hint: opts.loginHint } : {}),
      callback: (r) => {
        if (r.error || !r.code) return reject(new Error(r.error === 'access_denied' ? 'Thầy/cô chưa cho phép OPEN-EDU truy cập.' : `Google từ chối: ${r.error_description ?? r.error ?? 'không rõ lí do'}`));
        resolve(r.code);
      },
      error_callback: (e) => reject(popupError(e)),
    });
    client.requestCode();
  });
}

/** Tải sẵn thư viện Google khi trang có nút kết nối — để lúc bấm, cửa sổ Google mở ngay (không bị chặn). */
export function preloadGoogle(): void {
  if (typeof window === 'undefined' || !googleClientId()) return;
  void loadGis().catch(() => undefined);
}
