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
        sold: `${name} Продана`,
        held: `${name} Бронь`,
        stale: `${name} Бронь истекла`,
    };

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
            gallery: [PHOTOS.woman.front, PHOTOS.woman.back],
            sequenceFolder: 'sequence',
            categoryId: category.id,
        };

        await prisma.product.createMany({
            data: [
                {
                    ...base,
                    title: titles.available,
                    slug: `${slug}-available`,
                    status: 'AVAILABLE',
                },
                {
                    ...base,
                    title: titles.sold,
                    slug: `${slug}-sold`,
                    status: 'SOLD',
                },
                {
                    ...base,
                    title: titles.held,
                    slug: `${slug}-held`,
                    status: 'RESERVED',
                    reservedUntil: heldUntil,
                },
                {
                    ...base,
                    title: titles.stale,
                    slug: `${slug}-stale`,
                    status: 'RESERVED',
                    reservedUntil: expired,
                },
            ],
        });

        return { category: { slug, name }, titles, heldUntil };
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
