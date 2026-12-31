/** Chế độ phòng thi trên Supabase: RPC guard_* (SQL 60). Chưa chạy SQL 60 thì coi như mọi bài đều không bật. */
import { GUARD_EVENT_KINDS, readGuard, type GuardEvent, type GuardEventKind, type GuardLogRow, type GuardRef, type GuardService, type GuardSettings, type GuardState } from '@openedu/contracts';
import { getSupabaseClient } from '../supabase/client';

type Row = Record<string, unknown>;
const missing = (e: unknown): boolean => {
  const x = e as { code?: string; message?: string } | null;
  return x?.code === 'PGRST202' || x?.code === '42883' || /could not find the function/i.test(x?.message ?? '');
};
const fail = (e: unknown, fallback: string): Error => {
  const m = (e as { message?: string } | null)?.message;
  return Object.assign(new Error(m && /[à-ỹ]/i.test(m) ? m : fallback), { friendly: true });
};
const eventOf = (r: Row): GuardLogRow => ({
  cid: String(r.cid), kind: r.kind as GuardEventKind, at: String(r.at), ...(r.awayMs !== null && r.awayMs !== undefined ? { awayMs: Number(r.awayMs) || 0 } : {}),
  ...(r.itemId ? { itemId: String(r.itemId) } : {}), ...(r.attemptId ? { attemptId: String(r.attemptId) } : {}), ...(Number(r.part) ? { part: Number(r.part) } : {}),
});
const events = (v: unknown): GuardLogRow[] => (Array.isArray(v) ? (v as Row[]) : []).map(eventOf).filter((e) => GUARD_EVENT_KINDS.includes(e.kind));

/** Cấu hình thấy lần gần nhất: tải lại trang lúc mất mạng thì chế độ phòng thi vẫn còn. */
const cfgKey = (r: GuardRef) => `oe.ptc.${r.work}.${r.id}`;
const keepCfg = (r: GuardRef, g: GuardSettings | null) => { try { if (g) window.localStorage.setItem(cfgKey(r), JSON.stringify(g)); else window.localStorage.removeItem(cfgKey(r)); } catch { /* bỏ qua */ } };
const lastCfg = (r: GuardRef): GuardSettings | null => { try { return readGuard(JSON.parse(window.localStorage.getItem(cfgKey(r)) ?? 'null')); } catch { return null; } };

export class SupabaseGuardService implements GuardService {
  async state(ref: GuardRef, opts: { attemptId?: string; enter?: boolean } = {}): Promise<GuardState> {
    const off: GuardState = { settings: null, serverNow: new Date().toISOString(), events: [] };
    try {
      const sb = await getSupabaseClient();
      const { data, error } = await sb.rpc('guard_state', { p_work: ref.work, p_id: ref.id, p_attempt: opts.attemptId ?? null, p_enter: !!(opts.enter || opts.attemptId) });
      if (error) { if (missing(error)) return off; throw error; }
      const j = (data ?? {}) as Row;
      const g = readGuard(j.settings);
      const settings = g?.on ? g : null;
      keepCfg(ref, settings);
      return { settings, serverNow: String(j.serverNow ?? off.serverNow), events: events(j.events), ...(j.done ? { done: true } : {}) };
    } catch (e) {
      const last = lastCfg(ref);
      if (last?.on) return { ...off, settings: last };
      throw fail(e, 'Chưa mở được bài. Em kiểm tra mạng nhé.');
    }
  }
  async log(ref: GuardRef, list: GuardEvent[], opts: { attemptId?: string; done?: boolean } = {}): Promise<void> {
    const sb = await getSupabaseClient();
    const { error } = await sb.rpc('guard_log', { p_work: ref.work, p_id: ref.id, p_attempt: opts.attemptId ?? null, p_events: list, p_done: !!opts.done });
    if (error && !missing(error)) throw fail(error, 'Chưa ghi được.');
  }
  async report(ref: GuardRef): Promise<Record<string, GuardLogRow[]>> {
    const sb = await getSupabaseClient();
    const { data, error } = await sb.rpc('guard_report', { p_work: ref.work, p_id: ref.id });
    if (error) { if (missing(error)) return {}; throw fail(error, 'Chưa tải được phần rời bài.'); }
    return Object.fromEntries(Object.entries((data ?? {}) as Row).map(([k, v]) => [k, events(v)]));
  }
}
