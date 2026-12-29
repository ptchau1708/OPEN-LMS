/**
 * Bản in & xuất Word: cài đặt trang (đầu đề, phông, cỡ chữ, lề, khung điểm, chữ kí…), trộn mã đề
 * (1–10 mã, xáo câu / đảo đáp án), xem trước A4 rồi in hoặc tải Word. docs/PHASE6_EXAM.md §9
 */
import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import type { Exam, ExamCodesConfig, ExamPrintSetup, ExamShuffleMode, Item } from '@openedu/contracts';
import {
  CODES_MAX, MARGIN_LABEL, baseNumbers, buildCodes, buildKeyDoc, buildPaperDoc, cleanCodesConfig, cleanPrintSetup, codeItems, codesAnswerTable,
  useExam, useItemsByIds, usePassagesForItems, useSaveExam, useSchoolSettings, type KeyDoc, type PaperDoc,
} from '@openedu/data';
import { Btn, ErrorNote, Field, Loading, PageHead, Seg } from '../../components/common';
import { downloadBytes } from '../itembank/lib';
import { loadWordImages, paperImageUrls } from '../../lib/wordImages';
import { ExamTabs } from './shared';
import { KeySheet, PaperSheet, PrintPageStyle, SummarySheet } from './PrintSheets';

type Content = 'de+da' | 'de' | 'da';
const SHUFFLE_LABEL: Record<ExamShuffleMode, string> = { none: 'Không xáo câu', part: 'Xáo câu trong từng phần (TN / TL)', group: 'Xáo trong nhóm cùng mức / dạng / mạch' };
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

interface Built { code: string; paper: PaperDoc; key: KeyDoc; items: Record<string, Item> }

