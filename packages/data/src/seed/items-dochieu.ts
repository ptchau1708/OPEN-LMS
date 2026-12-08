import type { Item, Passage } from '@openedu/contracts';

/**
 * Đọc hiểu mẫu (bài đọc do OPEN-EDU tự viết): 1 bài văn xuôi lớp 5, 1 bài thơ lớp 3.
 * Câu hỏi là câu thường của ngân hàng; bài đọc giữ danh sách câu (PASSAGE_SEED.itemIds).
 */
const tv5 = { subject: 'tieng-viet', grade: 5 } as const;
const tv3 = { subject: 'tieng-viet', grade: 3 } as const;

export const DOCHIEU_ITEMS: Item[] = [
  {
    ...tv5, id: 'dh-tv5-lua-1', type: 'MCQ', difficulty: 'nhan-biet', skills: ['TV5.DOC.DOC-HIEU-SAU'], tags: ['kn:tim'],
    prompt: { text: 'Vào mùa gặt, cánh đồng quê được tác giả so sánh với hình ảnh nào?' },
    payload: { options: [{ id: 'a', text: 'Một tấm thảm vàng khổng lồ' }, { id: 'b', text: 'Một dòng sông xanh' }, { id: 'c', text: 'Một bức tranh nhiều màu' }, { id: 'd', text: 'Một biển mây trắng' }] },
    key: { correct: 'a' },
    hint: 'Đọc lại đoạn 1, tìm câu có từ "như".',
    explanation: 'Đoạn 1 viết: "Cánh đồng trải rộng như một tấm thảm vàng khổng lồ".',
  },
  {
    ...tv5, id: 'dh-tv5-lua-2', type: 'MCQ', difficulty: 'nhan-biet', skills: ['TV5.DOC.DOC-HIEU-SAU'], tags: ['kn:tim'],
    prompt: { text: 'Ai thường dậy sớm nhất trong nhà vào những ngày gặt?' },
    payload: { options: [{ id: 'a', text: 'Bố' }, { id: 'b', text: 'Mẹ' }, { id: 'c', text: 'Bà' }, { id: 'd', text: 'Bạn nhỏ' }] },
    key: { correct: 'c' },
    hint: 'Tìm ở đoạn 2 người "thổi lửa nấu cơm" khi trời còn tối.',
    explanation: 'Đoạn 2: "Bà em dậy từ lúc gà gáy canh tư, thổi lửa nấu nồi cơm to cho cả nhà mang ra đồng."',
  },
  {
    ...tv5, id: 'dh-tv5-lua-3', type: 'TRUE_FALSE_MULTI', difficulty: 'ket-noi', skills: ['TV5.DOC.DOC-HIEU-SAU'], tags: ['kn:tong'],
    prompt: { text: 'Theo bài đọc, mỗi ý sau đúng hay sai?' },
    payload: {
      statements: [
        { id: 'a', text: 'Mọi người ra đồng gặt lúa khi trời vừa hửng sáng.' },
        { id: 'b', text: 'Bạn nhỏ ở nhà trông em, không ra đồng.' },
        { id: 'c', text: 'Buổi trưa, cả nhà ăn cơm dưới gốc cây đa đầu bờ.' },
        { id: 'd', text: 'Tối về, sân nhà thơm mùi rơm mới.' },
      ],
    },
    key: { truth: { a: true, b: false, c: true, d: true } },
    hint: 'Đọc lần lượt đoạn 2, 3, 4 và đối chiếu từng ý.',
    explanation: 'Ý a đúng (đoạn 2: "trời vừa hửng sáng").\nÝ b sai: bạn nhỏ được theo ra đồng nhặt những bông lúa rơi.\nÝ c đúng (đoạn 3: "dưới gốc đa đầu bờ").\nÝ d đúng (đoạn 4: "thơm nức mùi rơm mới").',
  },
  {
    ...tv5, id: 'dh-tv5-lua-4', type: 'MCQ', difficulty: 'van-dung', skills: ['TV5.DOC.DOC-HIEU-SAU'], tags: ['kn:suy'],
    prompt: { text: 'Bài đọc muốn nói với em điều gì?' },
    payload: { options: [{ id: 'a', text: 'Gặt lúa là việc rất dễ' }, { id: 'b', text: 'Hạt gạo làm ra nhờ công sức của bao người, cần quý trọng' }, { id: 'c', text: 'Trẻ em không nên ra đồng' }, { id: 'd', text: 'Mùa gặt chỉ có một ngày' }] },
    key: { correct: 'b' },
    hint: 'Đọc câu cuối của bài — lời bà dặn bạn nhỏ.',
    explanation: 'Câu cuối: "Mỗi hạt gạo là bao giọt mồ hôi, cháu ăn phải nhớ đến người làm ra nó." Vậy bài muốn nhắc em quý trọng hạt gạo và người làm ra nó.',
  },
  {
    ...tv5, id: 'dh-tv5-lua-5', type: 'SHORT_ANSWER', difficulty: 'ket-noi', skills: ['TV5.KT.TU-DA-NGHIA'], tags: ['kn:danh'],
    prompt: { text: 'Tìm trong đoạn 1 một từ láy tả màu vàng của lúa.' },
    payload: { placeholder: 'Viết từ láy' },
    key: { accepted: ['vàng óng', 'óng ả', 'vàng ươm'] },
    hint: 'Từ láy có các tiếng lặp lại âm hoặc vần, đứng gần chữ "vàng".',
    explanation: 'Đoạn 1 có "những bông lúa óng ả" — "óng ả" là từ láy (lặp âm đầu và có tiếng vần giống nhau).',
  },
  {
    ...tv5, id: 'dh-tv5-lua-6', type: 'OPEN_RESPONSE', difficulty: 'van-dung', skills: ['TV5.DOC.DOC-HIEU-SAU'], tags: ['kn:danh'],
    prompt: { text: 'Lời dặn của bà ở cuối bài giúp em hiểu điều gì? Em sẽ làm gì để thể hiện điều đó? (Viết 1–2 câu)' },
    payload: { minWords: 12, maxChars: 600, lines: 3, placeholder: 'Em viết câu trả lời ở đây…' },
    key: {
      sample: 'Lời bà giúp em hiểu hạt gạo làm ra rất vất vả nhờ công sức của người nông dân. Em sẽ ăn hết cơm, không bỏ phí thức ăn.',
      criteria: 'Nêu được ý: hạt gạo do công sức / mồ hôi người làm ra, cần quý trọng — ½ điểm.\nNêu được một việc làm cụ thể (ăn hết cơm, không lãng phí…), viết thành câu — ½ điểm.',
    },
    hint: 'Đọc lại lời bà ở cuối bài, rồi nghĩ đến bữa cơm hằng ngày của em.',
    explanation: 'Câu này thầy/cô chấm. Bài đạt khi nêu được: hạt gạo làm ra nhờ công sức người nông dân nên cần quý trọng, kèm một việc làm cụ thể của em.',
  },
  {
    ...tv3, id: 'dh-tv3-mua-1', type: 'MCQ', difficulty: 'nhan-biet', skills: ['TV3.DOC.DOC-HIEU-Y-CHINH'], tags: ['kn:tim'],
    prompt: { text: 'Trong khổ thơ 1, hạt mưa rơi xuống đâu?' },
    payload: { options: [{ id: 'a', text: 'Mái nhà và sân gạch' }, { id: 'b', text: 'Ruộng lúa' }, { id: 'c', text: 'Dòng sông' }] },
    key: { correct: 'a' },
    hint: 'Đọc 4 dòng thơ đầu tiên.',
    explanation: 'Khổ 1: "Lộp độp trên mái ngói / Tí tách xuống sân gạch".',
  },
  {
    ...tv3, id: 'dh-tv3-mua-2', type: 'MCQ_MULTIPLE', difficulty: 'ket-noi', skills: ['TV3.DOC.DOC-HINH-ANH'], tags: ['kn:suy'],
    prompt: { text: 'Những từ nào tả tiếng mưa? (chọn nhiều đáp án)' },
    payload: { options: [{ id: 'a', text: 'lộp độp' }, { id: 'b', text: 'tí tách' }, { id: 'c', text: 'xanh mát' }, { id: 'd', text: 'rì rào' }] },
    key: { correct: ['a', 'b', 'd'] },
    hint: 'Từ tả tiếng là từ cho ta "nghe" thấy âm thanh.',
    explanation: '"lộp độp", "tí tách", "rì rào" là tiếng mưa. "xanh mát" tả màu sắc, cảm giác — không phải tiếng.',
  },
  {
    ...tv3, id: 'dh-tv3-mua-3', type: 'MCQ', difficulty: 'van-dung', skills: ['TV3.KT.SO-SANH'], tags: ['kn:danh'],
    prompt: { text: 'Câu thơ nào có hình ảnh so sánh?' },
    payload: { options: [{ id: 'a', text: 'Lộp độp trên mái ngói' }, { id: 'b', text: 'Hạt mưa như hạt ngọc' }, { id: 'c', text: 'Cây xanh mát cả vườn' }] },
    key: { correct: 'b' },
    hint: 'Hình ảnh so sánh thường có từ "như", "là", "tựa".',
    explanation: '"Hạt mưa như hạt ngọc" so sánh hạt mưa với hạt ngọc bằng từ "như".',
  },
];

