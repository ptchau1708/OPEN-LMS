import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { fmtBytes, type AnyResponse, type Item, type ScoreResult, type SubmissionDetail } from '@openedu/contracts';
import { DemoDataSource } from '../demo/DemoDataSource';
import { getSubmissionStore } from '../luutru';
import { imageBytes } from '../luutru/demo';
import { buildGradeSheet, buildZip, gradeSheetRows, parseGradeSheet, parseLevel, planGradeSheet, safeFileName } from '../luutru/sheet';
import { readXlsx, writeXlsx } from '../import/xlsx';
import { WORK_TASK_IDS } from '../seed';
import { MemoryStorage } from '../storage';

const NOW = new Date('2026-12-05T10:00:00+07:00');
const fakeScore = (_i: Item, _r: AnyResponse | undefined): ScoreResult => ({ graded: true, correct: true, score: 1 });
const demo = () => new DemoDataSource({ storage: new MemoryStorage(), now: () => NOW, relayUrl: 'ws://127.0.0.1:1', score: fakeScore });

const roster = [{ id: 's1', name: 'Nguyễn An' }, { id: 's2', name: 'Trần Bình' }, { id: 's3', name: 'Lê Chi' }];
const sub = (id: string, studentId: string, extra: Partial<SubmissionDetail> = {}): SubmissionDetail => ({
  id, taskId: 't', studentId, kind: 'photo', images: [], submittedBy: 'student', status: 'submitted', createdAt: '2026-12-01T00:00:00Z', ...extra,
});

describe('Bảng chấm Excel', () => {
  it('tải về → điền → tải lên: chấm em đã nộp, em chưa nộp thành "bài trên giấy", báo dòng lỗi', () => {
    const subs = [
      sub('a', 's1'),
      sub('b', 's2', { status: 'approved', grade: { level: 'H', total: 7, max: 10 } as SubmissionDetail['grade'], final: { level: 'H', total: 7, max: 10, criteria: [], feedbackStudent: 'Em làm khá.', feedbackParent: 'Con làm khá.' } }),
    ];
    const rows = gradeSheetRows(roster, subs);
    expect(rows.map((r) => [r.name, r.submissionId ?? '', r.level ?? ''])).toEqual([['Nguyễn An', 'a', ''], ['Trần Bình', 'b', 'H'], ['Lê Chi', '', '']]);
    // Bản AI chấm chưa duyệt: không điền sẵn (tải lên không vô tình duyệt bản AI).
    expect(gradeSheetRows(roster, [sub('x', 's1', { status: 'graded', grade: { level: 'T', total: 9, max: 10 } as SubmissionDetail['grade'] })])[0]?.level).toBeUndefined();
    const bytes = buildGradeSheet({ taskTitle: 'Tả cảnh', className: '5A', rubric: { title: 'Tả cảnh', maxScore: 10, criteria: [] }, rows });
    const sheet = readXlsx(bytes, { sheet: 'Bảng chấm' }).rows;
    expect(sheet[0].slice(0, 5)).toEqual(['STT', 'Họ và tên', 'Trạng thái', 'Mức (T/H/C)', 'Điểm (thang 10)']);
    // GV điền (giữ nguyên cột Mã):
    sheet[1][3] = 'T'; sheet[1][5] = 'Em tả sinh động.';
    sheet[2][5] = 'Em viết hay hơn rồi.'; // chỉ sửa nhận xét → giữ mức H, điểm 7
    sheet[3][3] = 'Hoàn thành'; sheet[3][4] = '6,5';
    sheet.push(['4', 'Người lạ', '', 'X', '', '', '', '', '', '']);
    const parsed = parseGradeSheet(writeXlsx([{ name: 'Bảng chấm', rows: sheet }]));
    expect(parsed.errors).toEqual([]);
    const plan = planGradeSheet(parsed.rows, { subs, roster, rubric: { maxScore: 10, scoring: 'diem' } });
    expect(plan.actions.map((a) => [a.kind, a.name, a.final.level, a.final.total])).toEqual([
      ['grade', 'Nguyễn An', 'T', undefined],
      ['grade', 'Trần Bình', 'H', 7],
      ['paper', 'Lê Chi', 'H', 6.5],
    ]);
    expect(plan.actions[1]).toMatchObject({ changed: true, final: { feedbackStudent: 'Em viết hay hơn rồi.', feedbackParent: 'Con làm khá.' } });
    expect(plan.skipped).toEqual([{ line: 5, name: 'Người lạ', reason: 'Mức “X” không hợp lệ (ghi T, H hoặc C).' }]);
  });

  it('không tính điểm: không có cột điểm; khớp theo họ tên khi mất cột mã; trùng tên thì bỏ qua', () => {
    const bytes = buildGradeSheet({ taskTitle: 'Viết đoạn', rubric: { title: 'Viết', maxScore: 10, scoring: 'muc', criteria: [] }, rows: gradeSheetRows(roster, []) });
    expect(readXlsx(bytes).rows[0]).not.toContain('Điểm (thang 10)');
    const parsed = parseGradeSheet(writeXlsx([{ name: 'X', rows: [['Họ và tên', 'Mức'], ['nguyen an', 'HTT'], ['Lê Chi', 'C'], ['Bình', '']] }]));
    const two = [...roster, { id: 's4', name: 'Lê Chi' }];
    const plan = planGradeSheet(parsed.rows, { subs: [sub('a', 's1')], roster: two, rubric: { maxScore: 10, scoring: 'muc' } });
    expect(plan.actions.map((a) => [a.name, a.final.level, a.final.total])).toEqual([['Nguyễn An', 'T', undefined]]);
    expect(plan.skipped[0]?.reason).toContain('Trùng tên');
    expect(plan.blank).toBe(1);
    expect(['T', 'htt', 'Hoàn thành tốt', 'H', 'ht', 'C', 'CHT', 'chưa hoàn thành'].map(parseLevel)).toEqual(['T', 'T', 'T', 'H', 'H', 'C', 'C', 'C']);
    expect(parseGradeSheet(writeXlsx([{ name: 'A', rows: [['a', 'b']] }])).errors[0]).toContain('Họ và tên');
  });

  it('tệp nén giữ tên thư mục không dấu; dung lượng dễ đọc', () => {
    const z = unzipSync(buildZip([{ path: `01_${safeFileName('Nguyễn Văn Đức')}/trang-1.jpg`, data: new Uint8Array([1, 2, 3]), store: true }, { path: 'de-bai.txt', data: new TextEncoder().encode('Đề') }]));
    expect(Object.keys(z).sort()).toEqual(['01_Nguyen Van Duc/trang-1.jpg', 'de-bai.txt']);
    expect([fmtBytes(0), fmtBytes(1536), fmtBytes(5 * 1048576 + 300000), fmtBytes(250 * 1048576)]).toEqual(['0 B', '1,5 KB', '5,3 MB', '250 MB']);
    expect(imageBytes({ url: `data:image/jpeg;base64,${'A'.repeat(400)}` })).toBe(300);
  });
});

