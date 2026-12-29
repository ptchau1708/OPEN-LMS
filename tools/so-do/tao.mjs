#!/usr/bin/env node
/**
 * Tạo sơ đồ app: docs/SO_DO_APP.md (xem trên GitHub) và docs/so-do-app.html (trang tra cứu, mở bằng trình duyệt).
 *   node tools/so-do/tao.mjs           tạo lại hai tệp
 *   node tools/so-do/tao.mjs --check   chỉ kiểm tra: trang nào chưa ghi, tệp nào không còn
 */
import fs from 'node:fs';
import { APPS, DUONG_DI, HAM, KHO, KHOI, LOAI_SUA, SUA_GI, TINH_NANG, VAO_TU } from './du-lieu.mjs';
import { co, docTrang, GOC } from './doc-ma.mjs';

/** Dữ liệu đủ để dựng sơ đồ + danh sách chỗ ghi thiếu hoặc sai. */
export function gom() {
  const { trang, nhom, loi } = docTrang();
  const byId = new Map(trang.map((p) => [p.id, p]));
  const sqlTep = fs.readdirSync(`${GOC}/supabase/migrations`).filter((f) => f.endsWith('.sql'));
  const canTep = (f, o) => { if (!co(f)) loi.push(`${o}: không còn tệp ${f}`); return f; };
  const canTrang = (id, o) => { if (!byId.has(id)) loi.push(`${o}: không có trang ${id}`); return id; };
  const tinhNang = TINH_NANG.map((t) => {
    const o = `TINH_NANG ${t.id}`;
    return {
      id: t.id, ten: t.ten, tom: t.tom, qt: t.qt ?? '',
      trang: [...(t.gv ?? []).map((p) => `teacher:${p}`), ...(t.hs ?? []).map((p) => `learner:${p}`), ...(t.tv ?? []).map((p) => `present:${p}`)].map((p) => canTrang(p, o)),
      goi: t.goi.map((f) => canTep(f, o)),
      sql: (t.sql ?? []).map((s) => { const f = sqlTep.find((x) => x.endsWith(`_v2_${s}.sql`)); if (!f) loi.push(`${o}: không có tệp SQL ${s}`); return `supabase/migrations/${f}`; }),
      ham: (t.ham ?? []).map((h) => { if (!HAM[h]) loi.push(`${o}: hàm ${h} chưa có trong HAM`); return h; }),
      tl: t.tl.map((d) => canTep(`docs/${d}`, o)),
      kt: t.kt.map((k) => canTep(`e2e/${k}.spec.ts`, o)),
    };
  });
  for (const h of Object.keys(HAM)) canTep(`supabase/functions/${h}/index.ts`, 'HAM');
  for (const [d] of KHOI) canTep(d, 'KHOI');
  for (const [id] of Object.entries(VAO_TU)) canTrang(id, 'VAO_TU');
  for (const p of trang) if (!tinhNang.some((t) => t.trang.includes(p.id))) loi.push(`Trang ${p.path} (${APPS[p.app].ngan}) chưa thuộc tính năng nào: thêm vào TINH_NANG trong tools/so-do/du-lieu.mjs`);
  const sua = SUA_GI.map((g) => ({ nhom: g.nhom, viec: g.viec.map((v) => {
    if (!LOAI_SUA[v.loai]) loi.push(`SUA_GI "${v.m}": loại ${v.loai} không có`);
    if (v.trang) canTrang(`teacher:${v.trang}`, `SUA_GI "${v.m}"`);
    if (v.loai === 'ma' ? !v.tep?.length : !v.o) loi.push(`SUA_GI "${v.m}": chưa ghi chỗ sửa`);
    return { ...v, trang: v.trang ? `teacher:${v.trang}` : undefined, tep: (v.tep ?? []).map((f) => canTep(f, `SUA_GI "${v.m}"`)) };
  }) }));
  const duong = DUONG_DI.map((g) => ({ ten: g.ten, canh: g.canh.map(([a, v, b]) => [canTrang(a, 'DUONG_DI'), v, canTrang(b, 'DUONG_DI')]) }));
  return { trang, nhom, tinhNang, sua, duong, loi };
}

const esc = (s) => String(s).replace(/\|/g, '\\|');
const lk = (f, chu) => `[${chu ?? f.split('/').slice(-1)[0]}](${f.startsWith('docs/') ? f.slice(5) : `../${f}`})`;

