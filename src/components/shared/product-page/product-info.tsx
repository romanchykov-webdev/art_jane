'use client';

import { ArrowUpRight, Ban, Clock, Heart } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { ProductStatus } from '@/generated/prisma';
import { useProductActions } from '@/hooks/use-product-actions';
import { useShopToasts } from '@/hooks/use-shop-toasts';
import { SIMILAR_ID, getProductPageActions } from '@/lib/product-page-actions';
import { SOCIAL_NAMES, type SocialLinkRow } from '@/lib/social-links';
import { cn } from '@/lib/utils';
import { StoreProduct } from '@/types/product';

export interface ProductInfoData {
    id: string;
    title: string;
    slug: string;
    thumbnailFront: string;
    price: number;
    description: string | null;
    size: string;
    status: ProductStatus;
    category?: {
        name: string;
    } | null;
    /** «В соцсетях» (задача 38): в порядке добавления, адреса проверены. */
    socialLinks: SocialLinkRow[];
}

interface ProductInfoProps {
    product: ProductInfoData;
    /** Есть ли блок «Похожие вещи» — от этого зависит переход к нему. */
    hasSimilar: boolean;
}

/**
 * Правая колонка страницы вещи (листы `b29`, `b30`): категория, название,
 * цена, описание, характеристики и под ними — кнопки или плашка.
 *
 * В продаже — главная «В корзину» (56) и стеклянный квадрат с сердцем той
 * же высоты. Продана и забронирована — вместо кнопки плашка с объяснением,
 * сердце остаётся рабочим: закладка — не покупка. «Хочу такую же» и
 * «Задать вопрос» — шаг К8, здесь их нет.
 *
 * Строка «В соцсетях» (задача 38) — под «Тиражом»: имена сетей ссылками
 * в новой вкладке со стрелкой, как в футере; плеер не встраивается (куки
 * сетей, баннера согласия нет). Без ссылок строки нет, у проданной — есть.
 */
export function ProductInfo({ product, hasSimilar }: ProductInfoProps) {
    const t = useTranslations('product');
    const format = useFormatter();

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

    const actions = getProductPageActions(product.status, hasSimilar);

    const heart = (
        <Button
            variant={isFavorite ? 'default' : 'outline'}
            size="icon-cta"
            aria-pressed={isFavorite}
            aria-label={isFavorite ? t('favoriteRemove') : t('favoriteAdd')}
            onClick={() => toggleFavorite()}
            className={cn(!isFavorite && 'glass')}
        >
            <Heart
                className="size-5.5"
                strokeWidth={1.8}
                fill={isFavorite ? 'currentColor' : 'none'}
            />
        </Button>
    );

    const bold = (chunks: React.ReactNode) => (
        <b className="font-semibold text-t-1">{chunks}</b>
    );

    return (
        <div data-testid="product-info" className="flex min-w-0 flex-col">
            {product.category && (
                <span className="mb-4 block text-[13px] tracking-[0.16em] text-t-3 uppercase">
                    {product.category.name}
                </span>
            )}

            <h1 className="mb-6 font-jane text-[30px] leading-[1.12] tracking-[0.02em] text-balance text-t-1 uppercase sm:text-[40px] sm:leading-[1.02] lg:text-6xl lg:leading-[1.02]">
                {product.title}
            </h1>

            <div className="num mb-6 text-2xl font-bold text-t-1 sm:mb-8 sm:text-[26px] lg:text-3xl">
                {format.number(product.price / 100, {
                    style: 'currency',
                    currency: 'EUR',
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 2,
                })}
            </div>

            <p
                className={cn(
                    'mb-9 text-[15px] leading-[1.7] text-t-2 sm:text-[15.5px] lg:mb-12 lg:text-[17px]',
                    !product.description && 'italic'
                )}
            >
                {product.description || t('descriptionMissing')}
            </p>

            <dl className="mb-8 flex flex-col gap-3.5 border-t border-well-line py-5.5">
                <Spec label={t('specs.size')} value={product.size} />
                <Spec
                    label={t('specs.edition')}
                    value={t('specs.editionUnique')}
                />
                {product.socialLinks.length > 0 && (
                    <div
                        data-testid="product-social"
                        className="flex items-start justify-between gap-4 text-[13px] tracking-[0.1em] uppercase"
                    >
                        <dt className="flex-none leading-6 whitespace-nowrap text-t-3">
                            {t('specs.social')}
                        </dt>
                        <dd className="flex min-w-0 flex-wrap justify-end gap-x-3.5 gap-y-1.5 text-base leading-6 font-semibold tracking-[0.04em] text-t-1 normal-case">
                            {product.socialLinks.map(link => (
                                <a
                                    key={link.network}
                                    href={link.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 whitespace-nowrap underline decoration-well-line underline-offset-5 outline-none hover:decoration-current focus-visible:rounded-sm focus-visible:shadow-(--focus-ring)"
                                >
                                    {SOCIAL_NAMES[link.network]}
                                    <span className="sr-only">
                                        {`, ${t('specs.newTab')}`}
                                    </span>
                                    <ArrowUpRight
                                        aria-hidden="true"
                                        className="size-3 shrink-0 text-t-3"
                                        strokeWidth={2.2}
                                    />
                                </a>
                            ))}
                        </dd>
                    </div>
                )}
            </dl>

            {actions.kind === 'buy' ? (
                <div className="flex gap-3">
                    <Button
                        variant={isInCart ? 'outline' : 'default'}
                        size="cta"
                        aria-pressed={isInCart}
                        onClick={() => toggleCart()}
                        className="flex-1"
                    >
                        {isInCart ? t('inCart') : t('addToCart')}
                    </Button>
                    {heart}
                </div>
            ) : (
                <div
                    data-testid="product-gone"
                    className="glass flex items-start gap-3.5 rounded-xl px-5.5 py-5"
                >
                    {actions.tone === 'sold' ? (
                        <Ban
                            aria-hidden
                            className="mt-0.5 size-5 flex-none text-danger"
                        />
                    ) : (
                        <Clock
                            aria-hidden
                            className="mt-0.5 size-5 flex-none text-acc-text"
                        />
                    )}
                    <div className="min-w-0">
                        <p className="mb-3.5 text-sm leading-[1.6] text-t-2">
                            {actions.tone === 'hold'
                                ? t.rich('held', { b: bold })
                                : actions.similar
                                  ? t.rich('soldSimilar', { b: bold })
                                  : t.rich('sold', { b: bold })}
                        </p>
                        <div className="flex gap-3">{heart}</div>
                        {actions.similar && (
                            <div className="mt-3">
                                <a
                                    href={`#${SIMILAR_ID}`}
                                    className="ds-tlink justify-start text-[12.5px] text-acc-text"
                                >
                                    {t('toSimilar')}
                                </a>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

function Spec({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex items-center justify-between gap-4 text-[13px] tracking-[0.1em] uppercase">
            <dt className="text-t-3">{label}</dt>
            <dd className="text-right text-base font-semibold tracking-[0.04em] text-t-1 normal-case">
                {value}
            </dd>
        </div>
    );
}
