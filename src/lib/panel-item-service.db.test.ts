import 'dotenv/config';

import { randomBytes, randomUUID } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaClient } from '@/generated/prisma';

import { publicPhotoUrl, storagePathOf } from './item-photos';
import { loadPanelItems } from './panel-query';
import {
    deleteItem,
    loadFormOptions,
    loadItemState,
    publishItem,
    setItemSold,
    updateItem,
    type CheckoutSessions,
    type ItemStorage,
} from './panel-item-service';
import type { ParsedItem } from './panel-item-form';

/**
 * Форма вещи на настоящей базе (задача 35, сценарии 1, 3–7). Хранилище и
 * Stripe — заглушки, которые записывают вызовы: что именно удаляется из
 * хранилища и какая сессия закрывается, проверяется здесь, а настоящие
 * файлы — в `e2e/panel-form.spec.ts`.
 *
 * Данные — свои: категории `e2e-<случайное>…`, вещи в них, заказы с
 * номером `E2E-<случайное>-…`, покупатель `e2e-…@example.test`. Всё
 * убирается за собой.
 */
const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const BASE = 'https://nnmvfkxukiifiucgjdra.supabase.co';
const SEED_BACK = `${BASE}/storage/v1/object/public/jane-art/shop/woman/woman_back.webp`;
const SEED_FRONT = `${BASE}/storage/v1/object/public/jane-art/shop/woman/woman_front.webp`;

const tag = randomBytes(3).toString('hex');
const prefix = `e2e-${tag}`;
const email = `e2e-${randomUUID()}@example.test`;
let categoryId = '';
let userId = '';

/** Хранилище-заглушка: адреса настоящие, удаления записываются. */
function fakeStorage() {
    const removed: string[][] = [];
    const folders: string[] = [];
    const storage: ItemStorage = {
        publicUrl: path => publicPhotoUrl(path, BASE),
        pathOf: url => storagePathOf(url, BASE),
        remove: async paths => {
            removed.push(paths);
        },
        removeFolder: async folder => {
            folders.push(folder);
        },
        list: async () => [],
    };
    return { storage, removed, folders };
}

/** Stripe-заглушка: что ответить на закрытие сессии. */
function fakeCheckout(answer: 'expired' | 'paid' = 'expired') {
    const expired: string[] = [];
    const checkout: CheckoutSessions = {
        expire: async sessionId => {
            expired.push(sessionId);
            return answer;
        },
    };
    return { checkout, expired };
}

function item(id: string, over: Partial<ParsedItem> = {}): ParsedItem {
    return {
        front: `shop/${id}/front-a1.webp`,
        back: `shop/${id}/back-a1.webp`,
        title: `E2E ${tag} Notte`,
        category: { kind: 'existing', id: categoryId },
        size: 'M (Unisex)',
        price: 15000,
        materials: null,
        description: 'Вещь для теста формы.',
        publishedAt: null,
        links: [],
        spin: null,
        ...over,
    };
}

/** Вещь сразу в базе — для сценариев правки. */
async function seedItem(over: Record<string, unknown> = {}) {
    const id = randomUUID();
    await prisma.product.create({
        data: {
            id,
            title: `E2E ${tag} ${id.slice(0, 6)}`,
            slug: `${prefix}-${id.slice(0, 8)}`,
            description: 'Вещь для теста формы.',
            price: 12500,
            size: 'L (Oversize)',
            thumbnailFront: SEED_FRONT,
            thumbnailBack: SEED_BACK,
            sequenceFolder: '',
            sequenceFrameCount: 0,
            categoryId,
            // Явно в прошлом: часы базы спешат (задача 36).
            publishedAt: new Date(Date.now() - 60_000),
            ...over,
        },
    });
    return id;
}

let orderSeq = 0;
async function seedOrder(
    productId: string,
    over: {
        status?: 'PENDING' | 'PAID' | 'CANCELLED';
        minutes?: number;
        session?: string | null;
    } = {}
) {
    orderSeq += 1;
    const expiresAt = new Date(Date.now() + (over.minutes ?? 30) * 60_000);
    return prisma.order.create({
        data: {
            number: `E2E-${tag}-${orderSeq}`,
            status: over.status ?? 'PENDING',
            expiresAt,
            stripeSessionId:
                over.session === undefined
                    ? `cs_test_${tag}_${orderSeq}`
                    : over.session,
            totalAmount: 12500,
            items: {
                create: {
                    productId,
                    priceAtOrder: 12500,
                    titleAtOrder: 'E2E',
                },
            },
        },
    });
}

