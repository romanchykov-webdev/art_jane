import 'dotenv/config';

import { randomBytes, randomUUID } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaClient } from '@/generated/prisma';

import { findStoryProducts } from './about-products';
import { getSimilarProducts } from './similar-products';
import {
    findStorefrontProduct,
    hiddenProductIds,
    isProductReleased,
    isScheduledSlug,
    loadCatalog,
    loadCheckoutCart,
    loadHomeCategories,
    loadMoreInCategory,
    loadShopLists,
} from './storefront-queries';

/**
 * Одно правило «вещь вышла» на всех путях покупателя (задача 36, п. 2–3,
 * сценарии 1–3) — на настоящей базе. Вещь с датой выхода в будущем для
 * покупателя не существует: её нет на главной (ни в секции, ни в
 * счётчике), в каталоге и «Показать ещё», в «Похожих» и «Вещах из
 * рассказа»; её страница — «Страницы нет»; в корзине и избранном её не
 * видно, но записи целы и возвращаются с выходом. Порядок витрины — по
 * дате выхода: вышедшая встаёт сверху своей категории.
 *
 * Данные — свои: категория `e2e-<случайное>`, две вещи, покупатель
 * `e2e-…@example.test` и гость. Всё убирается за собой.
 */
const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const tag = randomBytes(3).toString('hex');
const categorySlug = `e2e-${tag}`;
const slugs = { old: `e2e-${tag}-old`, soon: `e2e-${tag}-soon` };
const email = `e2e-${randomUUID()}@example.test`;
const guestId = randomUUID();

const HOUR = 3_600_000;
const ids = { category: '', old: '', soon: '', user: '' };

beforeAll(async () => {
    const now = Date.now();
    const category = await prisma.category.create({
        data: { slug: categorySlug, name: `E2E ${tag}` },
    });
    ids.category = category.id;
    const base = {
        description: 'Вещь для теста даты выхода.',
        price: 12000,
        size: 'M (Unisex)',
        thumbnailFront: 'https://example.test/front.webp',
        thumbnailBack: 'https://example.test/back.webp',
        sequenceFolder: '',
        sequenceFrameCount: 0,
        categoryId: category.id,
    };
    // Заведена позже, но выходит завтра: по дате заведения она была бы
    // первой, по дате выхода её нет вовсе.
    const old = await prisma.product.create({
        data: {
            ...base,
            title: `E2E ${tag} Вышла`,
            slug: slugs.old,
            createdAt: new Date(now - 3 * HOUR),
            publishedAt: new Date(now - 2 * HOUR),
        },
    });
    const soon = await prisma.product.create({
        data: {
            ...base,
            title: `E2E ${tag} Выйдет завтра`,
            slug: slugs.soon,
            createdAt: new Date(now - HOUR),
            publishedAt: new Date(now + 24 * HOUR),
        },
    });
    ids.old = old.id;
    ids.soon = soon.id;

    const user = await prisma.user.create({
        data: { name: 'E2E Buyer', email },
    });
    ids.user = user.id;
    for (const productId of [old.id, soon.id]) {
        await prisma.cartItem.create({ data: { productId, userId: user.id } });
        await prisma.favorite.create({ data: { productId, userId: user.id } });
    }
    await prisma.cartItem.create({ data: { productId: soon.id, guestId } });
    await prisma.favorite.create({ data: { productId: soon.id, guestId } });
});

afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await prisma.cartItem.deleteMany({ where: { guestId } });
    await prisma.favorite.deleteMany({ where: { guestId } });
    await prisma.product.deleteMany({
        where: { category: { slug: categorySlug } },
    });
    await prisma.category.deleteMany({ where: { slug: categorySlug } });
    await prisma.$disconnect();
});

async function ourHomeSection(now: Date) {
    const categories = await loadHomeCategories(prisma, now);
    const ours = categories.find(c => c.slug === categorySlug);
    expect(ours).toBeDefined();
    return ours!;
}

describe('сценарий 1: отложенной вещи для покупателя нет', () => {
    it('главная: ни в секции, ни в счётчике', async () => {
        const section = await ourHomeSection(new Date());
        expect(section.products.map(p => p.slug)).toEqual([slugs.old]);
        expect(section._count.products).toBe(1);
    });

    it('каталог: ни во «Всех», ни в категории', async () => {
        const now = new Date();
        const all = await loadCatalog(prisma, undefined, now);
        expect(all.products.map(p => p.slug)).not.toContain(slugs.soon);
        expect(all.products.map(p => p.slug)).toContain(slugs.old);

        const ours = await loadCatalog(prisma, categorySlug, now);
        expect(ours.products.map(p => p.slug)).toEqual([slugs.old]);
    });

    it('«Показать ещё» на главной', async () => {
        const more = await loadMoreInCategory(
            prisma,
            ids.category,
            0,
            50,
            new Date()
        );
        expect(more.map(p => p.slug)).toEqual([slugs.old]);
    });

    it('страница вещи — нет; вышедшая — есть', async () => {
        const now = new Date();
        await expect(
            findStorefrontProduct(prisma, slugs.soon, now)
        ).resolves.toBeNull();
        await expect(
            findStorefrontProduct(prisma, slugs.old, now)
        ).resolves.toMatchObject({ id: ids.old });
    });

    it('адрес отложенной — «Страницы нет», а не «Вещи больше нет»', async () => {
        // Задача 36, решение владельца 23 декабря: у невышедшей вещи — общая
        // заглушка, у удалённой (адреса нет) — заглушка вещи.
        const now = new Date();
        await expect(isScheduledSlug(prisma, slugs.soon, now)).resolves.toBe(
            true
        );
        await expect(isScheduledSlug(prisma, slugs.old, now)).resolves.toBe(
            false
        );
        await expect(
            isScheduledSlug(prisma, `e2e-${tag}-gone`, now)
        ).resolves.toBe(false);
    });

    it('«Похожие»: отложенной нет, даже из той же категории', async () => {
        for (let i = 0; i < 3; i++) {
            const similar = await getSimilarProducts(
                prisma,
                { id: ids.old, categoryId: ids.category },
                new Date()
            );
            expect(similar.map(p => p.id)).not.toContain(ids.soon);
        }
    });

    it('«Вещи из рассказа»', async () => {
        const story = await findStoryProducts(
            prisma,
            [slugs.soon, slugs.old],
            new Date()
        );
        expect(story.map(p => p.slug)).toEqual([slugs.old]);
    });
});

