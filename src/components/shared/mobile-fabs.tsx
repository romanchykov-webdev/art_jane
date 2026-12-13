'use client';

import { Heart, ShoppingCart } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { useShopStore } from '@/components/shop-store-provider';
import { useHasMounted } from '@/hooks/use-has-mounted';
import { cn } from '@/lib/utils';
import { CartSheet } from './sheets/cart-sheet';
import { FavoriteSheet } from './sheets/favorite-sheet';

// Адрес без языка: `/checkout`, а не `/ru/checkout`
import { usePathname } from '@/i18n/navigation';

/**
 * Кнопки корзины и избранного на телефоне (лист `b28`, задача 27). Есть
 * иерархия: корзина — то, ради чего пришли, она янтарная и плотная;
 * избранное — вспомогательное, оно стеклянное. Размер одинаковый — 56,
 * отступы от краёв симметричные — 18 (и над системной полосой снизу).
 * Число — в правом верхнем углу, а не поверх значка (решение владельца
 * 24 сентября).
 */
export function MobileFabs() {
    const pathname = usePathname();
    const t = useTranslations('common');
    const tCart = useTranslations('cart');
    const tFav = useTranslations('shop.favorites');

    const cartCount = useShopStore(state => state.cart.length);
    const favCount = useShopStore(state => state.favorites.length);

    // Защита от Hydration Error
    const isMounted = useHasMounted();

    // Скрываем на /checkout и всех вложенных (например /checkout/success)
    const isCheckout =
        pathname === '/checkout' || pathname.startsWith('/checkout/');
    if (isCheckout) return null;

    if (!isMounted || (cartCount === 0 && favCount === 0)) return null;

    const place =
        'fixed bottom-[calc(18px+env(safe-area-inset-bottom,0px))] z-50 animate-in fade-in slide-in-from-bottom-10 duration-300';
    const fab =
        'relative inline-flex size-14 items-center justify-center rounded-full outline-none focus-visible:shadow-(--focus-ring)';

    return (
        // md:hidden скрывает этот блок на планшете и компьютере
        <div className="md:hidden">
            {favCount > 0 && (
                <div className={cn(place, 'left-4.5')}>
                    <FavoriteSheet side="left">
                        <button
                            type="button"
                            aria-label={`${tFav('title')}, ${t('items', { count: favCount })}`}
                            className={cn(fab, 'glass rounded-full text-t-1')}
                        >
                            <Heart className="size-6" strokeWidth={1.8} />
                            <FabBadge count={favCount} />
                        </button>
                    </FavoriteSheet>
                </div>
            )}

            {cartCount > 0 && (
                <div className={cn(place, 'right-4.5')}>
                    <CartSheet>
                        <button
                            type="button"
                            aria-label={`${tCart('title')}, ${t('items', { count: cartCount })}`}
                            className={cn(
                                fab,
                                'bg-acc text-acc-on shadow-[0_6px_20px_rgba(245,158,11,0.36)]'
                            )}
                        >
                            <ShoppingCart
                                className="size-6"
                                strokeWidth={1.8}
                            />
                            <FabBadge count={cartCount} />
                        </button>
                    </CartSheet>
                </div>
            )}
        </div>
    );
}

/** Счётчик в углу кнопки: тёмная таблетка на светлой подложке. */
function FabBadge({ count }: { count: number }) {
    return (
        <span
            aria-hidden="true"
            className="num absolute -top-0.75 -right-0.75 inline-flex h-5.25 min-w-5.25 items-center justify-center rounded-full bg-t-1 px-1.5 text-[11px] font-bold text-sub-base"
        >
            {count}
        </span>
    );
}
