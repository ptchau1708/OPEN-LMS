import { useEffect, useState } from 'react';
import { Button, Icon } from '@openedu/ui';
import { NumberPad } from './Common';
import '../styles/gate.css';

/**
 * Cổng phụ huynh: một phép cộng người lớn làm được, trẻ nhỏ khó đoán. Dùng trước chế độ phụ huynh và trước mọi liên kết
 * ra ngoài app trong app Android/iOS (App Store Kids Category / Google Play Families — apps/learner/resources/README.md).
 * `overlay`: hiện đè lên trang đang xem (hộp thoại) thay vì chiếm cả trang.
 */
export function ParentGate({ onPass, onCancel, text = 'Để mở chế độ phụ huynh, xin trả lời phép tính:', okLabel = 'Mở', overlay }: {
  onPass: () => void;
  onCancel: () => void;
  text?: string;
  okLabel?: string;
  overlay?: boolean;
}) {
  const make = () => { const a = 6 + Math.floor(Math.random() * 4); const b = 5 + Math.floor(Math.random() * 5); return { a, b }; };
  const [q, setQ] = useState(make);
  const [v, setV] = useState('');
  const [wrong, setWrong] = useState(false);
  const ok = () => {
    if (Number(v) === q.a + q.b) onPass();
    else { setWrong(true); setV(''); setQ(make()); }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setV((x) => (x.length < 2 ? x + e.key : x));
      else if (e.key === 'Backspace') setV((x) => x.slice(0, -1));
      else if (e.key === 'Escape' && overlay) onCancel();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [overlay, onCancel]);
  return (
    <div className={`ln-gate${overlay ? ' ln-gate--overlay' : ''}`} {...(overlay ? { role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'ln-gate-title' } : {})}>
      <div className="ln-gate__card">
        <Icon name="parent" size={44} />
        <h1 id="ln-gate-title" className="ln-gate__title">Dành cho bố mẹ</h1>
        <p className="ln-gate__text">{text}</p>
        <p className="ln-gate__q" aria-live="polite">{q.a} + {q.b} = <span className="ln-gate__ans">{v || '?'}</span></p>
        {wrong && <p className="ln-gate__wrong">Chưa đúng, mời thử phép tính mới.</p>}
        <NumberPad onDigit={(d) => setV((x) => (x.length < 2 ? x + d : x))} onBack={() => setV((x) => x.slice(0, -1))} onOk={ok} okLabel={okLabel} okDisabled={!v} />
        <Button variant="ghost" block onClick={onCancel}>Quay lại</Button>
      </div>
    </div>
  );
}
