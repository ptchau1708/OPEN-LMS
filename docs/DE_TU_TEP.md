# Ma trận, bản đặc tả, đề kiểm tra từ tệp; đề không theo ma trận

Ở **Đề kiểm tra** (`/de-kiem-tra`) có ba cách ra đề: **Tạo đề từ tệp**, **Tạo đề không cần ma trận**, **Ma trận mới**.
Thẻ *Ma trận đề* có nút **Tải lên ma trận, bản đặc tả**; trang soạn ma trận có **Tải lên từ tệp** và **Tải về Excel**.
Không cần SQL mới. Cần triển khai lại `ai-gateway` (đọc ảnh) và `grade` (nhận nhiều cách viết toán).

## 1. Tệp nào đọc được
| Tệp | Cách đọc | Cần AI |
|---|---|---|
| Word `.docx`, Excel `.xlsx`, `.xls`, chữ `.txt`, dán chữ | máy đọc ngay trên trình duyệt | không |
| PDF có chữ (xuất từ Word) | máy đọc chữ, đường kẻ bảng, gạch phân số | không |
| Ảnh chụp, PDF quét | AI chép lại chữ, rồi đọc như tệp chữ | có |
| Word cũ `.doc` | báo thầy/cô lưu lại thành `.docx` hoặc PDF | |

Tối đa 12 tệp mỗi lần, 30 MB mỗi tệp, 20 trang mỗi PDF. PDF vừa có trang chữ vừa có trang quét thì chỉ gửi AI các trang quét.
Nhiều tệp được ghép theo thứ tự trên màn hình; tệp có tên kiểu *đáp án*, *hướng dẫn chấm*, *HDC* luôn xếp sau tệp đề.

**Đường đi**: tệp → `FileDoc` (dòng chữ + bảng, `import/docBlocks.ts`) → `parseMatrixDoc` hoặc `parseExamDoc`. Mọi nguồn ra cùng một kiểu nên chỉ có
một bộ đọc. Mã: `packages/data/src/import/{docFile,docx,docBlocks,pdfLayout,pdfRules,mathText}.ts`, `packages/data/src/exam/{matrixFile,matrixSheet,examFile,examTemplate}.ts`
(thuần, tải động qua `@openedu/data/import`); app giáo viên: `lib/{docFile,pdfPages}.ts`, `components/DocFiles.tsx`.

## 2. Công thức toán
Mọi cách viết về **một** kiểu trên một dòng (`tidyMath`, `import/mathText.ts`):

| Trong tệp | Thành |
|---|---|
| phân số xếp tầng (Word, PDF), `½`, `³⁄₄`, `13 / 100`, `\frac{3}{4}`, trường EQ của Word cũ | `3/4` |
| hỗn số xếp tầng, `2½`, `2\frac{1}{2}` | `2 1/2` |
| `24,5 x 3,4`, `24,5*3,4`, `∙`, `\times` | `24,5 × 3,4` |
| `41,04÷1,8`, `\div` | `41,04 : 1,8` |
| `cm2`, `cm^2`, số 2 viết nhỏ trên cao | `cm²` (tương tự m³, km²…) |
| `30oC`, `30º C` | `30 °C` |
| phông .VnTime (TCVN3), phông Symbol, chữ `Ð` | chữ Unicode đúng |

Chỉ đổi khi hai bên là số hoặc đơn vị đo, nên "x + 5 = 12", "20/11/2026" giữ nguyên.
**Không đọc được**: công thức MathType (đối tượng nhúng). Máy đếm và báo; lưu tệp thành PDF rồi tải lên thì đọc được.
Hình trong tệp không tự lấy: thầy/cô thêm ở nút *Thêm hình, sửa kĩ*.

**Khi chấm** (`mathKeys`, `packages/activity-engine/src/shared/text.ts`, chép sang Edge Function bằng `node tools/sync-scoring.mjs`): học sinh gõ `13 / 100`, `25cm2`, `7.05`,
`3 x 4`, `1.200 m` đều được nhận như đáp án viết chuẩn. Phân số bằng nhau nhưng viết khác (`2/4` với `1/2`) **không** tự nhận, vì có bài yêu cầu
phân số tối giản; muốn nhận thì ghi thêm vào đáp án: `1/2 | 2/4`.

