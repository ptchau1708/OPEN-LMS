/** Linh vật của em trên trang nhà: đồ đang mặc, màu lông (tải riêng, xem KiteSky). */
import type { ComponentProps } from 'react';
import { useShop } from '@openedu/data';
import { DressedMascot } from '@openedu/ui';

export default function PetMascot({ owner, ...rest }: { owner: string } & Omit<ComponentProps<typeof DressedMascot>, 'outfit'>) {
  // Tay đang cầm dây diều nên không vẽ đồ cầm tay; đã có bầu trời nên bỏ phông nền.
  const outfit = { ...useShop(owner).data?.outfit };
  delete outfit.hand;
  delete outfit.bg;
  return <DressedMascot {...rest} outfit={outfit} />;
}
