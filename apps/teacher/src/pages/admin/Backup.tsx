/**
 * Tải bản sao lưu dữ liệu của trường về máy (docs/VAN_HANH.md): một tệp .zip, mỗi bảng một tệp .json.
 * Không có mật khẩu, khoá bí mật và ảnh. Gói Supabase miễn phí không tự sao lưu, nên trang này nhắc tải mỗi tuần.
 */
import { useState } from 'react';
import { getSchoolSource, useDataSource } from '@openedu/data';
import { Btn } from '../../components/common';
import { fmtDate } from '../../lib/format';
import { downloadBytes, errText, todayStamp } from '../itembank/lib';

const KEY = 'tc-backup-at';
const PAGE = 500;
const WEEK = 7 * 86_400_000;
const lastAt = () => { try { return window.localStorage.getItem(KEY) ?? ''; } catch { return ''; } };

export function BackupCard() {
  const school = getSchoolSource(useDataSource());
  const [last, setLast] = useState(lastAt);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const old = !last || Date.now() - Date.parse(last) > WEEK;

  const run = async () => {
    setErr(''); setOk(''); setBusy('Đang đọc danh sách bảng…');
    try {
      const { strToU8, zipSync } = await import('fflate');
      const tables = await school.backupTables();
      const files: Record<string, Uint8Array> = {};
      let total = 0;
      for (const [i, t] of tables.entries()) {
        const rows: unknown[] = [];
        for (;;) {
          setBusy(`Đang tải ${i + 1}/${tables.length} bảng (${t.name}, ${rows.length}/${t.rows} dòng)…`);
          const part = await school.backupRows(t.name, rows.length, PAGE);
          rows.push(...part);
          if (part.length < PAGE) break;
        }
        // Thiếu dòng so với lúc đếm → báo lỗi, không đưa ra một bản sao lưu dở dang.
        if (rows.length < t.rows) throw new Error(`Bảng ${t.name} mới đọc được ${rows.length}/${t.rows} dòng. Thử lại nhé.`);
        files[`${t.name}.json`] = strToU8(JSON.stringify(rows));
        total += rows.length;
      }
      const at = new Date().toISOString();
      files['_thong-tin.json'] = strToU8(JSON.stringify({ app: 'OPEN-EDU', taoLuc: at, soBang: tables.length, soDong: total, bang: tables }, null, 2));
      downloadBytes(zipSync(files, { level: 6 }), `sao-luu-openedu_${todayStamp()}.zip`, 'application/zip');
      try { window.localStorage.setItem(KEY, at); } catch { /* bỏ qua */ }
      setLast(at);
      setOk(`Đã tải ${tables.length} bảng, ${total.toLocaleString('vi-VN')} dòng.`);
    } catch (e) { setErr(errText(e)); }
    setBusy('');
  };

  return (
    <section className="tc-card tc-stack ad-backup" data-testid="backup-card">
      <header className="tc-card__head"><h2 className="ad-h2">Sao lưu dữ liệu</h2></header>
      <p>Tải một tệp .zip chứa dữ liệu của trường: tài khoản, lớp, bài giảng, câu hỏi, điểm, nhận xét. Không gồm mật khẩu và ảnh.</p>
      <p className={old ? 'tc-warn' : 'tc-muted'} data-testid="backup-last">{last ? `Lần tải gần nhất trên máy này: ${fmtDate(last)}.` : 'Máy này chưa tải bản nào.'}{old ? ' Nên tải mỗi tuần một lần.' : ''}</p>
      {err ? <div className="tc-alert tc-alert--error" role="alert">{err}</div> : null}
      {ok ? <div className="tc-alert tc-alert--ok" role="status">{ok}</div> : null}
      <div className="tc-row tc-wrap">
        <Btn kind="primary" disabled={!!busy} onClick={() => void run()} data-testid="backup-go">{busy ? 'Đang tải…' : 'Tải bản sao lưu'}</Btn>
        {busy ? <span className="tc-muted" role="status">{busy}</span> : null}
      </div>
      <p className="tc-field__help">Tệp có thông tin học sinh: cất ở nơi chỉ nhà trường mở được, không gửi qua nhóm chat.</p>
    </section>
  );
}
