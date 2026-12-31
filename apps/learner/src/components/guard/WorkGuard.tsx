/** Bọc phòng làm bài: che bài khi em rời ra, nhắc khi em quay lại, giữ toàn màn hình (docs/PHONG_THI.md). */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { GuardSettings } from '@openedu/contracts';
import { awayText } from '@openedu/data';
import { Button, Icon, Mascot, sfx } from '@openedu/ui';
import { useAutoSubmit } from '../../lib/autoSubmit';
import { useUi } from '../../lib/store';
import { useMe } from '../../lib/util';
import { GuardNote } from './GuardNote';
import { canFullscreen } from './fullscreen';
import { useWorkGuard, type Cover, type WorkGuardOpts } from './useWorkGuard';
import './guard.css';

export interface WorkGuardHandle {
  /** Em nộp xong, học xong: thôi theo dõi, thoát toàn màn hình. `done`: bài không có nộp thì báo máy chủ là đã xong. */
  finish: (done?: boolean) => Promise<void>;
}
interface Props extends Omit<WorkGuardOpts, 'userId'> {
  title?: string;
  /** Rời quá số lần thầy/cô đặt: nộp bài. Bài không có nộp thì bỏ trống. */
  onCollect?: () => Promise<boolean>;
  children: ReactNode;
}
const never = async () => true;

export const WorkGuard = forwardRef<WorkGuardHandle, Props>(function WorkGuard({ title, onCollect, children, ...o }, ref) {
  const me = useMe();
  const toast = useUi((s) => s.toast);
  const guard = o.guard && !onCollect ? { ...o.guard, maxLeaves: 0 } : o.guard;
  const g = useWorkGuard({ ...o, guard, userId: me.id });
  const { finish } = g;
  useImperativeHandle(ref, () => ({ finish }), [finish]);
  useAutoSubmit(g.over, onCollect ?? never);
  const last = useRef(0);
  useEffect(() => {
    if (!g.nudge || Date.now() - last.current < 3000) return;
    last.current = Date.now();
    toast('Em tự gõ câu trả lời nhé, bài này không chép và dán.', 'try');
  }, [g.nudge, toast]);
  // Chưa bấm bắt đầu thì chưa dựng bài: khỏi có tiếng đọc, phim chạy sau tấm che.
  return (
    <>
      <div className="ln-pt" style={g.cover ? { visibility: 'hidden' } : undefined} aria-hidden={g.cover ? true : undefined}>{g.cover?.kind === 'start' && !g.cover.again ? null : children}</div>
      {g.cover && guard ? (
        <CoverCard key={g.cover.kind} cover={g.cover} guard={guard} title={title} canGiveUp={g.canGiveUp} collect={!!onCollect}
          onGo={(full) => { sfx.tap(); return g.resume(full); }} onCollect={onCollect} />
      ) : null}
      {g.photo && !g.cover ? (
        <div className="ln-pt-photo" role="dialog" aria-modal="true" aria-label="Ảnh bài làm">
          <img src={g.photo} alt="Ảnh bài làm của em" />
          <Button size="lg" onClick={g.closePhoto} icon={<Icon name="close" size={24} />}>Đóng ảnh</Button>
        </div>
      ) : null}
    </>
  );
});

function CoverCard({ cover, guard, title, canGiveUp, collect, onGo, onCollect }: {
  cover: Cover; guard: GuardSettings; title?: string; canGiveUp: boolean; collect: boolean; onGo: (full: boolean) => Promise<void>; onCollect?: () => Promise<boolean>;
}) {
  const nav = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { box.current?.focus(); }, []);
  const back = cover.kind === 'back' ? cover : cover.kind === 'start' ? cover.back : undefined;
  const more = back && guard.maxLeaves ? guard.maxLeaves + 1 - back.n : 0;
  const backLines = back ? (
    <>
      <p>Em vừa rời bài <b>{awayText(back.ms)}</b>. Đây là lần thứ <b>{back.n}</b>. Máy có ghi lại cho thầy/cô biết.</p>
      {more > 0 ? <p>Em rời bài thêm <b>{more}</b> lần nữa thì máy thu bài.</p> : null}
      <p>Em ở lại trong bài tới khi làm xong nhé!</p>
    </>
  ) : null;
  const go = (label: string) => (
    <Button size="xl" icon={<Icon name="play" size={30} />} disabled={busy} onClick={() => { setBusy(true); void onGo(true).finally(() => setBusy(false)); }} data-testid="guard-go">{label}</Button>
  );
  return (
    <div className="ln-pt-cover" role="dialog" aria-modal="true" aria-live="assertive" data-testid="guard-cover" data-kind={cover.kind}>
      <div className="ln-pt-card" ref={box} tabIndex={-1}>
        <Mascot id="nghe" mood={cover.kind === 'over' ? 'think' : 'wave'} size={96} title="" />
        {cover.kind === 'start' && !cover.again ? (
          <>
            {title ? <h1 className="ln-pt-card__title">{title}</h1> : null}
            {backLines ?? <GuardNote guard={guard} collect={collect} />}
            {go(back ? 'Làm bài tiếp' : 'Bắt đầu làm bài')}
            <Button size="lg" variant="secondary" onClick={() => nav('/')}>Để lúc khác</Button>
          </>
        ) : null}
        {cover.kind === 'start' && cover.again ? (
          <>
            <h2 className="ln-pt-card__title">{back ? 'Em quay lại rồi!' : 'Mình làm bài tiếp nhé'}</h2>
            {backLines ?? <p>{canFullscreen() ? 'Bài này làm ở chế độ toàn màn hình. ' : ''}Câu trả lời của em vẫn còn nguyên.</p>}
            {go('Làm bài tiếp')}
          </>
        ) : null}
        {cover.kind === 'away' ? (
          <>
            <h2 className="ln-pt-card__title">Bài đang chờ em</h2>
            <p>Em bấm vào đây để làm bài tiếp nhé.</p>
          </>
        ) : null}
        {cover.kind === 'back' ? (
          <>
            <h2 className="ln-pt-card__title">Em quay lại rồi!</h2>
            {backLines}
            {go('Làm bài tiếp')}
          </>
        ) : null}
        {cover.kind === 'full' ? (
          <>
            <h2 className="ln-pt-card__title">{cover.soft ? 'Xong rồi!' : 'Mình vào lại toàn màn hình nhé'}</h2>
            <p>{cover.soft ? 'Em bấm nút để làm bài tiếp nhé.' : 'Em bấm nút để làm bài tiếp. Câu trả lời của em vẫn còn nguyên.'}</p>
            {go('Làm bài tiếp')}
            {canGiveUp ? <Button size="lg" variant="secondary" onClick={() => void onGo(false)}>Máy hay bị thoát, làm tiếp như thường</Button> : null}
          </>
        ) : null}
        {cover.kind === 'over' ? (
          <>
            <h2 className="ln-pt-card__title">Máy thu bài nhé</h2>
            <p>Em đã rời bài <b>{cover.n}</b> lần. Thầy/cô đặt là quá <b>{guard.maxLeaves}</b> lần thì máy thu bài.</p>
            <p>Những câu em đã làm vẫn được chấm.</p>
            <Button size="xl" onClick={() => void onCollect?.()} data-testid="guard-collect">Nộp bài</Button>
          </>
        ) : null}
      </div>
    </div>
  );
}
