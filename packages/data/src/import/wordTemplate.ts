/**
 * Tệp mẫu Word (.docx) để soạn câu hỏi ĐỦ CÁC DẠNG rồi tải lên Ngân hàng câu hỏi (Thêm nhanh → Từ tệp Excel / Word).
 * Mỗi câu: "Câu N: <đề>" + "Dạng: <tên dạng>" + các dòng theo dạng — bộ đọc: typedBlock.ts. Thuần (fflate, không DOM).
 */
import { strToU8, zipSync } from 'fflate';
import { SUBJECT_LIST, subjectGradeNote } from '@openedu/contracts';
import { xmlEscape } from './xlsx';

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface DocxTable {
  rows: string[][];
  /** Ô gộp (chỉ số từ 0, tính cả ô cuối). */
  merges?: { r1: number; c1: number; r2: number; c2: number }[];
  headerRows?: number;
  /** Tỉ lệ độ rộng các cột. */
  widths?: number[];
}
export type DocxPara = { text: string; kind?: 'title' | 'h' | 'q' | 'note' | 'body'; /** Bảng thay cho đoạn chữ. */ table?: DocxTable };
type Para = DocxPara;

/** Ví dụ mỗi dạng một câu (đề tiểu học, CT GDPT 2018). Dùng cả cho kiểm thử: đọc lại phải ra đúng dạng. */
export const WORD_TEMPLATE_EXAMPLES: { label: string; lines: string[] }[] = [
  { label: 'Chọn 1 đáp án', lines: ['Câu 1: Số liền sau của 99 là:', 'Dạng: Chọn 1 đáp án', 'A. 98', 'B. 100', 'C. 101', 'D. 109', 'Đáp án: B', 'Hướng dẫn: Số liền sau của một số thì lớn hơn số đó 1 đơn vị.', 'Lời giải: 99 + 1 = 100. Vậy chọn B.', 'Mức độ: Nhận biết', 'Môn: Toán', 'Lớp: 2', 'Mã kĩ năng: T2.STN.LIEN-TRUOC-SAU'] },
  { label: 'Chọn nhiều đáp án', lines: ['Câu 2: Những việc nào giúp tiết kiệm nước?', 'Dạng: Chọn nhiều đáp án', 'A. Khóa vòi khi đánh răng', 'B. Để vòi chảy khi rửa tay', 'C. Dùng nước vo gạo tưới cây', 'D. Xả nước liên tục khi rửa rau', 'Đáp án: A, C', 'Hướng dẫn: Việc nào không để nước chảy phí là việc tiết kiệm nước.', 'Lời giải:', 'Ý A: khóa vòi khi đánh răng — nước không chảy phí.', 'Ý C: dùng nước vo gạo tưới cây — dùng lại nước.', 'Ý B và ý D để nước chảy liên tục nên lãng phí.', 'Môn: Khoa học', 'Lớp: 4'] },
  { label: 'Đúng – Sai', lines: ['Câu 3: Thủ đô của nước Việt Nam là Hà Nội.', 'Dạng: Đúng – Sai', 'Đáp án: Đúng', 'Hướng dẫn: Nhớ lại tên thủ đô của nước ta.', 'Lời giải: Thủ đô của nước Cộng hoà xã hội chủ nghĩa Việt Nam là Hà Nội. Nhận định này đúng.', 'Môn: Lịch sử và Địa lí', 'Lớp: 4'] },
  { label: 'Điền ngắn', lines: ['Câu 4: Một hình vuông có cạnh 6 cm. Chu vi hình vuông đó là bao nhiêu?', 'Dạng: Điền ngắn', 'Đáp án: 24', 'Đơn vị: cm', 'Hướng dẫn: Chu vi hình vuông = cạnh × 4.', 'Lời giải:', 'Chu vi hình vuông là: 6 × 4 = 24 (cm)', 'Vậy chu vi hình vuông là 24 cm.', 'Môn: Toán', 'Lớp: 3', 'Mã kĩ năng: T3.DL.CHU-VI'] },
  { label: 'Nối cặp', lines: ['Câu 5: Nối thiết bị với bộ phận máy tính tương ứng.', 'Dạng: Nối cặp', 'A. Bàn phím = Gõ chữ', 'B. Chuột = Di chuyển con trỏ', 'C. Màn hình = Hiện hình ảnh', 'Hướng dẫn: Nghĩ xem em dùng mỗi thiết bị để làm gì.', 'Lời giải: Bàn phím để gõ chữ; chuột để di chuyển con trỏ; màn hình để hiện hình ảnh.', 'Môn: Tin học', 'Lớp: 3'] },
  { label: 'Sắp xếp thứ tự', lines: ['Câu 6: Sắp xếp các bước trồng cây theo đúng thứ tự.', 'Dạng: Sắp xếp thứ tự', 'A. Đào hố', 'B. Đặt cây con vào hố', 'C. Lấp đất', 'D. Tưới nước', 'Ghi chú: ghi các thẻ theo ĐÚNG thứ tự, máy tự xáo trộn khi học sinh làm.', 'Hướng dẫn: Nghĩ xem việc nào phải làm trước thì mới làm được việc sau.', 'Lời giải: Đào hố → đặt cây con vào hố → lấp đất → tưới nước.', 'Môn: Công nghệ', 'Lớp: 3'] },
  { label: 'Kéo thả vào ô', lines: ['Câu 7: Kéo mỗi việc làm vào đúng ô.', 'Dạng: Kéo thả vào ô', 'Ô Nên làm: chào hỏi lễ phép, giúp đỡ bạn', 'Ô Không nên làm: nói tục, chen lấn xô đẩy', 'Hướng dẫn: Việc làm lễ phép, biết giúp đỡ người khác là việc nên làm.', 'Lời giải: Nên làm — chào hỏi lễ phép, giúp đỡ bạn. Không nên làm — nói tục, chen lấn xô đẩy.', 'Môn: Đạo đức', 'Lớp: 2'] },
  { label: 'Sắp xếp câu', lines: ['Câu 8: Sắp xếp các từ thành câu đúng.', 'Dạng: Sắp xếp câu', 'Câu đúng: Em / đi học / đúng giờ / .', 'Hướng dẫn: Câu bắt đầu bằng người làm việc, kết thúc bằng dấu chấm.', 'Lời giải: Em đi học đúng giờ.', 'Môn: Tiếng Việt', 'Lớp: 1'] },
  { label: 'Phân loại từ', lines: ['Câu 9: Xếp các từ vào đúng nhóm.', 'Dạng: Phân loại từ', 'Nhóm Từ chỉ sự vật: quyển vở, cái bàn, con mèo', 'Nhóm Từ chỉ hoạt động: chạy, đọc, viết', 'Hướng dẫn: Từ chỉ sự vật là tên đồ vật, con vật; từ chỉ hoạt động là việc làm.', 'Lời giải: Sự vật — quyển vở, cái bàn, con mèo. Hoạt động — chạy, đọc, viết.', 'Môn: Tiếng Việt', 'Lớp: 2'] },
  { label: 'Điền vào đoạn văn', lines: ['Câu 10: Chọn từ thích hợp điền vào chỗ trống.', 'Dạng: Điền vào đoạn văn', 'Đoạn văn: Mùa xuân đến, cây cối [đâm] chồi nảy lộc. Những chú chim én [chao] lượn trên bầu trời.', 'Kho từ: rụng, khô', 'Hướng dẫn: Đọc cả câu rồi chọn từ hợp nghĩa.', 'Lời giải: Cây cối đâm chồi nảy lộc; những chú chim én chao lượn trên bầu trời.', 'Môn: Tiếng Việt', 'Lớp: 3'] },
  { label: 'Chọn trong câu', lines: ['Câu 11: Read and choose the correct word.', 'Dạng: Chọn trong câu', 'Đoạn văn: My name [am|*is|are] Mai. I [*am|is|are] eight years old.', 'Hướng dẫn: Nhớ cách dùng am / is / are với từng chủ ngữ.', 'Lời giải: My name is Mai. I am eight years old.', 'Môn: Tiếng Anh', 'Lớp: 3'] },
  { label: 'Nghe và chọn', lines: ['Câu 12: Em nghe rồi chọn hình đúng.', 'Dạng: Nghe và chọn', 'Đọc cho HS nghe: con mèo', 'A. Con mèo', 'B. Con chó', 'C. Con gà', 'Đáp án: A', 'Hướng dẫn: Nghe kĩ rồi chọn hình con vật em vừa nghe.', 'Lời giải: Máy đọc “con mèo” nên chọn hình con mèo.', 'Môn: Tiếng Việt', 'Lớp: 1'] },
  { label: 'Chạm vào hình', lines: ['Câu 13: Chạm vào dãy núi Hoàng Liên Sơn trên lược đồ.', 'Dạng: Chạm vào hình', 'Vùng đúng: dãy Hoàng Liên Sơn', 'Ghi chú: ảnh lược đồ và vùng chạm thêm ở bước soát (nút "Sửa chi tiết").', 'Hướng dẫn: Tìm dãy núi cao ở phía tây bắc nước ta.', 'Lời giải: Dãy Hoàng Liên Sơn nằm giữa sông Hồng và sông Đà, là dãy núi cao nhất nước ta.', 'Môn: Lịch sử và Địa lí', 'Lớp: 4'] },
  { label: 'Vẽ và tô', lines: ['Câu 14: Em hãy vẽ và tô màu ngôi nhà của em.', 'Dạng: Vẽ và tô', 'Hướng dẫn: Vẽ mái nhà, tường, cửa rồi tô màu em thích.', 'Môn: Mĩ thuật', 'Lớp: 1'] },
  { label: 'Ghi âm đọc to', lines: ['Câu 15: Em hãy đọc to đoạn văn rồi ghi âm gửi thầy/cô.', 'Dạng: Ghi âm đọc to', 'Đoạn đọc: Nhà bà có cây bưởi. Hè về, quả bưởi chín vàng. Bé hái quả to nhất biếu bà.', 'Thời gian: 30', 'Hướng dẫn: Đọc to, rõ từng tiếng, nghỉ hơi ở dấu chấm.', 'Môn: Tiếng Việt', 'Lớp: 1'] },
  { label: 'Đồ dùng toán (que tính)', lines: ['Câu 16: Em dùng que tính để tính: 26 + 7 = ?', 'Dạng: Đồ dùng toán', 'Que tính: 26 + 7', 'Lựa chọn: 31, 33, 23', 'Hướng dẫn: Gộp 7 que tính với 6 que tính lẻ được 1 chục và 3 que tính.', 'Lời giải: 26 + 7 = 33.', 'Môn: Toán', 'Lớp: 2'] },
  { label: 'Đồ dùng toán (đồng hồ)', lines: ['Câu 17: Quay kim đồng hồ chỉ 3 giờ 30 phút.', 'Dạng: Đồ dùng toán', 'Đồng hồ: 3 giờ 30 phút', 'Hướng dẫn: Đúng 30 phút thì kim phút chỉ số 6.', 'Lời giải: Kim giờ ở giữa số 3 và số 4, kim phút chỉ số 6.', 'Môn: Toán', 'Lớp: 2'] },
  { label: 'Thăm dò ý kiến', lines: ['Câu 18: Em thích hoạt động trải nghiệm nào nhất?', 'Dạng: Thăm dò ý kiến', 'A. Trồng cây', 'B. Tham quan bảo tàng', 'C. Làm đồ thủ công', 'Hướng dẫn: Câu này không có đúng sai, em chọn theo ý thích.', 'Môn: Hoạt động trải nghiệm', 'Lớp: 3'] },
  { label: 'Đúng – Sai nhiều ý', lines: ['Câu 19: Cho số thập phân 7,08. Mỗi nhận định sau đúng hay sai?', 'Dạng: Đúng – Sai nhiều ý', 'a) Phần nguyên của số là 7.', 'b) Chữ số 8 ở hàng phần mười.', 'c) 7,08 bé hơn 7,1.', 'd) 7,08 = 7,080.', 'Đáp án: Đ, S, Đ, Đ', 'Hướng dẫn: Xác định hàng của từng chữ số rồi so sánh.', 'Lời giải:', 'Ý a: Đúng — phần nguyên là 7.', 'Ý b: Sai — chữ số 8 ở hàng phần trăm.', 'Ý c: Đúng — 7,08 < 7,10.', 'Ý d: Đúng — thêm chữ số 0 vào cuối phần thập phân, số không đổi.', 'Môn: Toán', 'Lớp: 5'] },
  { label: 'Phân loại từ (có thẻ nhiễu)', lines: ['Câu 20: Xếp các từ vào nhóm thích hợp. Có một từ không thuộc nhóm nào.', 'Dạng: Phân loại từ', 'Nhóm Từ chỉ màu sắc: đỏ thắm, xanh lơ', 'Nhóm Từ chỉ hình dáng: tròn xoe, cao vút', 'Thẻ nhiễu: hoặc', 'Hướng dẫn: Từ chỉ màu sắc cho biết màu; từ chỉ hình dáng cho biết hình dạng.', 'Lời giải: “hoặc” là kết từ, không chỉ màu sắc hay hình dáng nên không thuộc nhóm nào.', 'Môn: Tiếng Việt', 'Lớp: 4'] },
  { label: 'Trả lời viết (thầy/cô chấm)', lines: ['Câu 21: Vì sao chúng ta cần giữ gìn vệ sinh trường lớp? Em hãy viết 2–3 câu trả lời.', 'Dạng: Trả lời viết', 'Đáp án mẫu: Giữ gìn vệ sinh trường lớp giúp lớp học sạch đẹp, thoáng mát. Chúng em học tập khoẻ mạnh, vui vẻ hơn.', 'Ý cần có: nêu được ích lợi cho sức khoẻ (½ điểm); nêu được ích lợi cho việc học hoặc vẻ đẹp trường lớp (½ điểm).', 'Số từ tối thiểu: 15', 'Hướng dẫn: Nghĩ xem lớp học sạch sẽ thì em thấy thế nào.', 'Mức độ: Vận dụng', 'Môn: Đạo đức', 'Lớp: 3'] },
];

