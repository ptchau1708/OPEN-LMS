/**
 * Cách cho em đọc (docs/DOC_HIEU.md › Cách đọc): thầy/cô chọn tùy mục đích, tùy em.
 *   ModePicker / PlanEditor / PlanParts   chọn một cách đọc (có sẵn hoặc tùy chỉnh) và xem nó gồm những gì
 *   ReadingModeEditor                     cách đọc của một bài giao: cả lớp + giữ cách đọc riêng trong hồ sơ em + nhóm riêng
 *   ReadingModeDialog / ReadingModeCard   đổi cách đọc của bài đã giao (trang Giao bài › Sửa, trang Theo dõi)
 *   PartnerEditor                         đọc theo cặp / nhóm (SQL 37): ghép theo tốc độ đọc (kiểu PALS) / ngẫu nhiên / theo danh sách, sửa tay
 */
import { useEffect, useMemo, useState } from 'react';
import {
  cleanPlan, cleanReadingChoice, DEFAULT_ASSIGNMENT_READING, pairStudents, PARTNER_GROUP_LIMIT, PARTNER_MAX, PARTNER_MIN, PLAN_FLAGS, PLAN_LISTEN_LABEL, PLAN_SIMPLE_LABEL, planOf,
  READING_GROUP_LIMIT, READING_MODE_HINT, READING_MODE_LABEL,
  READING_MODE_SHORT, READING_MODES, READING_PRESETS, readingChoiceText, resolveReading, type AssignmentReading, type PlanListen, type PlanSimple,
  type Profile, type ReadingChoice, type ReadingGroup, type ReadingModeKey, type ReadingPlan,
} from '@openedu/contracts';
import { useAssignmentReading, useReadingReport, useSaveAssignmentReading } from '@openedu/data';
import { Btn, Dialog, ErrorNote, Loading } from './common';

const cx = (...a: (string | false | null | undefined)[]): string => a.filter(Boolean).join(' ');

/** Em trong bài giao + cách đọc riêng trong hồ sơ (nếu có) + tốc độ đọc to gần nhất trong bài (nếu có — để ghép cặp). */
export interface ReadingStudent { id: string; name: string; mode?: ReadingChoice; rate?: number }
export function readingStudents(list: Profile[]): ReadingStudent[] {
  return list.map((s) => {
    const mode = cleanReadingChoice(s.settings?.readingMode);
    return mode ? { id: s.id, name: s.name, mode } : { id: s.id, name: s.name };
  });
}

const withMode = (mode: ReadingModeKey, prev?: ReadingChoice): ReadingChoice =>
  mode === 'tuy-chinh' ? { mode, plan: cleanPlan(prev?.plan ?? planOf(prev) ?? READING_PRESETS['huong-dan']) } : { mode };

/** Chọn một cách đọc: các nút (cả lớp) hoặc ô chọn gọn (nhóm, hồ sơ em). */
export function ModePicker({ value, onChange, compact, testId = 'rm-mode', label = 'Cách đọc' }: {
  value: ReadingChoice; onChange: (c: ReadingChoice) => void; compact?: boolean; testId?: string; label?: string;
}) {
  return (
    <div className="rm-pick">
      {compact ? (
        <select className="tc-input" value={value.mode} aria-label={label} onChange={(e) => onChange(withMode(e.target.value as ReadingModeKey, value))} data-testid={testId}>
          {READING_MODES.map((m) => <option key={m} value={m}>{READING_MODE_LABEL[m]}</option>)}
        </select>
      ) : (
        <div className="rm-modes" role="radiogroup" aria-label={label}>
          {READING_MODES.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={value.mode === m} className={cx('rm-mode', `is-${m}`, value.mode === m && 'is-on')}
              onClick={() => onChange(withMode(m, value))} data-testid={`${testId}-${m}`}>
              <b>{READING_MODE_LABEL[m]}</b>
              <small>{READING_MODE_HINT[m]}</small>
            </button>
          ))}
        </div>
      )}
      {value.mode === 'tuy-chinh' ? <PlanEditor value={cleanPlan(value.plan)} onChange={(plan) => onChange({ mode: 'tuy-chinh', plan })} /> : compact ? <PlanParts choice={value} /> : null}
    </div>
  );
}

