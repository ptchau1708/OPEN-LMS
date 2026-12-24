/**
 * /lti/auth (app giáo viên) — giáo viên chọn bài trong app LTI (Deep Linking). App học sinh chuyển yêu cầu 'dl:' sang
 * đây vì phiên đăng nhập của giáo viên nằm ở app này. Gọi /authorize kèm phiên đăng nhập → tự gửi biểu mẫu tới app.
 * Đang đăng nhập khác tài khoản đã bấm mở (login_hint) → nói rõ và cho đổi: đăng xuất xong màn đăng nhập hiện ngay tại
 * địa chỉ này, đăng nhập đúng tài khoản là ứng dụng mở tiếp.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Profile } from '@openedu/contracts';
import { useLtiAuthorize, useSignOut } from '@openedu/data';
import { Btn, ErrorNote, Loading } from '../../components/common';
import { Brand } from '../../components/Layout';
import { dropAllDrafts } from '../../lib/draft';

const KEEP = ['scope', 'response_type', 'response_mode', 'prompt', 'client_id', 'redirect_uri', 'login_hint', 'lti_message_hint', 'state', 'nonce'];

export default function TeacherLtiAuth({ user }: { user: Profile }) {
  const loc = useLocation();
  const nav = useNavigate();
  const auth = useLtiAuthorize();
  const out = useSignOut();
  const [params] = useState(() => {
    const q = new URLSearchParams(loc.search);
    return Object.fromEntries(KEEP.filter((k) => q.has(k)).map((k) => [k, q.get(k) ?? '']));
  });
  const started = useRef(false);
  const valid = !!params.client_id && !!params.login_hint;
  const wrongUser = valid && params.login_hint !== user.id;
  useEffect(() => {
    if (started.current || !valid || wrongUser) return;
    started.current = true;
    auth.mutate({ params, returnUrl: `${location.origin}/trang-hoc?lop=${encodeURIComponent((params.lti_message_hint ?? '').replace(/^dl:/, ''))}` }, {
      onSuccess: (r) => {
        const f = document.createElement('form');
        f.method = 'POST';
        f.action = r.action;
        for (const [k, v] of Object.entries(r.fields)) { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.appendChild(i); }
        document.body.appendChild(f);
        f.submit();
      },
    });
  }, [params, valid, wrongUser, auth]);
  const back = (kind?: 'primary') => <Btn kind={kind} onClick={() => nav('/trang-hoc')} data-testid="lti-auth-back">Về Trang học</Btn>;

  if (!valid) {
    return <Shell title="Chưa mở được ứng dụng" actions={back('primary')}><p>Thiếu thông tin mở ứng dụng. Thầy/cô mở lại từ mục <strong>Trang học</strong>.</p></Shell>;
  }
  if (wrongUser) {
    return (
      <Shell title="Đang đăng nhập tài khoản khác" testId="lti-auth-wrong-user" actions={<>
        <Btn kind="primary" disabled={out.isPending} onClick={() => out.mutate(undefined, { onSuccess: dropAllDrafts })} data-testid="lti-auth-switch">{out.isPending ? 'Đang đăng xuất…' : 'Đổi tài khoản'}</Btn>
        {back()}
      </>}>
        <p>Máy này đang đăng nhập <strong>{user.name}</strong>{user.username ? <> ({user.username})</> : null}, nhưng ứng dụng được bấm mở từ một tài khoản khác.</p>
        <p className="tc-muted">Bấm <strong>Đổi tài khoản</strong> rồi đăng nhập đúng tài khoản đã bấm mở, ứng dụng sẽ mở tiếp. Muốn dùng tài khoản đang đăng nhập thì về Trang học và mở lại ứng dụng.</p>
        <ErrorNote error={out.error} />
      </Shell>
    );
  }
  if (auth.isError) {
    return (
      <Shell title="Chưa mở được ứng dụng" actions={back('primary')}>
        <div className="tc-alert tc-alert--error" role="alert"><span data-testid="lti-auth-error">{auth.error instanceof Error ? auth.error.message : 'Chưa mở được ứng dụng.'}</span></div>
        <p className="tc-muted">Đang đăng nhập: <strong>{user.name}</strong>. Thầy/cô về Trang học và mở lại ứng dụng.</p>
      </Shell>
    );
  }
  return <div className="tc-app theme-pro tc-center"><Loading label="Đang mở ứng dụng…" /></div>;
}

function Shell({ title, testId, actions, children }: { title: string; testId?: string; actions: ReactNode; children: ReactNode }) {
  return (
    <div className="tc-app theme-pro tc-login">
      <div className="tc-login__card tc-stack" data-testid={testId}>
        <Brand />
        <h1>{title}</h1>
        {children}
        <div className="tc-row tc-wrap">{actions}</div>
      </div>
    </div>
  );
}
