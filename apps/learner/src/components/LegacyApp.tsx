import { useState } from 'react';
import { legacyAppUrl } from '@openedu/data';
import { Button, Icon, sfx } from '@openedu/ui';
import { useUi } from '../lib/store';
import { isNativeApp } from '../lib/util';
import { ParentGate } from './ParentGate';

/**
 * Nút "Mở app cũ" (chỉ xem lịch sử) trong thời gian chuyển đổi — docs/CUTOVER.md. Không đặt VITE_LEGACY_URL → không hiện.
 * Web: mở thẻ mới. App Android/iOS: liên kết ra ngoài phải qua cổng phụ huynh (trừ khi đang ở chế độ phụ huynh đã mở cổng),
 * rồi chuyển trang để Capacitor mở bằng trình duyệt của máy.
 */
export function LegacyAppButton({ block, size = 'lg', className }: { block?: boolean; size?: 'md' | 'lg'; className?: string }) {
  const url = legacyAppUrl();
  const gateOpen = useUi((s) => s.parentGateOpen);
  const [asking, setAsking] = useState(false);
  if (!url) return null;
  const native = isNativeApp();
  const go = () => {
    if (native) window.location.assign(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  };
  const click = () => {
    sfx.tap();
    if (native && !gateOpen) setAsking(true);
    else go();
  };
  return (
    <>
      <Button size={size} block={block} variant="secondary" className={className} onClick={click} icon={<Icon name="clock" size={size === 'lg' ? 26 : 20} />} data-testid="legacy-app">
        Mở app cũ (xem lịch sử)
      </Button>
      {asking && (
        <ParentGate overlay text="Để mở app cũ, xin trả lời phép tính:" onPass={() => { setAsking(false); go(); }} onCancel={() => setAsking(false)} />
      )}
    </>
  );
}
