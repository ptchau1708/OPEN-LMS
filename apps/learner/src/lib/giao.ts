import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { GoneHow } from '@openedu/contracts';
import { findGone, getGone, openAssignmentFor, useDataSource } from '@openedu/data';
import { errText, useMe } from './util';

/** gone: giáo viên đã thu hồi hoặc xóa lần giao này. */
export type GiaoGate = 'wait' | 'ok' | { error: string } | { gone: GoneHow };

/**
 * Lần giao mà kết quả của em sẽ được ghi vào: `?giao=` trên địa chỉ; mở bài từ trang Học, link thầy/cô gửi hay thông báo
 * không kèm lần giao thì tìm lần giao còn mở của chính bài đó (em chưa làm xong). Không tìm thấy hoặc mạng chậm: học tự do.
 */
export function useGiao(targetType: 'lesson' | 'package', targetId: string): { assignmentId?: string; gate: GiaoGate } {
  const [sp] = useSearchParams();
  const asked = sp.get('giao') ?? undefined;
  const me = useMe();
  const ds = useDataSource();
  const qc = useQueryClient();
  const [st, setSt] = useState<{ assignmentId?: string; gate: GiaoGate }>(ds.startAssignment ? { gate: 'wait' } : { assignmentId: asked, gate: 'ok' });
  useEffect(() => {
    if (!ds.startAssignment) return;
    let live = true;
    const find = async () => {
      const [list, p] = await Promise.all([ds.listAssignments({ studentId: me.id }), targetType === 'lesson' ? ds.getProgress(me.id, targetId) : null]);
      return openAssignmentFor({ user: me, assignments: list, targetType, targetId, completedAt: p?.completedAt })?.id;
    };
    void (async () => {
      const id = asked ?? await Promise.race([find().catch(() => undefined), new Promise<undefined>((r) => { window.setTimeout(() => r(undefined), 4000); })]);
      if (!live) return;
      if (!id) { setSt({ gate: 'ok' }); return; }
      let gate: GiaoGate = 'ok';
      try {
        await ds.startAssignment!(id);
        await qc.invalidateQueries({ queryKey: ['progress'] });
      } catch (e) {
        const m = errText(e, '');
        // Tự tìm ra lần giao mà không mở được thì vẫn cho em học.
        if (!asked) { if (live) setSt({ gate: 'ok' }); return; }
        if (/hết hạn/.test(m)) gate = { error: m };
        else if (/đã rút/.test(m)) gate = { gone: 'rut' };
        else if (/Không tìm thấy/.test(m)) { const g = findGone(await getGone(ds).catch(() => []), asked); if (g) gate = { gone: g.how }; }
      }
      if (live) setSt({ assignmentId: id, gate });
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- me chỉ đổi khi đổi tài khoản
  }, [asked, ds, qc, me.id, targetType, targetId]);
  return st;
}
