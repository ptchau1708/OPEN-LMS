/**
 * Chia sẻ câu hỏi, gói câu, bài đọc cho thầy cô trong trường (docs/CHIA_SE_CAU_HOI.md).
 *   ShareBadge   nhãn nhỏ: đã chia sẻ (phần của mình), tên người soạn (phần của thầy cô khác)
 *   ShareDialog  chia sẻ / thôi chia sẻ một hoặc nhiều phần
 */
import { useMemo, useState } from 'react';
import { bankState, type BankKind, type BankOwner, type BankShareResult, type BankUsage } from '@openedu/contracts';
import { useBankUsage, useCurrentUser, useShareBank } from '@openedu/data';
import { cx } from '../lib/format';
import { Btn, Dialog, ErrorNote, Seg } from './common';

const KIND: Record<BankKind, string> = { cau: 'câu', goi: 'gói', 'bai-doc': 'bài đọc' };

export function ShareBadge({ owner, name, shared, sharedByPack, meId, className }: { owner: BankOwner; name?: string; shared?: boolean; sharedByPack?: boolean; meId?: string; className?: string }) {
  const state = bankState({ shared, sharedByPack });
  if (owner !== undefined && owner !== meId) {
    if (owner === null) return <span className={cx('qb-flag', className)} title="Bộ câu chung của trường, chỉ quản trị sửa được">Bộ chung</span>;
    const who = name || 'Thầy/cô khác';
    return <span className={cx('qb-flag qb-flag--other', className)} title="Thầy/cô dùng được; chỉ người soạn mới sửa, xoá được" data-testid="share-badge">{state === 'rieng' || !state ? `Của ${who}` : `${who} chia sẻ`}</span>;
  }
  if (state === 'chia-se') return <span className={cx('qb-flag is-shared', className)} title="Thầy cô trong trường dùng được" data-testid="share-badge">Đã chia sẻ</span>;
  if (state === 'theo-goi') return <span className={cx('qb-flag is-shared', className)} title="Chia sẻ vì nằm trong gói hoặc bài đọc đã chia sẻ" data-testid="share-badge">Chia sẻ theo gói</span>;
  return null;
}

/** "Cô Hoa, Thầy Quang đang dùng ở 3 chỗ". Không ai dùng: chuỗi rỗng. */
export function usedByOthers(u: BankUsage | undefined): string {
  if (!u?.uses) return '';
  const names = u.teachers.length > 3 ? `${u.teachers.slice(0, 3).join(', ')} và ${u.teachers.length - 3} thầy/cô khác` : u.teachers.join(', ') || 'Thầy/cô khác';
  return `${names} đang dùng ở ${u.uses} chỗ`;
}

export interface ShareRow { id: string; owner: BankOwner; shared?: boolean; sharedByPack?: boolean }

export function ShareDialog({ kind, rows, title, onClose, onDone }: { kind: BankKind; rows: ShareRow[]; title?: string; onClose: () => void; onDone: (text: string, x: { ids: string[]; on: boolean }) => void }) {
  const me = useCurrentUser().data;
  const share = useShareBank();
  const noun = KIND[kind];
  const own = useMemo(() => rows.filter((r) => me && (me.role === 'admin' || r.owner === me.id)), [rows, me]);
  const others = rows.length - own.length;
  const isOn = own.filter((r) => r.shared).length;
  const [mode, setMode] = useState<'on' | 'off' | null>(null);
  const m = mode ?? (own.length && isOn === own.length ? 'off' : 'on');
  const change = own.filter((r) => !!r.shared !== (m === 'on')).map((r) => r.id);
  const usage = useBankUsage(kind, change, { enabled: m === 'off' });
  const used = usedByOthers(usage.data);
  const viaPack = m === 'off' ? own.filter((r) => r.shared && r.sharedByPack).length : 0;

  const done = (r: BankShareResult) => {
    const on = m === 'on';
    onDone([
      on ? `Đã chia sẻ ${r.done.length} ${noun} cho thầy cô trong trường.` : `Đã thôi chia sẻ ${r.done.length} ${noun}.`,
      r.viaPack.length ? `${r.viaPack.length} câu vẫn được chia sẻ vì nằm trong gói hoặc bài đọc đã chia sẻ.` : '',
      r.denied.length ? `${r.denied.length} ${noun} không đổi được vì không do thầy/cô soạn.` : '',
    ].filter(Boolean).join(' '), { ids: r.done, on });
  };
  return (
    <Dialog open title={title ?? `Chia sẻ ${rows.length} ${noun}`} onClose={onClose} footer={<>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn kind="primary" icon="check" disabled={!change.length || share.isPending} onClick={() => share.mutate({ kind, ids: change, on: m === 'on' }, { onSuccess: done })} data-testid="share-go">
        {share.isPending ? 'Đang lưu…' : m === 'on' ? `Chia sẻ ${change.length} ${noun}` : `Thôi chia sẻ ${change.length} ${noun}`}
      </Btn>
    </>}>
      <div className="tc-stack" data-testid="share-dialog">
        {own.length ? <>
          <Seg label="Ai dùng được" value={m} onChange={setMode} options={[{ value: 'on', label: 'Cả trường dùng được' }, { value: 'off', label: 'Chỉ mình tôi' }]} />
          {m === 'on' ? (
            <ul className="share-list tc-small">
              <li>Thầy cô khác thấy {noun} này và dùng được: giao bài, đưa vào gói, đề, bài giảng, trò chơi.</li>
              <li>Thầy cô khác không sửa, không xoá được. Thầy/cô sửa thì nơi đang dùng cũng đổi theo.</li>
              {kind === 'goi' ? <li>Câu hỏi và bài đọc của thầy/cô trong gói được chia sẻ theo.</li> : kind === 'bai-doc' ? <li>Câu hỏi của bài đọc được chia sẻ theo.</li> : null}
              <li>Học sinh cùng khối có thể gặp câu này khi tự luyện ở Đấu trường.</li>
            </ul>
          ) : (
            <ul className="share-list tc-small">
              <li>Thầy cô khác không thấy và không dùng mới được nữa.</li>
              <li>Bài đã giao, gói, đề, bài giảng đang dùng vẫn chạy như cũ.</li>
              {viaPack ? <li className="tc-warn">{viaPack} câu nằm trong gói hoặc bài đọc đã chia sẻ nên vẫn được chia sẻ. Muốn giữ riêng, thầy/cô thôi chia sẻ gói đó.</li> : null}
              {used ? <li data-testid="share-used">{used}.</li> : null}
            </ul>
          )}
          <p className="tc-small tc-muted" role="status" data-testid="share-sum">
            {own.length > 1 ? `${own.length} ${noun} của thầy/cô: ${isOn} đã chia sẻ, ${own.length - isOn} để riêng. ` : ''}
            {!change.length ? (m === 'on' ? 'Đã chia sẻ rồi.' : 'Đang để riêng rồi.') : ''}
            {others ? ` ${others} ${noun} không do thầy/cô soạn nên giữ nguyên.` : ''}
          </p>
        </> : <p className="tc-small">{rows.length > 1 ? `Các ${noun} này` : `${noun[0].toUpperCase()}${noun.slice(1)} này`} không do thầy/cô soạn nên không đổi chia sẻ được.</p>}
        <ErrorNote error={share.error} />
      </div>
    </Dialog>
  );
}
