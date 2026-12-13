import { prisma } from '@/lib/prisma';
import { productCardSelect } from '@/lib/product-card-select';
import type { ProductCardData } from '@/types/product';

export const SIMILAR_LIMIT = 4;

/**
 * «Похожие вещи» на странице вещи (задача 26, решение владельца
 * 13 декабря): до четырёх вещей в продаже — сначала из той же категории,
 * остаток добирается из других; внутри каждой группы порядок случайный.
 *
 * `COALESCE(… , false)`: у вещи без категории сравнение даёт `NULL`, а
 * `NULL` при `DESC` встаёт первым — такие вещи обогнали бы свою категорию.
 */
export async function getSimilarProducts(product: {
    id: string;
    categoryId: string | null;
}): Promise<ProductCardData[]> {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Product"
        WHERE status = 'AVAILABLE'
          AND id != ${product.id}
        ORDER BY COALESCE("categoryId" = ${product.categoryId}, false) DESC,
                 RANDOM()
        LIMIT ${SIMILAR_LIMIT};
    `;
    if (rows.length === 0) return [];

    const ids = rows.map(row => row.id);
    const products = await prisma.product.findMany({
        where: { id: { in: ids } },
        select: productCardSelect,
    });

    // `findMany` порядок `in` не хранит — вернуть порядок запроса.
    const byId = new Map(products.map(p => [p.id, p]));
    return ids.flatMap(id => byId.get(id) ?? []);
}
