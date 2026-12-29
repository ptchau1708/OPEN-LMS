/** Thêm học sinh vào một lớp bằng cách dán danh sách họ tên (dùng ở trang Lớp học và Quản trị → Tài khoản). */
import { useMemo, useState, type ReactNode } from 'react';
import type { AccountSlip } from '@openedu/contracts';
import { generateStudentAccounts, parseNameList, useBulkCreateStudents } from '@openedu/data';
import { Btn, Dialog, ErrorNote, Field } from '../../components/common';
import '../../styles/admin.css';

const MAX = 60;

export function AddStudentsDialog({ cls, count, taken, fromFile, onClose, onDone }: {
  cls: { id: string; name: string };
  /** Số học sinh đang có (để dự kiến tên đăng nhập). */
  count: number;
  /** Mọi tên đăng nhập đã dùng. */
  taken: string[];
  /** Đường sang nhập bằng tệp Excel. */
  fromFile?: ReactNode;
  onClose: () => void;
  onDone: (slips: AccountSlip[]) => void;
}) {
  const bulk = useBulkCreateStudents();
  const [paste, setPaste] = useState('');
  const names = useMemo(() => parseNameList(paste), [paste]);
  const preview = useMemo(() => generateStudentAccounts(names, cls.name, taken, count + 1), [names, cls.name, taken, count]);
  // Họ tên đầy đủ gần như luôn từ hai chữ: nhiều dòng một chữ là dán thiếu cột họ đệm.
  const single = names.filter((n) => !n.includes(' ')).length;
  return (
    <Dialog open onClose={onClose} title={`Thêm học sinh vào lớp ${cls.name}`} wide
      footer={<>
        <Btn onClick={onClose}>Hủy</Btn>
        <Btn kind="primary" icon="plus" disabled={!names.length || names.length > MAX || bulk.isPending} onClick={() => bulk.mutate({ classId: cls.id, names }, { onSuccess: onDone })} data-testid="add-students-go">{bulk.isPending ? 'Đang tạo…' : names.length ? `Tạo ${names.length} tài khoản` : 'Tạo tài khoản'}</Btn>
      </>}>
      <div className="tc-stack">
        <ErrorNote error={bulk.error} />
        <Field label="Dán danh sách họ tên, mỗi dòng một em" help="Chép thẳng từ Excel hoặc Word: số thứ tự, mã, ngày sinh và dòng tiêu đề tự bỏ; “Họ đệm” và “Tên” ở hai cột tự ghép lại. Mật khẩu tự tạo, chỉ hiện một lần trên phiếu.">
          <textarea className="tc-input ad-paste" rows={8} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Nguyễn Minh An\nTrần Bảo Ngọc\nLê Đức Anh'} data-testid="add-students-paste" />
        </Field>
        {fromFile ? <p className="tc-small tc-muted">{fromFile}</p> : null}
        {paste.trim() && !names.length ? (
          <div className="tc-alert tc-alert--error" role="alert" data-testid="add-students-none"><span>Chưa nhận ra họ tên nào trong phần vừa dán. Thầy/cô chỉ chép cột họ tên rồi dán lại, mỗi dòng một em.</span></div>
        ) : null}
        {names.length > MAX ? <div className="tc-alert tc-alert--error" role="alert"><span>Có {names.length} dòng. Mỗi lần thêm tối đa {MAX} em, thầy/cô chia làm nhiều lần.</span></div> : null}
        {names.length >= 3 && single > names.length / 2 ? <div className="tc-alert tc-alert--warn" role="status" data-testid="add-students-short"><span>Phần lớn các dòng chỉ có một chữ. Có thể thầy/cô chép thiếu cột họ đệm.</span></div> : null}
        {preview.length ? (
          <div className="ad-preview">
            <p className="tc-muted">{preview.length} em · tên đăng nhập dự kiến:</p>
            <div className="tc-chips">{preview.map((a) => <span key={a.username} className="tc-chip">{a.name} → <strong>{a.username}</strong></span>)}</div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
