/**
 * Bài đã giao của một lớp, gộp mọi loại bài (docs/BAO_CAO_BAI_GIAO.md).
 * - useGivenRows: danh sách (nhẹ, chưa có kết quả): bài giảng, gói câu hỏi, gói HTML5, ôn thi, đề kiểm tra, bài viết, hộp nộp bài.
 * - useGivenReports: kết quả của các bài đang cần xem. Tải dần, mỗi lúc vài bài, để lớp có nhiều bài vẫn mở nhanh.
 */
import { useMemo } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { SUBJECTS, UNGRADED_TYPE_LIST, type Assignment, type DropBox, type DropItem, type DropRound, type Item, type OnThiAssignment, type Profile, type SubjectId } from '@openedu/contracts';
import {
  buildAssignmentReport, buildPackageAssignmentReport, buildQPackAssignmentReport, dropGiven, dropOtherReport, examGiven, examOtherReport, getDropSource, onThiGiven, onThiKeys, onThiOtherReport,
  orderedItemIds, qpackKeys, useAssignments, useDataSource, useExamService, useItemsByIds, useLessons, useMyAccess, useOnThiService, usePackages, useQPackReports, useQPacks, workGiven, workOtherReport,
  type AssignmentReport, type GivenItem, type GivenKind,
} from '@openedu/data';
import type { ShareInfo } from '../../components/ShareLink';
import { resultPath } from '../../lib/givenPath';

const LIVE = 60_000;
/** Số tệp mỗi lần hỏi hộp nộp bài (mức tối đa máy chủ cho). */
const PAGE = 200;
/** Số bài tải kết quả cùng lúc. */
const AT_ONCE = 12;

export interface GivenRow extends GivenItem {
  /** Trang xem kết quả của bài. */
  href: string;
  /** Nơi sửa, đóng, xoá bài (các loại bài có trang riêng). */
  manage?: { to: string; label: string };
  share: Omit<ShareInfo, 'students'> | null;
  drop?: { box: DropBox; round: DropRound };
  onthi?: OnThiAssignment;
}
export const isOther = (k: GivenKind) => k === 'exam' || k === 'onthi' || k === 'work' || k === 'drop';

/** Link mở thẳng bài ở app học sinh (gói câu hỏi theo id bài giao; bài giảng, gói HTML5 theo id nội dung kèm lần giao). */
export function shareOf(a: Assignment): Omit<ShareInfo, 'students'> | null {
  if (a.targetType === 'practice') return null;
  const pack = a.targetType === 'qpack';
  return { kind: a.targetType, id: pack ? a.id : a.targetId, ...(pack ? {} : { giao: a.id }), title: a.title, openAt: a.openAt, dueAt: a.dueAt ?? null };
}

/** Dòng của một bài giảng / gói câu hỏi / gói HTML5, khi chỉ có bài giao. */
export const rowOf = (a: Assignment): GivenRow => ({ a, kind: a.targetType, href: resultPath(a), share: shareOf(a) });