type Example = { label: string; lines: string[] };

/** Mẫu Word riêng cho trang Ôn thi: mỗi tệp là một bài luyện, chỉ gồm các dạng câu của trang đó. */
export const ONTHI_TEMPLATE_EXAMPLES: Record<'tn' | 'vio', Example[]> = {
  tn: [
    { label: 'Chọn 1 đáp án', lines: ['Câu 1: Từ nào đồng nghĩa với từ "siêng năng"?', 'Dạng: Chọn 1 đáp án', 'A. chăm chỉ', 'B. lười biếng', 'C. thông minh', 'D. nhanh nhẹn', 'Đáp án: A', 'Giải thích: "Siêng năng" và "chăm chỉ" cùng chỉ người chịu khó.'] },
    { label: 'Điền ngắn', lines: ['Câu 2: Điền chữ l hoặc n vào chỗ trống: …ũy tre làng', 'Dạng: Điền ngắn', 'Đáp án: l', 'Giải thích: Viết đúng là "lũy tre làng".'] },
    { label: 'Điền vào đoạn văn (gõ chữ)', lines: ['Câu 3: Điền s hoặc x vào mỗi chỗ trống.', 'Dạng: Điền vào đoạn văn', 'Đoạn văn: Mùa thu, lá vàng [x]ào [x]ạc rơi trên [s]ân trường.', 'Giải thích: Viết đúng là "xào xạc", "sân trường".'] },
    { label: 'Nối cặp', lines: ['Câu 4: Nối mỗi từ với nghĩa phù hợp.', 'Dạng: Nối cặp', 'A. nhân hậu = thương người, sống có tình nghĩa', 'B. trung thực = ngay thẳng, thật thà', 'C. dũng cảm = không sợ nguy hiểm, gian khổ', 'Giải thích: Mỗi từ ghép với nghĩa của nó.'] },
    { label: 'Sắp xếp thứ tự', lines: ['Câu 5: Sắp xếp các chữ cái thành một từ có nghĩa.', 'Dạng: Sắp xếp thứ tự', 'A. t', 'B. r', 'C. ư', 'D. ờ', 'E. n', 'F. g', 'Ghi chú: ghi các thẻ theo ĐÚNG thứ tự, máy tự xáo trộn khi học sinh làm.', 'Giải thích: Ghép thành từ "trường".'] },
    { label: 'Sắp xếp câu', lines: ['Câu 6: Sắp xếp các từ thành câu hoàn chỉnh.', 'Dạng: Sắp xếp câu', 'Câu đúng: Em / luôn / giữ gìn / sách vở / sạch đẹp / .', 'Giải thích: Câu đúng là "Em luôn giữ gìn sách vở sạch đẹp."'] },
    { label: 'Phân loại từ (có thẻ nhiễu)', lines: ['Câu 7: Xếp các từ vào đúng nhóm từ loại. Có từ không thuộc nhóm nào.', 'Dạng: Phân loại từ', 'Nhóm Danh từ: dòng sông, quyển sách', 'Nhóm Động từ: suy nghĩ, chạy nhảy', 'Nhóm Tính từ: xanh biếc, thật thà', 'Thẻ nhiễu: và, nhưng', 'Giải thích: "và", "nhưng" là kết từ.'] },
    { label: 'Kéo từ vào chỗ trống', lines: ['Câu 8: Kéo kết từ thích hợp vào mỗi chỗ trống.', 'Dạng: Điền vào đoạn văn', 'Đoạn văn: Trời đã tối [nhưng] bố vẫn chưa về. Em làm bài xong [rồi] mới đi ngủ.', 'Kho từ: hoặc, vì', 'Giải thích: "nhưng" nối hai ý trái ngược; "rồi" nối hai việc nối tiếp.'] },
    { label: 'Chọn trong câu', lines: ['Câu 9: Chọn từ viết đúng chính tả.', 'Dạng: Chọn trong câu', 'Đoạn văn: Hôm nay trời [*nắng|nắn|lắng] chang chang, em đội [mủ|*mũ] khi đi học.', 'Giải thích: Viết đúng là "nắng chang chang", "đội mũ".'] },
  ],
  vio: [
    { label: 'Chọn 1 đáp án', lines: ['Câu 1: 25% của 80 là:', 'Dạng: Chọn 1 đáp án', 'A. 20', 'B. 25', 'C. 40', 'D. 2', 'Đáp án: A', 'Giải thích: 80 × 25 : 100 = 20.'] },
    { label: 'Chọn nhiều đáp án', lines: ['Câu 2: Chọn tất cả các số lớn hơn 2,5.', 'Dạng: Chọn nhiều đáp án', 'A. 2,49', 'B. 2,6', 'C. 2,51', 'D. 2,05', 'E. 3', 'Đáp án: B, C, E', 'Giải thích: 2,6; 2,51 và 3 đều lớn hơn 2,5.'] },
    { label: 'Điền ngắn (có đơn vị)', lines: ['Câu 3: Hình chữ nhật có chiều dài 8 cm, chiều rộng 5 cm. Diện tích hình chữ nhật là bao nhiêu?', 'Dạng: Điền ngắn', 'Đáp án: 40', 'Đơn vị: cm²', 'Giải thích: 8 × 5 = 40 (cm²).'] },
    { label: 'Chọn trong câu', lines: ['Câu 4: Chọn dấu >, <, = thích hợp.', 'Dạng: Chọn trong câu', 'Đoạn văn: 4,07 [<|*>|=] 4,007      0,5 [<|>|*=] 0,50', 'Giải thích: 4,070 > 4,007; 0,5 = 0,50.'] },
    { label: 'Nối cặp', lines: ['Câu 5: Nối mỗi phép tính với kết quả đúng.', 'Dạng: Nối cặp', 'A. 0,25 × 4 = 1', 'B. 3 : 4 = 0,75', 'C. 1,5 + 2,5 = 4', 'Giải thích: Tính từng phép tính rồi nối với kết quả.'] },
    { label: 'Kéo số vào chỗ trống', lines: ['Câu 6: Kéo số thích hợp vào chỗ trống.', 'Dạng: Điền vào đoạn văn', 'Đoạn văn: 1 giờ = [60] phút. 2 giờ 15 phút = [135] phút.', 'Kho từ: 45, 120', 'Giải thích: 1 giờ = 60 phút; 2 giờ 15 phút = 135 phút.'] },
    { label: 'Đúng – Sai nhiều ý', lines: ['Câu 7: Cho số thập phân 4,25. Mỗi nhận định sau đúng hay sai?', 'Dạng: Đúng – Sai nhiều ý', 'a) Chữ số 2 ở hàng phần mười.', 'b) 4,25 lớn hơn 4,3.', 'c) 4,25 = 4 + 0,25.', 'd) Làm tròn 4,25 đến hàng đơn vị được 5.', 'Đáp án: Đ, S, Đ, S', 'Giải thích: 4,25 < 4,3; làm tròn đến hàng đơn vị được 4.'] },
  ],
};

