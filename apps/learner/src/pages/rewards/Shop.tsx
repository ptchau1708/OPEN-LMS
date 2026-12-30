/**
 * Linh vật và tủ đồ của em (docs/LINH_VAT.md): đổi linh vật, đổi hoa lấy đồ (mỗi sao học được kèm một bông hoa), không dùng tiền.
 * Bấm một món để thử ngay trên linh vật; đổi (máy chủ kiểm tra số hoa) rồi mặc / tháo.
 * Từ SQL 48: em đặt tên, chọn màu lông; đồ cao cấp mở theo tổng sao, không tốn hoa.
 */
import { useMemo, useState, type CSSProperties } from 'react';
import {
  BASE_COAT, gearRows, hasItem, MASCOT_BY_ID, MASCOT_COATS, MASCOT_NAME_MAX, MASCOT_RANKS, MASCOTS, mascotName, mascotNameProblem, OUTFIT_SLOTS, rankReached, rankState, shopRows,
  type MascotCoat, type MascotId, type MascotMeta, type MascotPatch, type Outfit, type OutfitSlot, type ShopItem,
} from '@openedu/contracts';
import { usePassport, useBuyItem, useEquipItem, useSaveMascot, useSetCompanion, useShop, useSite } from '@openedu/data';
import { Button, DressedMascot, FlowerCount, Icon, OutfitItemArt, ProgressBar, Sheet, sfx } from '@openedu/ui';
import { useSearchParams } from 'react-router';
import { AppTabs, ErrorState, LoadingScreen, TopBack } from '../../components/Common';
import { useUi } from '../../lib/store';
import { useMe } from '../../lib/util';
import '../../styles/rewards.css';

type Rack = 'ban' | OutfitSlot | 'mau' | 'cao-cap';

