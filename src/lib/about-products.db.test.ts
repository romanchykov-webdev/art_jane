import 'dotenv/config';

import { randomBytes } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaClient } from '@/generated/prisma';

import { findStoryProducts } from './about-products';

/**
 * «Вещи из рассказа» на «О художнице» (задача 33, сценарий 5) — на
 * настоящей базе: вещь ищется по адресу, удалённой просто нет.
 *
 * Вещи — свои: категория `e2e-<случайное>` с двумя вещами, тест удаляет
 * их по одной и убирает категорию за собой. Сидовые Guardian Cat и Il Mio
 * Mondo не трогаются — их проверяет `e2e/about-legal.spec.ts`.
 */
const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const id = randomBytes(3).toString('hex');
const categorySlug = `e2e-${id}`;
const first = `e2e-${id}-story-first`;
const second = `e2e-${id}-story-second`;

beforeAll(async () => {
    const category = await prisma.category.create({
        data: { slug: categorySlug, name: `E2E ${id}` },
    });
    const base = {
        description: 'Вещь для теста «Вещей из рассказа».',
        price: 12500,
        size: 'L (Oversize)',
        thumbnailFront: 'https://example.test/front.webp',
        thumbnailBack: 'https://example.test/back.webp',
        sequenceFolder: 'sequence',
        categoryId: category.id,
        // Явно в прошлом: часы базы спешат, `DEFAULT now()` дал бы вещь,
        // «ещё не вышедшую» первые доли секунды (задача 36).
        publishedAt: new Date(Date.now() - 60_000),
    };
    await prisma.product.createMany({
        data: [
            { ...base, title: `E2E ${id} Первая`, slug: first },
            { ...base, title: `E2E ${id} Вторая`, slug: second },
        ],
    });
});

afterAll(async () => {
    await prisma.product.deleteMany({
        where: { category: { slug: categorySlug } },
    });
    await prisma.category.deleteMany({ where: { slug: categorySlug } });
    await prisma.$disconnect();
});

describe('findStoryProducts', () => {
    it('обе вещи есть — две карточки, в порядке адресов', async () => {
        const products = await findStoryProducts(
            prisma,
            [second, first],
            new Date()
        );

        expect(products.map(p => p.slug)).toEqual([second, first]);
        // Поля карточки каталога — те же, что у `ProductCard`.
        expect(products[0]).toMatchObject({
            title: `E2E ${id} Вторая`,
            price: 12500,
            size: 'L (Oversize)',
            status: 'AVAILABLE',
            reservedUntil: null,
            category: { name: `E2E ${id}` },
        });
    });

    it('одной нет — одна карточка', async () => {
        await prisma.product.delete({ where: { slug: first } });

        const products = await findStoryProducts(
            prisma,
            [first, second],
            new Date()
        );

        expect(products.map(p => p.slug)).toEqual([second]);
    });

    it('нет обеих — пусто, без ошибки', async () => {
        await prisma.product.delete({ where: { slug: second } });

        await expect(
            findStoryProducts(prisma, [first, second], new Date())
        ).resolves.toEqual([]);
    });
});