const NOTE_REMEMBER = 'Ghi nhớ: Nối cặp viết "vế trái = vế phải". Điền vào đoạn văn đặt từ đúng trong [ngoặc vuông], nhiều cách đúng ngăn bằng | ; thêm dòng "Kho từ:" thì học sinh kéo từ vào chỗ trống thay vì gõ. Chọn trong câu viết [lựa chọn 1|*lựa chọn đúng|lựa chọn 3] (dấu * trước lựa chọn đúng). Phân loại từ viết "Nhóm <tên>: từ 1, từ 2", từ không thuộc nhóm nào ghi ở dòng "Thẻ nhiễu: …"; Kéo thả viết "Ô <tên>: thẻ 1, thẻ 2". Đúng – Sai nhiều ý: mỗi nhận định một dòng a), b), c)… rồi "Đáp án: Đ, S, Đ, S".';

const ALL_TYPES = 'Chọn 1 đáp án · Chọn nhiều đáp án · Đúng – Sai · Đúng – Sai nhiều ý · Điền ngắn · Nối cặp · Sắp xếp thứ tự · Kéo thả vào ô · Sắp xếp câu · Phân loại từ · Điền vào đoạn văn · Chọn trong câu · Nghe và chọn · Chạm vào hình · Vẽ và tô · Ghi âm đọc to · Đồ dùng toán · Thăm dò ý kiến';

