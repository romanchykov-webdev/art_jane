import type { PrismaClient } from '@/generated/prisma';
import { productCardSelect } from '@/lib/product-card-select';
import type { ProductCardData } from '@/types/product';

import { releasedWhere } from './released';

export const SIMILAR_LIMIT = 4;

/**
 * «Похожие вещи» на странице вещи (задача 26, решение владельца
 * 13 декабря): до четырёх вещей в продаже — сначала из той же категории,
 * остаток добирается из других; внутри каждой группы порядок случайный.
 *
 * `COALESCE(… , false)`: у вещи без категории сравнение даёт `NULL`, а
 * `NULL` при `DESC` встаёт первым — такие вещи обогнали бы свою категорию.
 *
 * Только вышедшие (задача 36): условие `"publishedAt" <= now` в сыром
 * запросе — то же правило, что `releasedWhere`, и оно повторено в
 * `findMany` ниже на случай, если вещь отложили между двумя запросами.
 */
export async function getSimilarProducts(
    db: Pick<PrismaClient, 'product' | '$queryRaw'>,
    product: { id: string; categoryId: string | null },
    now: Date
): Promise<ProductCardData[]> {
    const rows = await db.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Product"
        WHERE status = 'AVAILABLE'
          AND "publishedAt" <= ${now}
          AND id != ${product.id}
        ORDER BY COALESCE("categoryId" = ${product.categoryId}, false) DESC,
                 RANDOM()
        LIMIT ${SIMILAR_LIMIT};
    `;
    if (rows.length === 0) return [];

    const ids = rows.map(row => row.id);
    const products = await db.product.findMany({
        where: { id: { in: ids }, ...releasedWhere(now) },
        select: productCardSelect,
    });

    // `findMany` порядок `in` не хранит — вернуть порядок запроса.
    const byId = new Map(products.map(p => [p.id, p]));
    return ids.flatMap(id => byId.get(id) ?? []);
}
