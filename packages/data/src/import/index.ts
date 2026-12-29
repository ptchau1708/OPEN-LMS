// Nhập câu hỏi nhanh: đọc văn bản / Excel / Word, phát hiện trùng, gọi AI. Tải lười từ app GV (`@openedu/data/import`).
export * from './types';
export * from './check';
export * from './dedupe';
export { parseQuestionText, resolveChoiceAnswer, MARK, type ParseTextResult } from './textParser';
export { readXlsx, writeXlsx, xmlEscape, xmlUnescape, colName, colIndex, XLSX_MIME, XLSX_MAX_BYTES, XLSX_MAX_ROWS, type XlsxCell, type XlsxSheet, type ReadXlsxResult } from './xlsx';
export { docxToText, DOCX_MAX_BYTES, type DocxTextResult } from './docx';
export * from './template';
export { PASSAGE_COLUMNS, PASSAGE_SHEET_NAME, passageCodeKey, passageSheet, readPassageRows, type PassageSheetResult } from './passageSheet';
export { detectDocMeta, nearestGradeFor, type DocMeta } from './meta';
export { buildSkillsXlsx, planSkillsImport, planSkillsRows, skillsSheet, SKILL_SHEET_NAME, type SkillPlanKind, type SkillPlanRow, type SkillsImportPlan } from './skillsSheet';
export * from './ai';
export { parseTypedBlock, parseTypedKind, isTypedBlock, TYPED_KIND_LABEL, type TypedKind } from './typedBlock';
export { bodyLines, hasMedia, itemToLines, IMAGE_ONLY } from './itemLines';
export { buildItemsDocx, passageLines, type WordExport, type WordSection } from './wordExport';
export { buildDocHieuTemplateDocx, buildOnThiTemplateDocx, buildPackTemplateDocx, DOCHIEU_TEMPLATE_LINES, buildWordTemplateDocx, ONTHI_TEMPLATE_EXAMPLES, PACK_TEMPLATE_LINES, WORD_TEMPLATE_EXAMPLES, DOCX_MIME } from './wordTemplate';

// Thông tin bổ sung của học sinh: mẫu Excel + đọc tệp (tải lười cùng mã nhập liệu).
export { buildNotesTemplate, parseNotesSheet, type NotesSheet, type NotesSheetRow } from '../notes/excel';
export { buildRubricTemplateDocx, buildRubricTemplateXlsx, importRubricFile, isNoScoreText, levelsFromTexts, parseRubricRows, parseRubricText, rubricTemplateLines, RUBRIC_TEMPLATE_EXAMPLES, RUBRIC_XLSX_COLUMNS, type RubricDraft, type RubricImportDefaults, type RubricImportResult } from './rubric';
export { buildGradeSheet, buildZip, feedbackText, gradeSheetRows, GRADE_SHEET_NAME, parseGradeSheet, parseLevel, planGradeSheet, safeFileName, STATUS_SHORT, type GradeSheetAction, type GradeSheetPlan, type GradeSheetRow, type ParsedGradeRow, type ZipEntry } from '../luutru/sheet';
