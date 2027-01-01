/**
 * Giao bài mới (/giao-bai/moi): chọn loại bài, chọn nội dung, giao cho ai, khi nào.
 * Bài giảng, gói câu hỏi (cả bài đọc), gói HTML5 giao ngay ở đây; ôn thi, đề kiểm tra, bài viết, hộp nộp bài có trang tạo riêng, ô chọn mở thẳng trang đó.
 * ?bai=<id> giao một bài giảng, ?goi=<id> giao một gói câu hỏi, ?lop=<id> chọn sẵn lớp; state.mau: giao lại theo một bài đã giao.
 * ?loai=qpack&mon=&mach=&hs=a,b: mở từ thống kê kiểm tra, hồ sơ: lọc sẵn đúng phần em yếu, chọn sẵn các em.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import {
  DEFAULT_ASSIGNMENT_READING, GUARD_OFF, passageWords, qpackDefaultMinutes, qpackSettingsError, QPACK_DEFAULT_SETTINGS, SUBJECTS, type Assignment, type AssignmentReading, type Grade, type GuardSettings, type Item, type LatePolicy, type Profile, type QPackSettings, type SubjectId, type TeacherFeature,
} from '@openedu/contracts';
import { GIVEN_LABEL, GUARD_NEED_SQL, guardMissed, itemLine, useCreateAssignment, useItemsByIds, useLessons, useMyAccess, usePackages, usePassagesForItems, useQPacks, useSaveAssignmentReading, useStudents, type GivenKind, type PickFilter } from '@openedu/data';
import { useFocusGrade } from '../../lib/focusGrade';
import { useClassPick } from '../../lib/assess';
import { Avatar, Btn, DateInput, ErrorNote, Field, Loading, PageHead, Seg } from '../../components/common';
import { ReadingModeEditor, readingStudents } from '../../components/ReadingMode';
import { GuardField } from '../../components/Guard';
import { ShareLinkDialog } from '../../components/ShareLink';
import { NoSkillNote } from '../../components/SkillTag';
import { useSpellItems } from '../../components/SpellingPick';
import { duePast, dueProblem, toLocalInput } from '../../lib/format';
import { QPackSettingsFields, qpackSettingsText } from '../qpack/packs';
import { shareOf } from './given';
import { KindIcon } from './GivenList';
import { PickContent, type PickItem } from './PickContent';
import { LateField } from './report';
import './giao.css';

type Kind = 'lesson' | 'package' | 'qpack';
const HERE: { id: Kind; hint: string }[] = [
  { id: 'lesson', hint: 'Học ở nhà, có câu hỏi chấm ngay' },
  { id: 'qpack', hint: 'Câu từ Ngân hàng, bài đọc hiểu' },
  { id: 'package', hint: 'H5P, SCORM, trò chơi tương tác' },
];
const AWAY: { id: GivenKind; hint: string; to: (lop: string) => string; feature: TeacherFeature }[] = [
  { id: 'onthi', hint: 'Trạng Nguyên, VioEdu, nhiều vòng', to: () => '/on-thi?giao=1', feature: 'on-thi' },
  { id: 'exam', hint: 'Có giờ làm bài, tính điểm', to: () => '/de-kiem-tra/ra-de', feature: 'de-kiem-tra' },
  { id: 'work', hint: 'Viết tay hoặc gõ, chấm theo tiêu chí', to: (l) => `/bai-viet?moi=1&lop=${l}`, feature: 'bai-viet' },
  { id: 'drop', hint: 'Thu ảnh, PDF, ghi âm', to: (l) => `/nop-bai?moi=1&lop=${l}`, feature: 'nop-bai' },
];
const at20 = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(20, 0, 0, 0); return toLocalInput(d); };
const DUE: { label: string; days: number | null }[] = [{ label: 'Tối nay', days: 0 }, { label: 'Tối mai', days: 1 }, { label: '3 ngày', days: 3 }, { label: '1 tuần', days: 7 }, { label: 'Không hạn', days: null }];

export default function NewAssign({ user }: { user: Profile }) {
  const { list: classList, cls, classId, setClassId, classes } = useClassPick(user);
  const lessons = useLessons(user.role === 'admin' ? {} : { ownerId: user.id });
  const pkgs = usePackages();
  const qpacks = useQPacks();
  const { can } = useMyAccess();
  const students = useStudents(classId || undefined);
  const create = useCreateAssignment();
  const [params] = useSearchParams();
  const mau = (useLocation().state as { mau?: Assignment } | null)?.mau;
  const [kind, setKind] = useState<Kind>(() => (params.get('goi') ? 'qpack' : HERE.find((k) => k.id === params.get('loai'))?.id ?? 'lesson'));
  const [targetId, setTargetId] = useState(() => params.get('goi') ?? params.get('bai') ?? '');
  const [qs, setQs] = useState<QPackSettings>(() => ({ ...QPACK_DEFAULT_SETTINGS, ...(mau?.qpack ?? {}) }));
  const [rcfg, setRcfg] = useState<AssignmentReading>(DEFAULT_ASSIGNMENT_READING);
  const saveReading = useSaveAssignmentReading();
  const [title, setTitle] = useState(mau?.title ?? '');
  const [hs] = useState(() => mau?.studentIds ?? (params.get('hs') ?? '').split(',').filter(Boolean));
  const [all, setAll] = useState(!hs.length);
  const [picked, setPicked] = useState<string[]>(hs);
  const [openAt, setOpenAt] = useState(() => toLocalInput(new Date()));
  const [dueAt, setDueAt] = useState(() => at20(3));
  const [late, setLate] = useState<LatePolicy>(mau?.latePolicy ?? 'allow');
  // Bài vừa giao: báo kèm nút chia sẻ link, xem trong danh sách.
  const [made, setMade] = useState<Assignment | null>(null);
  const [guard, setGuard] = useState<GuardSettings>(mau?.guard ?? GUARD_OFF);
  const [guardOff, setGuardOff] = useState(false);
  const [share, setShare] = useState(false);
  const focus = useFocusGrade().grade;
  const grade = (cls?.grade ?? focus) as Grade;
  const [filter, setFilter] = useState<PickFilter>(() => ({ subject: (params.get('mon') ?? '') as SubjectId | '', topic: params.get('mach') ?? '' }));
  // Chưa chọn khối thì theo khối của lớp; '' là thầy/cô chọn xem mọi khối.
  const f = { ...filter, grade: filter.grade ?? grade };

  const targets = useMemo<PickItem[]>(() => (kind === 'lesson'
    ? (lessons.data ?? []).map((l) => ({ id: l.id, title: l.title, subject: l.subject, grade: l.grade, topics: [], count: l.slides.length, mine: l.ownerId === user.id, updatedAt: l.updatedAt, words: SUBJECTS[l.subject]?.name ?? '', sub: `${SUBJECTS[l.subject]?.name ?? ''} ${l.grade} · ${l.slides.length} trang${l.status === 'draft' ? ' · nháp' : ''}` }))
    : kind === 'qpack'
      ? (qpacks.data ?? []).map((p) => { const other = !!p.createdBy && p.createdBy !== user.id; return { id: p.id, title: p.title, subject: p.subject, grade: p.grade, topics: p.topics, count: p.itemIds.length, mine: !other, ...(p.updatedAt ?? p.createdAt ? { updatedAt: (p.updatedAt ?? p.createdAt)! } : {}), words: `${SUBJECTS[p.subject]?.name ?? ''} ${p.grade} ${p.note ?? ''}`, sub: `${SUBJECTS[p.subject]?.name ?? ''} ${p.grade} · ${p.itemIds.length} câu · ${p.topics.join(', ')}${other && p.createdByName ? ` · của ${p.createdByName}` : ''}` }; })
      : (pkgs.data ?? []).map((p) => ({ id: p.id, title: p.title, topics: [], mine: true, words: p.kind, sub: p.kind.toUpperCase() }))), [kind, lessons.data, qpacks.data, pkgs.data, user.id]);
  const target = targets.find((t) => t.id === targetId);
  const src = kind === 'lesson' ? lessons : kind === 'qpack' ? qpacks : pkgs;

  const pack = kind === 'qpack' ? qpacks.data?.find((p) => p.id === targetId) : undefined;
  // Chọn gói → thời gian gợi ý theo số câu (giao lại theo bài cũ thì giữ thời gian cũ).
  useEffect(() => { if (pack && pack.id !== mau?.targetId) setQs((s) => (s.timeLimitMin > 0 ? { ...s, timeLimitMin: qpackDefaultMinutes(pack.itemIds.length) } : s)); }, [pack, mau]);
  // Gói có bài đọc → tổng số chữ của các bài đọc (nhắc khi đặt giờ quá gắt).
  const psg = usePassagesForItems(pack?.itemIds ?? []);
  const hasReading = !!pack && !!psg.data?.length;
  const reading = pack && psg.data?.length ? { syllables: psg.data.reduce((t, p) => t + passageWords(p), 0), grade: pack.grade } : undefined;
  const spellItems = useSpellItems(pack);
  const packItems = useItemsByIds(pack?.itemIds ?? []);
  const bad = (kind === 'qpack' ? qpackSettingsError(qs) : null) ?? dueProblem(openAt, dueAt);
  const who = (students.data ?? []).filter((s) => all || picked.includes(s.id));
  const lesson = kind === 'lesson' ? lessons.data?.find((l) => l.id === targetId) : undefined;

  const submit = () => {
    if (!target || !classId) return;
    setMade(null);
    create.mutate(
      { targetType: kind, targetId, title: title.trim() || target.title, classId, studentIds: all ? [] : picked, openAt: new Date(openAt).toISOString(), ...(dueAt ? { dueAt: new Date(dueAt).toISOString() } : {}), createdBy: user.id, latePolicy: late, ...(kind === 'qpack' ? { qpack: qs } : {}), ...(guard.on ? { guard: kind === 'qpack' ? guard : { ...guard, maxLeaves: 0 } } : {}) },
      {
        onSuccess: (a) => {
          setGuardOff(guardMissed(guard, a.guard));
          setGuard(GUARD_OFF);
          setMade(a); setTargetId(''); setTitle(''); setFilter((x) => ({ ...x, q: '' }));
          // cách đọc lưu riêng (SQL 36); mặc định thì không cần lưu
          if (kind === 'qpack' && hasReading && (rcfg.all.mode !== 'theo-bai' || !rcfg.keepProfile || rcfg.groups.length)) {
            saveReading.mutate({ assignmentId: a.id, cfg: rcfg }, { onSuccess: () => setRcfg(DEFAULT_ASSIGNMENT_READING) });
          } else setRcfg(DEFAULT_ASSIGNMENT_READING);
        },
      },
    );
  };
  const lop = encodeURIComponent(classId);
  const back = `/giao-bai${classId ? `?lop=${lop}` : ''}`;
  if (classes.isLoading) return <Loading />;

  return (
    <div className="tc-page tc-page--wide gb-page">
      <PageHead title="Giao bài mới" sub="Chọn loại bài, chọn nội dung, rồi chọn lớp và hạn nộp." back={{ to: back, label: 'Bài đã giao' }} />
      {made ? (
        <div className="tc-alert tc-alert--ok tc-row tc-wrap" role="status" data-testid="assign-ok">
          <span>Đã giao “{made.title}” cho {made.studentIds.length ? `${made.studentIds.length} em` : `lớp ${classList.find((c) => c.id === made.classId)?.name ?? ''}`}.</span>
          <span className="tc-row tc-wrap">
            {shareOf(made) ? <Btn size="sm" kind="primary" icon="send" onClick={() => setShare(true)} data-testid="assign-share-new">Chia sẻ link cho HS</Btn> : null}
            <Link className="tc-btn tc-btn--default tc-btn--sm" to={`/giao-bai?lop=${encodeURIComponent(made.classId)}`} data-testid="assign-see">Xem bài đã giao</Link>
          </span>
        </div>
      ) : null}
      {made && guardOff ? <div className="tc-alert tc-alert--warn" role="status" data-testid="guard-missed">{GUARD_NEED_SQL}</div> : null}
      {saveReading.error ? <div className="tc-small tc-warn" data-testid="assign-reading-error">Đã giao bài, nhưng chưa lưu được cách đọc: <ErrorNote error={saveReading.error} /> Thầy/cô mở kết quả của bài › Đổi cách đọc để lưu lại.</div> : null}
      <div className="gb-new">
        <div className="tc-stack">
          <section className="tc-card">
            <h2>1. Loại bài</h2>
            <div className="gb-kindgrid">
              {HERE.map((k) => (
                <button key={k.id} type="button" className="gb-kind" aria-pressed={kind === k.id} onClick={() => { if (k.id === kind) return; setKind(k.id); setTargetId(''); setFilter({}); }} data-testid={`assign-kind-${k.id}`}>
                  <KindIcon kind={k.id} /><span><strong>{GIVEN_LABEL[k.id]}</strong><small>{k.hint}</small></span>
                </button>
              ))}
              {AWAY.filter((k) => can(k.feature)).map((k) => (
                <Link key={k.id} className="gb-kind" to={k.to(lop)} state={{ from: back }} title={`Mở trang ${GIVEN_LABEL[k.id]} để tạo và giao`} data-testid={`assign-kind-${k.id}`}>
                  <KindIcon kind={k.id} /><span><strong>{GIVEN_LABEL[k.id]} ›</strong><small>{k.hint}</small></span>
                </Link>
              ))}
            </div>
          </section>
          <section className="tc-card tc-stack">
            <h2>2. Chọn {GIVEN_LABEL[kind].toLowerCase().replace('html5', 'HTML5')}</h2>
            {src.error ? <ErrorNote error={src.error} onRetry={() => void src.refetch()} /> : src.isLoading ? <Loading /> : !targets.length ? (
              <p className="tc-small tc-muted">{kind === 'qpack' ? <>Chưa có gói câu hỏi nào. Vào <Link to="/ngan-hang?xem=goi">Ngân hàng câu hỏi</Link> tải câu lên (bật “Lưu thành một gói”) hoặc chọn câu rồi tạo gói.</> : kind === 'lesson' ? <>Thầy/cô chưa có bài giảng nào. <Link to="/bai-giang?tao=1">Soạn bài giảng mới</Link></> : <>Chưa có gói HTML5. Tải gói lên khi soạn <Link to="/bai-giang">Bài giảng</Link> (trang Gói HTML5).</>}</p>
            ) : (
              <PickContent key={kind} items={targets} targetId={targetId} onPick={setTargetId} f={f} setF={setFilter} classId={classId} grade={grade} unit={kind === 'qpack' ? 'câu' : 'trang'} />
            )}
            {lesson?.status === 'draft' ? <p className="tc-small tc-warn">Bài này còn là nháp. HS vẫn mở được, nhưng nên xuất bản trước khi giao.</p> : null}
            {pack ? <p className="tc-small tc-muted" data-testid="qp-picked">{pack.itemIds.length} câu · mạch: {pack.topics.join(', ')} · <Link to="/ngan-hang?xem=goi">xem / sửa gói</Link></p> : null}
            {pack && packItems.data ? (
              <details className="gb-peek" data-testid="assign-peek"><summary>Xem trước {pack.itemIds.length} câu</summary><ol>{pack.itemIds.map((id) => <li key={id}>{packItems.data[id] ? itemLine(packItems.data[id]) : 'Câu không còn trong ngân hàng'}</li>)}</ol></details>
            ) : null}
            {pack && packItems.data ? <NoSkillNote key={pack.id} me={user} items={Object.values(packItems.data).filter((i): i is Item => !!i)} /> : null}
            {target ? <Field label="Tên hiển thị cho HS"><input className="tc-input" value={title} placeholder={target.title} onChange={(e) => setTitle(e.target.value)} /></Field> : null}
          </section>
          {kind === 'qpack' ? (
            <section className="tc-card tc-stack">
              <h2>Cách làm bài</h2>
              <QPackSettingsFields value={qs} onChange={setQs} questions={pack?.itemIds.length} reading={reading} spellItems={spellItems} />
              {hasReading ? (
                <div className="tc-field" data-testid="assign-reading">
                  <span className="tc-field__label">Cách cho em đọc <span className="tc-muted tc-small">(gói có bài đọc)</span></span>
                  <ReadingModeEditor value={rcfg} onChange={setRcfg} students={readingStudents(who)} />
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
        <section className="tc-card tc-stack gb-side">
          <h2>3. Giao cho ai</h2>
          <Field label="Lớp">
            <select className="tc-input" value={classId} onChange={(e) => { setClassId(e.target.value); setPicked([]); setFilter(({ grade: _g, ...x }) => x); }}>
              {classList.map((c) => <option key={c.id} value={c.id}>Lớp {c.name} ({c.studentIds.length} HS)</option>)}
            </select>
          </Field>
          <div className="tc-field">
            <span className="tc-field__label">Học sinh</span>
            <Seg label="Đối tượng" value={all ? 'all' : 'some'} onChange={(v) => setAll(v === 'all')} options={[{ value: 'all', label: 'Cả lớp' }, { value: 'some', label: all ? 'Chọn từng em' : `Chọn từng em (${picked.length})` }]} />
            {!all ? (
              <div className="tc-pickstudents">
                {(students.data ?? []).map((s) => (
                  <button key={s.id} type="button" aria-pressed={picked.includes(s.id)} onClick={() => setPicked((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))}>
                    <Avatar mascot={s.avatarMascot} color={s.avatarColor} size={26} /> {s.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <h2>4. Thời gian</h2>
          <Field label="Mở lúc"><DateInput className="tc-input" type="datetime-local" value={openAt} onChange={(e) => setOpenAt(e.target.value)} /></Field>
          <div className="tc-field">
            <span className="tc-field__label">Hạn nộp</span>
            <div className="gb-due" role="group" aria-label="Chọn nhanh hạn nộp">
              {DUE.map((d) => { const v = d.days === null ? '' : at20(d.days); return <button key={d.label} type="button" aria-pressed={dueAt === v} disabled={d.days === 0 && new Date(v).getTime() < Date.now()} onClick={() => setDueAt(v)}>{d.label}</button>; })}
            </div>
            <DateInput className="tc-input" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} aria-label="Hạn nộp" />
          </div>
          {!dueProblem(openAt, dueAt) && duePast(dueAt) ? <p className="tc-small tc-warn">Hạn nộp này đã qua rồi. Thầy/cô xem lại nhé.</p> : null}
          {dueAt ? <LateField value={late} onChange={setLate} /> : null}
          <GuardField value={guard} onChange={setGuard} collect={kind === 'qpack'} />
          <ErrorNote error={create.error} />
          {bad ? <p className="tc-small tc-warn" role="alert" data-testid="due-problem">{bad}</p> : null}
          <Btn kind="primary" size="lg" onClick={submit} disabled={!target || !classId || (!all && !picked.length) || create.isPending || !!bad} data-testid="assign-go">{create.isPending ? 'Đang giao…' : 'Giao bài'}</Btn>
          {!target ? <p className="tc-small tc-muted">Chọn nội dung ở mục 2 để giao.</p> : <p className="tc-small tc-muted">“{title.trim() || target.title}” cho {all ? `cả lớp ${cls?.name ?? ''}` : `${picked.length} em lớp ${cls?.name ?? ''}`}.</p>}
        </section>
      </div>
      {share && made && shareOf(made) ? (
        <ShareLinkDialog info={{ ...shareOf(made)!, students: (students.data ?? []).filter((s) => made.classId === classId && (!made.studentIds.length || made.studentIds.includes(s.id))), ...(made.qpack ? { note: qpackSettingsText(made.qpack) } : {}) }} onClose={() => setShare(false)} />
      ) : null}
    </div>
  );
}
