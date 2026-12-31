import 'dotenv/config';

import { randomBytes, randomUUID } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaClient } from '@/generated/prisma';

import { publicPhotoUrl, storagePathOf } from './item-photos';
import { parseItemInput } from './panel-item-form';
import {
    loadItemState,
    publishItem,
    updateItem,
    type ItemStorage,
} from './panel-item-service';
import type { ParsedItem } from './panel-item-form';
import { loadPanelItems } from './panel-query';
import { findStorefrontProduct } from './storefront-queries';

/**
 * Дата выхода в форме вещи (задача 36, п. 5–6, сценарии 1, 3–5) — на
 * настоящей базе. Хранилище — заглушка. Данные свои: категория
 * `e2e-<случайное>`, вещи в ней, заказы `E2E-<случайное>-…`.
 */
const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const BASE = 'https://nnmvfkxukiifiucgjdra.supabase.co';
const SEED_FRONT = `${BASE}/storage/v1/object/public/jane-art/shop/woman/woman_front.webp`;
const SEED_BACK = `${BASE}/storage/v1/object/public/jane-art/shop/woman/woman_back.webp`;

const tag = randomBytes(3).toString('hex');
const prefix = `e2e-${tag}`;
let categoryId = '';

const HOUR = 3_600_000;
const inHours = (h: number) => new Date(Date.now() + h * HOUR);

const storage: ItemStorage = {
    publicUrl: path => publicPhotoUrl(path, BASE),
    pathOf: url => storagePathOf(url, BASE),
    remove: async () => {},
    removeFolder: async () => {},
    list: async () => [],
};

function parsed(id: string, over: Partial<ParsedItem> = {}): ParsedItem {
    return {
        front: `shop/${id}/front-a1.webp`,
        back: `shop/${id}/back-a1.webp`,
        title: `E2E ${tag} Notte`,
        category: { kind: 'existing', id: categoryId },
        size: 'M (Unisex)',
        price: 15000,
        materials: null,
        description: 'Вещь для теста даты выхода.',
        publishedAt: null,
        links: [],
        spin: null,
        ...over,
    };
}

/** Правка без смены фото: адреса уже из нашего бакета. */
function edit(over: Partial<ParsedItem> = {}): ParsedItem {
    return parsed('x', { front: SEED_FRONT, back: SEED_BACK, ...over });
}

async function seedItem(over: Record<string, unknown> = {}) {
    const id = randomUUID();
    await prisma.product.create({
        data: {
            id,
            title: `E2E ${tag} Notte`,
            slug: `${prefix}-${id.slice(0, 8)}`,
            description: 'Вещь для теста даты выхода.',
            price: 15000,
            size: 'M (Unisex)',
            thumbnailFront: SEED_FRONT,
            thumbnailBack: SEED_BACK,
            sequenceFolder: '',
            sequenceFrameCount: 0,
            categoryId,
            ...over,
        },
    });
    return id;
}

let orderSeq = 0;
async function seedOrder(
    productId: string,
    over: { status?: 'PENDING' | 'PAID'; minutes?: number } = {}
) {
    orderSeq += 1;
    return prisma.order.create({
        data: {
            number: `E2E-${tag}-${orderSeq}`,
            status: over.status ?? 'PENDING',
            expiresAt: new Date(Date.now() + (over.minutes ?? 30) * 60_000),
            stripeSessionId: `cs_test_${tag}_${orderSeq}`,
            totalAmount: 15000,
            items: {
                create: {
                    productId,
                    priceAtOrder: 15000,
                    titleAtOrder: 'E2E',
                },
            },
        },
    });
}

async function publishedAtOf(id: string) {
    const row = await prisma.product.findUniqueOrThrow({
        where: { id },
        select: { publishedAt: true },
    });
    return row.publishedAt;
}

beforeAll(async () => {
    const category = await prisma.category.create({
        data: { slug: prefix, name: `E2E ${tag}` },
    });
    categoryId = category.id;
});

afterAll(async () => {
    await prisma.order.deleteMany({
        where: { number: { startsWith: `E2E-${tag}-` } },
    });
    await prisma.product.deleteMany({
        where: { category: { slug: { startsWith: prefix } } },
    });
    await prisma.category.deleteMany({
        where: { slug: { startsWith: prefix } },
    });
    await prisma.$disconnect();
});

describe('сценарий 1: новая вещь с «Отложить до даты»', () => {
    it('дата выхода в базе, для покупателя её нет, в панели — запланирована', async () => {
        const id = randomUUID();
        const when = inHours(20);

        const result = await publishItem(
            prisma,
            storage,
            id,
            parsed(id, { publishedAt: when })
        );

        expect(result.ok).toBe(true);
        expect((await publishedAtOf(id)).toISOString()).toBe(
            when.toISOString()
        );
        // Адрес закреплён уже сейчас (`b41`): его можно вставить в
        // подпись к публикации заранее.
        const slug = result.ok ? result.slug : '';
        expect(slug).toBe(`${prefix}-notte`);
        await expect(
            findStorefrontProduct(prisma, slug, new Date())
        ).resolves.toBeNull();

        const { items } = await loadPanelItems(prisma);
        expect(items.find(found => found.id === id)?.publishedAt).toEqual(when);
        const state = await loadItemState(prisma, id, new Date());
        expect(state?.publishedAt).toEqual(when);
    });

    it('«сразу» — дата выхода сейчас', async () => {
        const id = randomUUID();
        const before = Date.now();

        await publishItem(
            prisma,
            storage,
            id,
            parsed(id, { title: `E2E ${tag} Сразу` })
        );

        const at = (await publishedAtOf(id)).getTime();
        expect(at).toBeGreaterThanOrEqual(before - 1000);
        expect(at).toBeLessThanOrEqual(Date.now() + 1000);
    });
});

