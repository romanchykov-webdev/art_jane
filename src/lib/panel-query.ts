import type { PrismaClient } from '@/generated/prisma';

import type { PanelCategory, PanelItem } from './panel-items';

/**
 * Все вещи и категории для «Вещей» панели — одним заходом (задача 34):
 * вещей десятки, фильтр, поиск и «Показать все» работают по уже
 * загруженному. Подвал карточки — живой счёт строк `Favorite` и
 * `CartItem` через `_count`, сломанный `favoriteCount` не читается.
 * Категории — по алфавиту, как на главной; пустые тоже.
 */
export async function loadPanelItems(
    db: Pick<PrismaClient, 'category' | 'product'>
): Promise<{ categories: PanelCategory[]; items: PanelItem[] }> {
    const [categories, rows] = await Promise.all([
        db.category.findMany({
            orderBy: { name: 'asc' },
            select: { id: true, name: true, slug: true },
        }),
        db.product.findMany({
            select: {
                id: true,
                title: true,
                slug: true,
                price: true,
                status: true,
                reservedUntil: true,
                thumbnailFront: true,
                thumbnailBack: true,
                size: true,
                categoryId: true,
                createdAt: true,
                sequenceFolder: true,
                _count: { select: { favorites: true, cartItems: true } },
            },
        }),
    ]);

    const items = rows.map(({ _count, sequenceFolder, ...row }) => ({
        ...row,
        favorites: _count.favorites,
        carts: _count.cartItems,
        has360: sequenceFolder.trim() !== '',
    }));

    return { categories, items };
}
