/** @openedu/ui speech: máy không có giọng thì dùng nguồn đọc thay (setCloudSpeaker). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasVoice, setCloudSpeaker, speak, speechParts, stopSpeaking } from '@openedu/ui';

class FakeAudio {
  static all: FakeAudio[] = [];
  onended: (() => void) | null = null; onerror: (() => void) | null = null; playbackRate = 1; paused = false;
  constructor(public src: string) { FakeAudio.all.push(this); }
  play() { return Promise.resolve(); }
  pause() { this.paused = true; }
}
const tick = () => new Promise((r) => setTimeout(r, 0));
beforeEach(() => { FakeAudio.all = []; vi.stubGlobal('Audio', FakeAudio); });
afterEach(() => { stopSpeaking(); setCloudSpeaker(null); vi.unstubAllGlobals(); });

describe('đọc to khi máy không có giọng', () => {
  it('không có nguồn nào → báo không đọc được', () => {
    expect(hasVoice()).toBe(false);
    expect(speak('Con mèo')).toBe(false);
  });
  it('đọc lần lượt các phần rồi mới báo xong', async () => {
    const asked: string[] = [];
    setCloudSpeaker(async (t) => { asked.push(t); return `u${asked.length}`; });
    expect(hasVoice()).toBe(true);
    const end = vi.fn();
    expect(speak(`${'Mưa rơi. '.repeat(40)}Hết.`, { onEnd: end })).toBe(true);
    await tick(); expect(FakeAudio.all).toHaveLength(1);
    FakeAudio.all[0].onended?.(); await tick();
    expect(FakeAudio.all).toHaveLength(2); expect(end).not.toHaveBeenCalled();
    FakeAudio.all[1].onended?.(); await tick();
    expect(end).toHaveBeenCalledTimes(1);
  });
  it('bấm dừng khi đang tải thì không phát nữa, không gọi onEnd', async () => {
    let give: (v: string) => void = () => undefined;
    setCloudSpeaker(() => new Promise((r) => { give = r; }));
    const end = vi.fn();
    speak('Con mèo', { onEnd: end });
    stopSpeaking(); give('u'); await tick();
    expect(FakeAudio.all).toHaveLength(0); expect(end).not.toHaveBeenCalled();
  });
  it("'off' → thôi dùng nguồn này, báo lỗi cho nút loa", async () => {
    setCloudSpeaker(async () => 'off');
    const fail = vi.fn(), end = vi.fn();
    speak('Con mèo', { onFail: fail, onEnd: end }); await tick();
    expect(fail).toHaveBeenCalled(); expect(end).not.toHaveBeenCalled(); expect(hasVoice()).toBe(false);
  });
  it('chia đoạn dài ở cuối câu, không mất chữ', () => {
    const t = Array.from({ length: 30 }, (_, i) => `Câu số ${i} kể chuyện chú ong chăm chỉ.`).join(' ');
    const p = speechParts(t);
    expect(p.join(' ')).toBe(t);
    expect(p.every((x) => x.length <= 280 && x.endsWith('.'))).toBe(true);
    expect(speechParts('... !!!')).toEqual([]);
  });
});