beforeAll(async () => {
    const category = await prisma.category.create({
        data: { slug: prefix, name: `E2E ${tag}` },
    });
    categoryId = category.id;
    const user = await prisma.user.create({
        data: { email, name: 'E2E Form' },
    });
    userId = user.id;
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
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
});

describe('сценарий 1: новая вещь с публикацией сразу', () => {
    it('вещь в базе: цена в центах, адрес из названия, без съёмки 360°', async () => {
        const id = randomUUID();
        const { storage } = fakeStorage();

        const result = await publishItem(prisma, storage, id, item(id));

        expect(result).toEqual({ ok: true, slug: `${prefix}-notte` });
        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row).toMatchObject({
            title: `E2E ${tag} Notte`,
            slug: `${prefix}-notte`,
            price: 15000,
            status: 'AVAILABLE',
            reservedUntil: null,
            size: 'M (Unisex)',
            materials: null,
            categoryId,
            sequenceFolder: '',
            sequenceFrameCount: 0,
            thumbnailFront: publicPhotoUrl(`shop/${id}/front-a1.webp`, BASE),
            thumbnailBack: publicPhotoUrl(`shop/${id}/back-a1.webp`, BASE),
        });

        // «Вещи» панели видят её сразу, и без съёмки.
        const { items } = await loadPanelItems(prisma);
        expect(items.find(found => found.id === id)).toMatchObject({
            has360: false,
            price: 15000,
        });
    });

    it('совпадение адреса — суффикс -2', async () => {
        const id = randomUUID();
        const { storage } = fakeStorage();
        const result = await publishItem(prisma, storage, id, item(id));
        expect(result).toEqual({ ok: true, slug: `${prefix}-notte-2` });
    });

    it('тот же id второй раз — отказ, а не вторая вещь', async () => {
        const id = randomUUID();
        const { storage } = fakeStorage();
        await publishItem(
            prisma,
            storage,
            id,
            item(id, { title: `E2E ${tag} Once` })
        );
        const again = await publishItem(
            prisma,
            storage,
            id,
            item(id, { title: `E2E ${tag} Twice` })
        );
        expect(again).toEqual({ ok: false, code: 'EXISTS' });
    });

    it('фото не из папки этой вещи — отказ', async () => {
        const id = randomUUID();
        const { storage } = fakeStorage();
        const result = await publishItem(
            prisma,
            storage,
            id,
            item(id, { back: 'shop/woman/woman_back.webp' })
        );
        expect(result).toEqual({ ok: false, code: 'BAD_PHOTO' });
        expect(await prisma.product.findUnique({ where: { id } })).toBeNull();
    });
});

describe('сценарий 3: новая категория и новый размер из списка', () => {
    it('категория заводится вместе с вещью, вещь встаёт в неё', async () => {
        const id = randomUUID();
        const { storage } = fakeStorage();
        const result = await publishItem(
            prisma,
            storage,
            id,
            item(id, {
                title: `E2E ${tag} Платье`,
                category: { kind: 'new', name: `E2E ${tag} Платья` },
                size: `XS ${tag}`,
            })
        );
        expect(result.ok).toBe(true);

        const row = await prisma.product.findUniqueOrThrow({
            where: { id },
            include: { category: true },
        });
        expect(row.category).toMatchObject({
            name: `E2E ${tag} Платья`,
            slug: `${prefix}-platya`,
        });
        expect(row.size).toBe(`XS ${tag}`);

        const options = await loadFormOptions(prisma);
        expect(options.categories).toContainEqual({
            id: row.categoryId,
            name: `E2E ${tag} Платья`,
            count: 1,
        });
        expect(options.sizes).toContainEqual({ size: `XS ${tag}`, count: 1 });
    });

    it('«новая» категория с именем уже существующей — берётся та же', async () => {
        const id = randomUUID();
        const { storage } = fakeStorage();
        await publishItem(
            prisma,
            storage,
            id,
            item(id, {
                title: `E2E ${tag} Ещё платье`,
                category: { kind: 'new', name: `E2E ${tag} Платья` },
            })
        );
        const count = await prisma.category.count({
            where: { name: `E2E ${tag} Платья` },
        });
        expect(count).toBe(1);
    });

    it('несуществующая категория — отказ', async () => {
        const id = randomUUID();
        const { storage } = fakeStorage();
        const result = await publishItem(
            prisma,
            storage,
            id,
            item(id, {
                title: `E2E ${tag} Без категории`,
                category: { kind: 'existing', id: randomUUID() },
            })
        );
        expect(result).toEqual({ ok: false, code: 'NO_CATEGORY' });
    });
});