describe('Bài nộp & lưu trữ — demo', () => {
  it('GV: dung lượng, xoá ảnh (giữ kết quả), xoá hẳn; GV lớp khác không xoá được; quản trị xem thống kê', async () => {
    const ds = demo();
    await ds.signIn('cothu', '123456');
    const st = getSubmissionStore(ds);
    const subs = await ds.listSubmissions({ taskId: WORK_TASK_IDS.toan4 });
    const approved = subs.find((s) => s.status === 'approved' && s.images.length)!;
    const other = subs.find((s) => s.id !== approved.id && s.images.length)!;
    const info = await st.fileInfo([approved.id, other.id]);
    expect(info[approved.id]?.files).toBe(approved.images.length);
    expect(info[approved.id]?.bytes).toBeGreaterThan(10_000);
    const r = await st.clearFiles([approved.id]);
    expect(r).toEqual({ cleared: 1, files: approved.images.length });
    const after = await ds.getSubmission(approved.id);
    expect([after?.images.length, after?.status, !!after?.filesClearedAt, !!after?.final]).toEqual([0, 'approved', true, true]);
    expect(await st.remove([other.id])).toEqual({ removed: 1, files: other.images.length });
    expect(await ds.getSubmission(other.id)).toBeNull();
    await expect(st.usage()).rejects.toThrow(/quản trị/);

    await ds.signOut();
    await ds.signIn('thaynam', '123456');
    const left = (await ds.listSubmissions({ taskId: WORK_TASK_IDS.toan4 })).map((s) => s.id);
    if (left.length) await expect(st.clearFiles(left.slice(0, 1))).rejects.toThrow(/không thuộc lớp/);
  });

  it('quản trị: thống kê theo GV (gồm HS lớp phụ trách), ước tính ở bản dùng thử', async () => {
    const ds = demo();
    await ds.signIn('admin', '123456');
    const u = await getSubmissionStore(ds).usage();
    expect(u.estimated).toBe(true);
    const thu = u.rows.find((x) => x.name.includes('Thu'))!;
    expect(thu.classes).toBeGreaterThan(0);
    expect(thu.students).toBeGreaterThan(5);
    expect(thu.submissionFiles).toBeGreaterThan(0);
    expect(thu.totalBytes).toBe(thu.submissionBytes + thu.discussionBytes);
    expect(u.rows[0]!.totalBytes).toBeGreaterThanOrEqual(u.rows[u.rows.length - 1]!.totalBytes);
    expect(u.total.bytes).toBeGreaterThanOrEqual(thu.totalBytes);
  });
});
