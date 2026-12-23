import 'dotenv/config';

import { randomBytes } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PrismaClient } from '@/generated/prisma';

import { saveCategories } from './panel-category-service';
import { loadCatalog, loadHomeCategories } from './storefront-queries';

/**
 * «Править категории» одной транзакцией (задача 36, п. 8, сценарии 6–8) —
 * на настоящей базе. Категории свои — `E2E <случайное> …`, адреса
 * `e2e-<случайное>-…`; сидовые не трогаются (проверяется в конце).
 */
const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const tag = randomBytes(3).toString('hex');
const prefix = `e2e-${tag}`;
const name = (suffix: string) => `E2E ${tag} ${suffix}`;

/** Сидовые и прочие чужие категории — до прогона. */
let othersBefore: { id: string; name: string; slug: string }[] = [];

const cat = { full: '', empty: '', spare: '' };

async function categoryRows() {
    return prisma.category.findMany({
        where: { slug: { startsWith: prefix } },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, slug: true },
    });
}

async function addItem(categoryId: string) {
    const suffix = randomBytes(3).toString('hex');
    await prisma.product.create({
        data: {
            title: name(`Вещь ${suffix}`),
            slug: `${prefix}-item-${suffix}`,
            description: 'Вещь для теста категорий.',
            price: 12000,
            size: 'M (Unisex)',
            thumbnailFront: 'https://example.test/front.webp',
            thumbnailBack: 'https://example.test/back.webp',
            sequenceFolder: '',
            sequenceFrameCount: 0,
            categoryId,
            // Явно в прошлом: часы базы спешат (задача 36).
            publishedAt: new Date(Date.now() - 60_000),
        },
    });
}

beforeAll(async () => {
    othersBefore = await prisma.category.findMany({
        where: { NOT: { slug: { startsWith: 'e2e-' } } },
        orderBy: { id: 'asc' },
        select: { id: true, name: true, slug: true },
    });
});

beforeEach(async () => {
    await prisma.product.deleteMany({
        where: { category: { slug: { startsWith: prefix } } },
    });
    await prisma.category.deleteMany({
        where: { slug: { startsWith: prefix } },
    });
    const full = await prisma.category.create({
        data: { name: name('А полная'), slug: `${prefix}-a` },
    });
    const empty = await prisma.category.create({
        data: { name: name('Б пустая'), slug: `${prefix}-b` },
    });
    const spare = await prisma.category.create({
        data: { name: name('В запасная'), slug: `${prefix}-v` },
    });
    cat.full = full.id;
    cat.empty = empty.id;
    cat.spare = spare.id;
    await addItem(full.id);
});

afterAll(async () => {
    await prisma.product.deleteMany({
        where: { category: { slug: { startsWith: prefix } } },
    });
    await prisma.category.deleteMany({
        where: { slug: { startsWith: prefix } },
    });
    await prisma.$disconnect();
});

const none = { renames: [], deletes: [], creates: [] };

describe('сценарий 6: переименование', () => {
    it('новое имя и новый адрес — на главной и в каталоге', async () => {
        const result = await saveCategories(prisma, {
            ...none,
            renames: [{ id: cat.full, name: name('Свитшоты') }],
        });

        expect(result).toEqual({ ok: true });
        const row = await prisma.category.findUniqueOrThrow({
            where: { id: cat.full },
        });
        expect(row).toMatchObject({
            name: name('Свитшоты'),
            slug: `${prefix}-svitshoty`,
        });

        const home = await loadHomeCategories(prisma, new Date());
        expect(home.find(c => c.id === cat.full)).toMatchObject({
            name: name('Свитшоты'),
            slug: `${prefix}-svitshoty`,
        });
        const catalog = await loadCatalog(
            prisma,
            `${prefix}-svitshoty`,
            new Date()
        );
        expect(catalog.products).toHaveLength(1);
        // Старый адрес больше не открывает категорию.
        const old = await loadCatalog(prisma, `${prefix}-a`, new Date());
        expect(old.products).toHaveLength(0);
    });

    it('пилюли — по алфавиту: «Свитшоты» встала после «В запасная»', async () => {
        await saveCategories(prisma, {
            ...none,
            renames: [{ id: cat.full, name: name('Свитшоты') }],
        });

        const { categories } = await loadCatalog(prisma, undefined, new Date());
        const ours = categories
            .filter(c => c.slug.startsWith(prefix))
            .map(c => c.name);
        expect(ours).toEqual([
            name('Б пустая'),
            name('В запасная'),
            name('Свитшоты'),
        ]);
    });

    it('обмен именами — без ошибки уникальности', async () => {
        const result = await saveCategories(prisma, {
            ...none,
            renames: [
                { id: cat.empty, name: name('В запасная') },
                { id: cat.spare, name: name('Б пустая') },
            ],
        });

        expect(result).toEqual({ ok: true });
        const rows = await categoryRows();
        expect(rows.find(r => r.id === cat.empty)?.name).toBe(
            name('В запасная')
        );
        expect(rows.find(r => r.id === cat.spare)?.name).toBe(name('Б пустая'));
    });

    it('адрес занят — суффиксом', async () => {
        const result = await saveCategories(prisma, {
            ...none,
            renames: [{ id: cat.empty, name: `${name('А')}!` }],
        });

        expect(result).toEqual({ ok: true });
        const row = await prisma.category.findUniqueOrThrow({
            where: { id: cat.empty },
        });
        expect(row.slug).toBe(`${prefix}-a-2`);
    });
});

