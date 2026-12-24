/** /vao-the — học sinh vào học bằng thẻ QR (docs/QUAN_LI_TAI_KHOAN.md). */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCardSignIn, useCurrentUser, useSignOut } from '@openedu/data';
import { Button, Icon, Mascot, sfx } from '@openedu/ui';
import { LoadingScreen } from '../../components/Common';
import { errText } from '../../lib/util';
import { cardToken, qrDetector } from '../../lib/vaoThe';

export default function VaoThe() {
  const nav = useNavigate();
  const meQ = useCurrentUser();
  const signIn = useCardSignIn();
  const signOut = useSignOut();
  const [token, setToken] = useState(() => cardToken(window.location.hash));
  const [broken, setBroken] = useState(() => window.location.hash.length > 1 && !cardToken(window.location.hash));
  const tried = useRef<string | null>(null);
  // Mã không nằm lại trên thanh địa chỉ và trong lịch sử của máy dùng chung. Trang đang mở mà quét thẻ khác thì nhận thẻ đó.
  useEffect(() => {
    const read = () => {
      const h = window.location.hash;
      if (h.length < 2) return;
      window.history.replaceState(window.history.state, '', window.location.pathname);
      setToken(cardToken(h));
      setBroken(!cardToken(h));
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const go = async (t: string) => {
    tried.current = t;
    if (meQ.data) await signOut.mutateAsync(undefined).catch(() => undefined);
    signIn.mutate(t, { onSuccess: () => { sfx.correct(); nav('/', { replace: true }); } });
  };
  const signedOut = !meQ.isPending && !meQ.data;
  useEffect(() => { if (token && signedOut && tried.current !== token) void go(token); });

  if (meQ.isPending || signIn.isPending || signOut.isPending) return <LoadingScreen label="Đang mở lớp học của em" />;
  const other = meQ.data;
  if (token && other && !signIn.isSuccess) {
    return (
      <div className="ln-state" data-testid="card-switch">
        <Mascot id={other.avatarMascot} mood="wave" size={130} title="" />
        <h1 className="ln-state__title">Máy đang mở của {other.name}</h1>
        <p className="ln-state__text">Em có phải là {other.name} không?</p>
        <div className="ln-row ln-row--center">
          <Button size="lg" onClick={() => void go(token)} data-testid="card-switch-go">Không, vào bằng thẻ của em</Button>
          <Button size="lg" variant="secondary" onClick={() => nav('/', { replace: true })}>Đúng rồi, học tiếp</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="ln-state" data-testid="card-page">
      <Mascot id="nghe" mood={signIn.isError || broken ? 'sad' : 'wave'} size={120} title="" />
      <h1 className="ln-state__title">{signIn.isError || broken ? 'Chưa vào được' : 'Quét thẻ của em'}</h1>
      {signIn.isError ? <p className="ln-alert" role="alert"><Icon name="hint" size={22} /> {errText(signIn.error)}</p> : broken ? <p className="ln-state__text">Thẻ này chưa đúng. Em quét lại hoặc nhờ thầy/cô nhé.</p> : null}
      <CardScanner onToken={(t) => { setBroken(false); setToken(t); void go(t); }} />
      <div className="ln-row ln-row--center">
        {signIn.isError && token ? <Button size="lg" onClick={() => void go(token)}>Thử lại</Button> : null}
        <Link className="ln-link" to="/dang-nhap">Đăng nhập bằng tên</Link>
      </div>
    </div>
  );
}

/** Quét ngay trong app khi trình duyệt đọc được mã QR; không thì chỉ cách dùng máy ảnh của máy. */
function CardScanner({ onToken }: { onToken: (t: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'wait' | 'none' | 'ready' | 'on' | 'denied'>('wait');
  const [face, setFace] = useState<'environment' | 'user'>('environment');
  const [wrong, setWrong] = useState(false);
  const done = useRef(onToken);
  done.current = onToken;
  useEffect(() => { let ok = true; void qrDetector().then((d) => { if (ok) setState(d ? 'ready' : 'none'); }); return () => { ok = false; }; }, []);
  useEffect(() => {
    if (state !== 'on') return;
    let alive = true;
    let stream: MediaStream | null = null;
    let timer = 0;
    void (async () => {
      const det = await qrDetector();
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: face }, audio: false }); } catch { if (alive) setState('denied'); return; }
      const v = video.current;
      if (!alive || !v || !det) { stream.getTracks().forEach((t) => t.stop()); return; }
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      const look = async () => {
        if (!alive) return;
        const hits = v.readyState >= 2 ? await det.detect(v).catch(() => []) : [];
        if (!alive) return;
        const t = hits.map((h) => cardToken(h.rawValue)).find(Boolean);
        if (t) { done.current(t); return; }
        setWrong(hits.length > 0);
        timer = window.setTimeout(() => void look(), 250);
      };
      void look();
    })();
    return () => { alive = false; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [state, face]);

  if (state === 'wait') return null;
  if (state === 'on') {
    return (
      <div className="ln-scan">
        <video ref={video} muted playsInline aria-label="Hình từ máy ảnh" />
        <p role="status">{wrong ? 'Mã này không phải thẻ đăng nhập.' : 'Đưa thẻ vào giữa khung hình.'}</p>
        <Button variant="ghost" onClick={() => setFace((f) => (f === 'user' ? 'environment' : 'user'))}>Đổi máy ảnh trước / sau</Button>
      </div>
    );
  }
  if (state === 'ready') return <Button size="xl" onClick={() => setState('on')} data-testid="card-scan">Mở máy ảnh để quét</Button>;
  return <p className="ln-state__text">{state === 'denied' ? 'Máy chưa cho dùng máy ảnh. ' : ''}Mở ứng dụng Máy ảnh (Camera) của điện thoại hoặc máy tính bảng, đưa vào mã trên thẻ rồi chạm vào địa chỉ hiện ra.</p>;
}
