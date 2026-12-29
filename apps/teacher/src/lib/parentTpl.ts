/** Mẫu tin gửi phụ huynh có sẵn. Quản trị đổi cho cả trường ở Quản trị → Mẫu dùng chung (Site.parentTpl). */
import type { SiteParentTpl } from '@openedu/contracts';

export const PARENT_TPL: SiteParentTpl[] = [
  { id: 'hop', label: 'Họp phụ huynh', title: 'Mời họp phụ huynh', body: 'Kính mời quý phụ huynh dự họp phụ huynh lúc …… giờ, ngày ……, tại phòng học lớp.\nNội dung: tình hình học tập, rèn luyện của các con và kế hoạch thời gian tới.\nRất mong quý phụ huynh sắp xếp thời gian tham dự.', ack: true },
  { id: 'nghi', label: 'Lịch nghỉ học', title: 'Thông báo lịch nghỉ', body: 'Các con được nghỉ học từ ngày …… đến hết ngày ……. Các con đi học lại vào ngày …….\nKính mong quý phụ huynh nhắc các con ôn bài trong những ngày nghỉ.' },
  { id: 'do-dung', label: 'Chuẩn bị đồ dùng', title: 'Nhắc chuẩn bị đồ dùng học tập', body: 'Ngày ……, các con mang theo: …….\nCảm ơn quý phụ huynh đã nhắc con chuẩn bị.' },
  { id: 'tuan', label: 'Tình hình tuần', title: 'Tình hình lớp trong tuần', body: 'Tuần qua, lớp …….\nTuần tới, các con sẽ học …….\nKính mong quý phụ huynh tiếp tục đồng hành cùng các con.' },
  { id: 'khen', label: 'Khen ngợi (gửi riêng)', title: 'Thầy/cô khen con', body: 'Chào gia đình, tuần này con đã …….\nThầy/cô rất vui và mong gia đình cùng động viên con.', one: true },
  { id: 'trao-doi', label: 'Mời trao đổi (gửi riêng)', title: 'Thầy/cô muốn trao đổi về con', body: 'Chào gia đình, thầy/cô muốn trao đổi thêm về ……. Gia đình nhắn lại cho thầy/cô thời gian thuận tiện nhé.', one: true, ack: true },
];