const GUIDE: Para[] = [
  { kind: 'title', text: 'MẪU NHẬP CÂU HỎI TỪ WORD — OPEN-EDU' },
  { kind: 'note', text: 'Cách dùng: giữ cách viết như ví dụ, xoá các câu ví dụ, soạn câu của thầy/cô rồi lưu .docx. Vào Ngân hàng câu hỏi → Thêm nhanh nhiều câu → Từ tệp Excel / Word → chọn tệp. Máy đọc xong sẽ cho soát từng câu trước khi lưu.' },
  { kind: 'note', text: 'Mỗi câu bắt đầu bằng "Câu 1:", "Câu 2:"… (gõ số bằng tay, KHÔNG dùng đánh số tự động của Word). Dòng ngay sau là "Dạng: <tên dạng>". Viết mỗi ý trên một dòng.' },
  { kind: 'note', text: `Các dạng: ${ALL_TYPES}.` },
  { kind: 'note', text: 'Dòng dùng chung (không bắt buộc): Hướng dẫn: … (gợi ý CÁCH LÀM, không ghi đáp án) · Lời giải: … (lời giải chi tiết; viết từng bước ở các dòng ngay dưới, không bắt đầu dòng bằng "a)", "Đáp số:") · Mức độ: Nhận biết | Kết nối | Vận dụng · Môn: … · Lớp: 1–5 · Mã kĩ năng: … · Học kì: 1 | 2 (ghi ở đầu tệp hoặc đầu gói là áp cho mọi câu bên dưới). Bỏ trống Môn, Lớp thì dùng môn, lớp chọn lúc tải lên.' },
  { kind: 'note', text: 'Tải lên thành GÓI CÂU HỎI (để giao cho học sinh ôn luyện): trước Câu 1 thêm dòng "Tên gói: Bài 12. Số thập phân" và dòng "Mạch kiến thức: Số thập phân; Các phép tính với số thập phân" (1–3 mạch, ngăn bằng dấu ;). Một tệp nhiều gói: đặt hai dòng đó trước câu đầu tiên của mỗi gói. Xem thêm "Mẫu Word gói câu hỏi".' },
  { kind: 'note', text: 'Cả đề cùng môn, lớp, kĩ năng: ghi một lần ở ĐẦU tệp (trước Câu 1), ví dụ "Môn: Lịch sử và Địa lí", "Lớp: 5", "Mã kĩ năng: LSDL5.XDBV.LY-TRAN" — hoặc tiêu đề kiểu "ĐỀ ÔN TẬP MÔN TOÁN – LỚP 3". Mã kĩ năng tra ở trang Danh mục kĩ năng (nút "Xuất Excel"); ghi đúng tên ngắn của kĩ năng cũng được.' },
  { kind: 'note', text: `Môn học theo lớp (CT GDPT 2018): ${SUBJECT_LIST.filter((s) => s.id !== 'khac').map((s) => `${s.name} (${subjectGradeNote(s.id)})`).join(' · ')} · Khác.` },
  { kind: 'note', text: NOTE_REMEMBER },
];

function paragraphs(guide: Para[], examples: Example[], head: Para[] = []): Para[] {
  const out: Para[] = [...guide, { kind: 'h', text: 'CÂU HỎI (ví dụ mỗi dạng một câu — xoá đi rồi soạn câu của thầy/cô)' }, ...head];
  for (const ex of examples) {
    ex.lines.forEach((t, i) => out.push({ kind: i === 0 ? 'q' : 'body', text: t }));
    out.push({ kind: 'body', text: '' });
  }
  return out;
}

