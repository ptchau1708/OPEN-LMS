import { afterEach, describe, expect, it } from 'vitest';
import type { AnyResponse, Item, ScoreResult, Submission, WorkTask } from '@openedu/contracts';
import { isLegacyGrade, isLegacyTaskId, isLegacyWork, LEGACY_NO_REDO, LEGACY_NO_REGRADE } from '../assess';
import { DemoDataSource } from '../demo/DemoDataSource';
import { legacyAppUrl, setEnvOverrides } from '../env';
import { WORK_TASK_IDS } from '../seed';
import { MemoryStorage, readJson, writeJson } from '../storage';

const NOW = new Date('2026-12-15T10:00:00+07:00');
const fakeScore = (_i: Item, _r: AnyResponse | undefined): ScoreResult => ({ graded: true, correct: true, score: 1 });

describe('chuyển đổi — nút "Mở app cũ" (VITE_LEGACY_URL)', () => {
  afterEach(() => setEnvOverrides({}));

  it('không đặt → ẩn; đặt địa chỉ http(s) → dùng; sai dạng hoặc giao thức khác → ẩn', () => {
    setEnvOverrides({ VITE_LEGACY_URL: '' });
    expect(legacyAppUrl()).toBeUndefined();
    setEnvOverrides({ VITE_LEGACY_URL: 'https://cu.truong.edu.vn' });
    expect(legacyAppUrl()).toBe('https://cu.truong.edu.vn/');
    setEnvOverrides({ VITE_LEGACY_URL: ' http://192.168.1.5:8080/lich-su ' });
    expect(legacyAppUrl()).toBe('http://192.168.1.5:8080/lich-su');
    setEnvOverrides({ VITE_LEGACY_URL: 'javascript:alert(1)' });
    expect(legacyAppUrl()).toBeUndefined();
    setEnvOverrides({ VITE_LEGACY_URL: 'cu.truong.edu.vn' });
    expect(legacyAppUrl()).toBeUndefined();
  });
});

describe('chuyển đổi — bài nộp từ app cũ', () => {
  it('nhận ra theo mã bài giao v1ex_… hoặc bản chấm v1:…', () => {
    expect(isLegacyTaskId('v1ex_123')).toBe(true);
    expect(isLegacyTaskId('wt-4a-tong-hieu')).toBe(false);
    expect(isLegacyTaskId(undefined)).toBe(false);
    expect(isLegacyGrade({ model: 'v1:diem-cu' })).toBe(true);
    expect(isLegacyGrade({ model: 'v1:gpt-4o' })).toBe(true);
    expect(isLegacyGrade({ model: 'manual/teacher' })).toBe(false);
    expect(isLegacyGrade(null)).toBe(false);
    // GV sửa điểm bài cũ bằng "Tự chấm" → bản chấm mới không còn v1:, nhưng bài vẫn là bài cũ theo mã bài giao
    expect(isLegacyWork({ taskId: 'v1ex_9', grade: { model: 'manual/teacher' } })).toBe(true);
    expect(isLegacyWork({ taskId: 'wt-1', grade: { model: 'v1:diem-cu' } })).toBe(true);
    expect(isLegacyWork({ taskId: 'wt-1', grade: { model: 'google/gemini-2.5-flash' } })).toBe(false);
  });

  it('demo: không chấm lại AI, không trả lại cho HS; duyệt / tự chấm vẫn được', async () => {
    const storage = new MemoryStorage();
    const ds = new DemoDataSource({ storage, now: () => NOW, relayUrl: 'ws://127.0.0.1:1', score: fakeScore });
    await ds.signIn('cothu', '123456');
    // Dựng một bài chuyển từ app cũ từ bài mẫu đã có điểm AI (giống tools/migrate-v1/06_history.sql).
    const graded = (await ds.listSubmissions({ taskId: WORK_TASK_IDS.toan4 })).find((s) => s.grade && s.status !== 'approved')!;
    expect(graded).toBeTruthy();
    const tasks = readJson<WorkTask[]>(storage, 'workTasks', []);
    const base = tasks.find((t) => t.id === WORK_TASK_IDS.toan4)!;
    writeJson(storage, 'workTasks', [...tasks, { ...base, id: 'v1ex_42', title: '[App cũ] Kiểm tra giữa kì I', allowPhoto: false }]);
    writeJson(storage, 'submissions', readJson<Submission[]>(storage, 'submissions', []).map((s) => (s.id === graded.id ? { ...s, taskId: 'v1ex_42' } : s)));

    await expect(ds.requestAiGrade(graded.id)).rejects.toThrow(LEGACY_NO_REGRADE);
    await expect(ds.reviewGrade({ submissionId: graded.id, teacherId: 'u-cothu', decision: 'regrade' })).rejects.toThrow(LEGACY_NO_REGRADE);
    await expect(ds.reviewGrade({ submissionId: graded.id, teacherId: 'u-cothu', decision: 'redo', note: 'Làm lại' })).rejects.toThrow(LEGACY_NO_REDO);
    expect((await ds.getSubmission(graded.id))?.status).toBe(graded.status);

    const ok = await ds.reviewGrade({ submissionId: graded.id, teacherId: 'u-cothu', decision: 'edited', manual: true, final: { level: 'H', total: 7 } });
    expect(ok.status).toBe('approved');
    expect(ok.final?.total).toBe(7);
    expect(isLegacyWork(ok)).toBe(true);
  });
});