## 3. Ma trận và bản đặc tả
`parseMatrixDoc(doc, { subject, grade, groupBy })`. Nhận các mẫu hay gặp:
- mỗi mạch ba hàng *Số câu / Câu số / Số điểm*, hoặc một hàng một mạch; mức ở trên TN/TL hoặc TN/TL ở trên mức; ô gộp; ô ghi `2 (1đ)`, `C1, C2`, `Câu 5-7`;
- bản đặc tả theo cột mức, hoặc theo hàng có cột *Mức độ / Hình thức / Số câu / Số điểm*.

Có **bản đặc tả** thì máy tự lập ma trận: số câu và điểm lấy từ các ô, kĩ năng của mỗi hàng dò từ *yêu cầu cần đạt*. Tệp có cả hai thì số câu lấy từ ma trận, kĩ năng
lấy từ bản đặc tả. Mức 4 gộp vào Mức 3. Chỗ máy phải đoán (không ghi điểm, không ghi TN/TL, không dò ra kĩ năng, tổng không khớp) luôn có lời nhắc.
Một ô có cả TN và TL được phép có hai mức điểm khác nhau (`MatrixCell.pointsTl`).

## 4. Tạo đề từ tệp (`/de-kiem-tra/tu-tep`)
`parseExamDoc` nhận: tên bài, môn, lớp, kì, thời gian; phần I, II; câu trắc nghiệm, đúng – sai, nối cột, điền chỗ chấm, trả lời ngắn, tự luận; điểm và mức ghi trong câu;
bài đọc của môn Tiếng Việt; đáp án ở bảng ngang, bảng dọc, "1.B 2.C", hướng dẫn chấm, hoặc lựa chọn được đánh dấu.

Trang soát cho sửa mọi thứ trước khi tạo. Câu có đáp án rõ thì **máy chấm**; đặt tính, bài toán có lời giải, viết đoạn thì **thầy/cô chấm** (tối đa 5 câu). Chưa đủ đáp án,
chưa chọn lớp thì nút *Tạo đề* chưa bấm được và chỉ ra câu cần sửa. Bản đang soát tự lưu trên máy (`de-tu-tep`).

*Tạo đề*: câu máy chấm vào ngân hàng **riêng** của thầy/cô (câu y hệt đã có của mình thì dùng lại), bài đọc vào mục Đọc hiểu, rồi mở đề nháp ở trang Soạn đề. Lỗi giữa chừng thì
bấm lại, câu đã lưu không lưu thêm. Làm trực tuyến: câu máy chấm trước, câu thầy/cô chấm sau.

## 5. Đề không theo ma trận (`/de-kiem-tra/ra-de?tuDo=1`)
`packages/data/src/exam/freeExam.ts`. Đề không có `matrixId`, `rows` là *Trắc nghiệm / Tự luận* (`isFreeExam`); đề tạo từ tệp cũng là loại này nên sửa được y như nhau.
- **Chọn câu từ ngân hàng**: lọc theo mức, dạng, kĩ năng, chọn nhiều câu một lần. **Máy chọn nhanh**: ghi số câu từng mức, chọn nội dung; máy ưu tiên câu lâu chưa dùng và trải đều kĩ năng.
- Sửa mức, điểm, thứ tự, bỏ câu ngay trên danh sách. **Chia đủ 10 điểm** chia lại điểm câu máy chấm (bội 0,25; tự luận nặng gấp đôi trắc nghiệm), chừa điểm phần thầy/cô chấm.
- Chỉ có một đề (đề B là bản sao); cần nhiều đề giấy thì dùng *mã đề* ở trang Bản in. Bài không gắn kì thì bản in lấy tên bài làm tiêu đề.

## 6. AI đọc ảnh
`ai-gateway`, task `read_text` (`supabase/functions/ai-gateway/read.ts`): vào `{ fileBase64, mimeType, about }`, ra `{ text }`. Chỉ GV, quản trị; chung hạn mức *soạn câu hỏi*; không lưu tệp, không
lưu chữ. AI chỉ **chép lại**, không giải bài, không thêm câu. Mỗi ảnh hoặc mỗi trang quét tính một lượt. Chưa có khoá AI thì báo thầy/cô dùng Word, Excel, PDF có chữ hoặc dán chữ.

## 7. Kiểm thử
`packages/data/src/__tests__/{maTranTep,deTep,congThuc,deTuDo}.test.ts`, `packages/activity-engine/src/types/SHORT_ANSWER/score.test.ts`, `e2e/de-tu-tep.spec.ts`. Tệp thử đều do mã dựng ra, không chép đề của ai.