describe('сценарий 7: удаление', () => {
    it('пустая удалена', async () => {
        const result = await saveCategories(prisma, {
            ...none,
            deletes: [cat.empty],
        });

        expect(result).toEqual({ ok: true });
        await expect(
            prisma.category.findUnique({ where: { id: cat.empty } })
        ).resolves.toBeNull();
    });

    it('непустая — отказ, и ни одно изменение не применено', async () => {
        const before = await categoryRows();

        const result = await saveCategories(prisma, {
            renames: [{ id: cat.spare, name: name('Г другая') }],
            deletes: [cat.full, cat.empty],
            creates: [{ key: 'new:1', name: name('Д новая') }],
        });

        expect(result).toEqual({
            ok: false,
            code: 'NOT_EMPTY',
            names: [name('А полная')],
        });
        expect(await categoryRows()).toEqual(before);
    });

    it('вещь появилась между открытием шторки и «Сохранить» — отказ, ничего не изменено', async () => {
        // Шторку открыли, когда «Б» была пустой…
        const before = await categoryRows();
        // …а пока правили, в неё положили вещь.
        await addItem(cat.empty);

        const result = await saveCategories(prisma, {
            ...none,
            renames: [{ id: cat.spare, name: name('Г другая') }],
            deletes: [cat.empty],
        });

        expect(result).toEqual({
            ok: false,
            code: 'NOT_EMPTY',
            names: [name('Б пустая')],
        });
        expect(await categoryRows()).toEqual(before);
    });
});

describe('сценарий 8: новая категория', () => {
    it('заведена с адресом из имени, на главной — пустая, с нулём', async () => {
        const result = await saveCategories(prisma, {
            ...none,
            creates: [{ key: 'new:1', name: name('Новая') }],
        });

        expect(result).toEqual({ ok: true });
        const row = await prisma.category.findUniqueOrThrow({
            where: { slug: `${prefix}-novaya` },
        });
        expect(row.name).toBe(name('Новая'));

        const home = await loadHomeCategories(prisma, new Date());
        expect(home.find(c => c.id === row.id)).toMatchObject({
            products: [],
            _count: { products: 0 },
        });
    });

    it('пустое имя и повтор (без учёта регистра) — ошибка у строки, ничего не записано', async () => {
        const before = await categoryRows();

        const result = await saveCategories(prisma, {
            ...none,
            renames: [{ id: cat.spare, name: '' }],
            creates: [
                { key: 'new:1', name: name('б ПУСТАЯ') },
                { key: 'new:2', name: name('Годная') },
            ],
        });

        expect(result).toEqual({
            ok: false,
            code: 'INVALID',
            errors: { [cat.spare]: 'required', 'new:1': 'duplicate' },
        });
        expect(await categoryRows()).toEqual(before);
    });

    it('повтор чужой категории (вне нашего набора) — тоже ошибка', async () => {
        const seed = othersBefore[0];
        if (!seed) return;

        const result = await saveCategories(prisma, {
            ...none,
            creates: [{ key: 'new:1', name: seed.name.toUpperCase() }],
        });

        expect(result).toEqual({
            ok: false,
            code: 'INVALID',
            errors: { 'new:1': 'duplicate' },
        });
    });
});

describe('прочее', () => {
    it('категорию успели удалить — NOT_FOUND, ничего не изменено', async () => {
        const gone = cat.empty;
        await prisma.category.delete({ where: { id: gone } });
        const before = await categoryRows();

        const result = await saveCategories(prisma, {
            ...none,
            renames: [
                { id: gone, name: name('Призрак') },
                { id: cat.spare, name: name('Г другая') },
            ],
        });

        expect(result).toEqual({ ok: false, code: 'NOT_FOUND' });
        expect(await categoryRows()).toEqual(before);
    });

    it('сидовые категории не переименованы и не удалены', async () => {
        const after = await prisma.category.findMany({
            where: { NOT: { slug: { startsWith: 'e2e-' } } },
            orderBy: { id: 'asc' },
            select: { id: true, name: true, slug: true },
        });
        expect(after).toEqual(othersBefore);
    });
});
