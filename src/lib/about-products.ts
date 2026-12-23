import type { PrismaClient } from '@/generated/prisma';
import { productCardSelect } from '@/lib/product-card-select';
import type { ProductCardData } from '@/types/product';

import { releasedWhere } from './released';

/**
 * Вещи, о которых рассказывает «О художнице» (лист `b49`, задача 33):
 * Guardian Cat — её роспись показана по шагам, а фото вещи стоит в
 * знакомстве; Il Mio Mondo — надпись со спины. Адреса — из сида
 * (`prisma/seed.ts`, `toSlug` от названия).
 */
export const STORY_SLUGS = {
    guardianCat: 'distressed-t-shirt-guardian-cat',
    ilMioMondo: 'longsleeve-il-mio-mondo',
} as const;

/**
 * Карточки по адресам, в порядке адресов. Удалённой или ещё не вышедшей
 * вещи (задача 36) просто нет в ответе: страница не падает, а блок без
 * вещей скрывается целиком.
 */
export async function findStoryProducts(
    db: Pick<PrismaClient, 'product'>,
    slugs: readonly string[],
    now: Date
): Promise<ProductCardData[]> {
    const rows = await db.product.findMany({
        where: { slug: { in: [...slugs] }, ...releasedWhere(now) },
        select: productCardSelect,
    });
    const bySlug = new Map(rows.map(row => [row.slug, row]));

    return slugs.flatMap(slug => {
        const row = bySlug.get(slug);
        return row ? [row] : [];
    });
}
