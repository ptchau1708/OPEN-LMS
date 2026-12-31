/** Đề mẫu (Word) cho "Tạo đề từ tệp": thầy/cô xem cách trình bày máy đọc tốt nhất — docs/DE_TU_TEP.md. THUẦN. */
import { buildSimpleDocx, type DocxPara } from '../import/wordTemplate';

export const EXAM_TEMPLATE: DocxPara[] = [
  { kind: 'title', text: 'ĐỀ KIỂM TRA CUỐI HỌC KÌ I – MÔN TOÁN LỚP 5' },
  { kind: 'note', text: 'Thời gian làm bài: 40 phút' },
  { kind: 'h', text: 'I. TRẮC NGHIỆM (5 điểm)' },
  { kind: 'q', text: 'Câu 1. (1 điểm) Chữ số 7 trong số 24,573 thuộc hàng nào?' },
  { text: 'A. Hàng phần mười    B. Hàng phần trăm    C. Hàng phần nghìn    D. Hàng chục' },
  { kind: 'q', text: 'Câu 2. (1 điểm) Phân số 3/5 viết dưới dạng số thập phân là:' },
  { text: 'A. 0,35' }, { text: 'B. 3,5' }, { text: 'C. 0,6' }, { text: 'D. 6,0' },
  { kind: 'q', text: 'Câu 3. (1 điểm) Đúng ghi Đ, sai ghi S:' },
  { text: 'a) 4,5 = 4,50 ....' }, { text: 'b) 1 km² = 1000 ha ....' },
  { kind: 'q', text: 'Câu 4. (2 điểm) Viết số thích hợp vào chỗ chấm:' },
  { text: 'a) 6 m 5 cm = ........ m' }, { text: 'b) 3 tấn 20 kg = ........ tấn' },
  { kind: 'h', text: 'II. TỰ LUẬN (5 điểm)' },
  { kind: 'q', text: 'Câu 5. (2 điểm) Đặt tính rồi tính:' },
  { text: 'a) 37,6 + 8,45' }, { text: 'b) 6,2 × 3,5' },
  { kind: 'q', text: 'Câu 6. (3 điểm) Một thửa ruộng hình thang có đáy lớn 40 m, đáy bé 28 m và chiều cao 25 m. Tính diện tích thửa ruộng đó.' },
  { kind: 'title', text: 'ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM' },
  { kind: 'h', text: 'I. TRẮC NGHIỆM' },
  { text: '', table: { rows: [['Câu', '1', '2', '3', '4'], ['Đáp án', 'B', 'C', 'Đ, S', 'a) 6,05  b) 3,02']] } },
  { kind: 'h', text: 'II. TỰ LUẬN' },
  { text: 'Câu 5. Mỗi phép tính đúng được 1 điểm.' },
  { text: 'a) 37,6 + 8,45 = 46,05' }, { text: 'b) 6,2 × 3,5 = 21,7' },
  { text: 'Câu 6. Diện tích thửa ruộng hình thang là: (40 + 28) × 25 : 2 = 850 (m²) (2,5 điểm)' },
  { text: 'Đáp số: 850 m² (0,5 điểm)' },
];

export const buildExamTemplateDocx = (): Uint8Array => buildSimpleDocx(EXAM_TEMPLATE);