describe('сценарий 4: правка', () => {
    it('переименование и новая цена — адрес на витрине тот же', async () => {
        const id = await seedItem();
        const before = await prisma.product.findUniqueOrThrow({
            where: { id },
        });
        const { storage } = fakeStorage();

        const result = await updateItem(
            prisma,
            storage,
            id,
            item(id, {
                title: `E2E ${tag} Новое имя`,
                price: 21000,
                front: SEED_FRONT,
                back: SEED_BACK,
            })
        );

        expect(result).toEqual({ ok: true, slug: before.slug });
        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row).toMatchObject({
            title: `E2E ${tag} Новое имя`,
            price: 21000,
            slug: before.slug,
        });
    });

    it('чужой или удалённый id — NOT_FOUND', async () => {
        const id = randomUUID();
        const { storage } = fakeStorage();
        expect(await updateItem(prisma, storage, id, item(id))).toEqual({
            ok: false,
            code: 'NOT_FOUND',
        });
    });
});

describe('сценарий 5: замена фото спины', () => {
    it('своё старое фото удаляется, на витрине новое', async () => {
        const id = await seedItem();
        const ownOld = publicPhotoUrl(`shop/${id}/back-old1.webp`, BASE);
        await prisma.product.update({
            where: { id },
            data: { thumbnailBack: ownOld },
        });
        const { storage, removed } = fakeStorage();

        await updateItem(
            prisma,
            storage,
            id,
            item(id, { front: SEED_FRONT, back: `shop/${id}/back-new2.webp` })
        );

        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row.thumbnailBack).toBe(
            publicPhotoUrl(`shop/${id}/back-new2.webp`, BASE)
        );
        expect(row.thumbnailFront).toBe(SEED_FRONT);
        expect(removed).toEqual([[`shop/${id}/back-old1.webp`]]);
    });

    it('общее сидовое фото не трогается', async () => {
        const id = await seedItem();
        const { storage, removed } = fakeStorage();

        await updateItem(
            prisma,
            storage,
            id,
            item(id, { front: SEED_FRONT, back: `shop/${id}/back-new3.webp` })
        );

        expect(removed.flat()).not.toContain('shop/woman/woman_back.webp');
        expect(removed.flat()).toEqual([]);
    });

    it('чужой адрес вместо фото — отказ', async () => {
        const id = await seedItem();
        const { storage } = fakeStorage();
        const result = await updateItem(
            prisma,
            storage,
            id,
            item(id, { front: SEED_FRONT, back: 'https://example.test/x.webp' })
        );
        expect(result).toEqual({ ok: false, code: 'BAD_PHOTO' });
    });

    it('адрес в базе не из нашего бакета — «не меняли» его не спасает', async () => {
        const outside = 'https://example.test/old.webp';
        const id = await seedItem({ thumbnailBack: outside });
        const { storage } = fakeStorage();
        const result = await updateItem(
            prisma,
            storage,
            id,
            item(id, { front: SEED_FRONT, back: outside, title: 'Не записано' })
        );
        expect(result).toEqual({ ok: false, code: 'BAD_PHOTO' });
        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row.title).not.toBe('Не записано');
    });
});