describe('сценарий 3: опубликованная вещь перенесена в будущее', () => {
    it('дата сменилась — витрина её не видит', async () => {
        const id = await seedItem({ publishedAt: inHours(-48) });
        const when = inHours(30);

        const result = await updateItem(
            prisma,
            storage,
            id,
            edit({ publishedAt: when }),
            new Date()
        );

        expect(result.ok).toBe(true);
        expect(await publishedAtOf(id)).toEqual(when);
        const { slug } = await prisma.product.findUniqueOrThrow({
            where: { id },
        });
        await expect(
            findStorefrontProduct(prisma, slug, new Date())
        ).resolves.toBeNull();
    });

    it('«сразу» у вышедшей — дата не трогается: порядок витрины не прыгает', async () => {
        const was = inHours(-48);
        const id = await seedItem({ publishedAt: was });

        await updateItem(prisma, storage, id, edit(), new Date());

        expect(await publishedAtOf(id)).toEqual(was);
    });

    it('«сразу» у отложенной — выходит сейчас', async () => {
        const id = await seedItem({ publishedAt: inHours(10) });
        const before = Date.now();

        await updateItem(prisma, storage, id, edit(), new Date());

        const at = (await publishedAtOf(id)).getTime();
        expect(at).toBeGreaterThanOrEqual(before - 1000);
        expect(at).toBeLessThanOrEqual(Date.now() + 1000);
    });

    it('отложенную — на другую дату', async () => {
        const id = await seedItem({ publishedAt: inHours(10) });
        const when = inHours(50);

        const result = await updateItem(
            prisma,
            storage,
            id,
            edit({ publishedAt: when }),
            new Date()
        );

        expect(result.ok).toBe(true);
        expect(await publishedAtOf(id)).toEqual(when);
    });
});

describe('сценарий 4: пока вещь оплачивают, перенос в будущее запрещён', () => {
    it('живой заказ PENDING — отказ PAYING со сроком, дата прежняя', async () => {
        const was = inHours(-48);
        const id = await seedItem({
            publishedAt: was,
            status: 'RESERVED',
            reservedUntil: inHours(0.5),
        });
        const order = await seedOrder(id, { minutes: 25 });

        const result = await updateItem(
            prisma,
            storage,
            id,
            edit({ publishedAt: inHours(30) }),
            new Date()
        );

        expect(result).toEqual({
            ok: false,
            code: 'PAYING',
            until: order.expiresAt!.toISOString(),
        });
        expect(await publishedAtOf(id)).toEqual(was);
    });

    it('при этом остальную правку без даты сохранить можно', async () => {
        const id = await seedItem({ publishedAt: inHours(-48) });
        await seedOrder(id, { minutes: 25 });

        const result = await updateItem(
            prisma,
            storage,
            id,
            edit({ title: `E2E ${tag} Новое имя` }),
            new Date()
        );

        expect(result.ok).toBe(true);
    });

    it('срок заказа вышел — переносить можно', async () => {
        const id = await seedItem({ publishedAt: inHours(-48) });
        await seedOrder(id, { minutes: -5 });
        const when = inHours(30);

        const result = await updateItem(
            prisma,
            storage,
            id,
            edit({ publishedAt: when }),
            new Date()
        );

        expect(result.ok).toBe(true);
        expect(await publishedAtOf(id)).toEqual(when);
    });

    it('оплаченный заказ — не оплата: переносить можно', async () => {
        const id = await seedItem({
            publishedAt: inHours(-48),
            status: 'SOLD',
        });
        await seedOrder(id, { status: 'PAID' });

        const result = await updateItem(
            prisma,
            storage,
            id,
            edit({ publishedAt: inHours(30) }),
            new Date()
        );

        expect(result.ok).toBe(true);
    });
});

describe('сценарий 5: римское время до базы', () => {
    it('12.10.2026 10:00 по Риму — в базе 08:00 UTC; 12.01.2027 — 09:00', async () => {
        const now = new Date('2026-09-01T12:00:00Z');
        for (const [wall, utc] of [
            ['2026-10-12T10:00', '2026-10-12T08:00:00.000Z'],
            ['2027-01-12T10:00', '2027-01-12T09:00:00.000Z'],
        ] as const) {
            const id = randomUUID();
            const input = parseItemInput(
                {
                    front: `shop/${id}/front-a1.webp`,
                    back: `shop/${id}/back-a1.webp`,
                    title: `E2E ${tag} Рим ${wall}`,
                    category: { kind: 'existing', id: categoryId },
                    size: 'M (Unisex)',
                    price: '150',
                    materials: '',
                    description: 'Вещь для теста римского времени.',
                    publish: 'later',
                    releaseAt: wall,
                },
                now
            );
            expect(input.ok).toBe(true);
            if (!input.ok) return;

            await publishItem(prisma, storage, id, input.data);

            expect((await publishedAtOf(id)).toISOString()).toBe(utc);
        }
    });
});
