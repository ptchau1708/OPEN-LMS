/** Tài khoản tự đăng kí đang chờ quản trị duyệt (docs/DUYET_TAI_KHOAN.md): đăng nhập ở app GV cũng chỉ thấy màn này. */
import { useState } from 'react';
import type { Profile } from '@openedu/contracts';
import { useApprovalWatch, useSignOut } from '@openedu/data';
import { Btn } from '../components/common';
import { Brand } from '../components/Layout';

export default function Waiting({ user }: { user: Profile }) {
  const out = useSignOut();
  const { check, checking } = useApprovalWatch();
  const [asked, setAsked] = useState(false);
  const a = user.approval;
  const rejected = a?.status === 'rejected';
  return (
    <div className="tc-app theme-pro tc-login">
      <div className="tc-login__card tc-stack" data-testid={rejected ? 'approval-rejected' : 'approval-pending'}>
        <Brand />
        <h1>{rejected ? 'Đăng kí chưa được chấp nhận' : 'Đang chờ quản trị duyệt'}</h1>
        {rejected ? (
          <p>Quản trị trường chưa duyệt tài khoản <strong>{user.name}</strong>.{a?.reason ? <> Lí do: “{a.reason}”</> : null} Nếu có nhầm lẫn, xin liên hệ nhà trường.</p>
        ) : (
          <p>Tài khoản <strong>{user.name}</strong> đã gửi tới quản trị trường. Duyệt xong là dùng được ngay, trang này tự mở.</p>
        )}
        {asked && !checking && !rejected ? <p className="tc-muted" role="status">Chưa được duyệt. Lát nữa thầy/cô quay lại nhé.</p> : null}
        <div className="tc-row tc-wrap">
          <Btn kind="primary" icon="retry" disabled={checking} onClick={() => void check().then((p) => setAsked(!!p?.approval))} data-testid="approval-check">{checking ? 'Đang xem…' : 'Kiểm tra lại'}</Btn>
          <Btn onClick={() => out.mutate()} data-testid="approval-signout">Đăng xuất</Btn>
        </div>
      </div>
    </div>
  );
}