describe('сценарий 6: «Продана»', () => {
    it('забронированная — SOLD, бронь пустая', async () => {
        const id = await seedItem({
            status: 'RESERVED',
            reservedUntil: new Date(Date.now() - 60_000),
        });
        const { checkout, expired } = fakeCheckout();

        const result = await setItemSold(
            prisma,
            checkout,
            id,
            true,
            new Date()
        );

        expect(result.ok).toBe(true);
        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row.status).toBe('SOLD');
        expect(row.reservedUntil).toBeNull();
        expect(expired).toEqual([]);
    });

    it('при идущей оплате: состояние называет срок, сессия закрывается, заказ отменён', async () => {
        const until = new Date(Date.now() + 20 * 60_000);
        const id = await seedItem({ status: 'RESERVED', reservedUntil: until });
        const order = await seedOrder(id, { minutes: 20 });
        await prisma.product.update({
            where: { id },
            data: { reservedUntil: order.expiresAt },
        });

        const state = await loadItemState(prisma, id, new Date());
        expect(state?.activeCheckoutUntil).toEqual(order.expiresAt);

        const { checkout, expired } = fakeCheckout('expired');
        const result = await setItemSold(
            prisma,
            checkout,
            id,
            true,
            new Date()
        );

        expect(result.ok).toBe(true);
        expect(expired).toEqual([order.stripeSessionId]);
        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row).toMatchObject({ status: 'SOLD', reservedUntil: null });
        const after = await prisma.order.findUniqueOrThrow({
            where: { id: order.id },
        });
        expect(after.status).toBe('CANCELLED');
    });

    it('покупатель успел заплатить — отметка не ставится', async () => {
        const id = await seedItem({
            status: 'RESERVED',
            reservedUntil: new Date(Date.now() + 10 * 60_000),
        });
        const order = await seedOrder(id, { minutes: 10 });
        const { checkout } = fakeCheckout('paid');

        const result = await setItemSold(
            prisma,
            checkout,
            id,
            true,
            new Date()
        );

        expect(result).toEqual({ ok: false, code: 'PAID_MEANWHILE' });
        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row.status).toBe('RESERVED');
        const after = await prisma.order.findUniqueOrThrow({
            where: { id: order.id },
        });
        expect(after.status).toBe('PENDING');
    });

    it('оформление только началось, сессии ещё нет — отказ «подождите»', async () => {
        const id = await seedItem({
            status: 'RESERVED',
            reservedUntil: new Date(Date.now() + 10 * 60_000),
        });
        await seedOrder(id, { minutes: 10, session: null });
        const { checkout } = fakeCheckout();

        const result = await setItemSold(
            prisma,
            checkout,
            id,
            true,
            new Date()
        );

        expect(result).toEqual({ ok: false, code: 'CHECKOUT_STARTING' });
        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row.status).toBe('RESERVED');
    });

    it('истёкший заказ оплаты не обрывает и не мешает', async () => {
        const id = await seedItem({
            status: 'RESERVED',
            reservedUntil: new Date(Date.now() - 5 * 60_000),
        });
        await seedOrder(id, { minutes: -5 });
        const { checkout, expired } = fakeCheckout();

        const state = await loadItemState(prisma, id, new Date());
        expect(state?.activeCheckoutUntil).toBeNull();

        const result = await setItemSold(
            prisma,
            checkout,
            id,
            true,
            new Date()
        );
        expect(result.ok).toBe(true);
        expect(expired).toEqual([]);
    });

    it('снять отметку можно, если продана не через заказ', async () => {
        const id = await seedItem({ status: 'SOLD' });
        const { checkout } = fakeCheckout();

        const result = await setItemSold(
            prisma,
            checkout,
            id,
            false,
            new Date()
        );

        expect(result.ok).toBe(true);
        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row).toMatchObject({ status: 'AVAILABLE', reservedUntil: null });
    });

    it('продана через заказ — снять отметку нельзя', async () => {
        const id = await seedItem({ status: 'SOLD' });
        await seedOrder(id, { status: 'PAID' });
        const { checkout } = fakeCheckout();

        expect((await loadItemState(prisma, id, new Date()))?.soldByOrder).toBe(
            true
        );
        const result = await setItemSold(
            prisma,
            checkout,
            id,
            false,
            new Date()
        );

        expect(result).toEqual({ ok: false, code: 'SOLD_BY_ORDER' });
        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row.status).toBe('SOLD');
    });
});

