'use client';

import { SheetItemCard } from '@/components/shared/sheets/sheet-item-card';
import { StoreProduct } from '@/types/product';
import { useTranslations } from 'next-intl';
import { AddToCartButton } from '../cart/add-to-cart-button';

interface ProfileItemCardProps {
    item: StoreProduct;
    type: 'favorite' | 'cart';

    onRemove: () => void;
}

export function ProfileItemCard({
    item,
    type,
    onRemove,
}: ProfileItemCardProps) {
    // Строка — общая со шторками (задача 27); профиль целиком — К5.
    const tCart = useTranslations('cart');
    const tFav = useTranslations('shop.favorites');

    return (
        <SheetItemCard
            item={item}
            onRemove={onRemove}
            removeLabel={type === 'favorite' ? tFav('remove') : tCart('remove')}
            actionSlot={
                type === 'favorite' ? (
                    <AddToCartButton product={item} />
                ) : undefined
            }
        />
    );
}