export default function Shop() {
  const me = useMe();
  const shop = useShop(me.id);
  const pp = usePassport(me.id).data;
  const stock = useSite().shop;
  const buy = useBuyItem();
  const equip = useEquipItem();
  const toast = useUi((s) => s.toast);
  const save = useSaveMascot();
  const setCompanion = useSetCompanion();
  const [slot, setSlot] = useState<Rack>(useSearchParams()[0].get('the') === 'cao-cap' ? 'cao-cap' : 'ban');
  /** Linh vật em vừa bấm ở kệ Linh vật (có thể chưa mở). */
  const [friend, setFriend] = useState<MascotMeta | null>(null);
  const [coatTry, setCoatTry] = useState<MascotCoat | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [tryOn, setTryOn] = useState<Outfit>({});
  const [selected, setSelected] = useState<ShopItem | null>(null);
  const [mascotView, setMascotView] = useState<MascotId | null>(null);

  const s = shop.data;
  const companion: MascotId = mascotView ?? s?.companion ?? me.avatarMascot;
  const preview = useMemo(() => {
    const o: Outfit = { ...(s?.outfit ?? {}) };
    for (const k of Object.keys(tryOn) as OutfitSlot[]) { const v = tryOn[k]; if (v) o[k] = v; }
    return o;
  }, [s?.outfit, tryOn]);

  if (shop.isPending) return <><LoadingScreen label="Đang mở tủ đồ" /><AppTabs active="gift" /></>;
  if (shop.isError || !s) return <div className="ln-page"><ErrorState message="Chưa mở được tủ đồ." onRetry={() => void shop.refetch()} /><AppTabs active="gift" /></div>;

  const pro = s.pro;
  const unlocked = pp?.unlocked ?? pro?.unlocked ?? [s.companion];
  const has = (it: ShopItem) => hasItem(s, it);
  const ranks = pro ? MASCOT_RANKS.map((r) => ({ ...r, stars: pro.ranks[r.id] })) : [];
  const name = mascotName(companion, pro?.names);
  const coat = pro?.skins[companion] ?? BASE_COAT;
  const pick = (it: ShopItem) => {
    sfx.tap();
    setSelected(it);
    setCoatTry(null);
    setFriend(null);
    setTryOn((t) => ({ ...t, [it.slot]: it.id }));
  };
  const doBuy = (it: ShopItem) => buy.mutate({ userId: me.id, itemId: it.id }, {
    onSuccess: () => {
      sfx.star();
      toast(`Em đã có ${it.name}!`, 'star');
      equip.mutate({ userId: me.id, slot: it.slot, itemId: it.id }, { onSuccess: () => setTryOn((t) => { const n = { ...t }; delete n[it.slot]; return n; }) });
    },
    onError: (e) => toast(e instanceof Error ? e.message : 'Chưa đổi được, em thử lại nhé!', 'try', 4000),
  });
  const doEquip = (it: ShopItem, on: boolean) => equip.mutate({ userId: me.id, slot: it.slot, itemId: on ? it.id : null }, {
    onSuccess: () => { sfx.tap(); setTryOn((t) => { const n = { ...t }; delete n[it.slot]; return n; }); },
    onError: () => toast('Chưa mặc được, em thử lại nhé!', 'try'),
  });
  const reset = () => { setTryOn({}); setSelected(null); setCoatTry(null); setFriend(null); };
  const put = (patch: MascotPatch, done: () => void) => save.mutate({ userId: me.id, patch: { mascot: companion, ...patch } }, {
    onSuccess: () => { sfx.star(); done(); },
    onError: (e) => toast(e instanceof Error ? e.message : 'Chưa lưu được, em thử lại nhé!', 'try', 4000),
  });
  const meet = (m: MascotMeta) => { sfx.tap(); setSelected(null); setTryOn({}); setCoatTry(null); setFriend(m); setMascotView(unlocked.includes(m.id) ? m.id : null); };
  /** Đổi linh vật đi cùng em. */
  const adopt = (id: MascotId) => setCompanion.mutate({ userId: me.id, mascot: id }, {
    onSuccess: () => { sfx.star(); setFriend(null); toast(`${mascotName(id, pro?.names)} là bạn đồng hành mới của em!`, 'star'); },
    onError: (e) => toast(e instanceof Error ? e.message : 'Chưa đổi được, em thử lại nhé!', 'try', 4000),
  });
  const rename = () => { const n = naming ?? ''; if (!mascotNameProblem(n)) put({ name: n }, () => { setNaming(null); toast('Bạn ấy thích tên mới lắm!', 'star'); }); };
  const rank = pro ? rankState(pro.stars, pro.ranks) : null;
  const badName = naming === null ? null : mascotNameProblem(naming);
  const gearNeed = (it: ShopItem) => (it.rank && pro ? Math.max(0, pro.ranks[it.rank] - pro.stars) : 0);
  const sel = selected;
  const wearing = sel ? s.outfit[sel.slot] === sel.id : false;
  const trying = Object.keys(tryOn).length > 0 || (!!coatTry && coatTry.id !== coat);

  const starsLeft = (m: MascotMeta) => m.unlockStars - (pro?.stars ?? 0);
  const tabs: { id: Rack; name: string }[] = [{ id: 'ban', name: 'Linh vật' }, ...OUTFIT_SLOTS, ...(pro ? [{ id: 'mau' as const, name: 'Màu lông' }, { id: 'cao-cap' as const, name: 'Đồ cao cấp' }] : [])];
  /** Điện thoại: ô hành động nằm sát thanh dưới, kèm hình thử nhỏ vì hình lớn đã cuộn khuất. */
  const mini = <span className="ln-shop__mini"><DressedMascot id={companion} outfit={preview} coat={coatTry?.id ?? coat} size={72} title="" /></span>;
  /** Đang mặc rồi thì không còn gì để "thôi thử"; điện thoại vẫn cần nút đóng ô này. */
  const closeAction = trying ? <Button variant="ghost" onClick={reset}>Thôi thử</Button> : <span className="ln-shop__done"><Button variant="ghost" block onClick={reset} data-testid="shop-done">Xong</Button></span>;
  const tile = (it: ShopItem) => {
    const have = has(it), on = s.outfit[it.slot] === it.id, need = gearNeed(it);
    return (
      <button key={it.id} type="button" className={`ln-item${sel?.id === it.id ? ' is-sel' : ''}${have ? ' is-owned' : ''}`} onClick={() => pick(it)} data-testid={`shop-mon-${it.id}`}
        aria-label={`${it.name}, ${have ? (on ? 'đang mặc' : 'đã có') : it.rank ? `còn ${need} sao nữa` : `${it.price} bông hoa`}`} style={{ ['--afford' as string]: have || (!it.rank && s.coins >= it.price) ? '1' : '0.55' } as CSSProperties}>
        <span className="ln-item__art"><OutfitItemArt itemId={it.id} size={76} /></span>
        <span className="ln-item__name">{it.name}</span>
        {have ? <span className={`ln-item__tag${on ? ' is-on' : ''}`}>{on ? 'Đang mặc' : pro?.gifts.includes(it.id) ? 'Quà tặng' : 'Đã có'}</span>
          : it.rank ? <span className="ln-item__lock"><Icon name="lock" size={15} /> Còn {need} sao</span> : <span className="ln-item__price"><FlowerCount value={it.price} size={20} /></span>}
      </button>
    );
  };

  return (
    <div className={`ln-page ln-page--wide ln-shop${sel || coatTry || friend ? ' has-action' : ''}`}>
      <TopBack title="Linh vật và tủ đồ" to="/qua" right={<FlowerCount value={s.coins} />} />
      <div className="ln-shop__grid">
        <section className="ln-shop__stage k-card" aria-label="Xem thử">
          <div className="ln-shop__hero"><DressedMascot id={companion} outfit={preview} coat={coatTry?.id ?? coat} mood={sel && !has(sel) ? 'wave' : 'happy'} size={240} animate title={name} /></div>
          <p className="ln-shop__who">{name}{trying ? ' · đang thử' : ''}
            {pro && !pro.nameLocked ? <button type="button" className="ln-shop__rename" onClick={() => { sfx.tap(); setNaming(pro.names[companion] ?? ''); }} aria-label={`Đặt tên cho ${name}`} data-testid="shop-rename"><Icon name="pencil" size={20} /></button> : null}</p>
          {pro && rank ? (
            <div className="ln-shop__rank" data-testid="shop-rank">
              <span>{rank.now ? <b style={{ background: rank.now.color }}>Hạng {rank.now.name}</b> : null} {rank.next ? `Còn ${rank.need} sao nữa lên hạng ${rank.next.name}` : 'Em đã lên hạng cao nhất!'}</span>
              {rank.next ? <ProgressBar value={rank.ratio} color="var(--k-star)" label={`Tiến tới hạng ${rank.next.name}`} /> : null}
            </div>
          ) : null}
          {!friend && companion !== s.companion ? <Button variant="secondary" onClick={() => adopt(companion)} disabled={setCompanion.isPending} data-testid="shop-companion">Cho {name} đi cùng em</Button> : null}
          {friend ? (
            <div className="ln-shop__action">
              <span className={`ln-shop__mini${unlocked.includes(friend.id) ? '' : ' is-secret'}`}><DressedMascot id={friend.id} coat={pro?.skins[friend.id]} size={72} title="" /></span>
              {unlocked.includes(friend.id) ? <>
                <strong className="ln-shop__selname">{mascotName(friend.id, pro?.names)}</strong>
                {friend.id === s.companion ? <p className="k-muted ln-shop__tip">Bạn ấy đang đi cùng em.</p>
                  : <Button size="lg" onClick={() => adopt(friend.id)} disabled={setCompanion.isPending} icon={<Icon name="check" size={24} />} data-testid="shop-companion">Chọn bạn này</Button>}
              </> : <>
                <strong className="ln-shop__selname">Bạn bí mật từ {friend.country}</strong>
                <p className="ln-shop__need" data-testid="shop-need"><Icon name="lock" size={20} /> {starsLeft(friend) > 0 ? `Còn ${starsLeft(friend)} sao nữa là bạn ấy về với em. Cố lên nhé!` : 'Bạn ấy sắp về với em rồi!'}</p>
              </>}
              <span className="ln-shop__done"><Button variant="ghost" block onClick={reset} data-testid="shop-done">Đóng</Button></span>
            </div>
          ) : coatTry ? (
            <div className="ln-shop__action">
              {mini}
              <strong className="ln-shop__selname">Màu {coatTry.name}</strong>
              {pro && !rankReached(pro, coatTry.rank) && coatTry.id !== coat ? (
                <p className="ln-shop__need"><Icon name="lock" size={20} /> Màu này mở ở hạng {ranks.find((r) => r.id === coatTry.rank)?.name}. Còn {pro.ranks[coatTry.rank!] - pro.stars} sao nữa nhé!</p>
              ) : coatTry.id === coat ? <p className="k-muted ln-shop__tip">{name} đang mang màu này.</p> : (
                <Button size="lg" onClick={() => put({ skin: coatTry.id }, () => setCoatTry(null))} disabled={save.isPending} icon={<Icon name="check" size={24} />} data-testid="shop-coat">Dùng màu này</Button>
              )}
              {closeAction}
            </div>
          ) : sel ? (
            <div className="ln-shop__action">
              {mini}
              <strong className="ln-shop__selname">{sel.name}</strong>
              {has(sel) ? (
                wearing
                  ? <Button size="lg" variant="secondary" onClick={() => doEquip(sel, false)} disabled={equip.isPending}>Tháo ra</Button>
                  : <Button size="lg" onClick={() => doEquip(sel, true)} disabled={equip.isPending} icon={<Icon name="check" size={24} />}>Mặc vào</Button>
              ) : sel.rank ? (
                <p className="ln-shop__need" data-testid="shop-need"><Icon name="lock" size={20} /> Món này mở ở hạng {ranks.find((r) => r.id === sel.rank)?.name}. Còn {gearNeed(sel)} sao nữa nhé!</p>
              ) : s.coins >= sel.price ? (
                <Button size="lg" onClick={() => doBuy(sel)} disabled={buy.isPending}>Đổi {sel.price} bông hoa</Button>
              ) : (
                <p className="ln-shop__need"><Icon name="hint" size={20} /> Em cần thêm {sel.price - s.coins} bông hoa. Mỗi sao em học được kèm một bông hoa!</p>
              )}
              {closeAction}
            </div>
          ) : <p className="k-muted ln-shop__tip">{slot === 'ban' ? 'Chạm vào một bạn để đổi linh vật nhé!' : `Chạm vào một món để thử cho ${name} nhé!`}</p>}
        </section>

        <section className="ln-shop__racks">
          <div className="ln-seg" role="tablist" aria-label="Loại đồ">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={slot === t.id} className={`ln-seg__btn${slot === t.id ? ' is-on' : ''}`} onClick={() => { sfx.tap(); setSlot(t.id); setFriend(null); }} data-testid={`shop-tab-${t.id}`}>{t.name}</button>
            ))}
          </div>
          {slot === 'ban' ? (
            <div className="ln-shop__items">
              {MASCOTS.map((m) => {
                const open = unlocked.includes(m.id), on = m.id === s.companion, left = starsLeft(m);
                return (
                  <button key={m.id} type="button" className={`ln-item${(friend?.id ?? companion) === m.id ? ' is-sel' : ''}${open ? '' : ' is-secret'}`} onClick={() => meet(m)} data-testid={`shop-ban-${m.id}`}
                    aria-label={open ? `${mascotName(m.id, pro?.names)}, ${on ? 'đang đi cùng em' : 'chọn được'}` : `Bạn bí mật từ ${m.country}, ${left > 0 ? `còn ${left} sao nữa` : 'sắp mở'}`}>
                    <span className="ln-item__art"><DressedMascot id={m.id} coat={pro?.skins[m.id]} size={76} title="" /></span>
                    <span className="ln-item__name">{open ? mascotName(m.id, pro?.names) : 'Bạn bí mật'}</span>
                    {open ? <span className={`ln-item__tag${on ? ' is-on' : ''}`}>{on ? 'Đang đi cùng' : 'Chọn được'}</span> : <span className="ln-item__lock"><Icon name="lock" size={15} /> {left > 0 ? `Còn ${left} sao` : 'Sắp mở'}</span>}
                  </button>
                );
              })}
            </div>
          ) : null}
          {slot === 'mau' && pro ? (
            <div className="ln-shop__items">
              {MASCOT_COATS.map((c) => {
                const open = rankReached(pro, c.rank) || coat === c.id, r = ranks.find((x) => x.id === c.rank);
                return (
                  <button key={c.id} type="button" className={`ln-item${(coatTry?.id ?? coat) === c.id ? ' is-sel' : ''}`} onClick={() => { sfx.tap(); setSelected(null); setFriend(null); setTryOn({}); setCoatTry(c); }} data-testid={`shop-mau-${c.id}`}
                    aria-label={`Màu ${c.name}, ${coat === c.id ? 'đang dùng' : open ? 'dùng được' : `mở ở hạng ${r?.name}`}`} style={{ ['--afford' as string]: open ? '1' : '0.55' } as CSSProperties}>
                    <span className="ln-item__art"><DressedMascot id={companion} coat={c.id} size={76} title="" /></span>
                    <span className="ln-item__name">{c.name}</span>
                    {coat === c.id ? <span className="ln-item__tag is-on">Đang dùng</span> : open ? <span className="ln-item__tag">Dùng được</span> : <span className="ln-item__lock"><Icon name="lock" size={15} /> Hạng {r?.name}</span>}
                  </button>
                );
              })}
            </div>
          ) : null}
          {slot === 'cao-cap' && pro ? ranks.map((r) => {
            const open = pro.stars >= r.stars, list = gearRows(stock).filter((i) => i.rank === r.id && (i.active || has(i)));
            return list.length ? (
              <div key={r.id} className="ln-shop__tier">
                <h2><b style={{ background: r.color }}>Hạng {r.name}</b> {open ? `${r.stars} sao · em đã đạt` : `còn ${r.stars - pro.stars} sao nữa`}</h2>
                <div className="ln-shop__items">{list.map(tile)}</div>
              </div>
            ) : null;
          }) : null}
          <div className="ln-shop__items">
            {shopRows(stock).filter((i) => i.slot === slot && (i.active || has(i))).map(tile)}
          </div>
          <p className="k-small k-muted ln-shop__rule">{slot === 'ban' ? 'Em học thêm được sao thì có thêm bạn mới. Đổi linh vật lúc nào cũng được, không mất gì cả.' : slot === 'cao-cap' ? 'Đồ cao cấp mở theo tổng số sao em kiếm được khi học và được thầy cô khen.' : slot === 'mau' ? 'Bốn màu đầu dùng được ngay, các màu khác mở khi em lên hạng.' : 'Mỗi sao em học được kèm một bông hoa. Em dùng hoa đổi đồ cho bạn ấy, số sao vẫn giữ nguyên.'}</p>
        </section>
      </div>
      <Sheet open={naming !== null} onClose={() => setNaming(null)} title={`Đặt tên cho ${MASCOT_BY_ID[companion]?.name}`}>
        <div className="ln-shop__name">
          <label className="ln-field"><span className="ln-field__label">Em muốn gọi bạn ấy là gì?</span>
            <input className="ln-input" value={naming ?? ''} maxLength={MASCOT_NAME_MAX + 5} placeholder={MASCOT_BY_ID[companion]?.name} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) rename(); }} data-testid="shop-name" /></label>
          <p className="k-small k-muted" role="status">{badName ?? `Để trống thì bạn ấy lại tên là ${MASCOT_BY_ID[companion]?.name}.`}</p>
          <Button size="lg" block onClick={rename} disabled={!!badName || save.isPending} icon={<Icon name="check" size={24} />} data-testid="shop-name-go">Đặt tên này</Button>
        </div>
      </Sheet>
      <AppTabs active="gift" />
    </div>
  );
}
