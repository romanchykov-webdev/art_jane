import 'dotenv/config';

import { randomBytes, randomUUID } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaClient } from '@/generated/prisma';

import { publicPhotoUrl, storagePathOf } from './item-photos';
import { saveCategories } from './panel-category-service';
import {
    deleteDraft,
    loadDraftForEdit,
    loadDrafts,
    publishDraft,
    saveDraft,
} from './panel-draft-service';
import type { ParsedDraft } from './panel-drafts';
import type { ParsedItem } from './panel-item-form';
import { publishItem, type ItemStorage } from './panel-item-service';
import { loadPanelItems } from './panel-query';
import { loadCatalog, loadHomeCategories } from './storefront-queries';

/**
 * Черновики на настоящей базе (задача 37, сценарии 1, 3–8). Хранилище —
 * заглушка, которая записывает удаления; настоящие файлы — в
 * `e2e/panel-drafts.spec.ts`.
 *
 * Данные — свои: категории `e2e-<случайное>…`, черновики и вещи с
 * названием `E2E <случайное> …`. Всё убирается за собой.
 */
const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const BASE = 'https://nnmvfkxukiifiucgjdra.supabase.co';
const SEED_FRONT = `${BASE}/storage/v1/object/public/jane-art/shop/woman/woman_front.webp`;

const tag = randomBytes(3).toString('hex');
const prefix = `e2e-${tag}`;
const titlePrefix = `E2E ${tag}`;
let categoryId = '';
/** Id всех черновиков и вещей прогона — для уборки. */
const made = new Set<string>();

function fakeStorage(fail = false) {
    const removed: string[][] = [];
    const folders: string[] = [];
    const storage: ItemStorage = {
        publicUrl: path => publicPhotoUrl(path, BASE),
        pathOf: url => storagePathOf(url, BASE),
        remove: async paths => {
            removed.push(paths);
        },
        removeFolder: async folder => {
            if (fail) throw new Error('хранилище недоступно');
            folders.push(folder);
        },
        list: async () => [],
    };
    return { storage, removed, folders };
}

function newId() {
    const id = randomUUID();
    made.add(id);
    return id;
}

const url = (id: string, name: string) =>
    publicPhotoUrl(`shop/${id}/${name}.webp`, BASE);

function draft(over: Partial<ParsedDraft> = {}): ParsedDraft {
    return {
        front: null,
        back: null,
        title: null,
        category: null,
        size: null,
        price: null,
        materials: null,
        description: null,
        links: [],
        spin: null,
        ...over,
    };
}

function full(id: string, over: Partial<ParsedItem> = {}): ParsedItem {
    return {
        front: `shop/${id}/front-a1.webp`,
        back: `shop/${id}/back-a1.webp`,
        title: `${titlePrefix} Ombra ${id.slice(0, 4)}`,
        category: { kind: 'existing', id: categoryId },
        size: 'L (Oversize)',
        price: 12500,
        materials: null,
        description: 'Черновик для теста.',
        publishedAt: null,
        links: [],
        spin: null,
        ...over,
    };
}

/** Полный черновик в базе: фото уже сохранены его же адресами. */
async function seedFullDraft(over: Record<string, unknown> = {}) {
    const id = newId();
    await prisma.draft.create({
        data: {
            id,
            title: `${titlePrefix} Ombra ${id.slice(0, 4)}`,
            description: 'Черновик для теста.',
            price: 12500,
            size: 'L (Oversize)',
            categoryId,
            thumbnailFront: url(id, 'front-a1'),
            thumbnailBack: url(id, 'back-a1'),
            ...over,
        },
    });
    return id;
}

beforeAll(async () => {
    const category = await prisma.category.create({
        data: { slug: prefix, name: titlePrefix },
    });
    categoryId = category.id;
    // Вещь, которая уже на витрине: опубликованный черновик встанет выше.
    const older = newId();
    await prisma.product.create({
        data: {
            id: older,
            title: `${titlePrefix} older`,
            slug: `${prefix}-older`,
            description: 'Старая вещь.',
            price: 10000,
            size: 'M',
            thumbnailFront: SEED_FRONT,
            thumbnailBack: SEED_FRONT,
            sequenceFolder: '',
            sequenceFrameCount: 0,
            categoryId,
            createdAt: new Date(Date.now() - 3_600_000),
            publishedAt: new Date(Date.now() - 3_600_000),
        },
    });
});