const ONTHI_TITLE: Record<'tn' | 'vio', string> = { tn: 'MẪU ĐỀ ÔN THI TRẠNG NGUYÊN — OPEN-EDU', vio: 'MẪU ĐỀ ÔN THI ĐẤU TRƯỜNG VIOEDU — OPEN-EDU' };
const ONTHI_HEAD: Record<'tn' | 'vio', string[]> = { tn: ['Môn: Tiếng Việt', 'Lớp: 5'], vio: ['Môn: Toán', 'Lớp: 5'] };

function onThiGuide(style: 'tn' | 'vio'): Para[] {
  const kinds = [...new Set(ONTHI_TEMPLATE_EXAMPLES[style].map((e) => e.lines[1].replace(/^Dạng:\s*/, '')))].join(' · ');
  return [
    { kind: 'title', text: ONTHI_TITLE[style] },
    { kind: 'note', text: 'Mỗi tệp là MỘT bài luyện. Soạn câu theo đúng cách viết của các ví dụ, xoá các câu ví dụ, lưu .docx. Vào app giáo viên → Ôn thi → Tạo bài luyện từ tệp Word → chọn tệp. Máy đọc xong cho thầy/cô soát từng câu, rồi tạo bài luyện theo đúng thứ tự câu trong tệp.' },
    { kind: 'note', text: 'Mỗi câu bắt đầu bằng "Câu 1:", "Câu 2:"… (gõ số bằng tay, KHÔNG dùng đánh số tự động của Word). Dòng ngay sau là "Dạng: <tên dạng>". Viết mỗi ý trên một dòng. Nên có dòng "Giải thích:" để học sinh xem lại sau khi nộp bài.' },
    { kind: 'note', text: `Các dạng hay dùng ở trang này: ${kinds}. Vẫn dùng được mọi dạng khác của ngân hàng câu hỏi: ${ALL_TYPES}.` },
    { kind: 'note', text: 'Môn và lớp ghi một lần ở đầu tệp (hai dòng "Môn:", "Lớp:" ngay dưới đây). Đổi lại nếu bài luyện dành cho môn hoặc lớp khác.' },
    { kind: 'note', text: NOTE_REMEMBER },
  ];
}

function headLines(style: 'tn' | 'vio'): Para[] {
  return ONTHI_HEAD[style].map((text) => ({ kind: 'body' as const, text }));
}

