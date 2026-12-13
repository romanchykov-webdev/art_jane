'use client';

import { useTranslations } from 'next-intl';
import React from 'react';

import { Button } from '@/components/ui/button';
import { useProductActions } from '@/hooks/use-product-actions';
import { cn } from '@/lib/utils';
import { StoreProduct } from '@/types/product';

interface AddToCartButtonProps
    extends Omit<
        React.ComponentProps<typeof Button>,
        'onClick' | 'children' | 'variant'
    > {
    product: StoreProduct;
    isInsideLink?: boolean | undefined;
    onToggleCart?: ((next: { isInCart: boolean }) => void) | undefined;
}

/**
 * «В корзину» в строке шторки избранного (лист `b27`, задача 27) — та же
 * кнопка, что в карточке: основная 44, положенная — «В корзине» контуром,
 * повторное нажатие убирает. Вещь при этом остаётся в избранном: сердце —
 * закладка, а не список покупок (сценарий 4).
 *
 * Проданная и забронированная — бейдж статуса вместо кнопки: положить
 * такую вещь нельзя. Ею же пользуется профиль — он переделывается в К5.
 */
export function AddToCartButton({
    product,
    isInsideLink,
    onToggleCart,
    className,
    ...props
}: AddToCartButtonProps) {
    const t = useTranslations('shop.card');
    const { isInCart, isAvailable, toggleCart } = useProductActions(product, {
        isInsideLink,
        onToggleCart,
    });

    if (!isAvailable) {
        const sold = product.status === 'SOLD';
        return (
            <span
                className={cn(
                    'ds-badge',
                    sold ? 'ds-badge--sold' : 'ds-badge--hold'
                )}
            >
                {sold ? t('sold') : t('reserved')}
            </span>
        );
    }

    return (
        <Button
            variant={isInCart ? 'outline' : 'default'}
            aria-pressed={isInCart}
            onClick={toggleCart}
            className={className}
            {...props}
        >
            {isInCart ? t('inCart') : t('addToCart')}
        </Button>
    );
}
