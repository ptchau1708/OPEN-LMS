/**
 * Câu truyền động lực dưới lời chào ở trang chủ của thầy/cô. Mỗi lần mở trang là một câu khác, hết cả danh sách mới lặp lại.
 * Thêm, bớt câu: sửa danh sách QUOTES. Chỉ ghi câu có nguồn rõ (cột `src`: tác phẩm, bài nói, thư); câu hay bị gán nhầm tên thì không dùng.
 * Câu nước ngoài là bản dịch ý của nhóm làm app.
 */
export interface Quote { text: string; by: string; src: string }

export const QUOTES: Quote[] = [
  { text: 'Vì lợi ích mười năm thì phải trồng cây, vì lợi ích trăm năm thì phải trồng người.', by: 'Hồ Chí Minh', src: 'Nói chuyện với giáo viên, 1958' },
  { text: 'Không có việc gì khó, chỉ sợ lòng không bền; đào núi và lấp biển, quyết chí ắt làm nên.', by: 'Hồ Chí Minh', src: 'Tặng thanh niên xung phong' },
  { text: 'Hiền, dữ phải đâu là tính sẵn, phần nhiều do giáo dục mà nên.', by: 'Hồ Chí Minh', src: 'Nhật kí trong tù' },
  { text: 'Dù khó khăn đến đâu cũng phải tiếp tục thi đua dạy tốt và học tốt.', by: 'Hồ Chí Minh', src: 'Thư gửi ngành giáo dục, 1968' },
  { text: 'Những người thầy giáo tốt là những anh hùng vô danh.', by: 'Hồ Chí Minh', src: 'Nói chuyện ở Trường Đại học Sư phạm Hà Nội, 1964' },
  { text: 'Nghề dạy học là nghề cao quý nhất trong các nghề cao quý.', by: 'Phạm Văn Đồng', src: 'Nói chuyện với ngành giáo dục' },
  { text: 'Đường đi khó, không khó vì ngăn sông cách núi, mà khó vì lòng người ngại núi e sông.', by: 'Nguyễn Bá Học', src: 'Lời khuyên học trò' },
  { text: 'Hiền tài là nguyên khí của quốc gia.', by: 'Thân Nhân Trung', src: 'Bài kí trên bia tiến sĩ, 1484' },
  { text: 'Nên thợ, nên thầy vì có học; no ăn, no mặc bởi hay làm.', by: 'Nguyễn Trãi', src: 'Quốc âm thi tập' },
  { text: 'Có công mài sắt, có ngày nên kim.', by: 'Tục ngữ Việt Nam', src: 'Tục ngữ' },
  { text: 'Kiến tha lâu cũng đầy tổ.', by: 'Tục ngữ Việt Nam', src: 'Tục ngữ' },
  { text: 'Đi một ngày đàng, học một sàng khôn.', by: 'Tục ngữ Việt Nam', src: 'Tục ngữ' },
  { text: 'Nước chảy đá mòn.', by: 'Tục ngữ Việt Nam', src: 'Tục ngữ' },
  { text: 'Một cây làm chẳng nên non, ba cây chụm lại nên hòn núi cao.', by: 'Ca dao Việt Nam', src: 'Ca dao' },
  { text: 'Muốn sang thì bắc cầu Kiều, muốn con hay chữ thì yêu lấy thầy.', by: 'Ca dao Việt Nam', src: 'Ca dao' },
  { text: 'Học không biết chán, dạy người không biết mỏi.', by: 'Khổng Tử', src: 'Luận ngữ, Thuật nhi' },
  { text: 'Ôn điều cũ mà hiểu ra điều mới, như vậy có thể làm thầy.', by: 'Khổng Tử', src: 'Luận ngữ, Vi chính' },
  { text: 'Ba người cùng đi, ắt có người là thầy ta.', by: 'Khổng Tử', src: 'Luận ngữ, Thuật nhi' },
  { text: 'Biết mà học không bằng thích mà học, thích mà học không bằng vui mà học.', by: 'Khổng Tử', src: 'Luận ngữ, Ung dã' },
  { text: 'Hành trình nghìn dặm bắt đầu từ một bước chân.', by: 'Lão Tử', src: 'Đạo đức kinh, chương 64' },
  { text: 'Không góp từng bước nhỏ thì không đi được nghìn dặm; không góp từng dòng nước nhỏ thì không thành sông biển.', by: 'Tuân Tử', src: 'Khuyến học' },
  { text: 'Dạy và học cùng giúp nhau lớn lên.', by: 'Lễ Kí', src: 'Học kí' },
  { text: 'Ngọc không mài không thành đồ quý, người không học không biết lẽ phải.', by: 'Lễ Kí', src: 'Học kí' },
  { text: 'Giáo dục là vũ khí mạnh nhất mà chúng ta có thể dùng để thay đổi thế giới.', by: 'Nelson Mandela', src: 'Phát biểu ở Johannesburg, 2003' },
  { text: 'Một đứa trẻ, một thầy cô, một cây bút và một quyển sách có thể thay đổi thế giới.', by: 'Malala Yousafzai', src: 'Phát biểu ở Liên Hợp Quốc, 2013' },
  { text: 'Trí óc không phải cái bình cần đổ đầy, mà là ngọn lửa cần được thắp lên.', by: 'Plutarch', src: 'Bàn về việc lắng nghe' },
  { text: 'Dấu hiệu thành công lớn nhất của người thầy là khi nói được: các em đang làm việc như thể không có tôi ở đây.', by: 'Maria Montessori', src: 'The Absorbent Mind' },
  { text: 'Giáo dục là chính cuộc sống đang diễn ra, không chỉ là sự chuẩn bị cho mai sau.', by: 'John Dewey', src: 'My Pedagogic Creed, 1897' },
  { text: 'Lạc quan là niềm tin dẫn lối đến thành công; không có hi vọng thì chẳng làm nên việc gì.', by: 'Helen Keller', src: 'Optimism, 1903' },
  { text: 'Thế giới đầy gian khó, nhưng cũng đầy những lần con người vượt qua gian khó.', by: 'Helen Keller', src: 'Optimism, 1903' },
  { text: 'Cuộc sống không dễ dàng với bất cứ ai. Nhưng có sao đâu! Ta phải bền lòng, và trên hết là tin vào chính mình.', by: 'Marie Curie', src: 'Thư gửi anh trai, 1894' },
  { text: 'Nghệ thuật cao nhất của người thầy là đánh thức niềm vui sáng tạo và niềm vui hiểu biết.', by: 'Albert Einstein', src: 'Lời đề tặng Trường Pasadena, 1931' },
  { text: 'Điều quan trọng là không ngừng đặt câu hỏi.', by: 'Albert Einstein', src: 'Tạp chí LIFE, 1955' },
  { text: 'Người thầy để lại ảnh hưởng đến muôn đời; không ai biết được ảnh hưởng ấy dừng lại ở đâu.', by: 'Henry Adams', src: 'The Education of Henry Adams' },
  { text: 'Nghệ thuật dạy học là nghệ thuật đánh thức trí tò mò tự nhiên của tuổi nhỏ.', by: 'Anatole France', src: 'Tội ác của Sylvestre Bonnard' },
  { text: 'Người lớn nào cũng từng là trẻ con, chỉ là ít người còn nhớ điều đó.', by: 'Antoine de Saint-Exupéry', src: 'Hoàng tử bé' },
  { text: 'Mỗi đứa trẻ ra đời đều mang theo lời nhắn rằng Tạo hoá chưa nản lòng với con người.', by: 'Rabindranath Tagore', src: 'Những con chim bay lạc' },
  { text: 'Thật tuyệt vời khi không ai phải chờ thêm một giây nào mới bắt đầu làm cho thế giới tốt đẹp hơn.', by: 'Anne Frank', src: 'Cho đi, 1944' },
  { text: 'Bóng tối không xua được bóng tối, chỉ ánh sáng mới làm được điều đó.', by: 'Martin Luther King Jr.', src: 'Strength to Love, 1963' },
  { text: 'Thiên tài là một phần trăm cảm hứng và chín mươi chín phần trăm mồ hôi.', by: 'Thomas Edison', src: 'Harper’s Monthly, 1932' },
  { text: 'May mắn chỉ mỉm cười với những trí óc đã chuẩn bị sẵn sàng.', by: 'Louis Pasteur', src: 'Bài giảng ở Lille, 1854' },
  { text: 'Những điều phải học mới làm được, ta học bằng cách làm.', by: 'Aristotle', src: 'Đạo đức học Nicomachus' },
  { text: 'Khi dạy người khác, ta cũng đang học.', by: 'Seneca', src: 'Thư gửi Lucilius, thư 7' },
  { text: 'Vui chơi là biểu hiện cao nhất của sự phát triển ở tuổi thơ.', by: 'Friedrich Fröbel', src: 'Giáo dục con người, 1826' },
  { text: 'Biết thôi chưa đủ, phải biết vận dụng; muốn thôi chưa đủ, phải bắt tay làm.', by: 'Johann Wolfgang von Goethe', src: 'Những năm lãng du của Wilhelm Meister' },
  { text: 'Bạn yêu cuộc sống ư? Vậy đừng phí thời gian, vì thời gian làm nên cuộc sống.', by: 'Benjamin Franklin', src: 'Poor Richard’s Almanack, 1746' },
  { text: 'Ngày uổng phí nhất là ngày ta không cười.', by: 'Nicolas Chamfort', src: 'Châm ngôn và suy tưởng' },
  { text: 'Chưa từng có điều gì lớn lao được làm nên mà thiếu lòng nhiệt thành.', by: 'Ralph Waldo Emerson', src: 'Circles, 1841' },
  { text: 'Bí quyết của giáo dục nằm ở sự tôn trọng học trò.', by: 'Ralph Waldo Emerson', src: 'Education' },
  { text: 'Không có điều gì lớn lao được tạo ra trong chốc lát.', by: 'Epictetus', src: 'Luận đàm, quyển I' },
  { text: 'Nếu tôi nhìn được xa hơn, đó là nhờ đứng trên vai những người khổng lồ.', by: 'Isaac Newton', src: 'Thư gửi Robert Hooke, 1675' },
  { text: 'Trẻ em không phải rồi mới thành người, các em đã là người rồi.', by: 'Janusz Korczak', src: 'Bài viết năm 1899' },
  { text: 'Thành công đo bằng những trở ngại đã vượt qua, hơn là bằng vị trí đã đạt được.', by: 'Booker T. Washington', src: 'Up from Slavery, 1901' },
  { text: 'Làm việc là tình yêu được nhìn thấy.', by: 'Kahlil Gibran', src: 'Nhà tiên tri, 1923' },
  { text: 'Họ làm được, vì họ tin là mình làm được.', by: 'Virgil', src: 'Aeneid, quyển V' },
  { text: 'Việc lớn không làm nên từ cảm hứng nhất thời, mà từ nhiều việc nhỏ góp lại.', by: 'Vincent van Gogh', src: 'Thư gửi Theo, 1882' },
  { text: 'Việc lớn làm nên không nhờ sức mạnh, mà nhờ sự bền bỉ.', by: 'Samuel Johnson', src: 'Rasselas, 1759' },
  { text: 'Không việc tử tế nào là uổng phí, dù nhỏ đến đâu.', by: 'Aesop', src: 'Sư tử và chuột' },
];

