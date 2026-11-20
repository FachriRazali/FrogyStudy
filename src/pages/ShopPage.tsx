import React, { useState } from 'react';
import { Coins, Check, ShoppingBag, RotateCcw } from 'lucide-react';
import confetti from 'canvas-confetti';
import { useApp } from '../context/AppContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';
import { ShopCategory, ShopItemData } from '../types';
import { FrogyMascot, ShopItemPreview } from '../components/FrogyMascot';
import { APP_COPY, localizeShopItem } from '../lib/i18n';
import { Badge, Button, Card, PageHeader, Skeleton } from '../components/ui';

export function ShopPage() {
  const {
    user: profile,
    shopItems: items,
    loadingUser: loading,
    language,
    buyShopItem,
    equipShopItem,
    showToast,
  } = useApp();
  const reducedMotion = useReducedMotionPref();
  const t = APP_COPY[language].shop;
  const categoryLabels: Record<'ALL' | ShopCategory, string> = t.categories;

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
      if (!reducedMotion) {
        try {
          confetti({
            particleCount: 55,
            spread: 60,
            origin: { y: 0.65 },
            colors: ['#EC5F8C', '#2F9E6B', '#FDE8EF', '#E3F4EA'],
          });
        } catch {
          // ignore
        }
      }
    } catch (err: any) {
      showToast(t.buyFail, err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleEquip = async (item: ShopItemData) => {
    setBusyId(item.id);
    try {
      if (item.category === 'Mascot' && item.equipped) {
        if (item.slug !== 'frogy') {
          await equipShopItem(item, 'Mascot');
        }
      } else {
        await equipShopItem(item, item.equipped ? item.category : null);
      }
      pulseCelebrate();
    } catch (err: any) {
      showToast(t.equipFail, err.message, 'error');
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
      <PageHeader title={t.heading} subtitle={t.eyebrow} />

      {/* Dressing Stage Hero */}
      <Card tone="green" padding="lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-center text-center sm:items-center sm:text-left gap-5">
            <FrogyMascot
              mood={celebrate ? 'celebrating' : 'happy'}
              equippedMascot={previewMascot}
              equippedHat={previewHat}
              equippedGlasses={previewGlasses}
              equippedBackground={previewBg}
              size="xl"
            />

            <div className="min-w-0">
              <p className="text-[14px] text-[var(--ink)] max-w-md leading-relaxed">
                {previewItem
                  ? (() => {
                      const loc = localizeShopItem(
                        previewItem.slug,
                        previewItem.name,
                        previewItem.description,
                        language
                      );
                      return t.previewing(
                        loc.name,
                        previewItem.price === 0 ? t.free : `${previewItem.price} ${t.coinsUnit}`
                      );
                    })()
                  : t.subtitleDefault}
              </p>

              {/* Active Equipped Slots Summary */}
              {profile && (
                <div className="mt-4 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  {(
                    [
                      ['Mascot', t.slots.Mascot, profile.equippedMascot || 'frogy'],
                      ['Hat', t.slots.Hat, profile.equippedHat],
                      ['Glasses', t.slots.Glasses, profile.equippedGlasses],
                      ['Background', t.slots.Background, profile.equippedBackground],
                    ] as const
                  ).map(([slot, label, slug]) => {
                    const found = items.find((i) => i.slug === slug);
                    const localizedSlotName = found
                      ? localizeShopItem(found.slug, found.name, found.description, language).name
                      : slot === 'Mascot'
                        ? t.defaultFrogyName
                        : t.plainSlot;
                    return (
                      <span
                        key={slot}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--surface)]/80 border border-[var(--line)] text-[13px] text-[var(--ink)]"
                      >
                        <span className="text-[var(--muted)]">{label}:</span>
                        <span className="font-semibold">{localizedSlotName}</span>
                        {slug && (slot !== 'Mascot' || slug !== 'frogy') && (
                          <button
                            type="button"
                            onClick={() => handleUnequipSlot(slot)}
                            className="text-[var(--muted)] hover:text-[#DC2626] cursor-pointer ml-0.5"
                            title={slot === 'Mascot' ? t.backToFrogy : t.unequipSlot(label)}
                            aria-label={slot === 'Mascot' ? t.backToFrogy : t.unequipSlot(label)}
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Coin Wallet Display */}
          <div className="flex sm:block items-center justify-between md:text-right border-t md:border-t-0 md:border-l border-[var(--line)] pt-4 md:pt-0 md:pl-6 shrink-0">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--muted)]">
                <Coins className="w-4 h-4 text-[var(--pink)]" />
                <span>{t.coinWallet}</span>
              </span>
              <p className="font-display text-[28px] sm:text-[32px] font-semibold tabular-nums text-[var(--ink)] mt-0.5">
                {(profile?.coins ?? 0).toLocaleString()}
              </p>
            </div>
            <p className="text-[13px] text-[var(--muted)] mt-1 tabular-nums">
              {t.itemCount(items.filter((i) => i.owned).length, items.length)}
            </p>
          </div>
        </div>
      </Card>

      {/* Category Filter Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {(['ALL', 'Utility', 'Mascot', 'Hat', 'Glasses', 'Background'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`min-h-[40px] px-4 py-1.5 rounded-full border text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? 'border-[var(--green)] bg-[var(--green-light)] text-[var(--green-dark)] dark:text-[var(--ink)]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {categoryLabels[cat]}
            </button>
          ))}
        </div>
        <span className="hidden sm:inline text-[13px] text-[var(--muted)] shrink-0">
          {t.hoverHint}
        </span>
      </div>

      {/* Wardrobe Catalog Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <Skeleton key={n} className="h-64 rounded-[20px]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleItems.map((item) => {
            const isConsumable = item.category === 'Utility';
            const ownedFreezes = profile?.streakFreezes ?? 0;
            const atFreezeCap = isConsumable && ownedFreezes >= 5;
            const canAfford = (profile?.coins ?? 0) >= item.price;
            const isDefaultMascotEquipped =
              item.category === 'Mascot' && item.slug === 'frogy' && item.equipped;
            const localized = localizeShopItem(item.slug, item.name, item.description, language);
            const active = item.equipped || (isConsumable && ownedFreezes > 0);
            return (
              <Card
                key={item.id}
                padding="md"
                onMouseEnter={() => {
                  if (!isConsumable) setPreviewItem(item);
                }}
                onMouseLeave={() => setPreviewItem(null)}
                className={`flex flex-col justify-between transition-colors ${
                  active ? 'border-[var(--green)] ring-1 ring-[var(--green)]/30' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-center py-4 rounded-[14px] bg-[var(--soft)]/60">
                    <ShopItemPreview slug={item.slug} category={item.category} />
                  </div>

                  <div className="mt-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-[17px] font-semibold text-[var(--ink)]">
                        {localized.name}
                      </h3>
                      <Badge variant={item.price === 0 ? 'green' : 'pink'}>
                        <span className="tabular-nums">
                          {item.price === 0 ? t.includedFree : `${item.price} ${t.coinsUnit}`}
                        </span>
                      </Badge>
                    </div>
                    <p className="text-[13px] text-[var(--muted)] mt-1">
                      {isConsumable ? (
                        <span className="text-[var(--blue)] font-semibold">
                          {categoryLabels[item.category]} · {t.streakFreezeCount(ownedFreezes)}
                        </span>
                      ) : (
                        <>
                          {categoryLabels[item.category]} ·{' '}
                          {item.owned
                            ? item.equipped
                              ? t.currentlyEquipped
                              : t.alreadyOwned
                            : t.availableInShop}
                        </>
                      )}
                    </p>
                    <p className="text-[13px] text-[var(--ink)]/85 mt-2 leading-relaxed">
                      {localized.description}
                    </p>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[var(--line)]">
                  {isConsumable ? (
                    <Button
                      fullWidth
                      variant={atFreezeCap ? 'soft' : canAfford ? 'primary' : 'secondary'}
                      disabled={busyId === item.id || atFreezeCap || !canAfford}
                      onClick={() => handleBuy(item)}
                      leftIcon={<ShoppingBag className="w-4 h-4" />}
                    >
                      {busyId === item.id
                        ? t.processing
                        : atFreezeCap
                          ? t.freezeMaxReached
                          : !canAfford
                            ? t.needMoreCoins(item.price - (profile?.coins ?? 0))
                            : ownedFreezes > 0
                              ? t.buyAnotherFreeze(item.price)
                              : t.buyNow(item.price)}
                    </Button>
                  ) : item.owned ? (
                    <Button
                      fullWidth
                      variant={item.equipped ? 'soft' : 'secondary'}
                      disabled={busyId === item.id || isDefaultMascotEquipped}
                      onClick={() => handleEquip(item)}
                      leftIcon={<Check className="w-4 h-4" />}
                    >
                      {item.equipped
                        ? item.category === 'Mascot'
                          ? item.slug === 'frogy'
                            ? t.defaultMascotActive
                            : t.activeReturnFrogy
                          : t.equippedClickRemove
                        : item.category === 'Mascot'
                          ? t.useMascot
                          : t.equipMascot}
                    </Button>
                  ) : (
                    <Button
                      fullWidth
                      variant={canAfford ? 'primary' : 'secondary'}
                      disabled={busyId === item.id || !canAfford}
                      onClick={() => handleBuy(item)}
                      leftIcon={<ShoppingBag className="w-4 h-4" />}
                    >
                      {busyId === item.id
                        ? t.processing
                        : canAfford
                          ? t.buyNow(item.price)
                          : t.needMoreCoins(item.price - (profile?.coins ?? 0))}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