export const PASSAGE_SEED: Passage[] = [
  {
    id: 'ps-tv5-mua-gat', title: 'Mùa gặt ở quê em', author: 'OPEN-EDU', genre: 'van-xuoi', subject: 'tieng-viet', grade: 5,
    topics: ['Đọc'], createdBy: 'u-thayquang', createdByName: 'Thầy Quang',
    body: [
      'Tháng mười, lúa chín rộ. Cánh đồng trải rộng như một tấm thảm vàng khổng lồ, những bông lúa óng ả trĩu hạt, ngả đầu vào nhau mỗi khi gió thổi.',
      'Bà em dậy từ lúc gà gáy canh tư, thổi lửa nấu nồi cơm to cho cả nhà mang ra đồng. Trời vừa hửng sáng, bố mẹ đã khoác liềm lên vai. Em được theo ra đồng, xách giỏ nhặt những bông lúa rơi.',
      'Tiếng liềm xoèn xoẹt, tiếng cười nói rộn ràng khắp cánh đồng. Trưa đến, cả nhà ngồi dưới gốc đa đầu bờ, ăn cơm nắm muối vừng mà thấy ngon lạ.',
      'Chiều tối, những xe lúa nặng trĩu nối nhau về làng. Sân nhà em thơm nức mùi rơm mới. Bà xoa đầu em: "Mỗi hạt gạo là bao giọt mồ hôi, cháu ăn phải nhớ đến người làm ra nó."',
    ].join('\n'),
    glossary: [
      { term: 'canh tư', meaning: 'khoảng thời gian từ 1 đến 3 giờ sáng' },
      { term: 'liềm', meaning: 'dụng cụ có lưỡi cong để cắt lúa' },
      { term: 'trĩu hạt', meaning: 'nhiều hạt, nặng làm bông lúa cong xuống' },
      { term: 'xoèn xoẹt', meaning: 'tiếng liềm cắt lúa nghe liên tiếp' },
    ],
    background: 'Gặt lúa là cắt những bông lúa đã chín vàng, mang về phơi rồi lấy hạt làm gạo. Ở nhiều làng quê, mùa gặt vui như ngày hội.',
    warmup: true,
    evidence: {
      'dh-tv5-lua-1': { blocks: [1], quote: 'Cánh đồng trải rộng như một tấm thảm vàng khổng lồ' },
      'dh-tv5-lua-2': { blocks: [2], quote: 'Bà em dậy từ lúc gà gáy canh tư' },
      'dh-tv5-lua-3': { blocks: [2, 3, 4] },
      'dh-tv5-lua-4': { blocks: [4], quote: 'Mỗi hạt gạo là bao giọt mồ hôi, cháu ăn phải nhớ đến người làm ra nó.' },
      'dh-tv5-lua-5': { blocks: [1], quote: 'những bông lúa óng ả trĩu hạt' },
      'dh-tv5-lua-6': { blocks: [4] },
    },
    itemIds: ['dh-tv5-lua-1', 'dh-tv5-lua-2', 'dh-tv5-lua-3', 'dh-tv5-lua-4', 'dh-tv5-lua-5', 'dh-tv5-lua-6'],
  },
  {
    id: 'ps-tv3-hat-mua', title: 'Hạt mưa', author: 'OPEN-EDU', genre: 'tho', subject: 'tieng-viet', grade: 3,
    topics: ['Đọc'], createdBy: 'u-thayquang', createdByName: 'Thầy Quang',
    body: [
      'Lộp độp trên mái ngói',
      'Tí tách xuống sân gạch',
      'Mưa rơi xuống thật nhanh',
      'Gọi bạn bè ra ngắm.',
      '',
      'Hạt mưa như hạt ngọc',
      'Đậu trên lá non xanh',
      'Rì rào trong vòm lá',
      'Mưa hát khúc ru cành.',
      '',
      'Mưa tạnh, trời trong vắt',
      'Cây xanh mát cả vườn',
      'Cảm ơn bạn hạt mưa',
      'Cho đất trời thêm thương.',
    ].join('\n'),
    evidence: {
      'dh-tv3-mua-1': { blocks: [1], quote: 'Lộp độp trên mái ngói' },
      'dh-tv3-mua-2': { blocks: [1, 2] },
      'dh-tv3-mua-3': { blocks: [2], quote: 'Hạt mưa như hạt ngọc' },
    },
    itemIds: ['dh-tv3-mua-1', 'dh-tv3-mua-2', 'dh-tv3-mua-3'],
  },
];
