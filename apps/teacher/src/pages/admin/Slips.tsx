import type { AccountSlip } from '@openedu/contracts';
import { accountSlipRows, csvFileName, downloadText, toCsv, useSchoolSettings } from '@openedu/data';
import { Btn } from '../../components/common';
import { AccountSlipCard } from './util';
import '../../styles/admin.css';

/** Tờ phiếu tài khoản để in / tải CSV. Mật khẩu chỉ hiện ở đây một lần. */
export function SlipSheet({ slips, title, note, warn, onBack }: { slips: AccountSlip[]; title: string; note?: string; warn?: boolean; onBack: () => void }) {
  const school = useSchoolSettings().data;
  return (
    <div className="tc-page ad-print">
      <div className="tc-row tc-wrap tc-noprint">
        <Btn icon="back" onClick={onBack}>Quay lại</Btn>
        <Btn kind="primary" onClick={() => window.print()}>In phiếu ({slips.length})</Btn>
        <Btn icon="download" onClick={() => downloadText(csvFileName(title), toCsv(accountSlipRows(slips)))}>Tải CSV</Btn>
        <span className="tc-alert tc-alert--info">Mật khẩu chỉ hiện một lần — in hoặc tải về ngay.</span>
      </div>
      {note ? <div className={`tc-alert tc-noprint ${warn ? 'tc-alert--warn' : 'tc-alert--ok'}`} role="status" data-testid="slips-note"><span>{note}</span></div> : null}
      <div className="ad-slips ad-slips--acc">{slips.map((s) => <AccountSlipCard key={s.userId} slip={s} schoolName={school?.schoolName} />)}</div>
    </div>
  );
}
