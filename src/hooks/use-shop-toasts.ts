'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

/**
 * Уведомления корзины и избранного (лист `b28`, задача 27) — одни на
 * карточку, страницу товара и шторки.
 *
 * Положить — `success` (зелёный знак). Убрать — `info`, нейтральный серый
 * знак: человек сам нажал «убрать», всё сработало, тревоги нет (решение
 * 24 сентября). Ошибки сервера показывает стор (`use-shop-store.ts`).
 */
export function useShopToasts() {
    const t = useTranslations('common.toast');

    return {
        cartToggled: (inCart: boolean, title: string) =>
            inCart
                ? toast.success(t('addedToCart', { title }))
                : toast.info(t('removedFromCart')),
        favoriteToggled: (isFavorite: boolean) =>
            isFavorite
                ? toast.success(t('addedToFavorites'))
                : toast.info(t('removedFromFavorites')),
    };
}
