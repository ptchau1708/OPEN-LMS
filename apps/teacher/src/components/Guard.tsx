/**
 * Chế độ phòng thi (docs/PHONG_THI.md): công tắc ở chỗ tạo đề, giao bài; số lần em rời bài ở trang kết quả.
 */
import { useState } from 'react';
import { GUARD_BREAK_MS, GUARD_LEAVE_KINDS, GUARD_LIMITS, type Assignment, type GuardLogRow, type GuardSettings } from '@openedu/contracts';
import { GUARD_KIND_TEXT, awayText, guardLines } from '@openedu/data';
import { fmtDate } from '../lib/format';
import { Btn, Dialog, Field } from './common';
import './guard.css';

/** `collect`: bài có nộp nên máy thu bài được (đề, gói câu hỏi, ôn thi). */
export function GuardField({ value, onChange, collect, help }: { value: GuardSettings; onChange: (g: GuardSettings) => void; collect: boolean; help?: string }) {
  return (
    <div className="tc-guard" data-testid="guard-field">
      <label className="tc-switch"><input type="checkbox" checked={value.on} onChange={(e) => onChange({ ...value, on: e.target.checked })} data-testid="guard-on" /> <b>Chế độ phòng thi</b></label>
      <p className="tc-small tc-muted">Bài mở toàn màn hình. Em mở tab khác, ứng dụng khác thì máy nhắc em và ghi lại cho thầy/cô. Không gợi ý AI, không chép và dán.{help ? ` ${help}` : ''}</p>
      {value.on ? (
        <>
          {collect ? (
            <Field label="Khi em rời bài">
              <select className="tc-input" value={value.maxLeaves} onChange={(e) => onChange({ ...value, maxLeaves: Number(e.target.value) })} data-testid="guard-limit">
                {[...new Set([...GUARD_LIMITS, value.maxLeaves])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n ? `Rời quá ${n} lần thì máy thu bài` : 'Chỉ nhắc em và ghi lại'}</option>)}
              </select>
            </Field>
          ) : null}
          <label className="tc-switch tc-small"><input type="checkbox" checked={value.listen} onChange={(e) => onChange({ ...value, listen: e.target.checked })} data-testid="guard-listen" /> Cho em bấm nghe đọc đề</label>
          <details className="tc-small">
            <summary>Chế độ này chặn được tới đâu?</summary>
            <p>Trình duyệt không cho chặn hẳn việc mở tab mới, dùng máy khác, chụp màn hình hay dùng tiện ích AI cài trong trình duyệt. Máy chỉ phát hiện, nhắc em và ghi lại.</p>
            <p>Muốn khoá hẳn máy khi làm ở lớp: iPad bật <b>Truy cập được hướng dẫn</b>, máy Android bật <b>Ghim ứng dụng</b>, Chromebook của trường dùng <b>chế độ kiosk</b>.</p>
          </details>
        </>
      ) : null}
    </div>
  );
}

/** Bài không tính giờ: em nghỉ lâu rồi làm tiếp thì không phải rời bài. */
export const guardBreak = (a?: Pick<Assignment, 'targetType' | 'qpack'>): number | undefined => (a && !(a.targetType === 'qpack' && (a.qpack?.timeLimitMin ?? 0) > 0) ? GUARD_BREAK_MS : undefined);

/** Ô "Rời bài" của một em: tóm tắt, bấm để xem từng lần. */
export function GuardCell({ name, events, breakMs, part }: { name: string; events?: GuardLogRow[]; breakMs?: number; part?: string }) {
  const [open, setOpen] = useState(false);
  if (!events?.length) return <span className="tc-muted tc-small">Không</span>;
  const lines = guardLines(events, breakMs);
  return (
    <>
      <button type="button" className="tc-guard-cell" onClick={() => setOpen(true)} aria-label={`Xem từng lần rời bài của ${name}`} data-testid="guard-cell">
        {lines.length ? lines.map((l) => <span key={l}>{l}</span>) : <span>Chỉ mở máy ảnh, chọn tệp</span>}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`${name}: các lần rời bài`} footer={<Btn onClick={() => setOpen(false)}>Đóng</Btn>}>
        <GuardTimeline events={events} breakMs={breakMs} part={part} />
      </Dialog>
    </>
  );
}

/** Từng lần: lúc nào, làm gì, bao lâu. */
export function GuardTimeline({ events, breakMs, part, bare }: { events: GuardLogRow[]; breakMs?: number; part?: string; /** Trang đã ghi phần tóm tắt. */ bare?: boolean }) {
  const lines = bare ? [] : guardLines(events, breakMs);
  const parts = new Set(events.map((e) => e.part)).size > 1;
  return (
    <div className="tc-stack" data-testid="guard-timeline">
      {lines.length ? <ul className="tc-guard-sum">{lines.map((l) => <li key={l}>{l}</li>)}</ul> : null}
      <ul className="tc-guard-list">
        {events.map((e) => (
          <li key={e.cid}>
            <span className="tc-muted">{new Date(e.at).toLocaleTimeString('vi-VN')} · {fmtDate(e.at)}{parts && part && e.part ? ` · ${part} ${e.part}` : ''}</span>
            <span>{GUARD_KIND_TEXT[e.kind]}</span>
            <b>{e.awayMs !== undefined ? awayText(e.awayMs) : GUARD_LEAVE_KINDS.includes(e.kind) ? 'chưa quay lại' : ''}</b>
          </li>
        ))}
      </ul>
      <p className="tc-small tc-muted">Máy không trừ điểm. Có khi chỉ là máy tắt màn hình hay có cuộc gọi, thầy/cô hỏi em trước khi kết luận.</p>
    </div>
  );
}
