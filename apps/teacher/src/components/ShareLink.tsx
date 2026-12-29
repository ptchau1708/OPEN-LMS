/**
 * Chia sẻ link bài đã giao cho học sinh (nhóm Zalo, gửi riêng từng em / phụ huynh, mã QR).
 * Em bấm link → (đăng nhập nếu được hỏi) → vào thẳng bài. docs/CHIA_SE_LINK.md
 */
import { useMemo, useState } from 'react';
import type { Profile } from '@openedu/contracts';
import { QrCode } from '@openedu/ui';
import { Btn, Dialog, Seg } from './common';
import { cx, fmtDateTime } from '../lib/format';
import { learnerBase } from '../lib/env';

/** Loại bài → đường dẫn trong app học sinh. */
export type ShareKind = 'lesson' | 'package' | 'qpack' | 'exam' | 'onthi' | 'work' | 'drop';
const PATH: Record<ShareKind, string> = { lesson: 'bai', package: 'goi', qpack: 'goi-cau-hoi', exam: 'kiem-tra', onthi: 'on-thi/giao', work: 'bai-viet', drop: 'nop-bai' };
const KIND_WORD: Record<ShareKind, string> = { lesson: 'bài học', package: 'bài học', qpack: 'bài luyện', exam: 'bài kiểm tra', onthi: 'bài ôn thi', work: 'bài viết', drop: 'bài cần nộp' };
const DO_WORD = (k: ShareKind) => (k === 'drop' ? 'nộp bài' : `làm ${KIND_WORD[k]}`);

/** Link mở thẳng bài trong app học sinh. `id`: id bài giao (gói câu hỏi, ôn thi) hoặc id nội dung (bài giảng, đề, bài viết). */
export function assignLink(kind: ShareKind, id: string, giao?: string): string {
  return `${learnerBase()}/${PATH[kind]}/${encodeURIComponent(id)}${giao ? `?giao=${encodeURIComponent(giao)}` : ''}`;
}

export interface ShareInfo {
  kind: ShareKind;
  id: string;
  /** Lần giao (bài giảng, gói HTML5): kết quả của em ghi đúng vào báo cáo của lần giao này. */
  giao?: string;
  title: string;
  openAt?: string | null;
  dueAt?: string | null;
  /** Học sinh được giao (để gửi riêng). Không có → chỉ link chung. */
  students?: Profile[];
  /** Dòng thêm vào tin nhắn (vd. "20 phút, làm tối đa 3 lần"). */
  note?: string;
}

/** Tin nhắn mẫu cho cả lớp (dán vào nhóm Zalo). */
export function groupMessage(s: ShareInfo, link: string): string {
  return [
    `📚 ${s.title}`,
    s.dueAt ? `⏰ Hạn nộp: ${fmtDateTime(s.dueAt)}` : '',
    s.note ? `📝 ${s.note}` : '',
    `👉 Các em bấm vào link để ${DO_WORD(s.kind)}:`,
    link,
    'Nếu máy hỏi, em đăng nhập bằng tài khoản OPEN-EDU của em rồi sẽ vào thẳng bài.',
  ].filter(Boolean).join('\n');
}

