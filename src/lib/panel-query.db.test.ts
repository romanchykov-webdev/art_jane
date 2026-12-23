import 'dotenv/config';

import { randomBytes, randomUUID } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaClient } from '@/generated/prisma';

import { loadPanelItems } from './panel-query';

/**
 * Данные «Вещей» панели (задача 34, сценарий 5) — на настоящей базе:
 * подвал карточки считает избранное и корзины живьём, по строкам
 * `Favorite` и `CartItem`. Счётчика `favoriteCount` больше нет (задача 35).
 *
 * Вещи — свои: категория `e2e-<случайное>` с двумя вещами и пустая
 * категория рядом. Избранное и корзина — от гостей со случайными
 * `guestId`: уходят вместе с вещами каскадом схемы.
 */
const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const id = randomBytes(3).toString('hex');
const categorySlug = `e2e-${id}`;
const emptySlug = `e2e-${id}-empty`;
const liked = `e2e-${id}-liked`;
const quiet = `e2e-${id}-quiet`;

beforeAll(async () => {
    const category = await prisma.category.create({
        data: { slug: categorySlug, name: `E2E ${id}` },
    });
    await prisma.category.create({
        data: { slug: emptySlug, name: `E2E ${id} пустая` },
    });
    const base = {
        description: 'Вещь для теста панели.',
        price: 12500,
        size: 'L (Oversize)',
        thumbnailFront: 'https://example.test/front.webp',
        thumbnailBack: 'https://example.test/back.webp',
        categoryId: category.id,
        // Явно в прошлом: часы базы спешат (задача 36).
        publishedAt: new Date(Date.now() - 60_000),
    };
    const likedItem = await prisma.product.create({
        data: {
            ...base,
            title: `E2E ${id} С лайками`,
            slug: liked,
            sequenceFolder: 'sequence',
        },
    });
    await prisma.product.create({
        data: {
            ...base,
            title: `E2E ${id} Без лайков`,
            slug: quiet,
            sequenceFolder: '',
        },
    });

    const guests = [randomUUID(), randomUUID()];
    await prisma.favorite.createMany({
        data: guests.map(guestId => ({ productId: likedItem.id, guestId })),
    });
    await prisma.cartItem.create({
        data: { productId: likedItem.id, guestId: guests[0] },
    });
});

afterAll(async () => {
    await prisma.product.deleteMany({
        where: { category: { slug: categorySlug } },
    });
    await prisma.category.deleteMany({
        where: { slug: { in: [categorySlug, emptySlug] } },
    });
    await prisma.$disconnect();
});

describe('loadPanelItems', () => {
    it('сценарий 5: две строки избранного и одна корзины — 2 и 1', async () => {
        const { items } = await loadPanelItems(prisma);
        const item = items.find(i => i.slug === liked);

        expect(item).toMatchObject({ favorites: 2, carts: 1, has360: true });
    });

    it('сценарий 5: вещь без избранного и корзин — нули', async () => {
        const { items } = await loadPanelItems(prisma);
        const item = items.find(i => i.slug === quiet);

        // Пустая папка кадров — съёмки нет.
        expect(item).toMatchObject({ favorites: 0, carts: 0, has360: false });
    });

    it('пустая категория — в списке категорий', async () => {
        const { categories } = await loadPanelItems(prisma);

        expect(categories.map(c => c.slug)).toContain(emptySlug);
    });

    it('вещь знает свою категорию и дату добавления', async () => {
        const { categories, items } = await loadPanelItems(prisma);
        const item = items.find(i => i.slug === liked)!;
        const own = categories.find(c => c.slug === categorySlug)!;

        expect(item.categoryId).toBe(own.id);
        expect(item.createdAt).toBeInstanceOf(Date);
    });
});
