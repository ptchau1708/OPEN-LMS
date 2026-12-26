import type { Item, Passage } from '@openedu/contracts';

/**
 * Đọc hiểu mẫu (bài đọc do OPEN-EDU tự viết): 1 bài văn xuôi lớp 5, 1 bài thơ lớp 3, 1 văn bản thông tin lớp 5
 * (Vòng đời của ếch — đủ các phần Đợt 2: hướng dẫn đọc, sơ đồ trình tự, bản dễ, luyện đọc to).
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
  /* ---- Vòng đời của ếch (văn bản thông tin, Đợt 2) ---- */
  {
    ...tv5, id: 'dh-tv5-ech-1', type: 'MCQ', difficulty: 'nhan-biet', skills: ['TV5.DOC.DOC-HIEU-SAU'], tags: ['kn:tim'],
    prompt: { text: 'Trứng ếch nở thành con gì?' },
    payload: { options: [{ id: 'a', text: 'Ếch con' }, { id: 'b', text: 'Nòng nọc' }, { id: 'c', text: 'Cá con' }, { id: 'd', text: 'Con nhái' }] },
    key: { correct: 'b' },
    hint: 'Đọc đoạn 3: sau khoảng một tuần, trứng nở thành gì?',
    explanation: 'Đoạn 3: "Sau khoảng một tuần, trứng nở thành nòng nọc."',
  },
  {
    ...tv5, id: 'dh-tv5-ech-2', type: 'MCQ', difficulty: 'ket-noi', skills: ['TV5.DOC.DOC-HIEU-SAU'], tags: ['kn:suy'],
    prompt: { text: 'Vì sao nòng nọc chỉ sống được dưới nước?' },
    payload: { options: [{ id: 'a', text: 'Vì nòng nọc có đuôi dài' }, { id: 'b', text: 'Vì nòng nọc thở bằng mang' }, { id: 'c', text: 'Vì nước ấm hơn trên bờ' }, { id: 'd', text: 'Vì nòng nọc rất nhỏ' }] },
    key: { correct: 'b' },
    hint: 'Đọc đoạn 3: nòng nọc thở bằng gì? Bộ phận ấy chỉ dùng được ở đâu?',
    explanation: 'Nòng nọc thở bằng mang (đoạn 3); mang chỉ giúp thở dưới nước nên nòng nọc phải sống dưới nước.',
  },
  {
    ...tv5, id: 'dh-tv5-ech-3', type: 'MCQ', difficulty: 'ket-noi', skills: ['TV5.DOC.DOC-HIEU-SAU'], tags: ['kn:tong'],
    prompt: { text: 'Bài đọc được sắp xếp theo cách nào?' },
    payload: { options: [{ id: 'a', text: 'Theo các giai đoạn lớn lên của ếch, cái trước cái sau' }, { id: 'b', text: 'So sánh ếch với cá' }, { id: 'c', text: 'Kể chuyện về một chú ếch tên Xanh' }, { id: 'd', text: 'Theo các mùa trong năm' }] },
    key: { correct: 'a' },
    hint: 'Để ý các từ "Đầu tiên", "Sau khoảng một tuần", "Tiếp theo", "Cuối cùng".',
    explanation: 'Các từ "Đầu tiên – Sau đó – Tiếp theo – Cuối cùng" cho thấy bài viết theo trình tự các giai đoạn.',
  },
  {
    ...tv5, id: 'dh-tv5-ech-4', type: 'MCQ', difficulty: 'van-dung', skills: ['TV5.DOC.DOC-HIEU-SAU'], tags: ['kn:danh'],
    prompt: { text: 'Vì sao các giai đoạn này được gọi là "vòng đời"?' },
    payload: { options: [{ id: 'a', text: 'Vì ếch hay nhảy vòng tròn' }, { id: 'b', text: 'Vì trứng ếch hình tròn' }, { id: 'c', text: 'Vì ếch trưởng thành lại đẻ trứng, bắt đầu lại từ đầu' }, { id: 'd', text: 'Vì ếch sống rất lâu' }] },
    key: { correct: 'c' },
    hint: 'Đọc câu cuối bài: ếch trưởng thành làm gì?',
    explanation: 'Đoạn 5: ếch trưởng thành "lại đẻ trứng, bắt đầu một vòng đời mới" — các giai đoạn nối lại thành một vòng.',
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
    // Đợt 2: bản dễ (giữ 4 đoạn), luyện đọc to
    simpleBody: [
      'Tháng mười, lúa chín vàng. Cánh đồng như một tấm thảm vàng rất to. Bông lúa nặng hạt, ngả vào nhau khi gió thổi.',
      'Bà em dậy rất sớm để nấu cơm. Trời vừa sáng, bố mẹ mang liềm ra đồng. Em đi theo, nhặt bông lúa rơi.',
      'Cả cánh đồng vang tiếng liềm cắt lúa và tiếng cười nói. Trưa, cả nhà ngồi dưới gốc đa ăn cơm nắm. Em thấy cơm rất ngon.',
      'Chiều tối, xe chở lúa về làng. Sân nhà em thơm mùi rơm mới. Bà dặn em: "Hạt gạo có mồ hôi của người làm ra nó."',
    ].join('\n'),
    fluency: true,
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
    fluency: true,
    evidence: {
      'dh-tv3-mua-1': { blocks: [1], quote: 'Lộp độp trên mái ngói' },
      'dh-tv3-mua-2': { blocks: [1, 2] },
      'dh-tv3-mua-3': { blocks: [2], quote: 'Hạt mưa như hạt ngọc' },
    },
    itemIds: ['dh-tv3-mua-1', 'dh-tv3-mua-2', 'dh-tv3-mua-3'],
  },
  {
    id: 'ps-tv5-vong-doi-ech', title: 'Vòng đời của ếch', genre: 'thong-tin', subject: 'tieng-viet', grade: 5, topics: ['Đọc'], createdBy: 'u-thayquang', createdByName: 'Thầy Quang',
    body: [
      'Ếch là loài vật sống được cả dưới nước và trên cạn. Từ một quả trứng nhỏ, ếch phải trải qua nhiều giai đoạn mới trở thành ếch trưởng thành.',
      'Đầu tiên, ếch mẹ đẻ trứng thành từng đám dưới nước. Trứng ếch tròn, mềm, có lớp nhầy trong suốt bao quanh để bảo vệ.',
      'Sau khoảng một tuần, trứng nở thành nòng nọc. Nòng nọc có đuôi dài, thở bằng mang và chỉ sống được dưới nước.',
      'Tiếp theo, nòng nọc lớn dần, mọc hai chân sau rồi đến hai chân trước. Đuôi ngắn lại, mang mất dần và phổi hình thành.',
      'Cuối cùng, đuôi tiêu biến hẳn, nòng nọc trở thành ếch con nhảy lên bờ. Ếch con lớn lên thành ếch trưởng thành rồi lại đẻ trứng, bắt đầu một vòng đời mới.',
    ].join('\n'),
    simpleBody: [
      'Ếch sống được dưới nước và trên cạn. Ếch lớn lên qua nhiều giai đoạn.',
      'Đầu tiên, ếch mẹ đẻ trứng dưới nước. Trứng tròn và mềm.',
      'Sau một tuần, trứng nở thành nòng nọc. Nòng nọc có đuôi, thở bằng mang, sống dưới nước.',
      'Tiếp theo, nòng nọc mọc chân sau, rồi chân trước. Đuôi ngắn dần.',
      'Cuối cùng, nòng nọc mất đuôi, thành ếch con nhảy lên bờ. Ếch lớn lên lại đẻ trứng.',
    ].join('\n'),
    glossary: [
      { term: 'nòng nọc', meaning: 'con non của ếch, nhái, sống dưới nước, có đuôi' },
      { term: 'mang', meaning: 'bộ phận giúp cá, nòng nọc thở dưới nước' },
      { term: 'tiêu biến', meaning: 'mất dần đi, không còn nữa' },
    ],
    background: 'Vòng đời là các giai đoạn một con vật trải qua: từ lúc sinh ra, lớn lên, đến lúc sinh con.',
    guide: {
      predict: true,
      mainIdeas: {
        '2': { right: 'Ếch mẹ đẻ trứng dưới nước', wrong: ['Nòng nọc mọc chân', 'Ếch con nhảy lên bờ'] },
        '4': {},
      },
      ownQuestion: true,
    },
    organizer: {
      kind: 'trinh-tu',
      steps: ['Ếch mẹ đẻ trứng dưới nước', 'Trứng nở thành nòng nọc', 'Nòng nọc mọc chân, đuôi ngắn lại', 'Ếch con nhảy lên bờ'],
    },
    fluency: true,
    evidence: {
      'dh-tv5-ech-1': { blocks: [3], quote: 'Sau khoảng một tuần, trứng nở thành nòng nọc.' },
      'dh-tv5-ech-2': { blocks: [3], quote: 'thở bằng mang và chỉ sống được dưới nước' },
      'dh-tv5-ech-3': { blocks: [2, 3, 4, 5] },
      'dh-tv5-ech-4': { blocks: [5], quote: 'lại đẻ trứng, bắt đầu một vòng đời mới' },
    },
    itemIds: ['dh-tv5-ech-1', 'dh-tv5-ech-2', 'dh-tv5-ech-3', 'dh-tv5-ech-4'],
  },
];
