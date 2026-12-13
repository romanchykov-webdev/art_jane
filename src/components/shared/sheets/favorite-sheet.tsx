'use client';

import { Heart } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { useShopStore } from '@/components/shop-store-provider';
import { buttonVariants } from '@/components/ui/button';
import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetTrigger,
} from '@/components/ui/sheet';
import { useShopToasts } from '@/hooks/use-shop-toasts';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { AddToCartButton } from '../cart/add-to-cart-button';
import { SheetEmpty, SheetHead } from './sheet-parts';
import { SheetItemCard } from './sheet-item-card';

interface FavoriteSheetProps {
    /** Кнопка, открывающая шторку: в шапке или на телефоне. */
    children: React.ReactNode;
    side?: 'left' | 'right';
}

/**
 * Шторка избранного (лист `b27`, задача 27) — близнец корзины. В строке
 * вещи в продаже — «В корзину»: вещь кладётся в корзину и остаётся в
 * избранном (сценарий 4, решение владельца 13 декабря). Проданная и
 * забронированная — бейдж статуса, положить нельзя. Внизу — «В каталог»
 * (решение владельца 13 декабря: в подвале, всегда, когда есть вещи).
 */
export function FavoriteSheet({
    children,
    side = 'right',
}: FavoriteSheetProps) {
    const t = useTranslations('shop.favorites');
    const toasts = useShopToasts();

    const favorites = useShopStore(state => state.favorites);
    const removeFromFavorites = useShopStore(
        state => state.removeFromFavorites
    );

    const toCatalog = (label: string, cta: boolean) => (
        <SheetClose asChild>
            <Link
                href="/shop"
                className={cn(
                    buttonVariants({
                        variant: 'outline',
                        size: cta ? 'cta' : 'default',
                    }),
                    !cta && 'px-6 font-jane'
                )}
            >
                {label}
            </Link>
        </SheetClose>
    );

    return (
        <Sheet>
            <SheetTrigger asChild>{children}</SheetTrigger>

            <SheetContent
                side={side}
                className="flex flex-col gap-0 max-sm:p-4.5"
            >
                <SheetHead
                    icon={<Heart strokeWidth={1.9} />}
                    title={t('title')}
                    count={favorites.length}
                />

                {favorites.length === 0 ? (
                    <SheetEmpty
                        icon={<Heart strokeWidth={1.5} />}
                        text={t('empty')}
                        action={toCatalog(t('browse'), false)}
                    />
                ) : (
                    <>
                        <ul className="-mr-2 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto py-5 pr-2">
                            {favorites.map(item => (
                                <SheetItemCard
                                    as="li"
                                    key={item.id}
                                    item={item}
                                    removeLabel={t('remove')}
                                    onRemove={() => {
                                        removeFromFavorites(item.id).catch(
                                            () => {}
                                        );
                                        toasts.favoriteToggled(false);
                                    }}
                                    actionSlot={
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
                                    }
                                />
                            ))}
                        </ul>

                        <div className="border-t border-well-line pt-4.5">
                            {toCatalog(t('toCatalog'), true)}
                        </div>
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}
