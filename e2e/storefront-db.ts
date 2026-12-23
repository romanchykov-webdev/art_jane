import { randomBytes } from 'node:crypto';

import { PHOTOS } from '../prisma/seed-data';
import { withPrisma } from './buyer-db';

/**
 * Свои вещи для спеков витрины (задача 25): сид кладёт только вещи «в
 * продаже», а сценариям нужны проданная и две брони — живая и истёкшая.
 *
 * Каждый спек заводит отдельную категорию `e2e-<случайное>` с четырьмя
 * вещами и удаляет её за собой. Четыре — нарочно: секция главной с ними
 * не показывает «Показать все» (сценарий 5). Корзина и избранное уходят
 * вместе с вещами каскадом схемы. Если прогон оборвался, хвост убирает
 * `deleteStaleStorefronts` в начале следующего.
 */

export const STOREFRONT_SLUG_PREFIX = 'e2e-';

export interface Storefront {
    category: { slug: string; name: string };
    titles: {
        available: string;
        sold: string;
        held: string;
        stale: string;
    };
    /** Адреса страниц вещей — для спеков страницы товара (задача 26). */
    slugs: {
        available: string;
        sold: string;
        held: string;
        stale: string;
    };
    /** Окончание живой брони — для сверки времени на карточке. */
    heldUntil: Date;
}

export function createStorefront(): Promise<Storefront> {
    const id = randomBytes(3).toString('hex');
    const slug = `${STOREFRONT_SLUG_PREFIX}${id}`;
    const name = `E2E ${id}`;

    // Секунды и миллисекунды — нулём: карточка показывает часы и минуты.
    const heldUntil = new Date(Date.now() + 2 * 60 * 60 * 1000);
    heldUntil.setUTCSeconds(0, 0);
    const expired = new Date(Date.now() - 5 * 60 * 1000);

    const titles = {
        available: `${name} В продаже`,
        // Длинное — сценарий 6 задачи 26: в каталоге на 1440 название
        // займёт три строки, а соседнее «В продаже» — одну.
        sold: `${name} Продана — длинное название вещи, которое в карточке каталога займёт три строки`,
        held: `${name} Бронь`,
        stale: `${name} Бронь истекла`,
    };

    const slugs = {
        available: `${slug}-available`,
        sold: `${slug}-sold`,
        held: `${slug}-held`,
        stale: `${slug}-stale`,
    };

    // Время создания и выхода — с шагом в секунду: витрина сортирует по
    // дате выхода (задача 36), и порядок «в продаже, продана, бронь,
    // истёкшая» становится твёрдым. Первые три — один ряд каталога на 1440
    // (сценарий 6 задачи 26). Дату выхода — явно и в прошлом: часы базы
    // спешат, и `DEFAULT now()` дал бы всем четырём одно «сейчас» — порядок
    // случайный, а первые доли секунды вещь ещё «не вышла».
    const start = Date.now() - 60_000;
    const created = (i: number) => new Date(start - i * 1000);

    return withPrisma(async prisma => {
        const category = await prisma.category.create({
            data: { slug, name },
        });

        const base = {
            description: 'Вещь для e2e-теста витрины.',
            price: 15000,
            size: 'M (Unisex)',
            thumbnailFront: PHOTOS.woman.front,
            thumbnailBack: PHOTOS.woman.back,
            sequenceFolder: 'sequence',
            categoryId: category.id,
        };

        await prisma.product.createMany({
            data: [
                {
                    ...base,
                    title: titles.available,
                    slug: slugs.available,
                    createdAt: created(0),
                    publishedAt: created(0),
                    status: 'AVAILABLE',
                },
                {
                    ...base,
                    title: titles.sold,
                    slug: slugs.sold,
                    createdAt: created(1),
                    publishedAt: created(1),
                    status: 'SOLD',
                },
                {
                    ...base,
                    title: titles.held,
                    slug: slugs.held,
                    createdAt: created(2),
                    publishedAt: created(2),
                    status: 'RESERVED',
                    reservedUntil: heldUntil,
                },
                {
                    ...base,
                    title: titles.stale,
                    slug: slugs.stale,
                    createdAt: created(3),
                    publishedAt: created(3),
                    status: 'RESERVED',
                    reservedUntil: expired,
                },
            ],
        });

        return { category: { slug, name }, titles, slugs, heldUntil };
    });
}

export function deleteStorefront(slug: string): Promise<void> {
    return withPrisma(async prisma => {
        await prisma.product.deleteMany({ where: { category: { slug } } });
        await prisma.category.deleteMany({ where: { slug } });
    });
}

/** Хвосты оборванных прогонов: категории старше часа. */
export function deleteStaleStorefronts(): Promise<void> {
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    return withPrisma(async prisma => {
        const where = {
            slug: { startsWith: STOREFRONT_SLUG_PREFIX },
            createdAt: { lt: hourAgo },
        };
        await prisma.product.deleteMany({ where: { category: where } });
        await prisma.category.deleteMany({ where });
    });
}
