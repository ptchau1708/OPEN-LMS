import { Children, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { Icon, Mascot, type IconName } from '@openedu/ui';
import { navFor, tint } from '../lib/nav';
import type { MascotId } from '@openedu/contracts';
import { isChunkLoadError } from '@openedu/data';
import { cx } from '../lib/format';

export function Btn({ kind = 'default', icon, children, className, size, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'default' | 'primary' | 'ghost' | 'danger'; icon?: IconName; size?: 'sm' | 'lg' }) {
  return (
    <button type="button" className={cx('tc-btn', `tc-btn--${kind}`, size && `tc-btn--${size}`, !children && 'tc-btn--icon', className)} {...rest}>
      {icon ? <Icon name={icon} size={size === 'lg' ? 22 : 18} /> : null}
      {children ? <span>{children}</span> : null}
    </button>
  );
}

/** Các hộp thoại đang mở, hộp trên cùng ở cuối: phím Esc chỉ đóng hộp đó. */
const openDialogs: object[] = [];

export function Dialog({ open, onClose, title, children, footer, wide, full }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean; full?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const me = {};
    openDialogs.push(me);
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && openDialogs[openDialogs.length - 1] === me) close.current(); };
    document.addEventListener('keydown', k);
    ref.current?.querySelector<HTMLElement>('input, textarea, select, button.tc-btn--primary')?.focus();
    return () => { document.removeEventListener('keydown', k); openDialogs.splice(openDialogs.indexOf(me), 1); };
  }, [open]);
  if (!open) return null;
  return (
    <div className="tc-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className={cx('tc-dialog', wide && 'tc-dialog--wide', full && 'tc-dialog--full')} role="dialog" aria-modal="true" aria-label={title}>
        <header className="tc-dialog__head">
          <h2>{title}</h2>
          <Btn kind="ghost" icon="close" aria-label="Đóng" onClick={onClose} />
        </header>
        <div className="tc-dialog__body">{children}</div>
        {footer ? <footer className="tc-dialog__foot">{footer}</footer> : null}
      </div>
    </div>
  );
}

/** Xác nhận ngay trên trang (không dùng window.confirm). */
export function ConfirmBar({ text, confirmLabel = 'Xóa', onConfirm, onCancel, busy }: { text: string; confirmLabel?: string; onConfirm: () => void; onCancel: () => void; busy?: boolean }) {
  return (
    <div className="tc-confirm" role="alertdialog" aria-label={text}>
      <span>{text}</span>
      <span className="tc-row">
        <Btn size="sm" onClick={onCancel}>Hủy</Btn>
        <Btn size="sm" kind="danger" onClick={onConfirm} disabled={busy}>{confirmLabel}</Btn>
      </span>
    </div>
  );
}

/** Câu giải thích có chữ đậm, đường dẫn xen giữa thì bọc lại để chữ chạy liền một dòng. */
export function Empty({ icon = 'book', title, children }: { icon?: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="tc-empty">
      <Icon name={icon} size={32} />
      <strong>{title}</strong>
      {Children.toArray(children).some((c) => typeof c === 'string') ? <div>{children}</div> : children}
    </div>
  );
}

export function Loading({ label = 'Đang tải…' }: { label?: string }) {
  return <div className="tc-loading" role="status"><span className="tc-spin" aria-hidden="true" />{label}</div>;
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : String(error);
  // App vừa có bản mới, trang đang mở bản cũ → tải lại trang (thử lại không chữa được).
  if (isChunkLoadError(error)) {
    return (
      <div className="tc-alert tc-alert--error" role="alert" data-testid="stale-app">
        <span>Ứng dụng vừa được cập nhật — thầy/cô tải lại trang để dùng bản mới.</span>
        <Btn size="sm" onClick={() => window.location.reload()}>Tải lại</Btn>
      </div>
    );
  }
  return (
    <div className="tc-alert tc-alert--error" role="alert">
      <span>{msg}</span>
      {onRetry ? <Btn size="sm" onClick={onRetry}>Thử lại</Btn> : null}
    </div>
  );
}

