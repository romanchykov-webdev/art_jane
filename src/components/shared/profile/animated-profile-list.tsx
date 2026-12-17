'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useFormatter, useTranslations } from 'next-intl';

import { AddToCartButton } from '@/components/shared/cart/add-to-cart-button';
import { CheckoutLinkLabel } from '@/components/shared/sheets/checkout-button';
import { SheetItemCard } from '@/components/shared/sheets/sheet-item-card';
import { useShopStore } from '@/components/shop-store-provider';
import { buttonVariants } from '@/components/ui/button';
import { useShopToasts } from '@/hooks/use-shop-toasts';
import { Link } from '@/i18n/navigation';
import { cartTotal } from '@/lib/cart-total';
import { cn } from '@/lib/utils';
import { StoreProduct } from '@/types/product';

interface AnimatedProfileListProps {
    items: StoreProduct[];
    type: 'favorite' | 'cart';
}

/**
 * Список вкладки «Избранное» или «Корзина» (листы `b35`, `b36`). Строки —
 * `sheet-item-card` шторок, с теми же действиями и тостами: у избранного
 * «В корзину» (проданная и забронированная — бейдж статуса), у обеих —
 * «убрать». Сетка в две колонки, на телефоне — в одну.
 *
 * Под корзиной — полоса-ниша с итогом и «Оформить заказ» (`b36`,
 * `.pf-bar`), под избранным её нет: на оформлении лежит корзина, а не
 * избранное. Итог — `cartTotal`, та же функция, что в шторке.
 */
export function AnimatedProfileList({ items, type }: AnimatedProfileListProps) {
    const tCart = useTranslations('cart');
    const tFav = useTranslations('shop.favorites');
    const toasts = useShopToasts();

    const removeFromCart = useShopStore(state => state.removeFromCart);
    const removeFromFavorites = useShopStore(
        state => state.removeFromFavorites
    );

    const remove = (item: StoreProduct) => {
        // Ошибку сервера показывает стор — здесь только свой тост.
        if (type === 'favorite') {
            removeFromFavorites(item.id).catch(() => {});
            toasts.favoriteToggled(false);
        } else {
            removeFromCart(item.id).catch(() => {});
            toasts.cartToggled(false, item.title);
        }
    };

    return (
        <div>
            <ul className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <AnimatePresence mode="popLayout" initial={false}>
                    {items.map(item => (
                        <motion.li
                            key={item.id}
                            layout
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.85 }}
                            transition={{ duration: 0.25, ease: 'easeOut' }}
                            className="w-full"
                        >
                            <SheetItemCard
                                item={item}
                                onRemove={() => remove(item)}
                                removeLabel={
                                    type === 'favorite'
                                        ? tFav('remove')
                                        : tCart('remove')
                                }
                                actionSlot={
                                    type === 'favorite' ? (
                                        <AddToCartButton
                                            product={item}
                                            className="font-jane"
                                            onToggleCart={next =>
                                                toasts.cartToggled(
                                                    next.isInCart,
                                                    item.title
                                                )
                                            }
                                        />
                                    ) : undefined
                                }
                            />
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>

            {type === 'cart' && <CartBar items={items} />}
        </div>
    );
}

/**
 * Итог и «Оформить заказ» одной полосой: в колонке 1024 кнопка во всю
 * строку была бы нелепой. На телефоне полоса складывается, и кнопка снова
 * во всю ширину.
 */
function CartBar({ items }: { items: StoreProduct[] }) {
    const t = useTranslations('profile');
    const format = useFormatter();

    return (
        <div className="niche mt-7 flex flex-col items-stretch gap-4 rounded-2xl px-6 py-4.5 md:flex-row md:items-center md:justify-between md:gap-6">
            <div className="flex flex-col gap-0.75">
                <span className="text-xs tracking-widest text-t-3 uppercase">
                    {t('total')}
                </span>
                <span
                    data-testid="cart-total"
                    className="num text-[26px] font-bold text-t-1"
                >
                    {format.number(cartTotal(items) / 100, {
                        style: 'currency',
                        currency: 'EUR',
                        minimumFractionDigits: 0,
                        maximumFractionDigits: 2,
                    })}
                </span>
            </div>
            <Link
                href="/checkout"
                className={cn(
                    buttonVariants({ size: 'cta' }),
                    'md:w-auto md:px-8.5'
                )}
            >
                <CheckoutLinkLabel label={t('checkout')} />
            </Link>
        </div>
    );
}
