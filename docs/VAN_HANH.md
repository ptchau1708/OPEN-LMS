# Vận hành OPEN-EDU trên Supabase Free

## 1. Việc tự động và việc làm tay

| Workflow (GitHub Actions) | Lịch | Làm gì |
|---|---|---|
| `ci.yml` | Mỗi lần đẩy mã | typecheck, ESLint, kiểm thử, build, ngân sách dung lượng, E2E, pgTAP |
| `nightly-migrate.yml` | Chỉ chạy tay | Chuyển dữ liệu từ app cũ (`docs/CUTOVER.md`) |

**Gói Supabase Free không có sao lưu tự động.** Mỗi tuần quản trị làm hai việc:

1. **Quản trị → Lưu trữ → Tải bản sao lưu**: tệp `.zip` gồm mọi bảng dữ liệu (mỗi bảng một tệp JSON). Không có mật khẩu, khoá bí mật và ảnh. Cất 2 nơi.
2. Mở app ít nhất một lần (kể cả nghỉ hè, nghỉ Tết) để dự án không bị tạm dừng sau 7 ngày không dùng.

Bản sao lưu đầy đủ (khôi phục được nguyên trạng, có cả tài khoản), làm trên máy có PostgreSQL trước những lần thay đổi lớn:
`pg_dump "$DATABASE_URL" --schema=v2 --schema=auth -Fc -f openedu-$(date +%F).dump` (chuỗi kết nối: Dashboard → Connect → Session pooler; đừng lưu vào mã nguồn).
Khôi phục vào dự án trống: chạy các migration trước, rồi `pg_restore --data-only`.

Mỗi tháng chạy `select v2.run_maintenance();` trong SQL Editor nếu dự án chưa bật `pg_cron`.

## 2. Kiểm thử trước khi cập nhật

```
pnpm typecheck && pnpm lint && pnpm test     # mã
pnpm e2e                                      # các kịch bản giao diện ở chế độ demo (cần: pnpm exec playwright install chromium)
tools/run-db-tests.sh --plain                 # hơn 1.000 kiểm tra CSDL (cần Postgres 16 + pgTAP)
```

## 3. Cập nhật lên Supabase thật

1. Migration mới: dán vào SQL Editor theo thứ tự tên (hoặc `supabase db push`).
2. Hàm máy chủ đổi: `npx supabase@latest functions deploy <tên> --project-ref <ref> --use-api`.
   Riêng `lti` và `school-admin` thêm `--no-verify-jwt` (hai hàm này tự kiểm tra đăng nhập).
3. App: `pnpm build` với `.env.local` đúng, rồi đưa `apps/*/dist` lên nơi đặt web (xem `docs/HARDENING.md`).

## 4. Theo dõi

- Lỗi máy học sinh / giáo viên gặp: `select at, app, message, url from v2.client_errors order by at desc limit 50;`
- Dung lượng: Dashboard → Usage (CSDL 500 MB, lưu trữ 1 GB ở gói Free — kiểm tra lại trang Pricing). Lưu trữ đầy 90% thì ảnh bài làm đã có trên Google Drive tự được xoá khỏi Supabase (SQL 58, `docs/NOP_BAI.md`).
- Lịch pg_cron (nếu có): `select jobname, schedule, active from cron.job;`
