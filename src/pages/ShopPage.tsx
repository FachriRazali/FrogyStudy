import React, { useState, useEffect, useCallback } from 'react';
import { Coins, Check, ShoppingBag, RotateCcw } from 'lucide-react';
import confetti from 'canvas-confetti';
import { apiRequest } from '../lib/api';
import { useApp } from '../context/AppContext';
import { ShopCategory, ShopItemData, RewardEvent, UserProfile } from '../types';
import { FrogyMascot, ShopItemPreview } from '../components/FrogyMascot';

const CATEGORY_LABELS: Record<'ALL' | ShopCategory, string> = {
  ALL: 'Semua Koleksi',
  Hat: 'Topi & Pita',
  Glasses: 'Kacamata',
  Background: 'Latar Belakang',
};

export function ShopPage() {
  const { syncTick, setUser, showToast, triggerReward } = useApp();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [items, setItems] = useState<ShopItemData[]>([]);
  const [category, setCategory] = useState<'ALL' | ShopCategory>('ALL');
  const [previewItem, setPreviewItem] = useState<ShopItemData | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadShop = useCallback(async () => {
    try {
      const res = await apiRequest<{ user: UserProfile; items: ShopItemData[] }>('/api/shop');
      setProfile(res.user);
      setUser(res.user);
      setItems(res.items);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [setUser]);

  useEffect(() => {
    loadShop();
  }, [loadShop, syncTick]);

  const pulseCelebrate = () => {
    setCelebrate(true);
    window.setTimeout(() => setCelebrate(false), 2600);
  };

  const handleBuy = async (item: ShopItemData) => {
    setBusyId(item.id);
    try {
      const res = await apiRequest<{
        purchased: ShopItemData;
        user: UserProfile;
        reward?: RewardEvent | null;
      }>('/api/shop/buy', {
        method: 'POST',
        body: JSON.stringify({ itemId: item.id }),
      });
      setProfile(res.user);
      setUser(res.user);
      pulseCelebrate();
      try {
        confetti({
          particleCount: 55,
          spread: 60,
          origin: { y: 0.65 },
          colors: ['#FF4081', '#839174', '#E59524', '#7C5CBF'],
        });
      } catch {
        // ignore
      }
      if (res.reward) {
        triggerReward(res.reward, `Berhasil membeli ${item.name}!`);
      } else {
        showToast(`Berhasil membeli ${item.name}!`, 'Langsung terpasang pada Frogy di seluruh aplikasi', 'pink');
      }
      await loadShop();
    } catch (err: any) {
      showToast('Pembelian gagal', err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleEquip = async (item: ShopItemData) => {
    setBusyId(item.id);
    try {
      const res = await apiRequest<{ user: UserProfile; reward?: RewardEvent | null }>('/api/shop/equip', {
        method: 'POST',
        body: JSON.stringify(
          item.equipped ? { unequipCategory: item.category } : { itemId: item.id }
        ),
      });
      setProfile(res.user);
      setUser(res.user);
      pulseCelebrate();
      if (res.reward) {
        triggerReward(res.reward, `${item.name} dipasang!`);
      } else {
        showToast(
          item.equipped ? `${item.name} dilepas` : `${item.name} dipasang!`,
          undefined,
          'sage'
        );
      }
      await loadShop();
    } catch (err: any) {
      showToast('Gagal mengubah aksesoris', err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnequipSlot = async (slot: ShopCategory) => {
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/shop/equip', {
        method: 'POST',
        body: JSON.stringify({ unequipCategory: slot }),
      });
      setProfile(res.user);
      setUser(res.user);
      await loadShop();
    } catch {
      // ignore
    }
  };

  const visibleItems =
    category === 'ALL' ? items : items.filter((item) => item.category === category);

  // Merge active equipped slots with hovered preview item
  const previewHat =
    previewItem?.category === 'Hat' ? previewItem.slug : profile?.equippedHat ?? null;
  const previewGlasses =
    previewItem?.category === 'Glasses' ? previewItem.slug : profile?.equippedGlasses ?? null;
  const previewBg =
    previewItem?.category === 'Background' ? previewItem.slug : profile?.equippedBackground ?? null;

  return (
    <div className="space-y-6">
      {/* Dressing Stage Hero */}
      <section className="rounded-3xl border border-[#7C5CBF]/30 bg-gradient-to-br from-[#F4F0FC] via-white to-[#FFF2F6] dark:from-[#262033] dark:via-[#24201D] dark:to-[#2F1E26] p-6 sm:p-7">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-6">
            <FrogyMascot
              mood={celebrate ? 'celebrating' : 'happy'}
              equippedHat={previewHat}
              equippedGlasses={previewGlasses}
              equippedBackground={previewBg}
              size="xl"
            />

            <div>
              <p className="text-xs font-medium text-[#5F6E51] dark:text-[#A5B694]">
                Frogy’s Wardrobe · Pratinjau Langsung
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC] mt-1">
                Dandani Maskot Frogy
              </h1>
              <p className="text-sm text-[#5C564F] dark:text-[#B4ACA3] mt-1.5 max-w-md leading-relaxed">
                {previewItem
                  ? `Sedang mencoba: ${previewItem.name} (${previewItem.price} Koin).`
                  : 'Tukar koin hasil belajarmu dengan topi, kacamata, dan latar belakang. Item yang dipasang langsung tampil di seluruh aplikasi.'}
              </p>

              {/* Active Equipped Slots Summary */}
              {profile && (
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#5C564F] dark:text-[#B4ACA3]">
                  {(
                    [
                      ['Hat', 'Topi', profile.equippedHat],
                      ['Glasses', 'Kacamata', profile.equippedGlasses],
                      ['Background', 'Latar', profile.equippedBackground],
                    ] as const
                  ).map(([slot, label, slug]) => (
                    <span key={slot} className="inline-flex items-center gap-1.5">
                      <span className="text-[#8C857B]">{label}:</span>
                      <span className="font-semibold text-[#1F1D1A] dark:text-[#F4F1EC]">
                        {items.find((i) => i.slug === slug)?.name || 'Polos'}
                      </span>
                      {slug && (
                        <button
                          type="button"
                          onClick={() => handleUnequipSlot(slot)}
                          className="text-[#8C857B] hover:text-[#FF4081] cursor-pointer"
                          title={`Lepas ${label}`}
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Coin Wallet Display */}
          <div className="md:text-right border-t md:border-t-0 md:border-l border-[#EFECE5] dark:border-[#312C27] pt-4 md:pt-0 md:pl-6 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B655D] dark:text-[#A39B91]">
              <Coins className="w-4 h-4 text-[#A47910] dark:text-[#F5C542]" />
              <span>Saldo Koinmu</span>
            </span>
            <p className="font-mono text-3xl font-bold tabular-nums text-[#1F1D1A] dark:text-[#F4F1EC] mt-1">
              {profile?.coins ?? 0}
            </p>
            <p className="text-xs text-[#6B655D] dark:text-[#9E968C] mt-1 font-mono tabular-nums">
              {items.filter((i) => i.owned).length} / {items.length} item dimiliki
            </p>
          </div>
        </div>
      </section>

      {/* Category Filter Tabs */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="inline-flex items-center p-1 rounded-xl bg-[#EFECE5] dark:bg-[#26221F]">
          {(['ALL', 'Hat', 'Glasses', 'Background'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                category === cat
                  ? 'bg-white dark:bg-[#35302B] text-[#1F1D1A] dark:text-[#F4F1EC] shadow-xs'
                  : 'text-[#6B655D] dark:text-[#9E968C] hover:text-[#1F1D1A] dark:hover:text-[#F4F1EC]'
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
        <span className="text-xs text-[#6B655D] dark:text-[#9E968C]">
          Arahkan kursor pada item untuk mencoba di Frogy
        </span>
      </div>

      {/* Wardrobe Catalog Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-64 rounded-2xl bg-[#EAE6DE] dark:bg-[#26221F]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleItems.map((item) => {
            const canAfford = (profile?.coins ?? 0) >= item.price;
            return (
              <article
                key={item.id}
                onMouseEnter={() => setPreviewItem(item)}
                onMouseLeave={() => setPreviewItem(null)}
                className={`rounded-2xl border bg-white dark:bg-[#24201D] p-5 flex flex-col justify-between transition-colors ${
                  item.equipped
                    ? 'border-[#FF4081]'
                    : 'border-[#E6E2DA] dark:border-[#342F2A] hover:border-[#839174]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-center py-3">
                    <ShopItemPreview slug={item.slug} category={item.category} />
                  </div>

                  <div className="mt-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
                        {item.name}
                      </h3>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#A47910] dark:text-[#F5C542] shrink-0">
                        {item.price} Koin
                      </span>
                    </div>
                    <p className="text-xs text-[#6B655D] dark:text-[#9E968C] mt-1">
                      {CATEGORY_LABELS[item.category]} · {item.owned ? (item.equipped ? 'Sedang dipakai' : 'Sudah dimiliki') : 'Tersedia di toko'}
                    </p>
                    <p className="text-xs text-[#5C564F] dark:text-[#B4ACA3] mt-2 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#EFECE5] dark:border-[#312C27]">
                  {item.owned ? (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleEquip(item)}
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        item.equipped
                          ? 'bg-[#839174] hover:bg-[#6E7C60] text-white'
                          : 'border border-[#839174] text-[#49573C] dark:text-[#C5D4B5] hover:bg-[#839174]/12'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                      <span>{item.equipped ? 'Terpasang (Klik Lepas)' : 'Pasang di Frogy'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === item.id || !canAfford}
                      onClick={() => handleBuy(item)}
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        canAfford
                          ? 'bg-[#FF4081] hover:bg-[#E73370] text-white cursor-pointer'
                          : 'bg-[#EFECE5] dark:bg-[#312C27] text-[#8C857B] cursor-not-allowed'
                      }`}
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>
                        {busyId === item.id
                          ? 'Memproses...'
                          : canAfford
                            ? `Beli Sekarang (${item.price} Koin)`
                            : `Kurang ${item.price - (profile?.coins ?? 0)} Koin`}
                      </span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