/** Tùy chỉnh: bật / tắt từng phần. */
export function PlanEditor({ value, onChange }: { value: ReadingPlan; onChange: (p: ReadingPlan) => void }) {
  return (
    <div className="rm-plan" role="group" aria-label="Các phần của cách đọc">
      <div className="rm-plan__flags">
        {PLAN_FLAGS.map((f) => (
          <label key={f.key} className="tc-check rm-plan__flag" title={f.hint}>
            <input type="checkbox" checked={value[f.key]} onChange={(e) => onChange({ ...value, [f.key]: e.target.checked })} data-testid={`rm-flag-${f.key}`} />
            <span>{f.label}</span>
          </label>
        ))}
      </div>
      <div className="tc-row tc-wrap rm-plan__sel">
        <label className="tc-field">
          <span className="tc-field__label">Bản dễ / bản vừa (bài đọc nhiều mức)</span>
          <select className="tc-input" value={value.simple} onChange={(e) => onChange({ ...value, simple: e.target.value as PlanSimple })} data-testid="rm-simple">
            {(Object.keys(PLAN_SIMPLE_LABEL) as PlanSimple[]).map((k) => <option key={k} value={k}>{PLAN_SIMPLE_LABEL[k]}</option>)}
          </select>
        </label>
        <label className="tc-field">
          <span className="tc-field__label">Nghe máy đọc</span>
          <select className="tc-input" value={value.listen} onChange={(e) => onChange({ ...value, listen: e.target.value as PlanListen })} data-testid="rm-listen">
            {(Object.keys(PLAN_LISTEN_LABEL) as PlanListen[]).map((k) => <option key={k} value={k}>{PLAN_LISTEN_LABEL[k]}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}

/** Cách đọc gồm những gì (✓ có · – không). */
export function PlanParts({ choice }: { choice: ReadingChoice }) {
  const p = planOf(choice);
  if (!p) return <p className="tc-small tc-muted rm-parts">{READING_MODE_HINT['theo-bai']}</p>;
  return (
    <ul className="rm-parts" aria-label="Gồm các phần" data-testid="rm-parts">
      {PLAN_FLAGS.map((f) => <li key={f.key} className={p[f.key] ? 'is-on' : ''}>{p[f.key] ? '✓' : '–'} {f.label}</li>)}
      <li className={p.simple !== 'off' ? 'is-on' : ''}>{p.simple !== 'off' ? '✓' : '–'} Bản dễ / bản vừa{p.simple !== 'off' ? `: ${PLAN_SIMPLE_LABEL[p.simple].toLowerCase()}` : ''}</li>
      <li className={p.listen !== 'off' ? 'is-on' : ''}>{p.listen !== 'off' ? '✓' : '–'} Nghe máy đọc{p.listen !== 'off' ? `: ${PLAN_LISTEN_LABEL[p.listen].toLowerCase()}` : ''}</li>
    </ul>
  );
}

/** Mỗi em đọc theo cách nào (đếm theo cách đọc). */
export function useReadingSummary(cfg: AssignmentReading, students: ReadingStudent[]) {
  return useMemo(() => {
    const by = new Map<string, { text: string; names: string[] }>();
    for (const s of students) {
      const r = resolveReading(cfg, s.id, s.mode);
      const text = readingChoiceText(r.choice);
      const e = by.get(text) ?? { text, names: [] };
      e.names.push(s.name);
      by.set(text, e);
    }
    return [...by.values()].sort((a, b) => b.names.length - a.names.length);
  }, [cfg, students]);
}

export function ReadingSummary({ cfg, students }: { cfg: AssignmentReading; students: ReadingStudent[] }) {
  const rows = useReadingSummary(cfg, students);
  if (!students.length) return null;
  return (
    <ul className="rm-summary" data-testid="rm-summary">
      {rows.map((r) => (
        <li key={r.text}><b>{r.text}</b>: {r.names.length} em{r.names.length <= 6 && rows.length > 1 ? ` (${r.names.join(', ')})` : ''}</li>
      ))}
    </ul>
  );
}

let gid = 0;
const newGroupId = () => `g${Date.now().toString(36)}${(gid++).toString(36)}`;

/** Cách đọc của một bài giao: cả lớp + giữ cách đọc riêng trong hồ sơ em + nhóm riêng. */
export function ReadingModeEditor({ value, onChange, students }: { value: AssignmentReading; onChange: (v: AssignmentReading) => void; students: ReadingStudent[] }) {
  const own = students.filter((s) => s.mode && s.mode.mode !== 'theo-bai');
  const inGroup = new Map<string, ReadingGroup>();
  for (const g of value.groups) for (const id of g.studentIds) if (!inGroup.has(id)) inGroup.set(id, g);
  const setGroup = (i: number, g: ReadingGroup) => onChange({ ...value, groups: value.groups.map((x, k) => (k === i ? g : x)) });
  const toggle = (i: number, id: string) => {
    const g = value.groups[i]!;
    setGroup(i, { ...g, studentIds: g.studentIds.includes(id) ? g.studentIds.filter((x) => x !== id) : [...g.studentIds, id] });
  };
  return (
    <div className="rm-editor" data-testid="rm-editor">
      <section className="rm-sec">
        <h3 className="rm-h">Cả lớp</h3>
        <ModePicker value={value.all} onChange={(all) => onChange({ ...value, all })} label="Cách đọc của cả lớp" />
        {value.all.mode !== 'tuy-chinh' ? <PlanParts choice={value.all} /> : null}
      </section>

      <section className="rm-sec">
        <label className="tc-check">
          <input type="checkbox" checked={value.keepProfile} onChange={(e) => onChange({ ...value, keepProfile: e.target.checked })} data-testid="rm-keep" />
          <span>Em đã có <b>cách đọc riêng</b> trong hồ sơ thì giữ cách của em</span>
        </label>
        <p className="tc-small tc-muted" data-testid="rm-profiles">
          {own.length ? `${own.length} em có cách đọc riêng: ${own.map((s) => `${s.name} (${READING_MODE_SHORT[s.mode!.mode].toLowerCase()})`).join(', ')}.` : 'Chưa em nào có cách đọc riêng (đặt trong Hồ sơ học sinh › Hỗ trợ đọc).'}
        </p>
      </section>

      <section className="rm-sec">
        <h3 className="rm-h">Nhóm riêng trong bài này <span className="tc-small tc-muted">— em trong nhóm đọc theo cách của nhóm (các em không thấy tên nhóm)</span></h3>
        {value.groups.map((g, i) => (
          <div key={g.id} className="rm-group" data-testid="rm-group">
            <div className="tc-row tc-wrap rm-group__head">
              <input className="tc-input rm-group__name" maxLength={40} value={g.name} placeholder={`Nhóm ${i + 1}`} aria-label="Tên nhóm"
                onChange={(e) => setGroup(i, { ...g, name: e.target.value })} data-testid="rm-group-name" />
              <Btn size="sm" kind="ghost" icon="trash" onClick={() => onChange({ ...value, groups: value.groups.filter((_, k) => k !== i) })} data-testid="rm-group-del">Bỏ nhóm</Btn>
            </div>
            <ModePicker compact value={g.choice} onChange={(choice) => setGroup(i, { ...g, choice })} testId="rm-group-mode" label={`Cách đọc của ${g.name || `nhóm ${i + 1}`}`} />
            <div className="tc-pickstudents" role="group" aria-label="Các em trong nhóm">
              {students.map((s) => {
                const other = inGroup.get(s.id);
                const busy = !!other && other.id !== g.id;
                return (
                  <button key={s.id} type="button" aria-pressed={g.studentIds.includes(s.id)} disabled={busy} title={busy ? `Em đang ở ${other!.name}` : undefined}
                    onClick={() => toggle(i, s.id)} data-testid="rm-group-student">{s.name}{busy ? ` · ${other!.name}` : ''}</button>
                );
              })}
            </div>
          </div>
        ))}
        {value.groups.length < READING_GROUP_LIMIT ? (
          <Btn size="sm" icon="plus" onClick={() => onChange({ ...value, groups: [...value.groups, { id: newGroupId(), name: '', studentIds: [], choice: { mode: 'ho-tro' } }] })} data-testid="rm-group-add">
            Thêm nhóm
          </Btn>
        ) : null}
      </section>

      <PartnerEditor value={value.partners} onChange={(partners) => {
        const { partners: _old, ...rest } = value;
        void _old;
        onChange(partners ? { ...rest, partners } : rest);
      }} students={students} />

      <section className="rm-sec">
        <h3 className="rm-h">Các em sẽ đọc</h3>
        <ReadingSummary cfg={value} students={students} />
      </section>
    </div>
  );
}

/** "Bảo Ngân – Hồng Phúc; Minh Khang – Thu Trang". */
export function partnersText(partners: string[][] | undefined, students: ReadingStudent[]): string {
  const name = (id: string) => students.find((s) => s.id === id)?.name ?? '?';
  return (partners ?? []).map((g) => g.map(name).join(' – ')).join('; ');
}

/** Đọc theo cặp / nhóm: hai (đến bốn) em đọc to cho nhau nghe, bạn nghe chấm (bài có bật luyện đọc to). */
export function PartnerEditor({ value, onChange, students }: { value?: string[][]; onChange: (v: string[][] | undefined) => void; students: ReadingStudent[] }) {
  const on = value !== undefined;
  const list = value ?? [];
  const hasRates = students.some((s) => s.rate !== undefined);
  const nameOf = (id: string) => students.find((s) => s.id === id)?.name ?? '?';
  const inGroup = new Set(list.flat());
  const free = students.filter((s) => !inGroup.has(s.id));
  const setGroup = (i: number, ids: string[]) => onChange(list.map((g, k) => (k === i ? ids : g)).filter((g, k) => g.length || k !== i));
  const pair = (how: 'rate' | 'order' | 'random') => onChange(pairStudents(students, how));
  return (
    <section className="rm-sec" data-testid="rm-partners">
      <h3 className="rm-h">Đọc theo cặp <span className="tc-small tc-muted">— hai bạn đọc to cho nhau nghe, bạn nghe chấm 3 điều rồi đổi vai (bài có bật luyện đọc to)</span></h3>
      <label className="tc-check">
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked ? pairStudents(students, hasRates ? 'rate' : 'order') : undefined)} data-testid="rm-partners-on" />
        <span>Cho các em <b>đọc theo cặp</b> trong bài này</span>
      </label>
      {on ? (
        <>
          <div className="tc-row tc-wrap">
            <Btn size="sm" onClick={() => pair('rate')} disabled={!hasRates} title={hasRates ? 'Xếp theo tốc độ đọc to, chia đôi: em đọc vững cặp với em cần hỗ trợ' : 'Các em chưa luyện đọc to trong bài này'} data-testid="rm-pair-rate">Ghép theo tốc độ đọc</Btn>
            <Btn size="sm" kind="ghost" onClick={() => pair('random')} data-testid="rm-pair-random">Ghép ngẫu nhiên</Btn>
            <Btn size="sm" kind="ghost" onClick={() => pair('order')} data-testid="rm-pair-order">Ghép theo danh sách</Btn>
          </div>
          {hasRates ? <p className="tc-small tc-muted">Ghép theo tốc độ đọc (kiểu PALS): xếp các em từ đọc nhanh tới chậm, chia đôi danh sách — em thứ nhất nửa trên cặp với em thứ nhất nửa dưới… Mỗi cặp có một bạn đọc vững hơn, chênh lệch không quá xa.</p> : null}
          <ol className="rm-pairs">
            {list.map((g, i) => (
              <li key={i} className={cx('rm-pair', g.length < PARTNER_MIN && 'is-short')} data-testid="rm-pair">
                <span className="rm-pair__no">Cặp {i + 1}</span>
                {g.map((id) => (
                  <span key={id} className="tc-chip rm-pair__who">
                    {nameOf(id)}
                    <button type="button" className="rm-pair__x" aria-label={`Bỏ ${nameOf(id)} khỏi cặp ${i + 1}`} onClick={() => setGroup(i, g.filter((x) => x !== id))} data-testid="rm-pair-drop">×</button>
                  </span>
                ))}
                {g.length < PARTNER_MAX && free.length ? (
                  <select className="tc-input rm-pair__add" value="" aria-label={`Thêm em vào cặp ${i + 1}`} onChange={(e) => e.target.value && setGroup(i, [...g, e.target.value])} data-testid="rm-pair-add">
                    <option value="">+ Thêm em…</option>
                    {free.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                ) : null}
                {g.length < PARTNER_MIN ? <span className="tc-small tc-warn">cần ít nhất 2 em</span> : null}
              </li>
            ))}
          </ol>
          <div className="tc-row tc-wrap">
            {list.length < PARTNER_GROUP_LIMIT && free.length >= 1 ? (
              <Btn size="sm" icon="plus" onClick={() => onChange([...list, []])} data-testid="rm-pair-new">Thêm cặp</Btn>
            ) : null}
            {free.length ? <span className="tc-small tc-muted" data-testid="rm-pair-free">Chưa ghép: {free.map((s) => s.name).join(', ')} — các em này tự đọc một mình.</span> : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

/** Đổi cách đọc của bài đã giao (lưu riêng — SQL 36). */
export function ReadingModeDialog({ assignmentId, title, students, onClose }: { assignmentId: string; title: string; students: ReadingStudent[]; onClose: () => void }) {
  const q = useAssignmentReading(assignmentId);
  const save = useSaveAssignmentReading();
  const [cfg, setCfg] = useState<AssignmentReading | null>(null);
  // tốc độ đọc to gần nhất của từng em trong bài này (để ghép cặp theo tốc độ)
  const rep = useReadingReport(assignmentId);
  const withRates = useMemo(() => {
    const last = new Map<string, number>();
    for (const r of rep.data?.reads ?? []) if (!last.has(r.studentId)) last.set(r.studentId, r.correctRate ?? r.rate);
    return students.map((s) => (last.has(s.id) ? { ...s, rate: last.get(s.id) } : s));
  }, [rep.data, students]);
  useEffect(() => { if (q.isSuccess && !cfg) setCfg(q.data ?? DEFAULT_ASSIGNMENT_READING); }, [q.isSuccess, q.data, cfg]);
  return (
    <Dialog open wide title={`Cách cho em đọc — ${title}`} onClose={onClose} footer={<>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn kind="primary" disabled={!cfg || save.isPending} onClick={() => cfg && save.mutate({ assignmentId, cfg }, { onSuccess: onClose })} data-testid="rm-save">
        {save.isPending ? 'Đang lưu…' : 'Lưu cách đọc'}
      </Btn>
    </>}>
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} /> : cfg ? (
        <>
          <ReadingModeEditor value={cfg} onChange={setCfg} students={withRates} />
          <p className="tc-small tc-muted">Đổi cách đọc có tác dụng từ lần mở bài tiếp theo của các em; bài em đã nộp giữ nguyên.</p>
        </>
      ) : null}
      <ErrorNote error={save.error} />
    </Dialog>
  );
}

/** Trang Theo dõi bài giao: các em đọc theo cách nào + nút đổi. */
export function ReadingModeCard({ assignmentId, title, students }: { assignmentId: string; title: string; students: ReadingStudent[] }) {
  const q = useAssignmentReading(assignmentId);
  const [open, setOpen] = useState(false);
  const cfg = q.data ?? DEFAULT_ASSIGNMENT_READING;
  return (
    <section className="tc-card rm-card" data-testid="rm-card">
      <div className="tc-row tc-wrap rm-card__head">
        <h2 className="ot-h2">Cách cho em đọc</h2>
        <Btn size="sm" icon="settings" onClick={() => setOpen(true)} disabled={q.isLoading} data-testid="rm-open">Đổi cách đọc</Btn>
      </div>
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} /> : (
        <>
          <ReadingSummary cfg={cfg} students={students} />
          {cfg.groups.length ? <p className="tc-small tc-muted">Nhóm riêng: {cfg.groups.map((g) => `${g.name} (${g.studentIds.length} em — ${readingChoiceText(g.choice).toLowerCase()})`).join('; ')}.</p> : null}
          {cfg.partners?.length ? <p className="tc-small" data-testid="rm-card-partners">👥 Đọc theo cặp: {partnersText(cfg.partners, students)}.</p> : null}
        </>
      )}
      {open ? <ReadingModeDialog assignmentId={assignmentId} title={title} students={students} onClose={() => setOpen(false)} /> : null}
    </section>
  );
}
