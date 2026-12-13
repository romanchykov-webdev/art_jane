import type { ProductStatus } from '@/generated/prisma';

/** Якорь блока «Похожие вещи» — переход из плашки проданной. */
export const SIMILAR_ID = 'similar';

/**
 * Что стоит на странице вещи под характеристиками (задача 26, листы `b29`,
 * `b30`).
 *
 * - В продаже — «В корзину» и сердце.
 * - Продана — плашка «Эта вещь продана…» и переход к похожим вещам, но
 *   только если они есть: кнопка не ведёт в пустоту (сценарий 3).
 * - Забронирована — плашка о брони, без перехода к похожим: бронь может
 *   спасть, и на `b30` такой кнопки нет.
 *
 * Сердце работает во всех трёх: закладка — не покупка.
 */
export type ProductPageActions =
    | { kind: 'buy' }
    | { kind: 'gone'; tone: 'sold' | 'hold'; similar: boolean };

export function getProductPageActions(
    status: ProductStatus,
    hasSimilar: boolean
): ProductPageActions {
    switch (status) {
        case 'AVAILABLE':
            return { kind: 'buy' };
        case 'SOLD':
            return { kind: 'gone', tone: 'sold', similar: hasSimilar };
        case 'RESERVED':
            return { kind: 'gone', tone: 'hold', similar: false };
    }
}
