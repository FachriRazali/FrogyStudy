import React, { useState } from 'react';
import { Coins, Check, ShoppingBag, RotateCcw } from 'lucide-react';
import confetti from 'canvas-confetti';
import { useApp } from '../context/AppContext';
import { ShopCategory, ShopItemData } from '../types';
import { FrogyMascot, ShopItemPreview } from '../components/FrogyMascot';

const CATEGORY_LABELS: Record<'ALL' | ShopCategory, string> = {
  ALL: 'Semua Koleksi',
  Mascot: 'Maskot Hewan',
  Hat: 'Topi & Pita',
  Glasses: 'Kacamata',
  Background: 'Latar Belakang',
};

export function ShopPage() {
  const {
    user: profile,
    shopItems: items,
    loadingUser: loading,
    buyShopItem,
    equipShopItem,
    showToast,
  } = useApp();

  const [category, setCategory] = useState<'ALL' | ShopCategory>('ALL');
  const [previewItem, setPreviewItem] = useState<ShopItemData | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);

  const pulseCelebrate = () => {
    setCelebrate(true);
    window.setTimeout(() => setCelebrate(false), 2600);
  };

  const handleBuy = async (item: ShopItemData) => {
    setBusyId(item.id);
    try {
      await buyShopItem(item);
      pulseCelebrate();
      try {
        confetti({
          particleCount: 55,
          spread: 60,
          origin: { y: 0.65 },
          colors: ['#FF4081', '#64ffda', '#fbbf24', '#38bdf8'],
        });
      } catch {
        // ignore
      }
    } catch (err: any) {
      showToast('Pembelian gagal', err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleEquip = async (item: ShopItemData) => {
    setBusyId(item.id);
    try {
      // For Mascot category, clicking an equipped non-frogy mascot reverts to default Frogy; clicking already-equipped Frogy is a no-op
      if (item.category === 'Mascot' && item.equipped) {
        if (item.slug !== 'frogy') {
          await equipShopItem(item, 'Mascot');
        }
      } else {
        await equipShopItem(item, item.equipped ? item.category : null);
      }
      pulseCelebrate();
    } catch (err: any) {
      showToast('Gagal mengubah aksesoris', err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnequipSlot = async (slot: ShopCategory) => {
    try {
      await equipShopItem(null, slot);
    } catch {
      // ignore
    }
  };

  const visibleItems =
    category === 'ALL' ? items : items.filter((item) => item.category === category);

  // Merge active equipped slots with hovered preview item
  const previewMascot =
    previewItem?.category === 'Mascot' ? previewItem.slug : profile?.equippedMascot ?? 'frogy';
  const previewHat =
    previewItem?.category === 'Hat' ? previewItem.slug : profile?.equippedHat ?? null;
  const previewGlasses =
    previewItem?.category === 'Glasses' ? previewItem.slug : profile?.equippedGlasses ?? null;
  const previewBg =
    previewItem?.category === 'Background' ? previewItem.slug : profile?.equippedBackground ?? null;

  return (
    <div className="space-y-6">
      {/* Dressing Stage Hero */}
      <section className="rounded-3xl border border-[#b9cde8] dark:border-[#233554] bg-gradient-to-br from-white via-[#edf4fc] to-[#e6f1ff] dark:from-[#172a45] dark:via-[#13243d] dark:to-[#0d1d35] p-4 sm:p-7">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6">
          <div className="flex flex-col sm:flex-row items-center text-center sm:items-center sm:text-left gap-4 sm:gap-6">
            <FrogyMascot
              mood={celebrate ? 'celebrating' : 'happy'}
              equippedMascot={previewMascot}
              equippedHat={previewHat}
              equippedGlasses={previewGlasses}
              equippedBackground={previewBg}
              size="xl"
            />

            <div>
              <p className="text-xs font-semibold text-[#0f766e] dark:text-[#64ffda]">
                Frogy’s Wardrobe · Pratinjau Langsung
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0a192f] dark:text-[#e6f1ff] mt-1">
                Koleksi Maskot & Aksesoris
              </h1>
              <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-1.5 max-w-md leading-relaxed">
                {previewItem
                  ? `Sedang mencoba: ${previewItem.name} (${previewItem.price === 0 ? 'Gratis' : `${previewItem.price} Koin`}).`
                  : 'Pilih karakter hewan favoritmu, lalu padukan dengan topi, kacamata, dan latar belakang belajar yang cocok.'}
              </p>

              {/* Active Equipped Slots Summary */}
              {profile && (
                <div className="mt-4 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-2 text-xs text-[#324a6d] dark:text-[#a8b2d1]">
                  {(
                    [
                      ['Mascot', 'Maskot', profile.equippedMascot || 'frogy'],
                      ['Hat', 'Topi', profile.equippedHat],
                      ['Glasses', 'Kacamata', profile.equippedGlasses],
                      ['Background', 'Latar', profile.equippedBackground],
                    ] as const
                  ).map(([slot, label, slug]) => (
                    <span key={slot} className="inline-flex items-center gap-1.5">
                      <span className="text-[#4a6285] dark:text-[#8892b0]">{label}:</span>
                      <span className="font-semibold text-[#0a192f] dark:text-[#e6f1ff]">
                        {items.find((i) => i.slug === slug)?.name || (slot === 'Mascot' ? 'Frogy Si Katak' : 'Polos')}
                      </span>
                      {slug && (slot !== 'Mascot' || slug !== 'frogy') && (
                        <button
                          type="button"
                          onClick={() => handleUnequipSlot(slot)}
                          className="text-[#4a6285] dark:text-[#8892b0] hover:text-[#FF4081] cursor-pointer"
                          title={slot === 'Mascot' ? 'Kembali ke Frogy' : `Lepas ${label}`}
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
          <div className="flex sm:block items-center justify-between md:text-right border-t md:border-t-0 md:border-l border-[#c5d6ec] dark:border-[#233554] pt-4 md:pt-0 md:pl-6 shrink-0">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4a6285] dark:text-[#a8b2d1]">
                <Coins className="w-4 h-4 text-[#b45309] dark:text-[#fbbf24]" />
                <span>Saldo Koinmu</span>
              </span>
              <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-[#0a192f] dark:text-[#e6f1ff] mt-0.5 sm:mt-1">
                {profile?.coins ?? 0}
              </p>
            </div>
            <p className="text-xs text-[#4a6285] dark:text-[#8892b0] mt-1 font-mono tabular-nums">
              {items.filter((i) => i.owned).length} / {items.length} item
            </p>
          </div>
        </div>
      </section>

      {/* Category Filter Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[#d6e4f7] dark:bg-[#112240] border border-[#c5d6ec] dark:border-[#233554] overflow-x-auto no-scrollbar">
          {(['ALL', 'Mascot', 'Hat', 'Glasses', 'Background'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? 'bg-white dark:bg-[#172a45] text-[#0a192f] dark:text-[#64ffda] shadow-xs'
                  : 'text-[#324a6d] dark:text-[#a8b2d1] hover:text-[#0a192f] dark:hover:text-[#e6f1ff]'
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
        <span className="hidden sm:inline text-xs text-[#4a6285] dark:text-[#8892b0]">
          Arahkan kursor pada item untuk mencoba di panggung pratinjau
        </span>
      </div>

      {/* Wardrobe Catalog Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-64 rounded-2xl bg-[#d6e4f7] dark:bg-[#172a45]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleItems.map((item) => {
            const canAfford = (profile?.coins ?? 0) >= item.price;
            const isDefaultMascotEquipped = item.category === 'Mascot' && item.slug === 'frogy' && item.equipped;
            return (
              <article
                key={item.id}
                onMouseEnter={() => setPreviewItem(item)}
                onMouseLeave={() => setPreviewItem(null)}
                className={`rounded-2xl border bg-white dark:bg-[#172a45] p-5 flex flex-col justify-between transition-colors ${
                  item.equipped
                    ? 'border-[#64ffda] dark:border-[#64ffda]'
                    : 'border-[#c5d6ec] dark:border-[#233554] hover:border-[#38bdf8]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-center py-3">
                    <ShopItemPreview slug={item.slug} category={item.category} />
                  </div>

                  <div className="mt-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                        {item.name}
                      </h3>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#b45309] dark:text-[#fbbf24] shrink-0">
                        {item.price === 0 ? 'Bawaan' : `${item.price} Koin`}
                      </span>
                    </div>
                    <p className="text-xs text-[#4a6285] dark:text-[#8892b0] mt-1">
                      {CATEGORY_LABELS[item.category]} · {item.owned ? (item.equipped ? 'Sedang dipakai' : 'Sudah dimiliki') : 'Tersedia di toko'}
                    </p>
                    <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] mt-2 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#dbe7f7] dark:border-[#233554]">
                  {item.owned ? (
                    <button
                      type="button"
                      disabled={busyId === item.id || isDefaultMascotEquipped}
                      onClick={() => handleEquip(item)}
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        item.equipped
                          ? 'bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f]'
                          : 'border border-[#2e4a72] text-[#0a192f] dark:text-[#e6f1ff] hover:bg-[#e6f1ff] dark:hover:bg-[#0a192f] cursor-pointer'
                      } ${isDefaultMascotEquipped ? 'cursor-default' : 'cursor-pointer'}`}
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {item.equipped
                          ? item.category === 'Mascot'
                            ? item.slug === 'frogy'
                              ? 'Maskot Bawaan Aktif'
                              : 'Aktif (Klik Kembali ke Frogy)'
                            : 'Terpasang (Klik Lepas)'
                          : item.category === 'Mascot'
                            ? 'Pakai Maskot Ini'
                            : 'Pasang di Maskot'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === item.id || !canAfford}
                      onClick={() => handleBuy(item)}
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        canAfford
                          ? 'bg-[#FF4081] hover:bg-[#E73370] text-white cursor-pointer'
                          : 'bg-[#e6f1ff] dark:bg-[#0a192f] text-[#4a6285] dark:text-[#8892b0] border border-[#c5d6ec] dark:border-[#233554] cursor-not-allowed'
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