afterAll(async () => {
    // Каждый шаг — сам по себе: упавший первый не оставляет в базе остальное.
    const steps = [
        () => prisma.draft.deleteMany({ where: { id: { in: [...made] } } }),
        () => prisma.product.deleteMany({ where: { id: { in: [...made] } } }),
        () =>
            prisma.category.deleteMany({
                where: {
                    OR: [
                        { slug: { startsWith: prefix } },
                        { name: { startsWith: titlePrefix } },
                    ],
                },
            }),
    ];
    for (const step of steps) {
        await step().catch(error => console.error('[cleanup]', error));
    }
    await prisma.$disconnect();
});

describe('сценарий 1: новая вещь только с названием → черновик', () => {
    it('черновик в разделе первым, в «Вещах» и на витрине его нет', async () => {
        const first = newId();
        const second = newId();
        const before = await prisma.draft.count();
        const { storage } = fakeStorage();

        await expect(
            saveDraft(
                prisma,
                storage,
                first,
                draft({ title: `${titlePrefix} first` }),
                'new'
            )
        ).resolves.toEqual({ ok: true });
        await new Promise(done => setTimeout(done, 20));
        await expect(
            saveDraft(
                prisma,
                storage,
                second,
                draft({ title: `${titlePrefix} Notte` }),
                'new'
            )
        ).resolves.toEqual({ ok: true });

        expect(await prisma.draft.count()).toBe(before + 2);

        const drafts = (await loadDrafts(prisma)).filter(d => made.has(d.id));
        expect(drafts.slice(0, 2).map(d => d.id)).toEqual([second, first]);
        expect(drafts[0]).toMatchObject({
            title: `${titlePrefix} Notte`,
            price: null,
            size: null,
            categoryName: null,
            thumbnailFront: null,
            thumbnailBack: null,
        });

        const { items } = await loadPanelItems(prisma);
        expect(items.map(i => i.id)).not.toContain(second);
        const { products } = await loadCatalog(prisma, undefined, new Date());
        expect(products.map(p => p.id)).not.toContain(second);
        expect(await prisma.product.count({ where: { id: second } })).toBe(0);
    });

    it('фото — только из папки этого черновика; адрес хранится публичный', async () => {
        const id = newId();
        const { storage } = fakeStorage();

        await expect(
            saveDraft(
                prisma,
                storage,
                id,
                draft({ front: `shop/${randomUUID()}/front-a1.webp` }),
                'new'
            )
        ).resolves.toEqual({ ok: false, code: 'BAD_PHOTO' });
        await expect(
            saveDraft(prisma, storage, id, draft({ back: SEED_FRONT }), 'new')
        ).resolves.toEqual({ ok: false, code: 'BAD_PHOTO' });
        expect(await loadDraftForEdit(prisma, id)).toBeNull();

        await saveDraft(
            prisma,
            storage,
            id,
            draft({ front: `shop/${id}/front-a1.webp` }),
            'new'
        );
        const saved = await loadDraftForEdit(prisma, id);
        expect(saved?.thumbnailFront).toBe(url(id, 'front-a1'));
        expect(saved?.thumbnailBack).toBeNull();
    });
});

