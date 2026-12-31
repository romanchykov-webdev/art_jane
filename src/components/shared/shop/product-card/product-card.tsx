'use client';

import { Heart } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { useCardState } from '@/hooks/use-card-state';
import { useProductActions } from '@/hooks/use-product-actions';
import { useShopToasts } from '@/hooks/use-shop-toasts';
import { holdTime } from '@/lib/product-card-state';
import { cn } from '@/lib/utils';
import { ProductCardProps, StoreProduct } from '@/types/product';

import { CardPhoto, type Side } from './card-photo';

/**
 * Карточка вещи — общий атом каталога, главной и рекомендаций (лист `b31`).
 *
 * Один цельный объект: скругление и обрезка — на самой карточке, стеклянный
 * подиум во всю её ширину наезжает на фото на 28 px. Четыре состояния: в
 * наличии; в корзине и в избранном; продана; забронирована. У недоступной
 * вещи вместо кнопки — подпись, сердце работает всегда: закладка — не
 * покупка.
 *
 * Доводка задачи 26 (решение владельца 13 декабря): карточка тянется на
 * всю ячейку сетки (`h-full w-full` — и в сетке, и во flex-обёртке
 * «Показать все»), поэтому кнопки в ряду стоят на одной высоте у низа
 * карточки при любой длине названия.
 *
 * Задача 44 (решения владельца 31 декабря): ряд кнопок — как на `b31`
 * (`.sp-acts`): корзина или подпись статуса — на всю оставшуюся ширину,
 * сердце — круглая кнопка-значок 44 × 44, промежуток 8 px; прежнее «по
 * половине ширины» отменено. Подпись статуса — 44, вровень с сердцем. При
 * наведении мышью карточка поднимается на 2 px с глубокой тенью — как
 * карточка панели (`b40`, `panel-card.tsx`); при «уменьшить движение» —
 * без подъёма. У категории, размера и цены высота строки — `normal`, как
 * на борде (`leading-[normal]`: `leading-normal` в Tailwind 4 — это 1.5).
 */
export function ProductCard({ product, priority = false }: ProductCardProps) {
    const t = useTranslations('shop.card');
    const format = useFormatter();
    const [side, setSide] = useState<Side>('front');
    const state = useCardState(product.status, product.reservedUntil);

    // В стор корзины — только поля `StoreProduct`, без даты брони и счётчиков.
    const storeProduct: StoreProduct = {
        id: product.id,
        title: product.title,
        price: product.price,
        thumbnailFront: product.thumbnailFront,
        size: product.size,
        slug: product.slug,
        status: product.status,
    };

    // Уведомления `b28` (задача 27): положить — зелёный знак, убрать —
    // нейтральный серый, не красная тревога.
    const toasts = useShopToasts();
    const { isInCart, isFavorite, toggleCart, toggleFavorite } =
        useProductActions(storeProduct, {
            onToggleCart: next =>
                toasts.cartToggled(next.isInCart, product.title),
            onToggleFavorite: next => toasts.favoriteToggled(next.isFavorite),
        });

    const gone = state.kind !== 'available';
    const badge =
        state.kind === 'sold'
            ? { text: t('sold'), tone: 'sold' as const }
            : state.kind === 'reserved'
              ? { text: t('reserved'), tone: 'hold' as const }
              : null;

    // Пояс — браузера: в клиентских компонентах `next-intl` наследует пояс
    // сервера (UTC). Время есть только после загрузки (`useCardState`).
    const status =
        state.kind === 'sold'
            ? t('sold')
            : state.kind === 'reserved'
              ? state.until
                  ? t('reservedUntil', {
                        time: holdTime(
                            format,
                            state.until,
                            Intl.DateTimeFormat().resolvedOptions().timeZone
                        ),
                    })
                  : t('reserved')
              : null;

    return (
        <article className="group/card flex h-full w-full flex-col overflow-hidden rounded-2xl shadow-[var(--g-shade)] transition-[translate,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_14px_38px_-12px_rgba(69,42,8,0.3)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
            <CardPhoto
                href={`/product/${product.slug}`}
                title={product.title}
                front={product.thumbnailFront}
                back={product.thumbnailBack}
                side={side}
                onFlip={() => setSide(s => (s === 'front' ? 'back' : 'front'))}
                gone={gone}
                badge={badge}
                priority={priority}
            />

            <div className="glass relative z-10 -mt-7 flex grow flex-col gap-3.5 rounded-t-xl rounded-b-none border-b-0 px-4 pt-4 pb-3.5">
                <div className="flex items-end justify-between gap-3 max-sm:flex-col max-sm:items-start max-sm:gap-2">
                    <div className="min-w-0">
                        {product.category?.name && (
                            <span className="mb-1.25 block text-[10.5px] leading-[normal] tracking-[0.16em] text-t-3 uppercase">
                                {product.category.name}
                            </span>
                        )}
                        <h3 className="font-jane text-[15px] leading-[1.3] tracking-[0.02em] text-t-1">
                            {product.title}
                        </h3>
                        <p className="mt-1.5 text-xs leading-[normal] text-t-3">
                            {t('size', { size: product.size })}
                        </p>
                    </div>
                    <span className="num text-[19px] leading-[normal] font-bold whitespace-nowrap text-t-1 max-sm:self-end">
                        {format.number(product.price / 100, {
                            style: 'currency',
                            currency: 'EUR',
                            minimumFractionDigits: 0,
                            maximumFractionDigits: 2,
                        })}
                    </span>
                </div>

                <div className="mt-auto flex gap-2">
                    {status === null ? (
                        <Button
                            variant={isInCart ? 'outline' : 'default'}
                            aria-pressed={isInCart}
                            onClick={() => toggleCart()}
                            className="min-w-0 flex-1"
                        >
                            {isInCart ? t('inCart') : t('addToCart')}
                        </Button>
                    ) : (
                        <span
                            data-testid="card-status"
                            className={cn(
                                'inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg border px-2 text-center font-jane text-xs tracking-widest uppercase',
                                state.kind === 'reserved'
                                    ? 'border-acc/36 bg-acc/14 text-acc-text'
                                    : 'border-danger-line bg-danger-soft text-danger'
                            )}
                        >
                            {status}
                        </span>
                    )}

                    <Button
                        variant={isFavorite ? 'default' : 'outline'}
                        size="icon"
                        aria-pressed={isFavorite}
                        aria-label={
                            isFavorite ? t('favoriteRemove') : t('favoriteAdd')
                        }
                        onClick={() => toggleFavorite()}
                    >
                        <Heart
                            className="size-4.75"
                            strokeWidth={1.8}
                            fill={isFavorite ? 'currentColor' : 'none'}
                        />
                    </Button>
                </div>
            </div>
        </article>
    );
}
