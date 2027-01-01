/**
 * Khổ giấy khi in của riêng trang đang mở. Đặt ngay trong trang (không đặt trong tệp CSS): tệp CSS của trang khác vẫn còn nạp
 * sau khi rời trang đó, nên @page trong tệp sẽ xoay ngang hoặc đổi lề bản in của trang này.
 */
export function PrintPage({ landscape = false, margin = 0 }: { landscape?: boolean; margin?: number }) {
  return <style>{`@media print { @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: ${margin}mm; } }`}</style>;
}