describe('черновик дозаполняется', () => {
    it('сохранение черновика — поля обновлены, заменённое своё фото удалено', async () => {
        const id = newId();
        const { storage, removed } = fakeStorage();
        await saveDraft(
            prisma,
            storage,
            id,
            draft({
                title: `${titlePrefix} fill`,
                front: `shop/${id}/front-a1.webp`,
            }),
            'new'
        );

        await expect(
            saveDraft(
                prisma,
                storage,
                id,
                draft({
                    title: `${titlePrefix} fill`,
                    front: `shop/${id}/front-b2.webp`,
                    back: `shop/${id}/back-a1.webp`,
                    price: 12500,
                    size: 'L',
                    category: { kind: 'existing', id: categoryId },
                    description: 'Описание.',
                }),
                'draft'
            )
        ).resolves.toEqual({ ok: true });

        const saved = await loadDraftForEdit(prisma, id);
        expect(saved).toMatchObject({
            thumbnailFront: url(id, 'front-b2'),
            thumbnailBack: url(id, 'back-a1'),
            price: 12500,
            size: 'L',
            categoryId,
            description: 'Описание.',
        });
        expect(removed).toEqual([[`shop/${id}/front-a1.webp`]]);

        // Прежний адрес — сохраняется как был, без удаления.
        await saveDraft(
            prisma,
            storage,
            id,
            draft({ front: url(id, 'front-b2') }),
            'draft'
        );
        expect((await loadDraftForEdit(prisma, id))?.thumbnailFront).toBe(
            url(id, 'front-b2')
        );
        // Спину из формы не прислали — фото убрано из черновика и из хранилища.
        expect(removed.at(-1)).toEqual([`shop/${id}/back-a1.webp`]);
    });

    it('новая категория — хранится именем, сама категория не заводится', async () => {
        const id = newId();
        const { storage } = fakeStorage();
        const name = `${titlePrefix} Куртки`;

        await saveDraft(
            prisma,
            storage,
            id,
            draft({ category: { kind: 'new', name } }),
            'new'
        );
        const saved = await loadDraftForEdit(prisma, id);
        expect(saved).toMatchObject({ categoryId: null, categoryName: name });
        expect(await prisma.category.count({ where: { name } })).toBe(0);
        const card = (await loadDrafts(prisma)).find(d => d.id === id);
        expect(card?.categoryName).toBe(name);

        // Имя совпало с нынешней (без учёта регистра) — берётся она.
        await saveDraft(
            prisma,
            storage,
            id,
            draft({
                category: { kind: 'new', name: titlePrefix.toLowerCase() },
            }),
            'draft'
        );
        expect(await loadDraftForEdit(prisma, id)).toMatchObject({
            categoryId,
            categoryName: null,
        });
    });

    it('черновика уже нет — сохранение черновика отказывает, а не воскрешает его', async () => {
        const id = newId();
        await expect(
            saveDraft(
                prisma,
                fakeStorage().storage,
                id,
                draft({ title: 'x' }),
                'draft'
            )
        ).resolves.toEqual({ ok: false, code: 'GONE' });
        expect(await loadDraftForEdit(prisma, id)).toBeNull();
    });

    it('вещь с этим id уже опубликована — черновиком её не сохранить', async () => {
        const id = newId();
        const { storage } = fakeStorage();
        await publishItem(prisma, storage, id, full(id));

        await expect(
            saveDraft(prisma, storage, id, draft({ title: 'x' }), 'new')
        ).resolves.toEqual({ ok: false, code: 'EXISTS' });
        expect(await loadDraftForEdit(prisma, id)).toBeNull();
    });

    it('исчезнувшая категория — отказ, как в форме', async () => {
        const id = newId();
        await expect(
            saveDraft(
                prisma,
                fakeStorage().storage,
                id,
                draft({ category: { kind: 'existing', id: randomUUID() } }),
                'new'
            )
        ).resolves.toEqual({ ok: false, code: 'NO_CATEGORY' });
    });
});