export function useGivenRows(classId: string) {
  const ds = useDataSource();
  const exam = useExamService();
  const onthi = useOnThiService();
  const { can } = useMyAccess();
  const on = !!classId;
  const base = useAssignments({ classId: classId || undefined });
  const lessons = useLessons();
  const packs = useQPacks();
  const pkgs = usePackages();
  const exams = useQuery({ queryKey: ['other-report', 'exams', classId], queryFn: () => exam.listExams({ classId, status: 'published' }), enabled: on && can('de-kiem-tra') });
  const rounds = useQuery({ queryKey: onThiKeys.assignments(), queryFn: () => onthi.listAssignments(), enabled: on && can('on-thi') });
  const works = useQuery({ queryKey: ['other-report', 'work', classId], queryFn: () => ds.listWorkTasks({ classId }), enabled: on && can('bai-viet') });
  const drops = useQuery({
    queryKey: ['other-report', 'drop', classId], enabled: on && can('nop-bai'),
    queryFn: async () => { const src = await getDropSource(ds); return (await Promise.all([src.list(classId, false), src.list(classId, true)])).flatMap((l) => l.boxes); },
  });
  const rows = useMemo<GivenRow[]>(() => {
    const L = new Map((lessons.data ?? []).map((l) => [l.id, l]));
    const P = new Map((packs.data ?? []).map((p) => [p.id, p]));
    const H = new Map((pkgs.data ?? []).map((p) => [p.id, p]));
    return [
      ...(base.data ?? []).map((a): GivenRow => {
        const src = a.targetType === 'lesson' ? L.get(a.targetId) : a.targetType === 'qpack' ? P.get(a.targetId) : undefined;
        const topics = a.targetType === 'qpack' ? P.get(a.targetId)?.topics.join(' ') : '';
        return { ...rowOf(a), ...(src ? { subject: src.subject } : {}), words: `${src?.title ?? H.get(a.targetId)?.title ?? ''} ${topics ?? ''}` };
      }),
      ...(exams.data ?? []).filter((e) => !!e.openAt).map((e): GivenRow => {
        const g = examGiven(e);
        return { a: g.assignment, kind: 'exam', subject: e.subject, href: g.link, manage: { to: `/de-kiem-tra/${encodeURIComponent(e.id)}/sua`, label: 'Mở đề để sửa' }, share: { kind: 'exam', id: e.id, title: e.title, openAt: e.openAt, dueAt: e.closeAt } };
      }),
      ...(rounds.data ?? []).filter((a) => a.targets.some((t) => t.classId === classId)).map((a): GivenRow => {
        const g = onThiGiven(a, classId);
        return { a: g.assignment, kind: 'onthi', onthi: a, words: a.style === 'vio' ? 'VioEdu' : 'Trạng Nguyên Tiếng Việt', href: g.link, manage: { to: g.link, label: 'Sửa ở trang ôn thi' }, share: { kind: 'onthi', id: a.id, title: a.title, openAt: a.openAt, dueAt: a.dueAt ?? null } };
      }),
      ...(works.data ?? []).map((t): GivenRow => {
        const g = workGiven(t);
        return { a: g.assignment, kind: 'work', subject: t.subject, words: t.prompt.text.slice(0, 200), href: g.link, manage: { to: `/bai-viet?lop=${encodeURIComponent(classId)}`, label: 'Sửa ở trang Bài viết' }, share: { kind: 'work', id: t.id, title: t.title, dueAt: t.dueAt ?? null } };
      }),
      ...(drops.data ?? []).flatMap((box) => box.rounds.map((round): GivenRow => {
        const g = dropGiven(box, round);
        return { a: g.assignment, kind: 'drop', ...(box.subject && SUBJECTS[box.subject as SubjectId] ? { subject: box.subject as SubjectId } : {}), words: box.tags.join(' '), href: g.link, manage: { to: g.link, label: 'Mở hộp để sửa, đóng' }, share: { kind: 'drop', id: box.id, title: box.title, openAt: round.opensAt, dueAt: round.closesAt }, drop: { box, round } };
      })),
    ];
  }, [base.data, lessons.data, packs.data, pkgs.data, exams.data, rounds.data, works.data, drops.data, classId]);
  const others = [['đề kiểm tra', exams], ['ôn thi', rounds], ['bài viết', works], ['hộp nộp bài', drops]] as const;
  return {
    rows, assignments: base.data ?? [],
    isLoading: on && [base, exams, rounds, works, drops].some((q) => q.isLoading),
    error: base.error,
    /** Tên các loại bài chưa tải được danh sách. */
    failed: others.filter(([, q]) => q.error).map(([n]) => n as string),
    refetch: () => { for (const q of [base, exams, rounds, works, drops]) if (q.error) void q.refetch(); },
  };
}

export interface GivenReports {
  reports: Record<string, AssignmentReport>;
  /** Bài chưa tải được kết quả (theo id). */
  bad: ReadonlySet<string>;
  /** Số bài đã có kết quả (hoặc báo lỗi). Đủ hết khi bằng số bài đưa vào. */
  settled: number;
  refetch: () => void;
}

