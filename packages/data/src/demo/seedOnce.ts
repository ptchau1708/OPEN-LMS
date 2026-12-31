/**
 * Nạp dữ liệu mẫu một lần dù nhiều nơi cùng cần (trang đang mở và nhật ký học tập, mỗi nơi một bản dịch vụ).
 * Hai lần nạp chạy chồng nhau thì lần xong sau đè mất những gì vừa sửa.
 */
const running = new WeakMap<object, Map<string, Promise<void>>>();

export function seedOnce(owner: object, name: string, load: () => Promise<void>): Promise<void> {
  const all = running.get(owner) ?? new Map<string, Promise<void>>();
  running.set(owner, all);
  let p = all.get(name);
  if (!p) {
    p = load().finally(() => all.delete(name));
    all.set(name, p);
  }
  return p;
}