describe('сценарий 3: публикация — переход черновика в вещь', () => {
    it('вещь с тем же id, фото по прежним адресам, сверху своей категории; черновика нет', async () => {
        const id = await seedFullDraft();
        const { storage, removed, folders } = fakeStorage();
        const now = new Date();

        const result = await publishDraft(
            prisma,
            storage,
            id,
            full(id, {
                front: url(id, 'front-a1'),
                back: url(id, 'back-a1'),
            }),
            now
        );
        expect(result).toMatchObject({ ok: true });

        const product = await prisma.product.findUnique({ where: { id } });
        expect(product).toMatchObject({
            id,
            thumbnailFront: url(id, 'front-a1'),
            thumbnailBack: url(id, 'back-a1'),
            price: 12500,
            categoryId,
            sequenceFolder: '',
            sequenceFrameCount: 0,
        });
        expect(result.ok && result.slug).toBe(product?.slug);
        expect(product?.publishedAt.getTime()).toBe(now.getTime());
        expect(await loadDraftForEdit(prisma, id)).toBeNull();
        // Фото на месте: ничего не удалено и не перенесено.
        expect(removed).toEqual([]);
        expect(folders).toEqual([]);

        const later = new Date(now.getTime() + 1000);
        const home = await loadHomeCategories(prisma, later);
        const mine = home.find(c => c.id === categoryId);
        expect(mine?.products[0]?.id).toBe(id);
        const { items } = await loadPanelItems(prisma);
        expect(items.map(i => i.id)).toContain(id);
    });

    it('правки формы, не сохранённые черновиком, публикуются; заменённое фото удаляется', async () => {
        const id = await seedFullDraft();
        const { storage, removed } = fakeStorage();

        await publishDraft(
            prisma,
            storage,
            id,
            full(id, {
                title: `${titlePrefix} renamed ${id.slice(0, 4)}`,
                front: `shop/${id}/front-c3.webp`,
                back: url(id, 'back-a1'),
            })
        );
        const product = await prisma.product.findUniqueOrThrow({
            where: { id },
        });
        expect(product.title).toBe(`${titlePrefix} renamed ${id.slice(0, 4)}`);
        expect(product.thumbnailFront).toBe(url(id, 'front-c3'));
        expect(removed).toEqual([[`shop/${id}/front-a1.webp`]]);
    });

    it('новая категория черновика заводится при публикации', async () => {
        const name = `${titlePrefix} Костюмы`;
        const id = await seedFullDraft({
            categoryId: null,
            categoryName: name,
        });
        const { storage } = fakeStorage();

        const result = await publishDraft(
            prisma,
            storage,
            id,
            full(id, {
                front: url(id, 'front-a1'),
                back: url(id, 'back-a1'),
                category: { kind: 'new', name },
            })
        );
        expect(result.ok).toBe(true);
        const product = await prisma.product.findUniqueOrThrow({
            where: { id },
            select: { category: { select: { name: true } } },
        });
        expect(product.category.name).toBe(name);
    });

    it('чужое фото — отказ, вещь не создана, черновик цел', async () => {
        const id = await seedFullDraft();
        const { storage } = fakeStorage();
        await expect(
            publishDraft(
                prisma,
                storage,
                id,
                full(id, { front: SEED_FRONT, back: url(id, 'back-a1') })
            )
        ).resolves.toEqual({ ok: false, code: 'BAD_PHOTO' });
        expect(await prisma.product.count({ where: { id } })).toBe(0);
        expect(await loadDraftForEdit(prisma, id)).not.toBeNull();
    });
});

describe('сценарий 4: публикация с «Отложить до даты»', () => {
    it('вещь запланирована, на витрине её нет, черновика нет', async () => {
        const id = await seedFullDraft();
        const at = new Date(Date.now() + 86_400_000);

        const result = await publishDraft(
            prisma,
            fakeStorage().storage,
            id,
            full(id, {
                front: url(id, 'front-a1'),
                back: url(id, 'back-a1'),
                publishedAt: at,
            })
        );
        expect(result.ok).toBe(true);
        const product = await prisma.product.findUniqueOrThrow({
            where: { id },
        });
        expect(product.publishedAt.getTime()).toBe(at.getTime());
        expect(await loadDraftForEdit(prisma, id)).toBeNull();
        const { products } = await loadCatalog(prisma, prefix, new Date());
        expect(products.map(p => p.id)).not.toContain(id);
    });
});