export function Avatar({ mascot, color, size = 32, title }: { mascot: MascotId; color?: string; size?: number; title?: string }) {
  return (
    <span className="tc-avatar" style={{ width: size, height: size, background: color }} title={title}>
      <Mascot id={mascot} size={size * 0.92} title={title ?? ''} />
    </span>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label, size }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string; size?: 'lg' }) {
  return (
    <div className={cx('tc-seg', size && 'tc-seg--lg')} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Field({ label, children, help }: { label: string; children: ReactNode; help?: ReactNode }) {
  return (
    <label className="tc-field">
      <span className="tc-field__label">{label}</span>
      {children}
      {help ? <span className="tc-field__help">{help}</span> : null}
    </label>
  );
}

/** Nhóm nút (Seg, chip…) có nhãn — không bọc <label> để nhãn không lẫn vào tên nút. */
export function GroupField({ label, help, children }: { label: string; help?: ReactNode; children: ReactNode }) {
  return (
    <div className="tc-field" role="group" aria-label={label}>
      <span className="tc-field__label">{label}</span>
      {children}
      {help ? <span className="tc-field__help">{help}</span> : null}
    </div>
  );
}

const DOW = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
/** "2026-12-22T20:00" → "Thứ Ba, 22/12/2026 · 20:00" (không phụ thuộc ngôn ngữ của trình duyệt). */
export function dateText(value: string): string {
  const d = new Date(value.length === 10 ? `${value}T00:00` : value);
  if (!value || Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${DOW[d.getDay()]}, ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}${value.length > 10 ? ` · ${p(d.getHours())}:${p(d.getMinutes())}` : ''}`;
}
/** Ô chọn ngày (giờ) kèm dòng ngày viết đầy đủ: ô của trình duyệt tiếng Anh hiện 12/22/2026, dễ nhầm ngày với tháng. */
export function DateInput(props: React.InputHTMLAttributes<HTMLInputElement> & { type: 'date' | 'datetime-local'; value: string }) {
  const text = dateText(props.value);
  return (
    <span className="tc-date">
      <input {...props} />
      {text ? <small aria-hidden="true">{text}</small> : null}
    </span>
  );
}

/** Nhắc "còn phần đang làm dở" sau khi mở lại trang (lib/draft.ts). */
export function DraftNote({ onDrop, children }: { onDrop: () => void; children: ReactNode }) {
  return (
    <div className="tc-alert tc-alert--info tc-row tc-wrap" role="status" data-testid="draft-note">
      <span>{children}</span>
      <Btn size="sm" onClick={onDrop} data-testid="draft-drop">Bỏ phần đang dở</Btn>
    </div>
  );
}

/**
 * Điện thoại: một nhóm nút / ô lọc nằm sau nút này; màn hình rộng: nút ẩn, cả nhóm hiện thẳng như thường.
 * Nhóm đi kèm: <div className={cx('tc-fold', open && 'is-open')}> (thẻ riêng thì dùng 'tc-foldcard').
 */
export function FoldBtn({ open, onToggle, icon, children, testId }: { open: boolean; onToggle: () => void; icon?: IconName; children: ReactNode; testId?: string }) {
  return <Btn icon={icon} className={cx('tc-fold__btn', open && 'is-open')} aria-expanded={open} onClick={onToggle} data-testid={testId}>{children}</Btn>;
}

/** Trang mở từ Giao bài & kết quả hoặc hồ sơ học sinh (state.from): nút về đúng chỗ đang xem. Đổi bộ lọc trên cùng trang làm mất state nên phải nhớ lại. */
function useBack(): { to: string; label: string } | undefined {
  const { pathname, state } = useLocation();
  const kept = useRef<{ path: string; from: string } | null>(null);
  const from = (state as { from?: unknown } | null)?.from;
  if (typeof from === 'string' && /^\/(giao-bai|hoc-sinh)\b/.test(from)) kept.current = { path: pathname, from };
  if (kept.current?.path !== pathname) return undefined;
  const to = kept.current.from;
  return { to, label: to.startsWith('/hoc-sinh') ? 'Hồ sơ học sinh' : to.includes('xem=bang') ? 'Bảng điểm' : 'Bài đã giao' };
}
export function BackLink({ back }: { back?: { to: string; label: string } }) {
  const go = useBack() ?? back;
  return go ? <Link to={go.to} className="tc-back" data-testid="page-back"><Icon name="back" size={16} />{go.label}</Link> : null;
}

export function PageHead({ title, sub, actions, icon, color, back }: { title: string; sub?: ReactNode; actions?: ReactNode; icon?: IconName; color?: string; /** Nút quay lại mặc định (mở từ Bài đã giao hay hồ sơ em thì về lại đó). */ back?: { to: string; label: string } }) {
  // Ô biểu tượng màu ở đầu trang: lấy theo mục thanh bên của trang đang xem (lib/nav.ts).
  const item = navFor(useLocation().pathname);

  const ic = icon ?? item?.icon;
  const c = color ?? item?.color;
  return (
    <header className="tc-pagehead">
      <BackLink back={back} />
      <div className="tc-pagehead__title">
        {ic && c ? <span className="tc-pagehead__ico" aria-hidden="true" style={{ ['--c' as string]: c, ['--c-soft' as string]: tint(c, 0.14) } as CSSProperties}><Icon name={ic} size={22} /></span> : null}
        <div>
          <h1>{title}</h1>
          {sub ? <p className="tc-muted">{sub}</p> : null}
        </div>
      </div>
      {actions ? <div className="tc-row tc-wrap">{actions}</div> : null}
    </header>
  );
}

export function SubjectDot({ colorVar }: { colorVar: string }) {
  return <i className="tc-dot" style={{ background: `var(${colorVar})` }} aria-hidden="true" />;
}