describe('сценарий 3: в корзине и избранном её не видно, записи целы', () => {
    it('вошедший: шторки и профиль', async () => {
        const lists = await loadShopLists(
            prisma,
            { userId: ids.user },
            new Date()
        );
        expect(lists.cart.map(p => p.id)).toEqual([ids.old]);
        expect(lists.favorites.map(p => p.id)).toEqual([ids.old]);
    });

    it('гость', async () => {
        const lists = await loadShopLists(prisma, { guestId }, new Date());
        expect(lists.cart).toEqual([]);
        expect(lists.favorites).toEqual([]);
    });

    it('страница оформления', async () => {
        const cart = await loadCheckoutCart(prisma, ids.user, new Date());
        expect(cart.map(p => p.id)).toEqual([ids.old]);
    });

    it('«в корзину» и «в избранное», оформление: вещь не вышла — отказ', async () => {
        const now = new Date();
        await expect(isProductReleased(prisma, ids.soon, now)).resolves.toBe(
            false
        );
        await expect(isProductReleased(prisma, ids.old, now)).resolves.toBe(
            true
        );
        await expect(
            isProductReleased(prisma, randomUUID(), now)
        ).resolves.toBe(false);
        await expect(
            hiddenProductIds(prisma, [ids.old, ids.soon], now)
        ).resolves.toEqual([ids.soon]);
    });

    it('записи в базе не тронуты', async () => {
        await expect(
            prisma.cartItem.count({ where: { productId: ids.soon } })
        ).resolves.toBe(2);
        await expect(
            prisma.favorite.count({ where: { productId: ids.soon } })
        ).resolves.toBe(2);
    });
});

describe('сценарий 2: дата наступила — вещь вышла без пересборки', () => {
    beforeAll(async () => {
        // Дата сдвинута в прошлое в базе — как будто наступила.
        await prisma.product.update({
            where: { id: ids.soon },
            data: { publishedAt: new Date(Date.now() - 60_000) },
        });
    });

    it('главная: первая среди доступных своей категории, счётчик 2', async () => {
        const section = await ourHomeSection(new Date());
        expect(section.products.map(p => p.slug)).toEqual([
            slugs.soon,
            slugs.old,
        ]);
        expect(section._count.products).toBe(2);
    });

    it('каталог: первая', async () => {
        const ours = await loadCatalog(prisma, categorySlug, new Date());
        expect(ours.products.map(p => p.slug)).toEqual([slugs.soon, slugs.old]);
    });

    it('«Показать ещё» — в том же порядке', async () => {
        const more = await loadMoreInCategory(
            prisma,
            ids.category,
            0,
            50,
            new Date()
        );
        expect(more.map(p => p.slug)).toEqual([slugs.soon, slugs.old]);
    });

    it('страница открывается', async () => {
        await expect(
            findStorefrontProduct(prisma, slugs.soon, new Date())
        ).resolves.toMatchObject({ id: ids.soon });
    });

    it('«Похожие»: из той же категории — первой', async () => {
        const similar = await getSimilarProducts(
            prisma,
            { id: ids.old, categoryId: ids.category },
            new Date()
        );
        expect(similar[0]?.id).toBe(ids.soon);
    });

    it('сценарий 3: снова в корзине и избранном покупателя и гостя', async () => {
        const now = new Date();
        const user = await loadShopLists(prisma, { userId: ids.user }, now);
        expect(user.cart.map(p => p.id).sort()).toEqual(
            [ids.old, ids.soon].sort()
        );
        expect(user.favorites.map(p => p.id).sort()).toEqual(
            [ids.old, ids.soon].sort()
        );
        const guest = await loadShopLists(prisma, { guestId }, now);
        expect(guest.cart.map(p => p.id)).toEqual([ids.soon]);
        await expect(
            hiddenProductIds(prisma, [ids.old, ids.soon], now)
        ).resolves.toEqual([]);
    });
});

describe('порядок: статус первым, потом дата выхода', () => {
    it('проданная — в конце секции, хоть и вышла последней', async () => {
        const sold = await prisma.product.create({
            data: {
                title: `E2E ${tag} Продана`,
                slug: `e2e-${tag}-sold`,
                description: 'Проданная вещь для теста порядка.',
                price: 12000,
                size: 'M (Unisex)',
                thumbnailFront: 'https://example.test/front.webp',
                thumbnailBack: 'https://example.test/back.webp',
                sequenceFolder: '',
                sequenceFrameCount: 0,
                categoryId: ids.category,
                status: 'SOLD',
                publishedAt: new Date(Date.now() - 1000),
            },
        });
        const section = await ourHomeSection(new Date());
        expect(section.products.map(p => p.id).at(-1)).toBe(sold.id);
    });
});