describe('сценарий 6: гонка «Продана» с вебхуком и новым покупателем', () => {
    /**
     * Между закрытием сессий и записью `SOLD` вебхук
     * `checkout.session.expired` возвращает вещь в продажу, и новый
     * покупатель успевает начать оформление. Заглушка Stripe делает это
     * на первом `expire`: отпускает вещь и заводит новый заказ.
     */
    function racingCheckout(id: string, next: (n: number) => Promise<unknown>) {
        const expired: string[] = [];
        let calls = 0;
        const checkout: CheckoutSessions = {
            expire: async sessionId => {
                expired.push(sessionId);
                calls += 1;
                await prisma.order.updateMany({
                    where: { stripeSessionId: sessionId, status: 'PENDING' },
                    data: { status: 'CANCELLED' },
                });
                await prisma.product.update({
                    where: { id },
                    data: { status: 'AVAILABLE', reservedUntil: null },
                });
                await next(calls);
                return 'expired';
            },
        };
        return { checkout, expired };
    }

    async function reserve(id: string) {
        await prisma.product.update({
            where: { id },
            data: {
                status: 'RESERVED',
                reservedUntil: new Date(Date.now() + 30 * 60_000),
            },
        });
    }

    it('новый покупатель с открытой оплатой — его сессия тоже закрыта, вещь SOLD', async () => {
        const id = await seedItem({
            status: 'RESERVED',
            reservedUntil: new Date(Date.now() + 30 * 60_000),
        });
        const first = await seedOrder(id, { minutes: 30 });
        let second: { id: string; stripeSessionId: string | null } | null =
            null;
        const { checkout, expired } = racingCheckout(id, async n => {
            if (n !== 1) return;
            await reserve(id);
            second = await seedOrder(id, { minutes: 30 });
        });

        const result = await setItemSold(
            prisma,
            checkout,
            id,
            true,
            new Date()
        );

        expect(result.ok).toBe(true);
        expect(expired).toEqual([
            first.stripeSessionId,
            second!.stripeSessionId,
        ]);
        const after = await prisma.order.findUniqueOrThrow({
            where: { id: second!.id },
        });
        expect(after.status).toBe('CANCELLED');
        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row).toMatchObject({ status: 'SOLD', reservedUntil: null });
    });

    it('новый покупатель ещё без сессии — отказ «оформление только началось», SOLD не пишется', async () => {
        const id = await seedItem({
            status: 'RESERVED',
            reservedUntil: new Date(Date.now() + 30 * 60_000),
        });
        await seedOrder(id, { minutes: 30 });
        let fresh: { id: string } | null = null;
        const { checkout } = racingCheckout(id, async n => {
            if (n !== 1) return;
            await reserve(id);
            fresh = await seedOrder(id, { minutes: 30, session: null });
        });

        const result = await setItemSold(
            prisma,
            checkout,
            id,
            true,
            new Date()
        );

        expect(result).toEqual({ ok: false, code: 'CHECKOUT_STARTING' });
        const row = await prisma.product.findUniqueOrThrow({ where: { id } });
        expect(row.status).toBe('RESERVED');
        const after = await prisma.order.findUniqueOrThrow({
            where: { id: fresh!.id },
        });
        expect(after.status).toBe('PENDING');
    });

    it('новый покупатель успел заплатить — отказ, вещь продана его заказом', async () => {
        const id = await seedItem({
            status: 'RESERVED',
            reservedUntil: new Date(Date.now() + 30 * 60_000),
        });
        await seedOrder(id, { minutes: 30 });
        const { checkout } = racingCheckout(id, async n => {
            if (n !== 1) return;
            await seedOrder(id, { status: 'PAID' });
            await prisma.product.update({
                where: { id },
                data: { status: 'SOLD', reservedUntil: null },
            });
        });

        const result = await setItemSold(
            prisma,
            checkout,
            id,
            true,
            new Date()
        );

        expect(result).toEqual({ ok: false, code: 'PAID_MEANWHILE' });
    });
});

describe('сценарий 7: удаление', () => {
    it('вещь без заказов исчезает вместе с корзинами, избранным и папкой', async () => {
        const id = await seedItem();
        await prisma.favorite.create({ data: { productId: id, userId } });
        await prisma.favorite.create({
            data: { productId: id, guestId: randomUUID() },
        });
        await prisma.cartItem.create({ data: { productId: id, userId } });
        const { storage, folders } = fakeStorage();

        const state = await loadItemState(prisma, id, new Date());
        expect(state).toMatchObject({
            favorites: 2,
            carts: 1,
            cartsSignedIn: 1,
            // Вошедший и в избранном, и в корзине — один человек.
            people: 2,
            inOrders: false,
        });

        const result = await deleteItem(prisma, storage, id);

        expect(result.ok).toBe(true);
        expect(await prisma.product.findUnique({ where: { id } })).toBeNull();
        expect(await prisma.favorite.count({ where: { productId: id } })).toBe(
            0
        );
        expect(await prisma.cartItem.count({ where: { productId: id } })).toBe(
            0
        );
        expect(folders).toEqual([`shop/${id}`]);
    });

    it('вещь из заказа удалить нельзя — даже из отменённого', async () => {
        const id = await seedItem();
        await seedOrder(id, { status: 'CANCELLED' });
        const { storage, folders } = fakeStorage();

        expect((await loadItemState(prisma, id, new Date()))?.inOrders).toBe(
            true
        );
        const result = await deleteItem(prisma, storage, id);

        expect(result).toEqual({ ok: false, code: 'IN_ORDER' });
        expect(
            await prisma.product.findUnique({ where: { id } })
        ).not.toBeNull();
        expect(folders).toEqual([]);
    });
});
