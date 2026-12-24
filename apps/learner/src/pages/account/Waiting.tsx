/** Màn chờ: tài khoản tự đăng kí chưa được quản trị duyệt (hoặc bị từ chối), hay tài khoản đang bị khoá. App không hiện gì khác — xem App.tsx. */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Profile } from '@openedu/contracts';
import { useApprovalWatch, useSignOut } from '@openedu/data';
import { Button, Icon, Mascot } from '@openedu/ui';

const ROLE = { teacher: 'giáo viên', parent: 'phụ huynh', student: 'học sinh' } as const;

export default function Waiting({ me }: { me: Profile }) {
  const nav = useNavigate();
  const out = useSignOut();
  const { check, checking } = useApprovalWatch();
  const [asked, setAsked] = useState(false);
  const a = me.approval;
  const locked = a?.status === 'locked';
  const rejected = locked || a?.status === 'rejected';
  const recheck = async () => {
    const p = await check();
    if (p && !p.approval) nav('/', { replace: true });
    else setAsked(true);
  };
  return (
    <div className="ln-state" data-testid={locked ? 'account-locked' : rejected ? 'approval-rejected' : 'approval-pending'}>
      <Mascot id="nghe" mood={rejected ? 'sad' : 'wave'} size={130} title="" />
      <h1 className="ln-state__title">{locked ? 'Tài khoản đang bị khoá' : rejected ? 'Đăng kí chưa được chấp nhận' : 'Đang chờ quản trị duyệt'}</h1>
      <p className="ln-state__text">
        {locked
          ? <>Quản trị trường đã khoá tài khoản <strong>{me.name}</strong>.{a?.reason ? <> Lí do: “{a.reason}”.</> : null} Nếu có nhầm lẫn, xin liên hệ nhà trường.</>
          : rejected
          ? <>Quản trị trường chưa duyệt tài khoản <strong>{me.name}</strong>.{a?.reason ? <> Lí do: “{a.reason}”</> : null} Nếu có nhầm lẫn, xin liên hệ nhà trường.</>
          : <>Tài khoản <strong>{me.name}</strong> ({ROLE[a?.wantRole ?? 'student']}) đã gửi tới quản trị trường. Duyệt xong là dùng được ngay, trang này tự mở.</>}
      </p>
      {asked && !checking && (locked || !rejected) ? <p className="ln-state__text" role="status">{locked ? 'Tài khoản vẫn đang bị khoá.' : 'Chưa được duyệt. Lát nữa quay lại nhé.'}</p> : null}
      <div className="ln-row ln-row--center">
        <Button size="lg" onClick={() => void recheck()} disabled={checking} icon={<Icon name="retry" size={24} />} data-testid="approval-check">{checking ? 'Đang xem…' : 'Kiểm tra lại'}</Button>
        <Button size="lg" variant="secondary" onClick={() => out.mutate(undefined, { onSuccess: () => nav('/dang-nhap', { replace: true }) })} data-testid="approval-signout">Đăng xuất</Button>
      </div>
    </div>
  );
}
