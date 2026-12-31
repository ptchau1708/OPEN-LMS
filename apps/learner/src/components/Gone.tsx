/** Bài giáo viên đã thu hồi hoặc đã xóa: em thấy đúng một câu nói rõ, không còn tên bài (docs/BAO_CAO_BAI_GIAO.md). */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { GoneHow, GoneKind } from '@openedu/contracts';
import { findGone, getGone, GONE_TITLE, goneKey, goneRows, useDataSource, useGone } from '@openedu/data';
import { Icon, Mascot, sfx } from '@openedu/ui';
import { safeGet, safeSet, useMe } from '../lib/util';
import { ErrorState, LoadingScreen } from './Common';
import '../styles/gone.css';

/** Cả màn hình: em mở một bài đã thu hồi, đã xóa (từ thông báo, link cũ, thẻ bài chưa kịp mới). */
export function GoneState({ how }: { how: GoneHow }) {
  const me = useMe();
  const qc = useQueryClient();
  // Danh sách bài ở các trang khác có thể còn thẻ của bài này: lần tới mở sẽ tải lại.
  useEffect(() => {
    for (const queryKey of [['gone'], ['assignments'], ['todayTasks'], ['exam'], ['onthi'], ['qpack'], ['workTasks'], ['nopbai']]) void qc.invalidateQueries({ queryKey, refetchType: 'none' });
    // Đề bị xóa lúc em đang làm toàn màn hình.
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, [qc]);
  return (
    <div className="ln-state" role="status" data-testid="gone-state">
      <Mascot id={me.avatarMascot} mood="think" size={130} title="" />
      <h2 className="ln-state__title">{GONE_TITLE[how]}</h2>
      <p className="ln-state__text">Em không cần làm bài này nữa. Chưa rõ thì em hỏi thầy/cô nhé.</p>
      <div className="ln-row ln-row--center">
        <Link className="k-btn k-btn--primary k-btn--lg" to="/" data-testid="error-home"><span className="k-btn__label"><Icon name="home" size={24} /> Về trang Hôm nay</span></Link>
      </div>
    </div>
  );
}

/**
 * Thay cho màn báo lỗi khi không mở được một bài được giao: hỏi máy chủ xem bài đã thu hồi hay đã xóa.
 * Không phải thì hiện `children` (màn báo lỗi riêng của trang), mặc định "Không thấy bài này".
 */
export function MissingWork({ id, target, message, children }: { id?: string; target?: string; /** Câu báo của máy chủ. */ message?: string; children?: ReactNode }) {
  const q = useGone({ fresh: true });
  const hit = findGone(q.data ?? [], id, target);
  if (hit) return <GoneState how={hit.how} />;
  if (q.isFetching) return <LoadingScreen label="Đang xem lại bài" />;
  // Máy chủ báo đã rút mà không có trong danh sách (chưa chạy SQL 63).
  if (message && /đã rút/.test(message)) return <GoneState how="rut" />;
  return <>{children ?? <ErrorState title="Không thấy bài này" message="Có thể giáo viên đã thu hồi hoặc xóa đề, hoặc bài này của lớp khác." />}</>;
}

/**
 * Lưu, nộp không được: có phải vì giáo viên vừa xóa đề không? Đề chỉ bị thu hồi thì em vẫn nộp được lần đang làm,
 * nên chỉ tính khi `rut` = true (loại bài mà thu hồi rồi là không nhận nữa). Mất mạng thì trả về false.
 */
export function useGoneCheck(id: string | undefined, rut = false) {
  const ds = useDataSource();
  return useCallback(async () => {
    const hit = id ? findGone(await getGone(ds).catch(() => []), id) : undefined;
    return !!hit && (rut || hit.how === 'xoa');
  }, [ds, id, rut]);
}

const ICON = { rut: 'back', xoa: 'trash' } as const;
/** Các dòng báo trong danh sách bài. Em bấm Đã hiểu thì ẩn. */
export default function GoneRows({ kinds, all }: { kinds?: readonly GoneKind[]; /** Trang riêng của loại bài. */ all?: boolean }) {
  const me = useMe();
  const list = useGone({ on: me.role === 'student' }).data;
  const store = `ln-gone-${me.id}`;
  const [seen, setSeen] = useState<string[]>(() => (safeGet(store) ?? '').split(' ').filter(Boolean));
  const rows = useMemo(() => goneRows(list ?? [], { kinds, all, hidden: new Set(seen) }), [list, kinds, all, seen]);
  if (!rows.length) return null;
  const hide = (keys: string[]) => {
    sfx.tap();
    const live = new Set((list ?? []).map(goneKey));
    const next = [...new Set([...(safeGet(store) ?? '').split(' '), ...seen, ...keys])].filter((k) => live.has(k));
    safeSet(store, next.join(' '));
    setSeen(next);
  };
  return (
    <ul className="ln-gone" aria-label="Bài đã thu hồi, đã xóa">
      {rows.map((r) => (
        <li key={r.key} className="ln-gone__row" data-testid="gone-row">
          <span className="ln-gone__ic" aria-hidden="true"><Icon name={ICON[r.how]} size={26} /></span>
          <span className="ln-gone__text"><strong>{r.title}</strong><small>{r.sub}</small></span>
          <button type="button" className="ln-gone__ok" onClick={() => hide(r.keys)} aria-label={`Đã hiểu, ẩn dòng ${r.title}`}>Đã hiểu</button>
        </li>
      ))}
    </ul>
  );
}