/** Tin nhắn gửi riêng một em (hoặc phụ huynh của em). */
export function personalMessage(s: ShareInfo, link: string, st: Profile, to: 'hs' | 'ph'): string {
  const head = to === 'ph'
    ? `Kính gửi phụ huynh em ${st.name}, thầy/cô giao cho em ${KIND_WORD[s.kind]} “${s.title}”.`
    : `Chào ${st.name}, thầy/cô giao cho em ${KIND_WORD[s.kind]} “${s.title}”.`;
  return [
    head,
    s.dueAt ? `⏰ Hạn nộp: ${fmtDateTime(s.dueAt)}` : '',
    `👉 Link vào bài: ${link}`,
    st.username ? `Tên đăng nhập của em: ${st.username}` : '',
    to === 'ph' ? 'Phụ huynh giúp em mở link trên điện thoại / máy tính và để em tự làm bài nhé. Cảm ơn phụ huynh!' : s.kind === 'drop' ? 'Em chọn tệp xong nhớ bấm Gửi bài nhé!' : 'Em làm xong nhớ bấm Nộp bài nhé!',
  ].filter(Boolean).join('\n');
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Trình duyệt cũ / không cho phép: chép bằng ô ẩn.
    try {
      const t = document.createElement('textarea');
      t.value = text;
      t.setAttribute('readonly', '');
      t.style.position = 'fixed';
      t.style.opacity = '0';
      document.body.appendChild(t);
      t.select();
      const ok = document.execCommand('copy');
      t.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** Nút "Chia sẻ link" mở hộp chia sẻ. */
export function ShareLinkButton({ info, compact, primary }: { info: ShareInfo; compact?: boolean; primary?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Btn size="sm" kind={primary ? 'primary' : compact ? 'ghost' : undefined} icon="send" onClick={() => setOpen(true)} title="Lấy link gửi học sinh qua Zalo / tin nhắn" data-testid="share-link">
        {compact ? 'Link' : 'Chia sẻ link'}
      </Btn>
      {open ? <ShareLinkDialog info={info} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function ShareLinkDialog({ info, onClose }: { info: ShareInfo; onClose: () => void }) {
  const link = assignLink(info.kind, info.id, info.giao);
  const [msg, setMsg] = useState(() => groupMessage(info, link));
  const [to, setTo] = useState<'hs' | 'ph'>('hs');
  const [done, setDone] = useState<string | null>(null);
  const [fail, setFail] = useState(false);
  const notOpen = !!info.openAt && Date.parse(info.openAt) > Date.now();
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const students = useMemo(() => [...(info.students ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'vi')), [info.students]);
  const doCopy = async (text: string, key: string) => {
    const ok = await copy(text);
    setFail(!ok);
    setDone(ok ? key : null);
    if (ok) window.setTimeout(() => setDone((d) => (d === key ? null : d)), 2500);
  };
  const share = async () => {
    try { await navigator.share({ title: info.title, text: msg }); } catch { /* người dùng đóng hộp chia sẻ */ }
  };
  const tick = (key: string, label: string) => (done === key ? '✓ Đã chép' : label);
  return (
    <Dialog open wide title={`Chia sẻ link — ${info.title}`} onClose={onClose} footer={<Btn onClick={onClose}>Đóng</Btn>}>
      <div className="tc-share" data-testid="share-dialog">
        {notOpen ? <p className="tc-alert tc-share__warn" role="note">Bài mở lúc {fmtDateTime(info.openAt!)}. Trước giờ đó em bấm link sẽ thấy “chưa mở”.</p> : null}
        <section className="tc-share__main">
          <div className="tc-share__left">
            <h3 className="tc-share__h">Gửi cả lớp (nhóm Zalo, Messenger…)</h3>
            <div className="tc-share__linkrow">
              <input className="tc-input tc-share__link" readOnly value={link} aria-label="Link bài" onFocus={(e) => e.currentTarget.select()} data-testid="share-url" />
              <Btn kind="primary" icon="check" onClick={() => void doCopy(link, 'link')} data-testid="share-copy-link">{tick('link', 'Sao chép link')}</Btn>
            </div>
            <label className="tc-share__msg">
              <span className="tc-small">Tin nhắn mẫu (sửa được)</span>
              <textarea className="tc-input" rows={7} value={msg} onChange={(e) => setMsg(e.target.value)} data-testid="share-msg" />
            </label>
            <div className="tc-row tc-wrap">
              <Btn icon="check" onClick={() => void doCopy(msg, 'msg')} data-testid="share-copy-msg">{tick('msg', 'Sao chép tin nhắn')}</Btn>
              {canShare ? <Btn icon="send" onClick={() => void share()} title="Mở hộp chia sẻ của điện thoại (chọn Zalo)">Chia sẻ qua ứng dụng…</Btn> : null}
            </div>
            <p className="tc-small tc-muted">
              Dán vào nhóm Zalo của lớp (Ctrl+V). Em bấm link → đăng nhập nếu được hỏi → vào thẳng bài.
              Mở link ngay trong Zalo thì lần đầu phải đăng nhập; bấm <b>⋯ → Mở bằng trình duyệt</b> để lần sau vào nhanh hơn.
            </p>
          </div>
          <figure className="tc-share__qr">
            <QrCode value={link} size={168} title={`Mã QR mở bài ${info.title}`} />
            <figcaption className="tc-small tc-muted">Chiếu lên bảng / in ra để em quét bằng điện thoại, máy tính bảng.</figcaption>
          </figure>
        </section>
        {students.length ? (
          <section className="tc-share__people">
            <div className="tc-row tc-wrap tc-share__peoplehead">
              <h3 className="tc-share__h">Gửi riêng từng em ({students.length})</h3>
              <Seg label="Gửi cho" value={to} onChange={setTo} options={[{ value: 'hs', label: 'Học sinh' }, { value: 'ph', label: 'Phụ huynh' }]} />
            </div>
            <ul className="tc-share__list" data-testid="share-people">
              {students.map((s) => {
                const text = personalMessage(info, link, s, to);
                const key = `p:${s.id}`;
                return (
                  <li key={s.id}>
                    <span className="tc-share__name"><b>{s.name}</b>{s.username ? <small className="tc-muted"> · {s.username}</small> : null}</span>
                    <Btn size="sm" kind={done === key ? 'primary' : undefined} onClick={() => void doCopy(text, key)} title={text} aria-label={`Sao chép tin nhắn gửi ${to === 'ph' ? 'phụ huynh em ' : ''}${s.name}`}>
                      {tick(key, 'Sao chép tin nhắn')}
                    </Btn>
                  </li>
                );
              })}
            </ul>
            <p className="tc-small tc-muted">Tin nhắn riêng có kèm tên đăng nhập của em (không có mật khẩu) — dán vào tin nhắn Zalo riêng với em hoặc phụ huynh.</p>
          </section>
        ) : null}
        <p className={cx('tc-small', fail ? 'tc-warn' : 'tc-muted')} role="status" aria-live="polite">
          {fail ? 'Máy chưa cho sao chép tự động — thầy/cô bấm vào ô link, chọn hết rồi chép (Ctrl+C).' : done ? 'Đã sao chép — mở Zalo rồi dán (Ctrl+V / giữ ngón tay → Dán).' : ''}
        </p>
      </div>
    </Dialog>
  );
}
