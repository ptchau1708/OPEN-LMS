import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AccountSlip } from '@openedu/contracts';
import { bridge, csvFileName, useDataSource } from '@openedu/data';
import { Btn, ErrorNote } from '../../components/common';
import { SlipSheet } from '../admin/Slips';
import { applyPicks, ExcelPicker, MatchChip, StudentSelect, type BridgeData, type OpenedFile } from './shared';

const NEW = '__new__';

/** Nhập danh sách một lớp từ Excel (tệp VnEdu, tệp mẫu hoặc tệp tự soạn): tạo tài khoản cho em chưa có, cập nhật mã học sinh cho em đã có. */
export function RosterImport({ data, onChanged }: { data: BridgeData; onChanged: () => void }) {
  const ds = useDataSource();
  const qc = useQueryClient();
  const [file, setFile] = useState<OpenedFile | null>(null);
  const [picks, setPicks] = useState<Record<number, string>>({});
  const [slips, setSlips] = useState<{ list: AccountSlip[]; note: string } | null>(null);
  /** Tệp có cả lớp khác: mặc định chỉ lấy lớp đang chọn. */
  const [whole, setWhole] = useState(false);
  const [msg, setMsg] = useState('');
  const read = useMemo(() => {
    if (!file) return null;
    try { return { rows: bridge.readRoster(file.bytes).map((r, row) => ({ ...r, row })), error: null }; } catch (error) { return { rows: [], error }; }
  }, [file]);
  const other = useMemo(() => (read?.rows ?? []).filter((r) => r.className && bridge.classKey(r.className) !== bridge.classKey(data.cls.name)), [read, data.cls.name]);
  const otherNames = [...new Set(other.map((r) => r.className))];
  // Tệp có ghi lớp khác thì em không ghi lớp cũng chưa chắc là của lớp này.
  const students = useMemo(() => (read?.rows ?? []).filter((r) => whole || !other.length || (!!r.className && !other.includes(r))), [read, other, whole]);
  const noClass = other.length ? (read?.rows ?? []).filter((r) => !r.className).length : 0;
  const auto = useMemo(() => bridge.matchRows(students, bridge.toMatchStudents(data)), [students, data]);
  // Lựa chọn "tạo mới" không phải học sinh có sẵn → tách riêng khỏi applyPicks.
  const realPicks = useMemo(() => Object.fromEntries(Object.entries(picks).filter(([, v]) => v !== NEW)), [picks]);
  const matches = useMemo(() => applyPicks(auto, realPicks), [auto, realPicks]);
  const taken = useMemo(() => new Set(matches.map((m) => m.studentId).filter((x): x is string => !!x)), [matches]);
  const rowOf = (row: number) => students.find((s) => s.row === row);

  const willCreate = matches.filter((m) => !m.studentId && (picks[m.row] === NEW || (m.status === 'missing' && picks[m.row] === undefined)));
  const willUpdate = matches.filter((m) => {
    if (!m.studentId) return false;
    const code = rowOf(m.row)?.code ?? '';
    return !!code && data.students.find((s) => s.id === m.studentId)?.externalCode !== code;
  });
  const undecided = matches.filter((m) => !m.studentId && !willCreate.includes(m) && picks[m.row] === undefined);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['students'] });
    void qc.invalidateQueries({ queryKey: ['classes'] });
    void qc.invalidateQueries({ queryKey: ['class'] });
    void qc.invalidateQueries({ queryKey: ['school'] });
    onChanged();
  };
  const update = useMutation({
    mutationFn: () => bridge.getBridgeSource(ds).setExternalIds(data.cls.id, willUpdate.map((m) => ({ studentId: m.studentId as string, externalCode: rowOf(m.row)?.code ?? '' }))),
    onSuccess: (n) => { setMsg(`Đã cập nhật mã cho ${n} học sinh.`); refresh(); },
  });
  const create = useMutation({
    mutationFn: async () => {
      try {
        return { list: await bridge.getBridgeSource(ds).createStudents(data.cls.id, willCreate.map((m) => ({ name: rowOf(m.row)?.name ?? '', externalCode: rowOf(m.row)?.code || undefined }))), note: '' };
      } catch (e) {
        // Lỗi giữa chừng: vẫn phải hiện phiếu của các em đã tạo xong.
        if (e instanceof bridge.PartialCreateError) return { list: e.slips, note: e.message };
        throw e;
      }
    },
    onSuccess: (r) => { setSlips(r); setMsg(`Đã tạo ${r.list.length} tài khoản.`); refresh(); },
  });

  if (slips) return <SlipSheet slips={slips.list} note={slips.note} warn title={`Tài khoản lớp ${data.cls.name}`} onBack={() => { setSlips(null); setFile(null); setPicks({}); }} />;

  if (!file || !read) {
    return (
      <section className="tc-card br-step">
        <h2>Nhập danh sách lớp {data.cls.name} từ Excel</h2>
        <ol className="br-howto">
          <li>Dùng tệp danh sách xuất từ VnEdu, tệp Excel sẵn có, hoặc <button type="button" className="tc-linkbtn" onClick={() => bridge.downloadBytes(csvFileName(`Mau danh sach lop ${data.cls.name}`, 'xlsx'), bridge.studentTemplateXlsx(data.cls.name))} data-testid="br-roster-template">tải tệp mẫu</button> rồi điền.</li>
          <li>Chọn tệp ở dưới. Em nào đã có trong lớp {data.cls.name} thì chỉ cập nhật mã học sinh; em chưa có thì tạo tài khoản mới.</li>
          <li>In phiếu tài khoản (tên đăng nhập + mật khẩu) cho các em mới.</li>
        </ol>
        <ExcelPicker testId="br-roster-file" label="Chọn tệp danh sách lớp" hint="Cần có cột Họ và tên; nên có cột Mã học sinh." onOpen={(f) => { setFile(f); setPicks({}); setMsg(''); setWhole(false); }} />
        {msg ? <div className="tc-alert tc-alert--ok" role="status"><span>{msg}</span></div> : null}
      </section>
    );
  }

  return (
    <div className="br-stack">
      <div className="tc-alert tc-alert--info br-filesum"><span><strong>{file.name}</strong> · {read.rows.length} học sinh{read.rows.some((r) => r.code) ? '' : ' · không có mã học sinh (sẽ ghép theo họ tên)'}</span><Btn size="sm" onClick={() => setFile(null)}>Chọn tệp khác</Btn></div>
      <ErrorNote error={read.error} />
      {other.length ? (
        <div className="tc-alert tc-alert--warn" role="status" data-testid="br-roster-other">
          <span>{whole ? <>Đang nhập cả {read.rows.length} em trong tệp vào lớp {data.cls.name}.</>
            : <>Tệp có {other.length} em ghi lớp {otherNames.join(', ')}. {students.length ? `Chỉ nhập ${students.length} em của lớp ${data.cls.name}.` : `Không có em nào ghi lớp ${data.cls.name}.`}{noClass ? ` ${noClass} em không ghi lớp nên cũng bỏ qua.` : ''}</>}</span>
          <Btn size="sm" onClick={() => { setWhole(!whole); setPicks({}); }}>{whole ? `Chỉ lấy lớp ${data.cls.name}` : `Nhập cả vào lớp ${data.cls.name}`}</Btn>
        </div>
      ) : null}
      <section className="tc-card br-step">
        <header className="tc-card__head">
          <h2>Xem trước — lớp {data.cls.name}</h2>
          <span className="tc-row tc-wrap">
            <span className="tc-chip tc-chip--ok">Đã có trong lớp: {matches.filter((m) => m.studentId).length}</span>
            <span className="tc-chip" data-testid="br-roster-new">Sẽ tạo mới: {willCreate.length}</span>
            {undecided.length ? <span className="tc-chip tc-chip--warn">Cần chọn: {undecided.length}</span> : null}
          </span>
        </header>
        <div className="tc-tablewrap br-scroll">
          <table className="tc-table br-table">
            <thead><tr><th>Dòng</th><th>Mã học sinh</th><th>Họ và tên</th><th>Kết quả</th><th>Việc sẽ làm</th></tr></thead>
            <tbody>
              {matches.map((m) => {
                const r = rowOf(m.row);
                const cur = data.students.find((s) => s.id === m.studentId);
                return (
                  <tr key={m.row}>
                    <td>{r?.line}</td><td>{r?.code}</td><td>{r?.name}</td>
                    <td><MatchChip status={m.status} /></td>
                    <td>
                      <span className="tc-row tc-wrap">
                        <StudentSelect label={`Việc làm với dòng ${r?.line ?? ''}`} students={data.students} value={m.studentId ?? ''} candidates={m.candidates} taken={taken} emptyLabel={willCreate.includes(m) ? 'Tạo tài khoản mới' : '— Chưa chọn —'} onChange={(id) => setPicks((p) => ({ ...p, [m.row]: id || NEW }))} />
                        {cur ? <span className="tc-small tc-muted">{!r?.code ? 'tệp không có mã' : cur.externalCode === r.code ? 'mã đã đúng' : cur.externalCode ? `đổi mã ${cur.externalCode} → ${r.code}` : `thêm mã ${r.code}`}</span>
                          : !willCreate.includes(m) ? <Btn size="sm" onClick={() => setPicks((p) => ({ ...p, [m.row]: NEW }))}>Tạo mới</Btn>
                          : <Btn size="sm" kind="ghost" onClick={() => setPicks((p) => ({ ...p, [m.row]: '' }))}>Bỏ qua</Btn>}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ErrorNote error={update.error ?? create.error} />
        {msg ? <div className="tc-alert tc-alert--ok" role="status" data-testid="br-roster-msg"><span>{msg}</span></div> : null}
        <div className="tc-row tc-wrap br-actions">
          <Btn kind="primary" icon="check" data-testid="br-roster-update" disabled={!willUpdate.length || update.isPending} onClick={() => update.mutate()}>{update.isPending ? 'Đang lưu…' : `Cập nhật mã cho ${willUpdate.length} em đã có`}</Btn>
          <Btn kind="primary" icon="plus" data-testid="br-roster-create" disabled={!willCreate.length || create.isPending} onClick={() => create.mutate()}>{create.isPending ? 'Đang tạo…' : `Tạo ${willCreate.length} tài khoản mới`}</Btn>
          <span className="tc-small tc-muted">Tài khoản mới có tên đăng nhập kiểu “an{data.cls.name.toLowerCase()}12” và mật khẩu 6 số, hiện một lần để in phiếu.</span>
        </div>
      </section>
    </div>
  );
}
