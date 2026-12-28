/** Xoá học sinh khỏi lớp và đưa trở lại (docs/QUAN_LI_TAI_KHOAN.md, SQL 49). Tài khoản, bài đã làm, sao của em giữ nguyên. */
import type { RemovedStudent } from '@openedu/contracts';
import { useRemoveFromClass, useRestoreToClass } from '@openedu/data';
import { Btn, Dialog, ErrorNote } from '../../components/common';

type ClassRef = { id: string; name: string };
type Who = { id: string; name: string };

export function RemoveStudentsDialog({ cls, who, admin, onClose, onDone }: { cls: ClassRef; who: Who[]; admin: boolean; onClose: () => void; onDone: (who: Who[]) => void }) {
  const remove = useRemoveFromClass();
  const one = who.length === 1;
  const em = one ? 'Em' : 'Các em';
  return (
    <Dialog open onClose={onClose} title={one ? `Xoá ${who[0].name} khỏi lớp ${cls.name}?` : `Xoá ${who.length} em khỏi lớp ${cls.name}?`}
      footer={<><Btn onClick={onClose}>Hủy</Btn><Btn kind="danger" icon="trash" disabled={remove.isPending} data-testid="remove-go"
        onClick={() => remove.mutate({ classId: cls.id, studentIds: who.map((w) => w.id) }, { onSuccess: () => onDone(who) })}>{remove.isPending ? 'Đang xoá…' : one ? 'Xoá khỏi lớp' : `Xoá ${who.length} em`}</Btn></>}>
      <div className="tc-stack">
        <ErrorNote error={remove.error} />
        {one ? null : <div className="tc-chips lv-names">{who.map((w) => <span key={w.id} className="tc-chip">{w.name}</span>)}</div>}
        <p>{em} không còn trong danh sách, tổ và bài giao của lớp. Tài khoản, bài đã làm, sao vẫn giữ.</p>
        <p className="tc-muted tc-small">Xoá nhầm thì bấm <strong>Hoàn tác</strong>, hoặc mở <strong>Đã xoá</strong> ở đầu danh sách để đưa em trở lại. {em} vẫn đăng nhập được;{' '}
          {admin ? 'muốn khoá hẳn thì vào Quản trị → Tài khoản → Sửa.' : 'muốn khoá hẳn tài khoản thì nhờ quản trị.'}</p>
      </div>
    </Dialog>
  );
}

export function RemovedStudentsDialog({ cls, list, onClose, onBack }: { cls: ClassRef; list: RemovedStudent[]; onClose: () => void; onBack: (rows: { id: string; teamId?: string }[]) => void }) {
  const restore = useRestoreToClass();
  return (
    <Dialog open onClose={onClose} title={`Học sinh đã xoá khỏi lớp ${cls.name}`} footer={<Btn onClick={onClose}>Đóng</Btn>}>
      <div className="tc-stack">
        <ErrorNote error={restore.error} />
        {list.length ? (
          <ul className="lv-removed">
            {list.map((r) => (
              <li key={r.id}>
                <span><strong>{r.name}</strong><small className="tc-muted">{r.username ? `${r.username} · ` : ''}xoá ngày {new Date(r.removedAt).toLocaleDateString('vi-VN')}{r.byName ? ` · ${r.byName}` : ''}</small></span>
                <Btn size="sm" icon="retry" disabled={restore.isPending} aria-label={`Đưa ${r.name} trở lại lớp`} data-testid="removed-back"
                  onClick={() => restore.mutate({ classId: cls.id, studentIds: [r.id] }, { onSuccess: onBack })}>Đưa trở lại</Btn>
              </li>
            ))}
          </ul>
        ) : <p className="tc-muted">Không còn em nào trong danh sách đã xoá.</p>}
        <p className="tc-muted tc-small">Em đã được xếp vào lớp khác thì không hiện ở đây.</p>
      </div>
    </Dialog>
  );
}