function tableXml(t: DocxTable, total: number): string {
  const cols = Math.max(...t.rows.map((r) => r.length));
  const w = Array.from({ length: cols }, (_x, c) => t.widths?.[c] ?? 1);
  const sum = w.reduce((a, b) => a + b, 0);
  const px = w.map((v) => Math.round((v / sum) * total));
  const inMerge = (r: number, c: number) => t.merges?.find((m) => r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2);
  const side = (n: string) => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="8A93A3"/>`;
  const rows = t.rows.map((r, ri) => {
    let out = '';
    for (let c = 0; c < cols; c++) {
      const m = inMerge(ri, c);
      if (m && c > m.c1) continue;
      const span = m ? m.c2 - m.c1 + 1 : 1;
      const head = ri < (t.headerRows ?? 1);
      const pr = `<w:tcPr><w:tcW w:w="${px.slice(c, c + span).reduce((a, b) => a + b, 0)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${m && m.r2 > m.r1 ? (ri === m.r1 ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>') : ''}${head ? '<w:shd w:val="clear" w:color="auto" w:fill="E8EEF7"/><w:vAlign w:val="center"/>' : ''}</w:tcPr>`;
      const lines = m && ri > m.r1 ? [''] : (r[c] ?? '').split('\n');
      out += `<w:tc>${pr}${lines.map((l) => `<w:p><w:pPr>${head || l.length < 12 ? '<w:jc w:val="center"/>' : ''}</w:pPr>${l ? `<w:r><w:rPr>${head ? '<w:b/>' : ''}<w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${xmlEscape(l)}</w:t></w:r>` : ''}</w:p>`).join('')}</w:tc>`;
    }
    return `<w:tr>${ri < (t.headerRows ?? 1) ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${out}</w:tr>`;
  }).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${px.map((v) => `<w:gridCol w:w="${v}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>`;
}

function pXml(p: Para, landscape = false): string {
  if (p.table) return tableXml(p.table, landscape ? 14286 : 9354);
  const t = xmlEscape(p.text);
  const rPr =
    p.kind === 'title' ? '<w:rPr><w:b/><w:sz w:val="32"/><w:color w:val="1F2A44"/></w:rPr>'
      : p.kind === 'h' ? '<w:rPr><w:b/><w:sz w:val="26"/><w:color w:val="2F6FD1"/></w:rPr>'
        : p.kind === 'q' ? '<w:rPr><w:b/></w:rPr>'
          : p.kind === 'note' ? '<w:rPr><w:i/><w:sz w:val="21"/><w:color w:val="5B6472"/></w:rPr>' : '';
  const pPr = p.kind === 'title' || p.kind === 'h' ? '<w:pPr><w:spacing w:before="200" w:after="120"/></w:pPr>' : '<w:pPr><w:spacing w:after="40"/></w:pPr>';
  return `<w:p>${pPr}${t ? `<w:r>${rPr}<w:t xml:space="preserve">${t}</w:t></w:r>` : ''}</w:p>`;
}

/** Tệp mẫu Word để GV tải về. */
export function buildWordTemplateDocx(): Uint8Array {
  return docxOf(paragraphs(GUIDE, WORD_TEMPLATE_EXAMPLES));
}

/** Tệp mẫu Word cho trang Ôn thi (một tệp = một bài luyện). Môn, lớp ghi ở đầu tệp, trước Câu 1. */
export function buildOnThiTemplateDocx(style: 'tn' | 'vio'): Uint8Array {
  const g = onThiGuide(style);
  return docxOf([...g, ...headLines(style), { kind: 'body', text: '' }, ...paragraphs([], ONTHI_TEMPLATE_EXAMPLES[style])]);
}

/** Mẫu Word GÓI CÂU HỎI: hai gói ví dụ (Toán 5), mỗi câu có đáp án, hướng dẫn cách làm và lời giải chi tiết. */
export const PACK_TEMPLATE_LINES: string[] = [
  'Tên gói: Bài 12. Số thập phân — ôn tập',
  'Mạch kiến thức: Số thập phân; Các phép tính với số thập phân',
  'Môn: Toán',
  'Lớp: 5',
  '',
  'Câu 1: Số thập phân “Ba mươi hai phẩy không năm” viết là:',
  'A. 32,5',
  'B. 32,05',
  'C. 32,50',
  'D. 3,205',
  'Đáp án: B',
  'Hướng dẫn: “Không năm” nghĩa là hàng phần mười là 0, hàng phần trăm là 5.',
  'Lời giải:',
  'Phần nguyên là 32; phần thập phân có 0 phần mười, 5 phần trăm.',
  'Vậy số đó viết là 32,05.',
  'Mức độ: Nhận biết',
  '',
  'Câu 2: Số lớn nhất trong các số 4,5; 4,05; 4,55; 4,505 là:',
  'A. 4,5',
  'B. 4,05',
  'C. 4,55',
  'D. 4,505',
  'Đáp án: C',
  'Hướng dẫn: Phần nguyên bằng nhau thì so sánh lần lượt hàng phần mười, phần trăm, phần nghìn.',
  'Lời giải:',
  'Các số đều có phần nguyên là 4.',
  'Hàng phần mười: 4,5; 4,55; 4,505 đều có 5, còn 4,05 có 0.',
  'Hàng phần trăm: 4,55 có 5, lớn hơn 4,50 và 4,505 (có 0).',
  'Vậy số lớn nhất là 4,55.',
  'Mức độ: Kết nối',
  '',
  'Câu 3: Tính: 23,4 + 5,85 = ?',
  'Đáp án: 29,25',
  'Hướng dẫn: Đặt tính sao cho các dấu phẩy thẳng cột, cộng như cộng số tự nhiên.',
  'Lời giải:',
  '23,40 + 5,85 = 29,25',
  'Đặt dấu phẩy ở tổng thẳng cột với các dấu phẩy ở trên.',
  'Mức độ: Nhận biết',
  '',
  'Câu 4: Một tấm vải dài 15,6 m, đã bán 4,8 m. Tấm vải còn lại bao nhiêu mét?',
  'Đáp án: 10,8 m',
  'Hướng dẫn: Muốn biết còn lại bao nhiêu, lấy độ dài ban đầu trừ đi phần đã bán.',
  'Lời giải:',
  'Tấm vải còn lại số mét là: 15,6 − 4,8 = 10,8 (m)',
  'Vậy tấm vải còn lại 10,8 m.',
  'Mức độ: Vận dụng',
  '',
  'Tên gói: Bài 13. Tỉ số phần trăm',
  'Mạch kiến thức: Tỉ số. Tỉ số phần trăm',
  '',
  'Câu 1: 20% của 150 là:',
  'A. 30',
  'B. 20',
  'C. 15',
  'D. 3',
  'Đáp án: A',
  'Hướng dẫn: Muốn tìm 20% của 150, lấy 150 nhân 20 rồi chia cho 100.',
  'Lời giải:',
  '150 × 20 : 100 = 30',
  'Vậy 20% của 150 là 30.',
  'Mức độ: Kết nối',
  '',
  'Câu 2: Lớp 5A có 40 học sinh, trong đó có 18 bạn nữ. Số bạn nữ chiếm bao nhiêu phần trăm số học sinh cả lớp?',
  'Đáp án: 45%',
  'Hướng dẫn: Tìm thương của số bạn nữ và số học sinh cả lớp, rồi nhân thương với 100 và viết thêm kí hiệu %.',
  'Lời giải:',
  '18 : 40 = 0,45',
  '0,45 × 100 = 45, viết là 45%.',
  'Vậy số bạn nữ chiếm 45% số học sinh cả lớp.',
  'Mức độ: Vận dụng',
];

const PACK_GUIDE: Para[] = [
  { kind: 'title', text: 'MẪU GÓI CÂU HỎI — OPEN-EDU' },
  { kind: 'note', text: 'Tải tệp này lên là có ngay GÓI CÂU HỎI để giao cho học sinh ôn luyện: Ngân hàng câu hỏi → Thêm nhanh nhiều câu → Từ tệp Excel / Word → chọn tệp → soát → Lưu. Tệp ví dụ có hai gói.' },
  { kind: 'note', text: 'Đầu mỗi gói: dòng "Tên gói: …" (tên chủ đề / bài / nhóm bài) và dòng "Mạch kiến thức: …" (1–3 mạch, ngăn bằng dấu chấm phẩy, ghi đúng tên mạch trong Danh mục kĩ năng). Môn, Lớp ghi một lần là dùng cho các gói sau.' },
  { kind: 'note', text: 'Mỗi câu: "Câu N: <đề>" (gõ số bằng tay, mỗi gói đánh số lại từ Câu 1), các lựa chọn A. B. C. D. (bỏ trống nếu là câu điền), "Đáp án: …" để máy chấm.' },
  { kind: 'note', text: '"Hướng dẫn: …" chỉ nhắc CÁCH LÀM, không ghi đáp án (học sinh bấm nút Gợi ý khi làm bài). "Lời giải:" rồi viết từng bước ở các dòng ngay dưới (học sinh xem sau khi nộp, khi bài giao cho xem đáp án). Dòng lời giải không bắt đầu bằng "A.", "a)", "Đáp số:".' },
  { kind: 'note', text: 'Muốn đủ 18 dạng (nối cặp, kéo thả, điền đoạn văn…): thêm dòng "Dạng: …" dưới đề như "Mẫu Word đủ các dạng".' },
];

/** Tệp mẫu Word gói câu hỏi (Toán 5, hai gói). */
export function buildPackTemplateDocx(): Uint8Array {
  const out: Para[] = [...PACK_GUIDE, { kind: 'h', text: 'GÓI CÂU HỎI (ví dụ — sửa tên gói, mạch, câu hỏi cho bài của thầy/cô)' }];
  for (const t of PACK_TEMPLATE_LINES) out.push({ kind: /^Câu \d+:/.test(t) || /^Tên gói:/.test(t) ? 'q' : 'body', text: t });
  return docxOf(out);
}

/** Mẫu Word ĐỌC HIỂU (Tiếng Việt): bài đọc văn xuôi + bài thơ, mỗi bài kèm câu hỏi (đáp án, hướng dẫn, lời giải). Bài đọc do OPEN-EDU viết. */
export const DOCHIEU_TEMPLATE_LINES: string[] = [
  'Tên gói: Đọc hiểu tuần 12 (ví dụ)',
  'Môn: Tiếng Việt',
  'Lớp: 4',
  'Mạch kiến thức: Đọc',
  '',
  'Bài đọc: Buổi sáng ở chợ quê',
  'Thể loại: Văn xuôi',
  'Em cần biết: Chợ quê là nơi người trong làng mang rau, trứng, cá… ra bán và mua đồ dùng hằng ngày, thường họp vào buổi sáng sớm.',
  'Trời vừa hửng sáng, con đường đất dẫn ra chợ quê đã rộn ràng tiếng nói cười.',
  'Các bà, các mẹ gánh những mớ rau muống xanh non, những rổ trứng gà còn ấm. Mấy chú cá rô trong chậu quẫy lên tung toé nước.',
  'Giữa chợ, hàng xôi của bà cụ đầu làng nghi ngút khói. Mùi xôi đỗ thơm lừng khiến ai đi qua cũng muốn dừng chân.',
  'Mặt trời lên cao, chợ vãn dần. Người về mang theo cả cái tình quê mộc mạc, ấm áp.',
  '(Theo OPEN-EDU)',
  'Chú giải:',
  '- gánh: mang đồ bằng đòn gánh đặt trên vai',
  '- vãn: thưa dần, ít người dần',
  'Bản dễ:',
  'Trời sáng. Mọi người đi chợ quê. Ai cũng nói cười vui vẻ.',
  'Các bà, các mẹ mang rau và trứng ra chợ. Cá rô quẫy nước trong chậu.',
  'Giữa chợ có hàng xôi. Xôi thơm lắm.',
  'Trưa đến, chợ vắng dần. Mọi người vui vẻ ra về.',
  'Bản vừa:',
  'Trời vừa sáng, đường ra chợ quê đã rộn ràng tiếng nói cười.',
  'Các bà, các mẹ gánh rau muống xanh, rổ trứng gà còn ấm. Cá rô trong chậu quẫy nước tung toé.',
  'Giữa chợ, hàng xôi của bà cụ bốc khói. Mùi xôi đỗ thơm, ai đi qua cũng muốn dừng lại.',
  'Mặt trời lên cao, chợ vắng dần. Người về mang theo tình quê ấm áp.',
  'Sơ đồ ý: Trình tự',
  '- Trời hửng sáng, đường ra chợ rộn ràng',
  '- Các bà, các mẹ gánh rau, trứng ra chợ',
  '- Hàng xôi giữa chợ thơm lừng',
  '- Mặt trời lên cao, chợ vãn dần',
  'Luyện đọc to: có',
  '',
  'Câu 1: Chợ quê bắt đầu đông vui vào lúc nào?',
  'A. Lúc trời vừa hửng sáng',
  'B. Lúc giữa trưa',
  'C. Lúc chiều tối',
  'Đáp án: A',
  'Hướng dẫn: Đọc câu đầu tiên của bài.',
  'Lời giải: Đoạn 1 viết "Trời vừa hửng sáng, con đường … đã rộn ràng tiếng nói cười". Chọn A.',
  'Mức độ: Nhận biết',
  'Kĩ năng đọc: Tìm thông tin',
  'Bằng chứng: đoạn 1 — “Trời vừa hửng sáng, con đường đất dẫn ra chợ quê đã rộn ràng tiếng nói cười.”',
  '',
  'Câu 2: Món ăn nào ở giữa chợ có mùi thơm lừng?',
  'A. Bánh đa',
  'B. Xôi đỗ',
  'C. Bún riêu',
  'Đáp án: B',
  'Hướng dẫn: Tìm ở đoạn 3 món ăn "nghi ngút khói".',
  'Lời giải: Đoạn 3: "Mùi xôi đỗ thơm lừng khiến ai đi qua cũng muốn dừng chân."',
  'Mức độ: Nhận biết',
  'Kĩ năng đọc: Tìm thông tin',
  'Bằng chứng: đoạn 3',
  '',
  'Câu 3: Từ "vãn" trong câu "Mặt trời lên cao, chợ vãn dần." có nghĩa là gì?',
  'Đáp án: thưa dần; ít người dần; vắng dần',
  'Hướng dẫn: Đọc phần chú giải dưới bài đọc.',
  'Lời giải:',
  'Phần chú giải: "vãn" là thưa dần, ít người dần.',
  'Mặt trời lên cao thì người mua bán về dần nên chợ thưa người.',
  'Mức độ: Kết nối',
  'Kĩ năng đọc: Suy luận',
  'Bằng chứng: đoạn 4 — “Mặt trời lên cao, chợ vãn dần.”',
  '',
  'Câu 4: Câu cuối bài cho em biết người đi chợ mang về điều gì?',
  'A. Rất nhiều tiền',
  'B. Tình quê mộc mạc, ấm áp',
  'C. Một gánh rau',
  'Đáp án: B',
  'Hướng dẫn: Đọc kĩ câu cuối, chú ý cụm từ sau chữ "mang theo".',
  'Lời giải: Câu cuối: "Người về mang theo cả cái tình quê mộc mạc, ấm áp." Chọn B.',
  'Mức độ: Vận dụng',
  'Kĩ năng đọc: Hiểu ý, tổng hợp',
  'Bằng chứng: đoạn 4',
  '',
  'Câu 5: Em thích hình ảnh nào nhất trong bài? Vì sao? (viết 2–3 câu)',
  'Dạng: Trả lời viết',
  'Đáp án mẫu: Em thích hình ảnh hàng xôi của bà cụ nghi ngút khói. Vì hình ảnh đó làm em nhớ mùi xôi thơm và thấy chợ quê thật ấm áp.',
  'Ý cần có: nêu đúng một hình ảnh có trong bài (½ điểm); nêu được lí do hợp lí (½ điểm).',
  'Gợi ý: Đọc lại đoạn tả các hàng quà giữa chợ.',
  'Lời giải: Thầy/cô chấm. Câu trả lời đạt khi nêu một hình ảnh có trong bài và nói được vì sao em thích.',
  'Mức độ: Vận dụng',
  'Kĩ năng đọc: Đánh giá, liên hệ',
  'Hết bài đọc',
  '',
  'Bài đọc: Cánh diều',
  'Thể loại: Thơ',
  'Cánh diều no gió',
  'Vi vu trên cao',
  'Em nhìn theo mãi',
  'Lòng vui biết bao.',
  '',
  'Diều ơi bay nhé',
  'Chở ước mơ xanh',
  'Qua đồng lúa chín',
  'Tới trời mây lành.',
  '',
  'Câu 1: Tiếng sáo diều được tả bằng từ nào?',
  'A. vi vu',
  'B. ầm ầm',
  'C. lộp độp',
  'Đáp án: A',
  'Hướng dẫn: Đọc khổ thơ 1, tìm từ tả âm thanh.',
  'Lời giải: Khổ 1: "Vi vu trên cao" — "vi vu" tả tiếng gió, tiếng sáo diều.',
  'Mức độ: Nhận biết',
  'Kĩ năng đọc: Tìm thông tin',
  'Bằng chứng: khổ 1 — “Vi vu trên cao”',
  '',
  'Câu 2: Bạn nhỏ gửi theo cánh diều điều gì?',
  'A. Ước mơ xanh',
  'B. Lá thư',
  'C. Bông hoa',
  'Đáp án: A',
  'Hướng dẫn: Đọc khổ thơ 2.',
  'Lời giải: Khổ 2: "Chở ước mơ xanh" — bạn nhỏ gửi ước mơ theo cánh diều.',
  'Mức độ: Kết nối',
  'Kĩ năng đọc: Suy luận',
  'Bằng chứng: khổ 2',
  'Hết bài đọc',
];

const DOCHIEU_GUIDE: Para[] = [
  { kind: 'title', text: 'MẪU ĐỌC HIỂU — OPEN-EDU' },
  { kind: 'note', text: 'Dùng cho mục ĐỌC HIỂU (Tiếng Việt): Đọc hiểu → Tải lên từ Word / dán đề → chọn tệp → soát → Lưu. Bài đọc và câu hỏi được lưu riêng, không lẫn với câu hỏi các môn khác.' },
  { kind: 'note', text: 'Mỗi bài đọc: dòng "Bài đọc: <tên bài>", dòng "Thể loại: Văn xuôi | Thơ | Văn bản thông tin" (bỏ trống thì máy tự đoán), rồi nội dung — văn xuôi mỗi đoạn một dòng; thơ mỗi câu thơ một dòng, các khổ cách nhau một dòng trống.' },
  { kind: 'note', text: 'Cuối bài: dòng nguồn "(Theo …)" hoặc "(Trích …)". Từ khó: dòng "Chú giải:" rồi mỗi dòng "- từ: nghĩa".' },
  { kind: 'note', text: 'Sau bài đọc là các câu hỏi "Câu 1:", "Câu 2:"… (mỗi bài đọc đánh số lại từ Câu 1) với Đáp án, Hướng dẫn (gợi ý cách làm, không ghi đáp án), Lời giải. Kết thúc bài đọc bằng dòng "Hết bài đọc".' },
  { kind: 'note', text: 'Câu hỏi học sinh tự viết câu trả lời (thầy/cô chấm): thêm dòng "Dạng: Trả lời viết", rồi "Đáp án mẫu: …" và "Ý cần có: …" (cách cho điểm). Máy không tự chấm câu này — thầy/cô chấm ở trang theo dõi bài giao.' },
  { kind: 'note', text: 'Dòng "Tên gói:" ở đầu (không bắt buộc): tải lên là có luôn gói câu hỏi để giao cho học sinh. Học sinh sẽ phải đọc hết bài trước rồi mới làm câu hỏi.' },
  { kind: 'note', text: 'Hỗ trợ đọc (không bắt buộc): dòng "Em cần biết: …" dưới "Thể loại:" — vài câu kiến thức nền hiện trên đầu bài đọc. Mỗi câu hỏi thêm "Kĩ năng đọc: Tìm thông tin | Suy luận | Hiểu ý, tổng hợp | Đánh giá, liên hệ" và "Bằng chứng: đoạn 2 — “câu chứa câu trả lời”" (thơ ghi "khổ 2"). Khi bấm Gợi ý, học sinh được chỉ tới đoạn có câu trả lời; câu trích chỉ hiện khi xem đáp án.' },
  { kind: 'note', text: 'Bài đọc ba mức (không bắt buộc): sau phần chú giải, dòng "Bản dễ:" rồi bản dễ (cùng nội dung, câu ngắn, từ quen — giữ đúng số đoạn), dòng "Bản vừa:" rồi bản vừa. Học sinh chọn Bản dễ · Bản vừa · Bản đầy đủ khi đọc.' },
  { kind: 'note', text: 'Sơ đồ ý (không bắt buộc): dòng "Sơ đồ ý: Trình tự" rồi mỗi bước một dòng "- …" (2–6 bước, đúng thứ tự); "Sơ đồ ý: So sánh: Mèo | Chó" rồi "- đặc điểm → Mèo" (→ Chó, → Cả hai); "Sơ đồ ý: Nguyên nhân – kết quả" rồi "- nguyên nhân → kết quả". Dòng "Luyện đọc to: có" bật nút 🎙 Đọc to; dòng "Ảnh: https://…" thêm ảnh minh hoạ.' },
  { kind: 'note', text: 'Thích soạn bằng Excel? Dùng "Mẫu Excel đọc hiểu": trang "Bài đọc" (mỗi dòng một bài, có Mã bài đọc) và trang "Câu hỏi" (cột Mã bài đọc, Kĩ năng đọc, Bằng chứng).' },
];

/** Tệp mẫu Word đọc hiểu. */
export function buildDocHieuTemplateDocx(): Uint8Array {
  const out: Para[] = [...DOCHIEU_GUIDE, { kind: 'h', text: 'BÀI ĐỌC VÀ CÂU HỎI (ví dụ — sửa thành bài của thầy/cô)' }];
  for (const t of DOCHIEU_TEMPLATE_LINES) out.push({ kind: /^(Câu \d+:|Bài đọc:|Tên gói:)/.test(t) ? 'q' : 'body', text: t });
  return docxOf(out);
}

/** Tệp .docx đơn giản (mỗi phần tử một đoạn; tiêu đề / mục / dòng đậm / ghi chú nghiêng). */
export function buildSimpleDocx(paras: DocxPara[], opts: { landscape?: boolean } = {}): Uint8Array {
  return docxOf(paras, opts.landscape);
}

function docxOf(paras: Para[], landscape = false): Uint8Array {
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const body = paras.map((p) => pXml(p, landscape)).join('');
  const pgSz = landscape ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>' : '<w:pgSz w:w="11906" w:h="16838"/>';
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
    'word/_rels/document.xml.rels': strToU8(`${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'word/styles.xml': strToU8(`${H}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`),
    'word/document.xml': strToU8(`${H}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr>${pgSz}<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`),
  };
  return zipSync(files, { level: 6 });
}