/** Kết quả của các bài trong danh sách. Bài đứng trước tải trước; mỗi lúc tải `AT_ONCE` bài. */
export function useGivenReports(all: GivenRow[], students: Pick<Profile, 'id' | 'name'>[] | undefined): GivenReports {
  const ds = useDataSource();
  const exam = useExamService();
  const onthi = useOnThiService();
  const qc = useQueryClient();
  const lessons = useLessons();
  const classId = all[0]?.a.classId ?? '';
  const keyOf = (r: GivenRow): readonly unknown[] => (r.kind === 'qpack' ? qpackKeys.report(r.a.id) : r.kind === 'exam' ? ['other-report', 'exam', r.a.targetId] : r.kind === 'onthi' ? onThiKeys.assignReport(r.a.targetId)
    : r.kind === 'work' ? ['other-report', 'subs', classId] : r.kind === 'drop' ? ['other-report', 'drop-items', r.a.targetId, r.drop?.round.sent] : ['assign-report-events', r.a.id]);
  // Cửa sổ trượt: bài nào xong (hoặc lỗi) thì nhường chỗ cho bài kế tiếp.
  let waiting = 0;
  const rows = !students ? [] : all.filter((r) => { const st = qc.getQueryState(keyOf(r)); return st?.data !== undefined || st?.status === 'error' || ++waiting <= AT_ONCE; });
  const of = (...k: GivenKind[]) => rows.filter((r) => k.includes(r.kind));

  const own = of('lesson', 'package', 'practice');
  const evQ = useQueries({ queries: own.map((r) => ({ queryKey: keyOf(r), queryFn: () => ds.listEvents({ assignmentIds: [r.a.id], limit: 50_000 }), staleTime: 30_000 })) });
  const byLesson = useMemo(() => new Map((lessons.data ?? []).map((l) => [l.id, l])), [lessons.data]);
  // Dạng câu: câu vẽ, ghi âm, viết, bình chọn không tính vào điểm.
  const items = useItemsByIds([...new Set(own.filter((r) => r.kind === 'lesson').flatMap((r) => orderedItemIds(byLesson.get(r.a.targetId), [])))].sort());
  const ungraded = useMemo(() => new Set(Object.values(items.data ?? {}).filter((i): i is Item => !!i && UNGRADED_TYPE_LIST.includes(i.type)).map((i) => i.id)), [items.data]);

  const packs = of('qpack');
  const packQ = useQPackReports(packs.map((r) => r.a.id));
  // Đề, bài viết: vừa chấm xong quay lại thì số chờ chấm phải đúng ngay, nên luôn hỏi lại khi mở trang.
  const exams = of('exam');
  const examQ = useQueries({ queries: exams.map((r) => ({ queryKey: keyOf(r), queryFn: () => exam.getReport(r.a.targetId), staleTime: LIVE, refetchOnMount: 'always' as const })) });
  const rounds = of('onthi');
  const onthiQ = useQueries({ queries: rounds.map((r) => ({ queryKey: keyOf(r), queryFn: () => onthi.assignmentReport(r.a.targetId), staleTime: LIVE })) });
  const works = of('work');
  const tasks = useQuery({ queryKey: ['other-report', 'work', classId], queryFn: () => ds.listWorkTasks({ classId }), enabled: !!works.length });
  const subs = useQuery({ queryKey: ['other-report', 'subs', classId], queryFn: () => ds.listSubmissions({ classId }), enabled: !!works.length, staleTime: LIVE, refetchOnMount: 'always' });
  const drops = of('drop');
  const dropQ = useQueries({
    queries: drops.map((r) => ({
      queryKey: keyOf(r), staleTime: LIVE,
      queryFn: async () => {
        const d = r.drop!;
        const got: DropItem[] = [];
        if (!d.round.sent) return got;
        const src = await getDropSource(ds);
        // Lấy hết các trang: thiếu trang cuối thì em nộp sớm nhất bị ghi là chưa nộp.
        for (let offset = 0; offset < 5000; offset += PAGE) {
          const { rows: page } = await src.find({ boxId: d.box.id, roundId: d.round.id, limit: PAGE, offset });
          got.push(...page);
          if (page.length < PAGE) break;
        }
        return got;
      },
    })),
  });

  const roster = (students ?? []).map((s) => ({ id: s.id, name: s.name }));
  const reports: Record<string, AssignmentReport> = {};
  own.forEach((r, i) => {
    const events = evQ[i]?.data;
    if (!events || lessons.isLoading) return;
    reports[r.a.id] = r.kind === 'package' ? buildPackageAssignmentReport({ assignment: r.a, students: roster, events }) : buildAssignmentReport({ assignment: r.a, lesson: byLesson.get(r.a.targetId), students: roster, events, ungraded });
  });
  for (const r of packs) { const p = packQ.data[r.a.id]; if (p) reports[r.a.id] = buildQPackAssignmentReport({ assignment: r.a, ...p }); }
  exams.forEach((r, i) => { const d = examQ[i]?.data; if (d) reports[r.a.id] = examOtherReport(d); });
  rounds.forEach((r, i) => { const d = onthiQ[i]?.data; if (d) reports[r.a.id] = onThiOtherReport(d, classId); });
  if (subs.data) for (const r of works) { const t = tasks.data?.find((x) => x.id === r.a.targetId); if (t) reports[r.a.id] = workOtherReport(t, subs.data, roster); }
  drops.forEach((r, i) => { const d = dropQ[i]?.data; if (d) reports[r.a.id] = dropOtherReport(r.drop!.box, r.drop!.round, d, roster); });

  const bad = new Set(rows.filter((r) => !reports[r.a.id] && qc.getQueryState(keyOf(r))?.status === 'error').map((r) => r.a.id));
  return {
    reports, bad, settled: all.filter((r) => reports[r.a.id] || bad.has(r.a.id)).length,
    refetch: () => { for (const r of all) if (qc.getQueryState(keyOf(r))?.status === 'error') void qc.refetchQueries({ queryKey: keyOf(r) }); },
  };
}