describe('сценарий 5: повторная публикация — отказ, вещь одна', () => {
    it('второй вызов после первого — «черновика уже нет»', async () => {
        const id = await seedFullDraft();
        const data = full(id, {
            front: url(id, 'front-a1'),
            back: url(id, 'back-a1'),
        });
        const { storage } = fakeStorage();

        expect((await publishDraft(prisma, storage, id, data)).ok).toBe(true);
        await expect(publishDraft(prisma, storage, id, data)).resolves.toEqual({
            ok: false,
            code: 'GONE',
        });
        expect(await prisma.product.count({ where: { id } })).toBe(1);
    });

    it('две вкладки одновременно — одна публикует, вторая получает отказ', async () => {
        const id = await seedFullDraft();
        const data = full(id, {
            front: url(id, 'front-a1'),
            back: url(id, 'back-a1'),
        });
        const { storage } = fakeStorage();

        const results = await Promise.all([
            publishDraft(prisma, storage, id, data),
            publishDraft(prisma, storage, id, data),
        ]);
        expect(results.filter(r => r.ok)).toHaveLength(1);
        expect(results.filter(r => !r.ok)).toEqual([
            { ok: false, code: 'GONE' },
        ]);
        expect(await prisma.product.count({ where: { id } })).toBe(1);
        expect(await loadDraftForEdit(prisma, id)).toBeNull();
    });

    it('«Опубликовать» в форме новой вещи с id черновика — черновик уходит вместе', async () => {
        const id = await seedFullDraft();
        const { storage } = fakeStorage();
        const result = await publishItem(prisma, storage, id, full(id));
        expect(result.ok).toBe(true);
        expect(await loadDraftForEdit(prisma, id)).toBeNull();
        expect(await prisma.product.count({ where: { id } })).toBe(1);
    });
});

describe('сценарий 7: удаление черновика', () => {
    it('запись и папка черновика исчезли, чужие папки не тронуты', async () => {
        const id = await seedFullDraft();
        const { storage, folders, removed } = fakeStorage();

        await expect(deleteDraft(prisma, storage, id)).resolves.toEqual({
            ok: true,
        });
        expect(await loadDraftForEdit(prisma, id)).toBeNull();
        expect(folders).toEqual([`shop/${id}`]);
        expect(removed).toEqual([]);
    });

    it('хранилище упало — запись всё равно удалена, полуживого черновика нет', async () => {
        const id = await seedFullDraft();
        const spy = console.error;
        console.error = () => {};
        try {
            await expect(
                deleteDraft(prisma, fakeStorage(true).storage, id)
            ).resolves.toEqual({ ok: true });
        } finally {
            console.error = spy;
        }
        expect(await loadDraftForEdit(prisma, id)).toBeNull();
    });

    it('черновика нет (уже опубликован) — отказ, папку вещи не трогаем', async () => {
        const id = await seedFullDraft();
        const { storage, folders } = fakeStorage();
        await publishDraft(
            prisma,
            storage,
            id,
            full(id, { front: url(id, 'front-a1'), back: url(id, 'back-a1') })
        );

        await expect(deleteDraft(prisma, storage, id)).resolves.toEqual({
            ok: false,
            code: 'GONE',
        });
        expect(folders).toEqual([]);
        expect(await prisma.product.count({ where: { id } })).toBe(1);
    });
});

describe('сценарий 8: удаление категории, в которой лежит черновик', () => {
    it('категория удалена, у черновика «категории нет»', async () => {
        const doomed = await prisma.category.create({
            data: { slug: `${prefix}-doomed`, name: `${titlePrefix} doomed` },
        });
        const id = await seedFullDraft({ categoryId: doomed.id });

        await expect(
            saveCategories(prisma, {
                renames: [],
                deletes: [doomed.id],
                creates: [],
            })
        ).resolves.toEqual({ ok: true });

        expect(await prisma.category.count({ where: { id: doomed.id } })).toBe(
            0
        );
        expect(await loadDraftForEdit(prisma, id)).toMatchObject({
            categoryId: null,
            categoryName: null,
        });
        const card = (await loadDrafts(prisma)).find(d => d.id === id);
        expect(card?.categoryName).toBeNull();
    });
});