/** Các câu đã hiện (số thứ tự trong QUOTES), câu cuối là câu mới nhất. */
export type QuoteSeen = number[];

/** Chọn câu chưa hiện; đã hiện hết thì bắt đầu vòng mới, không lặp ngay câu vừa xem. */
export function pickQuote(seen: QuoteSeen, total = QUOTES.length, rnd: () => number = Math.random): { index: number; seen: QuoteSeen } {
  const old = seen.filter((i) => Number.isInteger(i) && i >= 0 && i < total);
  const last = old[old.length - 1];
  const all = Array.from({ length: total }, (_, i) => i);
  const fresh = all.filter((i) => !old.includes(i));
  const pool = fresh.length ? fresh : all.filter((i) => i !== last || total === 1);
  const index = pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))]!;
  return { index, seen: fresh.length ? [...old, index] : [index] };
}

const KEY = 'tc-cau-hay';
/** Câu cho lần mở này. Máy không cho lưu thì chọn ngẫu nhiên. */
export function openQuote(): Quote {
  let seen: QuoteSeen = [];
  try { const v: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]'); if (Array.isArray(v)) seen = v.map(Number); } catch { /* bỏ qua */ }
  const r = pickQuote(seen);
  try { window.localStorage.setItem(KEY, JSON.stringify(r.seen)); } catch { /* máy không cho lưu */ }
  return QUOTES[r.index]!;
}
