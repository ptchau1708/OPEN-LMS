import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useGuardOf, usePackage, useRecordEvent } from '@openedu/data';
import { PackageHost } from '@openedu/lesson-player';
import { Button, Icon } from '@openedu/ui';
import { useUi } from '../lib/store';
import { useGiao } from '../lib/giao';
import { useMe } from '../lib/util';
import { WorkGuard, type WorkGuardHandle } from '../components/guard/WorkGuard';
import { ErrorState, LoadingScreen, TopBack } from '../components/Common';
import { GoneState, MissingWork } from '../components/Gone';

/** Gói HTML5 được giao riêng (không nằm trong bài giảng). Chơi xong: ghi kết quả theo lần giao để thầy/cô xem trong Giao bài & kết quả. */
export default function PackagePage() {
  const { packageId = '' } = useParams();
  const me = useMe();
  const nav = useNavigate();
  const q = usePackage(packageId);
  const toast = useUi((s) => s.toast);
  const record = useRecordEvent();
  const { assignmentId, gate } = useGiao('package', packageId);
  const [done, setDone] = useState<{ score?: number } | null>(null);
  const [ready, setReady] = useState(false);
  const best = useRef(-1);
  const opened = useRef(false);
  const work = assignmentId ? { work: 'asg' as const, id: assignmentId } : null;
  const guardQ = useGuardOf(work);
  const guardRef = useRef<WorkGuardHandle>(null);
  const event = { userId: me.id, objectType: 'package' as const, objectId: packageId, ...(assignmentId ? { assignmentId } : {}) };
  useEffect(() => {
    if (gate !== 'ok' || !q.data || opened.current) return;
    opened.current = true;
    record.mutate({ ...event, verb: 'started' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ ghi một lần khi mở
  }, [gate, q.data]);

  if (typeof gate === 'object' && 'gone' in gate) return <GoneState how={gate.gone} />;
  if (typeof gate === 'object') return <ErrorState title="Bài đã hết hạn nộp" message={gate.error} extra={<Button size="lg" variant="secondary" onClick={() => nav('/')}>Về trang Hôm nay</Button>} />;
  if (q.isPending || gate === 'wait' || guardQ.pending) return <LoadingScreen label="Đang mở bài chơi" />;
  if (q.isError || !q.data) return <MissingWork id={assignmentId} target={packageId}><ErrorState title="Chưa mở được bài chơi" onRetry={() => void q.refetch()} /></MissingWork>;

  const finish = (score?: number) => {
    // Gói báo nhiều lần: chỉ ghi lần đầu và khi điểm cao hơn.
    const v = score ?? 0;
    if (v <= best.current) return;
    const first = best.current < 0;
    best.current = v;
    setDone(score === undefined ? {} : { score });
    void record.mutateAsync({ ...event, verb: 'completed', result: score === undefined ? {} : { score: Math.round(score * 100) / 100 } })
      .catch(() => { best.current = -1; toast('Chưa lưu được kết quả. Em kiểm tra mạng rồi bấm lại nhé!', 'try'); });
    if (first) toast('Em làm xong rồi! Giỏi quá!', 'star');
    void guardRef.current?.finish(true);
  };
  return (
    <WorkGuard ref={guardRef} guard={guardQ.guard?.on && !guardQ.done ? guardQ.guard : null} work={work} title={q.data.title} intro canPause>
    <div className="ln-page ln-page--wide">
      <TopBack title={q.data.title} />
      <PackageHost pkg={q.data} height="72vh" onReady={() => setReady(true)} onResult={(r) => { if (r.completed) finish(r.score); }} />
      <div className="ln-pkg-foot">
        {done ? (
          <p role="status" data-testid="pkg-done"><Icon name="check" size={22} /> Đã ghi kết quả{done.score !== undefined ? `: ${Math.round(done.score * 100)}%` : ''}.</p>
        ) : <Button size="lg" disabled={!ready} onClick={() => finish()} icon={<Icon name="check" size={24} />} data-testid="pkg-finish">Em làm xong rồi</Button>}
      </div>
    </div>
    </WorkGuard>
  );
}