function sangMarkdown(d) {
  const byId = new Map(d.trang.map((p) => [p.id, p]));
  const ma = new Map(d.trang.map((p, i) => [p.id, `t${i}`]));
  const o = (p, lop) => `${ma.get(p.id)}["${p.ten}"]${lop ? `:::${lop}` : ''}`;
  const r = [];
  const dem = (a) => d.trang.filter((p) => p.app === a).length;

  r.push(`# Sơ đồ app và chỗ sửa

Dành cho người mới tiếp nhận, quản trị trường và người viết mã: app có những trang nào, trang nào nối với trang nào, **muốn sửa một thứ thì vào đâu**.

Bản tra cứu bấm được, có ô tìm: tải [so-do-app.html](so-do-app.html) về rồi mở bằng trình duyệt.

> Tệp này do \`node tools/so-do/tao.mjs\` tạo ra. Đừng sửa tay: sửa \`tools/so-do/du-lieu.mjs\` rồi chạy lại lệnh đó.

**Mục lục:** [1. Toàn cảnh](#1-toàn-cảnh) · [2. Muốn sửa gì, vào đâu](#2-muốn-sửa-gì-vào-đâu) · [3. Thầy/cô làm, học sinh thấy](#3-thầycô-làm-học-sinh-thấy) · [4. Sơ đồ trang](#4-sơ-đồ-trang) · [5. Từng tính năng nằm ở đâu trong mã](#5-từng-tính-năng-nằm-ở-đâu-trong-mã) · [6. Sửa mã nguồn cho an toàn](#6-sửa-mã-nguồn-cho-an-toàn)

## 1. Toàn cảnh

\`\`\`mermaid
flowchart LR
  subgraph NG["Người dùng"]
    HS["Học sinh, phụ huynh"]
    GV["Giáo viên, quản trị"]
    TV["Màn hình lớp"]
  end
  subgraph AP["Ba app trên Vercel"]
    L["Góc học tập<br/>apps/learner · ${dem('learner')} trang"]
    T["Bàn làm việc giáo viên<br/>apps/teacher · ${dem('teacher')} trang"]
    P["Màn hình lớp<br/>apps/present · ${dem('present')} trang"]
  end
  subgraph CH["Mã dùng chung (packages)"]
    UI["ui: màu, nút, linh vật"]
    AE["activity-engine: dạng câu hỏi"]
    LP["lesson-player: phát bài giảng"]
    DA["data: đọc, ghi dữ liệu"]
    CO["contracts: khuôn dữ liệu"]
  end
  subgraph SB["Supabase"]
    DB[("Cơ sở dữ liệu, quyền, hàm SQL")]
    FN["Hàm máy chủ"]
  end
  NGOAI["AI, Google Drive, Google Tasks, ứng dụng LTI"]
  HS --> L
  GV --> T
  TV --> P
  L & T & P --> UI & LP & DA
  LP --> AE
  DA --> CO
  DA --> DB & FN
  FN --> DB
  FN --> NGOAI
\`\`\`

| Phần | Để làm gì |
|---|---|
${KHOI.map(([f, t]) => `| [${f}](../${f}) | ${t} |`).join('\n')}

## 2. Muốn sửa gì, vào đâu

Bốn mức, thử từ trên xuống. Phần lớn việc hằng ngày không cần đụng tới mã nguồn.

| Dấu | Nghĩa |
|---|---|
${Object.values(LOAI_SUA).map((l) => `| **${l.ngan}** | ${l.ten}. ${l.y} |`).join('\n')}
`);
  for (const g of d.sua) {
    r.push(`### ${g.nhom}\n\n| Muốn sửa | Ai sửa | Vào đâu |\n|---|---|---|`);
    for (const v of g.viec) r.push(`| ${esc(v.m)} | **${LOAI_SUA[v.loai].ngan}** | ${v.o ? `${esc(v.o)}${v.trang ? ` (\`${byId.get(v.trang)?.path}\`)` : ''}` : ''}${v.tep.map((f) => lk(f, f.replace(/^supabase\/migrations\/\d+_v2_/, 'SQL '))).join(', ')}${v.ghi ? `<br/>${esc(v.ghi)}` : ''} |`);
    r.push('');
  }

  r.push(`## 3. Thầy/cô làm, học sinh thấy\n\nMũi tên đi từ chỗ làm tới chỗ hiện ra. Sửa một đầu thì xem luôn đầu kia. Xanh dương: app giáo viên. Cam: app học sinh, phụ huynh. Xám: TV.\n`);
  for (const g of d.duong) {
    const dung = [...new Set(g.canh.flatMap(([a, , b]) => [a, b]))].map((i) => byId.get(i)).filter(Boolean);
    r.push(`### ${g.ten}\n\n\`\`\`mermaid\nflowchart LR`);
    for (const p of dung) r.push(`  ${o(p, { teacher: 'gv', learner: 'hs', present: 'tv' }[p.app])}`);
    for (const [a, v, b] of g.canh) r.push(`  ${ma.get(a)} -- "${v}" --> ${ma.get(b)}`);
    r.push(`  classDef gv fill:#e2efff,stroke:#2d7ff9,color:#15294a\n  classDef hs fill:#fff1e0,stroke:#e0701a,color:#3a1c00\n  classDef tv fill:#e9ecf2,stroke:#52627f,color:#15294a\n\`\`\`\n`);
  }

  r.push(`## 4. Sơ đồ trang\n\nNét liền: trang con. Nét đứt: nút hoặc liên kết mở sang trang khác. Ô viền đứt: trang thuộc nhóm khác.\nCột *Địa chỉ* là phần sau tên miền của app; \`:id\` là mã của từng bài, từng lớp.\n`);
  for (const a of Object.keys(APPS)) {
    r.push(`### ${APPS[a].ten}\n\n${APPS[a].ai}. Mã ở [${APPS[a].dir}](../${APPS[a].dir}).\n`);
    for (const g of d.nhom[a]) {
      const cua = d.trang.filter((p) => p.app === a && p.nhom === g.id);
      if (!cua.length) continue;
      r.push(`#### ${APPS[a].ngan}: ${g.ten}\n`);
      const canh = [], ngoai = new Set();
      for (const p of cua) {
        if (p.cha && byId.get(p.cha)?.nhom === g.id) canh.push(`  ${ma.get(p.cha)} --> ${ma.get(p.id)}`);
        // Bảng quản trị, Nội dung toàn trường, Tổng quan mở gần hết mọi trang: chỉ ghi trong bảng cho sơ đồ khỏi rối.
        if (p.ra.length > 9) continue;
        for (const q of p.ra) {
          const s = byId.get(q);
          if (q === p.cha || s.cha === p.id || s.path === '/') continue;
          if (s.nhom !== g.id) ngoai.add(q);
          canh.push(`  ${ma.get(p.id)} -.-> ${ma.get(q)}`);
        }
      }
      if (canh.length) {
        r.push('```mermaid\nflowchart LR');
        for (const p of cua) r.push(`  ${o(p)}`);
        for (const q of ngoai) r.push(`  ${o(byId.get(q), 'ngoai')}`);
        r.push(...canh, '  classDef ngoai stroke-dasharray:4 3\n```\n');
      }
      r.push('| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |\n|---|---|---|---|---|');
      for (const p of cua) r.push(`| **${p.ten}** | \`${p.path}\` | ${esc(p.mo)} | ${lk(p.file)} | ${p.ra.map((q) => byId.get(q).ten).join(', ') || '–'} |`);
      r.push('');
    }
  }

  r.push(`## 5. Từng tính năng nằm ở đâu trong mã\n\nSửa một tính năng thì xem đủ các cột: trang, mã dùng chung, SQL, hàm máy chủ. Sửa xong chạy bài kiểm tra ở cột cuối.\n\n| Tính năng | Trang | Mã dùng chung | SQL | Hàm máy chủ | Tài liệu | Bài kiểm tra |\n|---|---|---|---|---|---|---|`);
  for (const t of d.tinhNang) {
    const nh = (a) => { const x = t.trang.filter((i) => i.startsWith(`${a}:`)).map((i) => lk(byId.get(i).file, byId.get(i).ten)); return x.length ? `*${APPS[a].ngan}:* ${[...new Set(x)].join(', ')}` : ''; };
    r.push(`| **${t.ten}**<br/>${esc(t.tom)} | ${['teacher', 'learner', 'present'].map(nh).filter(Boolean).join('<br/>')} | ${t.goi.map((f) => lk(f, f.replace(/^packages\/(\w[\w-]*)\/src\//, '$1/').replace(/^apps\/(\w+)\/src\//, '$1/'))).join(', ')} | ${t.sql.map((f) => lk(f, f.replace(/^.*_v2_|\.sql$/g, ''))).join(', ')} | ${t.ham.map((h) => lk(`supabase/functions/${h}`, h)).join(', ') || '–'} | ${t.tl.map((f) => lk(f, f.slice(5, -3))).join(', ')} | ${t.kt.map((f) => lk(f, f.slice(4, -8))).join(', ')} |`);
  }
  r.push(`\n### Hàm máy chủ\n\n| Hàm | Để làm gì |\n|---|---|\n${Object.entries(HAM).map(([h, t]) => `| ${lk(`supabase/functions/${h}`, h)} | ${t} |`).join('\n')}

## 6. Sửa mã nguồn cho an toàn

Quy ước viết mã: [CONVENTIONS.md](CONVENTIONS.md). Đưa lên web: [TRIEN_KHAI_VERCEL.md](TRIEN_KHAI_VERCEL.md). Vận hành: [VAN_HANH.md](VAN_HANH.md).

1. **Lấy mã về, chạy thử bản demo.** \`pnpm install\`, rồi \`pnpm dev:teacher\` hoặc \`pnpm dev:learner\`. Bản demo có dữ liệu mẫu, không đụng tới dữ liệu thật.
2. **Tạo nhánh riêng** trước khi sửa. Đẩy lên nhánh \`main\` là web thật tự cập nhật.
3. **Tìm đúng tệp** bằng mục 2, 4, 5 ở trên. Chữ trên màn hình: tìm nguyên câu trong thư mục \`apps\`.
4. **Chạy kiểm tra:** \`pnpm typecheck\`, \`pnpm lint\`, \`pnpm test\`, và \`pnpm e2e\` với bài kiểm tra của tính năng vừa sửa.
5. **Đẩy lên GitHub.** GitHub chạy kiểm tra, Vercel dựng lại ba app trong vài phút.

| Đụng tới | Phải làm thêm |
|---|---|
| Cách chấm, mức thành thạo, lời dặn AI chấm, LTI, thông báo đẩy | \`node tools/sync-scoring.mjs\` rồi triển khai lại hàm máy chủ liên quan |
| \`supabase/functions\` | Triển khai lại hàm đó ([VAN_HANH.md](VAN_HANH.md) mục 3). GitHub không tự làm |
| Cơ sở dữ liệu | Viết tệp SQL **mới** trong \`supabase/migrations\`, thêm bài kiểm tra trong \`supabase/tests/database\`, rồi quản trị chạy trong Supabase → SQL Editor. Không sửa tệp cũ đã chạy |
| App học sinh | Giữ mã tải đầu dưới 170 KB: \`node tools/check-budget.mjs --dist apps/learner/dist --budget 170\` |
| Thêm, bớt trang | Ghi vào \`tools/so-do/du-lieu.mjs\`, chạy \`node tools/so-do/tao.mjs\` để sơ đồ này đúng |

Không đưa lên GitHub: mật khẩu, khoá bí mật, tệp \`.env.local\`, danh sách học sinh thật, sách có bản quyền.
`);
  return r.join('\n');
}

