import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { DROP_STATE_LABEL, dropRoundNow, dropState, type DropBox, type DropFile, type DropItem, type DropList, type Profile } from '@openedu/contracts';
import { dropNow } from '@openedu/data';
import { Icon, type IconName } from '@openedu/ui';
import { cx, fmtDateTime } from '../../lib/format';

/** Giờ máy chủ; trang tự vẽ lại 20 giây một lần để chữ "còn 12 phút", "đã đóng" luôn đúng. */
export function useNow(ms = 20_000): number {
  const [, tick] = useState(0);
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), ms); return () => window.clearInterval(t); }, [ms]);
  return dropNow();
}

export function leftText(ms: number): string {
  const m = Math.ceil(ms / 60_000);
  if (m <= 1) return 'dưới 1 phút';
  if (m < 60) return `${m} phút`;
  if (m < 48 * 60) return `${Math.round(m / 60)} giờ`;
  return `${Math.round(m / 1440)} ngày`;
}

/** "Đang mở · đóng lúc 20:00 · 26/12 (còn 3 giờ)" */
export function stateText(box: Pick<DropBox, 'rounds'>, now: number): string {
  const r = dropRoundNow(box, now);
  const st = dropState(box, now);
  if (st === 'sap-mo') return `mở lúc ${fmtDateTime(r!.opensAt)}${r!.closesAt ? `, đóng lúc ${fmtDateTime(r!.closesAt)}` : ''}`;
  if (st === 'mo') return r!.closesAt ? `đóng lúc ${fmtDateTime(r!.closesAt)} (còn ${leftText(Date.parse(r!.closesAt) - now)})` : 'tới khi thầy/cô đóng';
  if (st === 'dong') return `đóng từ ${fmtDateTime(box.rounds[0].closesAt!)}`;
  return 'học sinh chưa thấy hộp này';
}
export function StateChip({ box, now }: { box: Pick<DropBox, 'rounds' | 'archived'>; now: number }) {
  if (box.archived) return <span className="tc-chip tc-chip--warn" data-testid="nb-state">Đã rút</span>;
  const st = dropState(box, now);
  return <span className={cx('tc-chip', st === 'mo' && 'tc-chip--ok', st === 'sap-mo' && 'tc-chip--warn')} data-testid="nb-state">{DROP_STATE_LABEL[st]}</span>;
}

const KIND_ICON: Record<DropFile['kind'], IconName> = { anh: 'image', pdf: 'scroll', 'am-thanh': 'speaker' };
/** Ô xem nhanh một lần nộp: ảnh đầu tiên, hoặc biểu tượng loại tệp. */
export function Thumb({ files }: { files: DropFile[] }) {
  const f = files.find((x) => x.thumb) ?? files[0];
  return (
    <span className="nb-thumb">
      {f?.thumb ? <img src={f.thumb} alt="" loading="lazy" /> : <Icon name={f ? KIND_ICON[f.kind] : 'image'} size={34} />}
      {files.length > 1 ? <em>{files.length} tệp</em> : f && f.kind !== 'anh' ? <em>{f.kind === 'pdf' ? 'PDF' : 'Âm thanh'}</em> : null}
    </span>
  );
}
export const itemTitle = (i: DropItem) => `${i.studentName}${i.turn > 1 ? ` · lần ${i.turn}` : ''}`;

/** Chưa chạy SQL 46, hoặc chưa nối kho: nói rõ thiếu gì và ai làm. */
export function NotReady({ list, user }: { list: Pick<DropList, 'ready' | 'missing'>; user: Profile }) {
  if (list.ready) return null;
  return (
    <div className="tc-alert tc-alert--warn" role="status" data-testid="nb-not-ready">
      {list.missing ? <span>Cơ sở dữ liệu chưa có phần nộp bài. Quản trị cần chạy tệp <b>SQL 46</b> trên Supabase.</span>
        : user.role === 'admin' ? <span>Chưa nối Google Drive nên học sinh chưa gửi được bài. Vào <Link to="/quan-tri/luu-tru">Quản trị → Lưu trữ</Link> để nối.</span>
          : <span>Trường chưa nối Google Drive nên học sinh chưa gửi được bài. Nhờ quản trị vào <b>Quản trị → Lưu trữ</b> để nối. Thầy/cô vẫn tạo hộp trước được.</span>}
    </div>
  );
}
