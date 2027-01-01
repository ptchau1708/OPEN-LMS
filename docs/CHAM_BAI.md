# Nộp bài và chấm bài (Bài viết)

1. GV giao **Bài viết** (đề, tiêu chí chấm, lớp/HS, hạn nộp) → `v2.work_tasks`.
2. HS làm tại `/bai-viet/<mã>`: chụp ảnh vở hoặc đánh máy (nháp lưu trên máy). **Nộp** → ảnh vào Storage
   bucket `submissions` (`<bài>/<HS>/…jpg`), dòng bài nộp ở `v2.submissions` (status `submitted`).
3. Chấm — hai cách:
   - **Tự chấm** (không cần AI): GV chọn mức **T/H/C**, (tuỳ chọn) nhập điểm hoặc chấm từng tiêu chí, viết nhận xét
     → **Lưu & duyệt**. Bỏ trống điểm = điểm gợi ý theo mức (T 90%, H 70%, C 40% thang điểm); bỏ trống nhận xét = câu mẫu
     theo mức. Bản chấm lưu ở `v2.ai_grades` (model `manual/teacher`, tin cậy 1) và `v2.grade_reviews` (decision `edited`).
   - **Chấm bằng AI** (cần `OPENROUTER_API_KEY` hoặc `GEMINI_API_KEY`): AI chấm → GV Duyệt / Sửa & duyệt / Tự chấm / Chấm lại / Trả lại.
4. Duyệt → HS thấy điểm, mức, nhận xét (trang Phản hồi + mục "Bài viết của em"), cộng 1–3 sao (một lần), cập nhật thành thạo kĩ năng;
   phụ huynh thấy bài đã duyệt. Trả lại → HS thấy lời dặn và làm lại.
   Một em có nhiều bản nộp của cùng bài: duyệt một bản là các bản còn chờ thôi báo chờ (`settledWork`, `packages/data/src/workWaiting.ts`; `v2.today_work` ở SQL 65).
5. HS/phụ huynh **không** đọc được điểm trước khi GV duyệt (RLS `can_see_grade`, `can_see_review`).

Mã: `packages/data/src/assess/rules.ts` (`teacherGrade`), `supabase/functions/ai-grade/index.ts` (`manual: true`),
`apps/teacher/src/pages/assess/Review.tsx` (`ManualPanel`). Kiểm thử: `__tests__/teacherGrade.test.ts`, `e2e/tu-cham.spec.ts`.

## Tiêu chí chấm: tải từ tệp, "không tính điểm"

- **Tải từ tệp** — Tiêu chí chấm → *Tải lên từ tệp* (nhiều bộ một lần, xem / sửa từng bộ trước khi lưu), hoặc trong cửa sổ
  soạn tiêu chí → *Điền từ tệp* (điền bộ đầu tiên). Có **mẫu Word** (`mau-tieu-chi-cham-word.docx`) và **mẫu Excel**
  (`mau-tieu-chi-cham-excel.xlsx`), mỗi mẫu 2 bộ ví dụ.
  - Word / văn bản: `Tên bộ tiêu chí: …`, `Môn:`, `Lớp:`, `Thang điểm: 10` (hoặc `Không tính điểm`), mỗi tiêu chí
    `Tiêu chí 1: Tên (3 điểm)`, `Mô tả: …`, `- Hoàn thành tốt: …`, `- Hoàn thành: …`, `- Chưa hoàn thành: …`, `Kĩ năng: mã`;
    cuối bộ `Bài mẫu:` (nhiều dòng) và `Dặn AI: …`.
  - Excel: một dòng một tiêu chí; dòng có *Tên bộ tiêu chí* bắt đầu bộ mới. Cột: Môn, Lớp, Thang điểm, Tiêu chí, Mô tả,
    Điểm tối đa, ba cột Mức, Mã kĩ năng, Bài mẫu, Dặn riêng cho AI chấm.
  - Mã: `packages/data/src/import/rubric.ts`, `apps/teacher/src/pages/assess/RubricFile.tsx`. Kiểm thử: `__tests__/rubricImport.test.ts`.
- **Thang điểm "Không tính điểm"** (`Rubric.scoring = 'muc'`, cột `v2.rubrics.scoring` — SQL 30): chỉ đánh giá mức
  Hoàn thành tốt / Hoàn thành / Chưa hoàn thành (hợp tiểu học, TT27). Ô điểm ẩn ở mọi nơi: soạn tiêu chí, hàng chờ chấm,
  bản AI, tự chấm (chọn mức cả bài và — tuỳ chọn — mức từng tiêu chí), hồ sơ học sinh, bảng chấm Excel. Máy vẫn giữ điểm
  nội bộ (thang 10) để tính mức từ các tiêu chí. HS / phụ huynh vốn chỉ thấy mức.

## Bài nộp & lưu trữ, bảng chấm

Xem docs/LUU_TRU.md.

## Chụp bài giấy: ảnh hoặc PDF

Bài viết → *Chụp bài giấy* nhận **ảnh** và **tệp PDF** (chọn nhiều tệp một lần). Mỗi trang PDF được dựng thành ảnh JPEG (cạnh dài ≈ 2000 px, tối đa 200 trang / tệp;
tệp có mật khẩu báo lỗi tiếng Việt) bằng pdf.js tải lười (`apps/teacher/src/lib/pdfPages.ts`).
- Tệp **trùng tên học sinh** (vd `Ngọc Lan.pdf`, không phân biệt dấu / hoa thường) → mọi trang gán cho em đó (một tệp = một em, nhiều trang).
- Tệp chung (vd `ca-lop.pdf`, scan cả lớp) → chia lần lượt theo danh sách lớp, mỗi em *Số trang mỗi em* (1–4) trang.
- Dưới mỗi ảnh ghi tệp nguồn + số trang; GV vẫn đổi em, đổi chỗ, "= ảnh trước" như với ảnh chụp.
Mã thuần: `assess/batchAssign.ts` (`matchStudentByFileName`, `assignBatchPages`), kiểm thử `__tests__/batchAssign.test.ts`, `e2e/de-kiem-tra.spec.ts`.