function sangHtml(d) {
  const gon = {
    apps: APPS, nhom: d.nhom, loai: LOAI_SUA, kho: KHO, ham: HAM, khoi: KHOI, vao: VAO_TU,
    trang: d.trang.map((p) => ({ i: p.id, a: p.app, p: p.path, f: p.file, t: p.ten, m: p.mo, g: p.nhom, c: p.cha ?? undefined, n: p.menu ? 1 : undefined, r: p.ra })),
    tn: d.tinhNang, sua: d.sua, duong: d.duong.flatMap((g) => g.canh),
  };
  const json = JSON.stringify(gon).replace(/</g, '\\u003c');
  return fs.readFileSync(new URL('./mau.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace('__DU_LIEU__', () => json);
}

const chayThang = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').slice(-2).join('/'));
if (chayThang) {
  const d = gom();
  if (d.loi.length) { console.error(`Sơ đồ app còn ${d.loi.length} chỗ chưa khớp:\n- ${d.loi.join('\n- ')}`); process.exit(1); }
  if (!process.argv.includes('--check')) {
    fs.writeFileSync(`${GOC}/docs/SO_DO_APP.md`, sangMarkdown(d));
    if (co('tools/so-do/mau.html')) fs.writeFileSync(`${GOC}/docs/so-do-app.html`, sangHtml(d));
  }
  console.log(`Sơ đồ app: ${d.trang.length} trang, ${d.trang.reduce((n, p) => n + p.ra.length, 0)} liên kết trong app, ${d.duong.reduce((n, g) => n + g.canh.length, 0)} đường đi giữa các app, ${d.tinhNang.length} tính năng, ${d.sua.reduce((n, g) => n + g.viec.length, 0)} việc sửa. Khớp với mã nguồn.`);
}
