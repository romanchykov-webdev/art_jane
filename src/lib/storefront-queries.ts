import type { PrismaClient } from '@/generated/prisma';
import { SECTION_PREVIEW } from '@/lib/home-section';
import { mapToStoreProduct } from '@/lib/mappers';
import { productCardSelect } from '@/lib/product-card-select';
import type { StoreProduct } from '@/types/product';

import { releasedWhere } from './released';

/**
 * Запросы покупателя к вещам (задача 36, п. 2–3): каждый идёт через одно
 * правило «вещь вышла» (`releasedWhere`). Здесь собраны пути, которые
 * отдают вещи покупателю; страницы и экшены зовут их, а не пишут свой
 * `findMany`, — пропущенный путь и был бы утечкой отложенной вещи.
 *
 * Порядок витрины — по дате выхода, а не заведения: отложенная вещь при
 * выходе встаёт сверху своей категории (`b42`: «новое идёт первым»). На
 * главной и в «Показать ещё» статус по-прежнему первым.
 */

type Db = Pick<PrismaClient, 'category' | 'product' | 'cartItem' | 'favorite'>;

/** Главная и «Показать ещё»: непроданное сверху, внутри — новое первым. */
export const SECTION_ORDER = [
    { status: 'asc' },
    { publishedAt: 'desc' },
] as const;

/**
 * Главная: категории по алфавиту (пустые тоже), в каждой — первые
 * `SECTION_PREVIEW` вышедших вещей и счётчик вышедших.
 */
export function loadHomeCategories(db: Db, now: Date) {
    const released = releasedWhere(now);
    return db.category.findMany({
        orderBy: { name: 'asc' },
        select: {
            id: true,
            name: true,
            slug: true,
            _count: { select: { products: { where: released } } },
            products: {
                where: released,
                orderBy: [...SECTION_ORDER],
                take: SECTION_PREVIEW,
                select: productCardSelect,
            },
        },
    });
}

/** Каталог: все категории для пилюль и вышедшие вещи — все или одной категории. */
export async function loadCatalog(
    db: Db,
    categorySlug: string | undefined,
    now: Date
) {
    const [categories, products] = await Promise.all([
        db.category.findMany({ orderBy: { name: 'asc' } }),
        db.product.findMany({
            where: {
                ...releasedWhere(now),
                ...(categorySlug && { category: { slug: categorySlug } }),
            },
            orderBy: { publishedAt: 'desc' },
            select: productCardSelect,
        }),
    ]);
    return { categories, products };
}

/** «Показать ещё» в секции главной. */
export function loadMoreInCategory(
    db: Db,
    categoryId: string,
    skip: number,
    take: number,
    now: Date
) {
    return db.product.findMany({
        where: { categoryId, ...releasedWhere(now) },
        skip,
        take,
        orderBy: [...SECTION_ORDER],
        select: productCardSelect,
    });
}

/** Страница вещи; не вышла или нет такой — `null` (страница отдаёт 404). */
export function findStorefrontProduct(db: Db, slug: string, now: Date) {
    return db.product.findFirst({
        where: { slug, ...releasedWhere(now) },
        select: {
            id: true,
            title: true,
            price: true,
            description: true,
            size: true,
            status: true,
            categoryId: true,
            thumbnailFront: true,
            thumbnailBack: true,
            sequenceFolder: true,
            sequenceFrameCount: true,
            category: { select: { name: true } },
            // «В соцсетях» (задача 38): порядок добавления, у проданной тоже.
            socialLinks: {
                orderBy: { position: 'asc' },
                select: { network: true, url: true },
            },
        },
    });
}

/** Чьи корзина и избранное: вошедший — по учётной записи, гость — по куке. */
export type ShopOwner = { userId: string } | { guestId: string };

/**
 * Корзина и избранное — шторки, слияние гостевых при входе. Невышедшие
 * вещи не видны, но их записи остаются: с выходом вещь вернётся.
 */
export async function loadShopLists(
    db: Db,
    owner: ShopOwner,
    now: Date
): Promise<{ cart: StoreProduct[]; favorites: StoreProduct[] }> {
    const where = { ...owner, product: releasedWhere(now) };
    const [cart, favorites] = await Promise.all([
        db.cartItem.findMany({
            where,
            include: { product: true },
            orderBy: { createdAt: 'asc' },
        }),
        db.favorite.findMany({
            where,
            include: { product: true },
            orderBy: { createdAt: 'desc' },
        }),
    ]);
    return {
        cart: cart.map(mapToStoreProduct),
        favorites: favorites.map(mapToStoreProduct),
    };
}

/** Корзина на странице оформления — только вышедшее. */
export async function loadCheckoutCart(
    db: Db,
    userId: string,
    now: Date
): Promise<StoreProduct[]> {
    const rows = await db.cartItem.findMany({
        where: { userId, product: releasedWhere(now) },
        include: { product: true },
        orderBy: { createdAt: 'asc' },
    });
    return rows.map(mapToStoreProduct);
}

/** «В корзину» и «в избранное»: вещь есть и вышла. */
export async function isProductReleased(
    db: Db,
    id: string,
    now: Date
): Promise<boolean> {
    const found = await db.product.findFirst({
        where: { id, ...releasedWhere(now) },
        select: { id: true },
    });
    return found !== null;
}

/**
 * Адрес занят вещью, которая ещё не вышла. Её страница — общая «Страницы
 * нет», а не «Вещи больше нет» (решение владельца 23 декабря): та про
 * проданную и снятую, а эта вещь ещё будет.
 */
export async function isScheduledSlug(
    db: Db,
    slug: string,
    now: Date
): Promise<boolean> {
    const found = await db.product.findFirst({
        where: { slug, NOT: releasedWhere(now) },
        select: { id: true },
    });
    return found !== null;
}

/** Оформление: какие из присланных вещей ещё не вышли. */
export async function hiddenProductIds(
    db: Db,
    ids: string[],
    now: Date
): Promise<string[]> {
    if (ids.length === 0) return [];
    const rows = await db.product.findMany({
        where: { id: { in: ids }, NOT: releasedWhere(now) },
        select: { id: true },
    });
    const hidden = new Set(rows.map(row => row.id));
    return ids.filter(id => hidden.has(id));
}