export default function ExamPrint() {
  const { examId } = useParams();
  const [sp, setSp] = useSearchParams();
  const eq = useExam(examId);
  const exam = eq.data ?? null;
  const school = useSchoolSettings();
  const save = useSaveExam();
  const ids = useMemo(() => (exam ? [...exam.paper.A, ...exam.paper.B].map((s) => s.itemId).filter((x): x is string => !!x) : []), [exam]);
  const items = useItemsByIds(ids);
  // Đọc hiểu: bài đọc in trước câu đầu tiên của bài; câu cùng bài đọc đứng liền nhau (cả mã đề).
  const psq = usePassagesForItems(ids);
  const passages = psq.data;
  const [print, setPrint] = useState<ExamPrintSetup | null>(null);
  const [codes, setCodes] = useState<ExamCodesConfig | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!exam || school.isLoading || print) return;
    setPrint(cleanPrintSetup(exam.setup?.print, exam, school.data));
    setCodes(cleanCodesConfig(exam.setup?.codes, exam));
  }, [exam, school.isLoading, school.data, print]);

  const map = items.data;
  const sel = sp.get('xem') ?? 'A';
  const content = (sp.get('in') as Content) || 'de+da';

  const built = useMemo(() => {
    if (!exam || !print || !codes || !map) return null;
    const ps = passages ?? [];
    const base = (v: 'A' | 'B'): Built => {
      const paper = buildPaperDoc(exam, exam.paper[v], map, print, v, `Đề ${v}`, undefined, ps);
      return { code: v, paper, key: buildKeyDoc(paper, map, exam.essays, print.keyGuide), items: map };
    };
    const bn = baseNumbers(exam, codes.base, ps);
    const papers = buildCodes(exam, codes, map, ps);
    const coded: Built[] = papers.map((c) => {
      const its = codeItems(c, map);
      const paper = buildPaperDoc(exam, c.slots, its, print, c.code, `Mã đề ${c.code}`, bn, ps);
      return { code: c.code, paper, key: buildKeyDoc(paper, its, exam.essays, print.keyGuide), items: its };
    });
    const summary = codesAnswerTable(papers.map((c, i) => ({ code: c.code, slots: c.slots, items: coded[i]!.items })));
    return { A: base('A'), B: base('B'), coded, summary };
  }, [exam, print, codes, map, passages]);

  if (eq.isLoading || items.isLoading || (ids.length > 0 && psq.isLoading) || !print || !codes) return <div className="tc-page"><Loading /></div>;
  if (!exam) return <div className="tc-page"><ErrorNote error={eq.error ?? new Error('Không tìm thấy đề.')} /></div>;
  if (!built) return <div className="tc-page"><Loading /></div>;

  const go = (p: Record<string, string>) => setSp({ xem: sel, in: content, ...p }, { replace: true });
  const setP = (p: Partial<ExamPrintSetup>) => { setPrint({ ...print, ...p }); setDirty(true); };
  const setC = (p: Partial<ExamCodesConfig>) => { setCodes(cleanCodesConfig({ ...codes, ...p }, exam)); setDirty(true); };
  const codeSel = sel.startsWith('m:') ? sel.slice(2) : null;
  const shown: Built[] = sel === 'A' ? [built.A] : sel === 'B' ? [built.B] : sel === 'mall' ? built.coded : built.coded.filter((c) => c.code === codeSel);
  const showSummary = sel === 'mall' && content !== 'de' && built.coded.length > 1;
  const wantDe = content !== 'da';
  const wantDa = content !== 'de';

  const saveSetup = (then?: () => void) => {
    save.mutate({ ...exam, setup: { ...exam.setup, print, codes } } as Exam, {
      onSuccess: () => { setDirty(false); setMsg({ ok: true, text: 'Đã lưu cài đặt trang và mã đề cho đề này.' }); then?.(); },
      onError: (e) => setMsg({ ok: false, text: (e as Error).message }),
    });
  };

  const exportWord = async (zip: boolean) => {
    setBusy(true);
    setMsg(null);
    try {
      const lib = await import('@openedu/data/exam-word');
      const all = zip ? built.coded : shown;
      const { images, failed } = await loadWordImages(paperImageUrls(all.map((b) => b.paper)));
      if (zip) {
        const files: { name: string; data: Uint8Array }[] = [];
        for (const b of built.coded) files.push({ name: lib.wordFileName(exam.title, `Mã đề ${b.code}`), data: await lib.buildExamDocx({ setup: print, papers: [b.paper], keys: [], images, title: `${exam.title} – Mã đề ${b.code}` }) });
        files.push({ name: lib.wordFileName(exam.title, 'Đáp án các mã đề'), data: await lib.buildExamDocx({ setup: print, papers: [], keys: built.coded.map((b) => b.key), summary: built.summary, images, title: `${exam.title} – Đáp án` }) });
        downloadBytes(lib.zipFiles(files), lib.wordFileName(exam.title, `${built.coded.length} mã đề`, 'zip'), 'application/zip');
      } else {
        const label = sel === 'mall' ? `${shown.length} mã đề` : shown[0]?.paper.head.codeLabel ?? '';
        const bytes = await lib.buildExamDocx({
          setup: print, images, title: exam.title,
          papers: wantDe ? shown.map((b) => b.paper) : [],
          keys: wantDa ? shown.map((b) => b.key) : [],
          ...(showSummary ? { summary: built.summary } : {}),
        });
        downloadBytes(bytes, lib.wordFileName(exam.title, `${label}${content === 'da' ? ' - đáp án' : content === 'de+da' ? ' kèm đáp án' : ''}`), DOCX);
      }
      setMsg({ ok: true, text: `Đã tạo tệp Word${zip ? ' (gói .zip: mỗi mã đề một tệp + tệp đáp án)' : ''}.${failed ? ` ${failed} hình không tải được nên không có trong tệp — thầy/cô chèn tay.` : ''}` });
    } catch (e) {
      setMsg({ ok: false, text: `Chưa tạo được tệp Word: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  };

  const codeOptions = built.coded.map((c) => ({ value: `m:${c.code}`, label: `Mã ${c.code}` }));

  return (
    <div className="tc-page ex-page ex-printpage">
      <PrintPageStyle setup={print} />
      <div className="ex-noprint">
        <PageHead title="Bản in & xuất Word" sub="Chỉnh trang đề, trộn mã đề, xem trước khổ A4 rồi in hoặc tải Word — tải về là dùng được."
          actions={<>
            <Btn onClick={() => saveSetup()} disabled={save.isPending || !dirty} data-testid="print-save">{dirty ? 'Lưu cài đặt' : 'Đã lưu'}</Btn>
            <Btn icon="print" onClick={() => window.print()}>In</Btn>
            <Btn icon="download" disabled={busy} onClick={() => void exportWord(false)} data-testid="word-one">Tải Word (.docx)</Btn>
            {built.coded.length > 1 ? <Btn kind="primary" icon="download" disabled={busy} onClick={() => void exportWord(true)} data-testid="word-zip">Tải bộ {built.coded.length} mã đề (.zip)</Btn> : null}
          </>} />
        <ExamTabs exam={exam} />
        {msg ? <div className={`tc-alert ${msg.ok ? 'tc-alert--ok' : 'tc-alert--warn'}`} role="status">{msg.text}</div> : null}
        {busy ? <div className="tc-alert tc-alert--info" role="status">Đang tạo tệp Word…</div> : null}
      </div>
      <div className="ex-printwrap">
        <aside className="tc-card ex-psetup ex-noprint" aria-label="Cài đặt trang đề">
          <details open>
            <summary>Đầu trang đề</summary>
            <Field label="Cơ quan chủ quản (dòng trên cùng, có thể để trống)"><input className="tc-input" value={print.authority} placeholder="Vd: UBND XÃ …" onChange={(e) => setP({ authority: e.target.value })} /></Field>
            <Field label="Tên trường"><input className="tc-input" value={print.school} onChange={(e) => setP({ school: e.target.value })} /></Field>
            <Field label="Tên bài kiểm tra"><input className="tc-input" value={print.examName} onChange={(e) => setP({ examName: e.target.value })} data-testid="print-examname" /></Field>
            <Field label="Năm học"><input className="tc-input" value={print.schoolYear} onChange={(e) => setP({ schoolYear: e.target.value })} /></Field>
          </details>
          <details open>
            <summary>Chữ và lề</summary>
            <Field label="Phông chữ"><Seg label="Phông chữ" value={print.fontFamily} onChange={(v) => setP({ fontFamily: v })} options={[{ value: 'Times New Roman', label: 'Times New Roman' }, { value: 'Arial', label: 'Arial' }]} /></Field>
            <Field label="Cỡ chữ"><Seg label="Cỡ chữ" value={print.fontSize} onChange={(v) => setP({ fontSize: v })} options={[{ value: 12, label: '12' }, { value: 13, label: '13' }, { value: 14, label: '14' }]} /></Field>
            <Field label="Lề trang"><select className="tc-input" value={print.margins} onChange={(e) => setP({ margins: e.target.value as ExamPrintSetup['margins'] })}>{(Object.keys(MARGIN_LABEL) as ExamPrintSetup['margins'][]).map((m) => <option key={m} value={m}>{MARGIN_LABEL[m]}</option>)}</select></Field>
          </details>
          <details open>
            <summary>Trên đề có</summary>
            <label className="tc-switch"><input type="checkbox" checked={print.studentInfo} onChange={(e) => setP({ studentInfo: e.target.checked })} /> Dòng Họ và tên, Lớp</label>
            <label className="tc-switch"><input type="checkbox" checked={print.scoreBox} onChange={(e) => setP({ scoreBox: e.target.checked })} /> Khung Điểm – Nhận xét</label>
            <label className="tc-switch"><input type="checkbox" checked={print.signatures} onChange={(e) => setP({ signatures: e.target.checked })} /> Chữ kí GV coi, GV chấm</label>
            <label className="tc-switch"><input type="checkbox" checked={print.showPoints} onChange={(e) => setP({ showPoints: e.target.checked })} /> Điểm từng câu</label>
            <label className="tc-switch"><input type="checkbox" checked={print.pageNumbers} onChange={(e) => setP({ pageNumbers: e.target.checked })} /> Số trang ở chân trang (Word)</label>
            <label className="tc-switch"><input type="checkbox" checked={print.keyGuide} onChange={(e) => setP({ keyGuide: e.target.checked })} /> Đáp án kèm hướng dẫn / lời giải</label>
          </details>
          <details open>
            <summary>Trộn mã đề</summary>
            <Field label="Số mã đề"><select className="tc-input" value={codes.count} onChange={(e) => setC({ count: Number(e.target.value) })} data-testid="codes-count">{Array.from({ length: CODES_MAX }, (_, i) => <option key={i} value={i + 1}>{i + 1} mã</option>)}</select></Field>
            <Field label="Mã đầu tiên" help={`Các mã: ${built.coded.map((c) => c.code).join(', ')}`}><input className="tc-input tc-input--num" inputMode="numeric" value={codes.first} onChange={(e) => setC({ first: Number(e.target.value) || 1 })} /></Field>
            <Field label="Trộn từ"><Seg label="Đề gốc để trộn" value={codes.base} onChange={(v) => setC({ base: v })} options={[{ value: 'A', label: 'Đề A' }, { value: 'B', label: 'Đề B' }]} /></Field>
            <Field label="Thứ tự câu"><select className="tc-input" value={codes.shuffle} onChange={(e) => setC({ shuffle: e.target.value as ExamShuffleMode })}>{(Object.keys(SHUFFLE_LABEL) as ExamShuffleMode[]).map((m) => <option key={m} value={m}>{SHUFFLE_LABEL[m]}</option>)}</select></Field>
            <label className="tc-switch"><input type="checkbox" checked={codes.shuffleOptions} onChange={(e) => setC({ shuffleOptions: e.target.checked })} /> Đảo thứ tự đáp án A, B, C, D</label>
            <Btn size="sm" icon="retry" onClick={() => setC({ seed: Math.floor(Math.random() * 2 ** 31) })} data-testid="codes-reshuffle">Trộn lại</Btn>
            <p className="tc-small tc-muted">Phần tự luận GV chấm luôn ở cuối, không xáo. Câu có đáp án kiểu “Cả A và B”, “Tất cả đều đúng” hoặc gắn thẻ giu-thu-tu giữ nguyên thứ tự đáp án. Làm trực tuyến vẫn xáo riêng cho từng em.</p>
          </details>
        </aside>
        <div className="ex-preview">
          <div className="ex-noprint ex-viewbar">
            <label className="tc-row tc-small">Xem / xuất
              <select className="tc-input tc-input--sm" value={sel} onChange={(e) => go({ xem: e.target.value })} data-testid="print-view">
                <option value="A">Đề gốc A</option>
                <option value="B">Đề gốc B</option>
                {codeOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                {built.coded.length > 1 ? <option value="mall">Tất cả {built.coded.length} mã đề</option> : null}
              </select>
            </label>
            <Seg label="Nội dung" value={content} onChange={(v) => go({ in: v })} options={[{ value: 'de+da', label: 'Đề + đáp án' }, { value: 'de', label: 'Chỉ đề' }, { value: 'da', label: 'Chỉ đáp án' }]} />
          </div>
          <div className="ex-sheets">
            {wantDe ? shown.map((b) => <PaperSheet key={`p${b.code}`} doc={b.paper} setup={print} />) : null}
            {wantDa ? shown.map((b) => <KeySheet key={`k${b.code}`} doc={b.key} setup={print} />) : null}
            {showSummary ? <SummarySheet head={{ ...built.coded[0]!.paper.head, codeLabel: '' }} table={built.summary} setup={print} /> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
