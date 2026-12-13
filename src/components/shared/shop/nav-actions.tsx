'use client';

import { Heart, ShoppingCart } from 'lucide-react';
import { AuthDialog } from '../auth/auth-dialog';
import { CartSheet } from '../sheets/cart-sheet';
import { FavoriteSheet } from '../sheets/favorite-sheet';

import { useShopStore } from '@/components/shop-store-provider';
import { useHasMounted } from '@/hooks/use-has-mounted';
import { useTranslations } from 'next-intl';
import { CountBadge } from '../count-badge';

export function NavActions() {
    const t = useTranslations('common');
    const tCart = useTranslations('cart');
    const tFav = useTranslations('shop.favorites');

    // 1. Данные из глобального стора
    const cart = useShopStore(state => state.cart);
    const favorites = useShopStore(state => state.favorites);

    // 2. Количество товаров
    const cartCount = cart.length;
    const favCount = favorites.length;

    // 3. Защита от Hydration Error
    const isMounted = useHasMounted();
    if (!isMounted) return null;
    return (
        <div className="ml-auto flex shrink-0 snap-end items-center gap-6 border-l border-acc/34 px-6">
            {/* 1. ЛОГИН */}
            <AuthDialog />

            {/* 2. ИЗБРАННОЕ  */}
            <FavoriteSheet side="right">
                <button
                    type="button"
                    aria-label={
                        favCount > 0
                            ? `${tFav('title')}, ${t('items', { count: favCount })}`
                            : tFav('title')
                    }
                    className={`hidden md:flex relative transition-colors duration-300 cursor-pointer ${
                        favCount > 0
                            ? 'text-acc-text'
                            : 'text-t-2 hover:text-acc-text'
                    }`}
                >
                    <Heart strokeWidth={1.5} className="w-5 h-5" />
                    {favCount > 0 && (
                        <span className="absolute -top-2 -right-2 bg-amber-500 text-black text-[10px] font-bold w-4 h-4 flex items-center justify-center rounded-full shadow-even-sm">
                            {favCount}
                        </span>
                    )}
                </button>
            </FavoriteSheet>
            {/* 3. КОРЗИНА  */}
            <CartSheet>
                <button
                    type="button"
                    aria-label={
                        cartCount > 0
                            ? `${tCart('title')}, ${t('items', { count: cartCount })}`
                            : tCart('title')
                    }
                    className={`hidden md:flex relative transition-colors duration-300 cursor-pointer ${
                        cartCount > 0
                            ? 'text-acc-text'
                            : 'text-t-2 hover:text-acc-text'
                    }`}
                >
                    <ShoppingCart strokeWidth={1.5} className="w-5 h-5" />
                    <CountBadge count={cartCount} />
                </button>
            </CartSheet>
        </div>
    );
}
