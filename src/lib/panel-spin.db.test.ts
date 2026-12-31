import 'dotenv/config';

import { randomBytes, randomUUID } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaClient } from '@/generated/prisma';

import { publicPhotoUrl, storagePathOf } from './item-photos';
import {
    deleteDraft,
    loadDraftForEdit,
    publishDraft,
    saveDraft,
} from './panel-draft-service';
import type { ParsedDraft } from './panel-drafts';
import type { ParsedItem } from './panel-item-form';
import {
    deleteItem,
    loadItemForEdit,
    publishItem,
    updateItem,
    type ItemStorage,
} from './panel-item-service';
import { SPIN_SETS, type SpinValue } from './three-sixty';

/**
 * Съёмка 360° на настоящей базе (задача 39, сценарии 6–9): что сервер
 * принимает, что записывает и какие папки удаляет. Хранилище —
 * заглушка: список файлов задаёт тест, удаления записываются. Настоящие
 * файлы — `e2e/panel-spin.spec.ts`.
 *
 * Данные — свои: категория `e2e-<случайное>`, вещи и черновики в ней.
 * Всё убирается за собой.
 */
const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const BASE = 'https://nnmvfkxukiifiucgjdra.supabase.co';
const SEED_BACK = `${BASE}/storage/v1/object/public/jane-art/shop/woman/woman_back.webp`;
const SEED_FRONT = `${BASE}/storage/v1/object/public/jane-art/shop/woman/woman_front.webp`;

const tag = randomBytes(3).toString('hex');
const prefix = `e2e-${tag}`;
let categoryId = '';
const draftIds: string[] = [];

/**
 * Хранилище-заглушка: файлы лежат там, куда их положил тест
 * (`uploaded`); `list` отвечает по ним, удаления записываются.
 */
function fakeStorage() {
    const files = new Map<string, string[]>();
    const listed: string[] = [];
    const folders: string[] = [];
    const removed: string[][] = [];
    const storage: ItemStorage = {
        publicUrl: path => publicPhotoUrl(path, BASE),
        pathOf: url => storagePathOf(url, BASE),
        remove: async paths => {
            removed.push(paths);
        },
        removeFolder: async folder => {
            folders.push(folder);
        },
        list: async folder => {
            listed.push(folder);
            return (files.get(folder) ?? []).map(name => ({ name, size: 40 }));
        },
    };
    /** Съёмка целиком: три набора по N файлов `001…N`. */
    const uploaded = (folder: string, frames: number) => {
        for (const set of SPIN_SETS) {
            files.set(
                `${folder}/${set}`,
                Array.from(
                    { length: frames },
                    (_, i) => `${String(i + 1).padStart(3, '0')}.webp`
                )
            );
        }
    };
    return { storage, files, listed, folders, removed, uploaded };
}

const spinFolder = (id: string, tail = randomBytes(3).toString('hex')) =>
    `shop/${id}/360-${tail}`;

function item(id: string, spin: SpinValue | null = null): ParsedItem {
    return {
        front: `shop/${id}/front-a1.webp`,
        back: `shop/${id}/back-a1.webp`,
        title: `E2E ${tag} Giro`,
        category: { kind: 'existing', id: categoryId },
        size: 'M (Unisex)',
        price: 15000,
        materials: null,
        description: 'Вещь для теста съёмки.',
        publishedAt: null,
        links: [],
        spin,
    };
}

/** Правка вещи из базы: фото те же, что в базе. */
function edit(spin: SpinValue | null): ParsedItem {
    return { ...item('x', spin), front: SEED_FRONT, back: SEED_BACK };
}

function draft(spin: SpinValue | null = null): ParsedDraft {
    return {
        front: null,
        back: null,
        title: `E2E ${tag} Черновик`,
        category: null,
        size: null,
        price: null,
        materials: null,
        description: null,
        links: [],
        spin,
    };
}

async function seedItem(folder: string, frames: number) {
    const id = randomUUID();
    await prisma.product.create({
        data: {
            id,
            title: `E2E ${tag} ${id.slice(0, 6)}`,
            slug: `${prefix}-${id.slice(0, 8)}`,
            description: 'Вещь для теста съёмки.',
            price: 12500,
            size: 'L (Oversize)',
            thumbnailFront: SEED_FRONT,
            thumbnailBack: SEED_BACK,
            sequenceFolder: folder,
            sequenceFrameCount: frames,
            categoryId,
            publishedAt: new Date(Date.now() - 60_000),
        },
    });
    return id;
}

async function spinOf(id: string) {
    return prisma.product.findUniqueOrThrow({
        where: { id },
        select: { sequenceFolder: true, sequenceFrameCount: true },
    });
}

beforeAll(async () => {
    const category = await prisma.category.create({
        data: { slug: prefix, name: `E2E ${tag}` },
    });
    categoryId = category.id;
});

afterAll(async () => {
    await prisma.draft.deleteMany({ where: { id: { in: draftIds } } });
    await prisma.product.deleteMany({
        where: { category: { slug: { startsWith: prefix } } },
    });
    await prisma.category.deleteMany({
        where: { slug: { startsWith: prefix } },
    });
    await prisma.$disconnect();
});

describe('сценарий 1: новая вещь со съёмкой', () => {
    it('папка и число кадров записаны; хранилище проверено', async () => {
        const id = randomUUID();
        const { storage, uploaded, listed } = fakeStorage();
        const folder = spinFolder(id);
        uploaded(folder, 12);

        const result = await publishItem(
            prisma,
            storage,
            id,
            item(id, { folder, frames: 12 })
        );

        expect(result).toMatchObject({ ok: true });
        expect(await spinOf(id)).toEqual({
            sequenceFolder: folder,
            sequenceFrameCount: 12,
        });
        expect(listed.sort()).toEqual(
            SPIN_SETS.map(set => `${folder}/${set}`).sort()
        );
    });

    it('без съёмки — папка пустая, кадров 0, хранилище не спрашиваем', async () => {
        const id = randomUUID();
        const { storage, listed } = fakeStorage();

        await publishItem(prisma, storage, id, item(id, null));

        expect(await spinOf(id)).toEqual({
            sequenceFolder: '',
            sequenceFrameCount: 0,
        });
        expect(listed).toEqual([]);
    });
});

describe('сценарий 6: сервер на прямой вызов', () => {
    const other = '11111111-2222-4333-8444-555555555555';

    it.each([
        ['чужая папка', () => spinFolder(other), 12, 'BAD_SPIN'],
        [
            'папка не того вида',
            (id: string) => `shop/${id}/photos`,
            12,
            'BAD_SPIN',
        ],
        ['общая папка сида у новой вещи', () => 'sequence', 174, 'BAD_SPIN'],
        ['кадров 11', (id: string) => spinFolder(id, 'k11'), 11, 'BAD_SPIN'],
        ['кадров 361', (id: string) => spinFolder(id, 'k361'), 361, 'BAD_SPIN'],
    ])(
        'новая вещь: %s — отказ, ничего не записано',
        async (_, folderOf, frames, code) => {
            const id = randomUUID();
            const { storage, uploaded } = fakeStorage();
            const folder = folderOf(id);
            uploaded(folder, frames);

            const result = await publishItem(
                prisma,
                storage,
                id,
                item(id, { folder, frames })
            );

            expect(result).toEqual({ ok: false, code });
            expect(
                await prisma.product.findUnique({ where: { id } })
            ).toBeNull();
        }
    );

    it('в хранилище не хватает одного файла — отказ, ничего не записано', async () => {
        const id = randomUUID();
        const { storage, uploaded, files } = fakeStorage();
        const folder = spinFolder(id);
        uploaded(folder, 12);
        files.set(
            `${folder}/tablet`,
            files.get(`${folder}/tablet`)!.filter(name => name !== '007.webp')
        );

        const result = await publishItem(
            prisma,
            storage,
            id,
            item(id, { folder, frames: 12 })
        );

        expect(result).toEqual({ ok: false, code: 'SPIN_MISSING' });
        expect(await prisma.product.findUnique({ where: { id } })).toBeNull();
    });

    it('правка: не хватает файла — отказ, в базе прежняя съёмка', async () => {
        const id = await seedItem('sequence', 174);
        const { storage, uploaded, files } = fakeStorage();
        const folder = spinFolder(id);
        uploaded(folder, 12);
        files.delete(`${folder}/mobile`);
        const before = await prisma.product.findUniqueOrThrow({
            where: { id },
        });

        const result = await updateItem(
            prisma,
            storage,
            id,
            edit({ folder, frames: 12 })
        );

        expect(result).toEqual({ ok: false, code: 'SPIN_MISSING' });
        const after = await prisma.product.findUniqueOrThrow({
            where: { id },
        });
        expect(after.updatedAt).toEqual(before.updatedAt);
        expect(after.sequenceFolder).toBe('sequence');
    });

    it('правка: чужая папка — отказ', async () => {
        const id = await seedItem('', 0);
        const { storage, uploaded } = fakeStorage();
        const folder = spinFolder(other);
        uploaded(folder, 12);

        expect(
            await updateItem(prisma, storage, id, edit({ folder, frames: 12 }))
        ).toEqual({ ok: false, code: 'BAD_SPIN' });
        expect(await spinOf(id)).toEqual({
            sequenceFolder: '',
            sequenceFrameCount: 0,
        });
    });
});

describe('сценарий 7: вещь сида с общей съёмкой sequence', () => {
    it('нынешняя папка без изменений принимается без проверки хранилища', async () => {
        const id = await seedItem('sequence', 174);
        const { storage, listed, folders } = fakeStorage();

        const result = await updateItem(
            prisma,
            storage,
            id,
            edit({ folder: 'sequence', frames: 174 })
        );

        expect(result).toMatchObject({ ok: true });
        expect(await spinOf(id)).toEqual({
            sequenceFolder: 'sequence',
            sequenceFrameCount: 174,
        });
        expect(listed).toEqual([]);
        expect(folders).toEqual([]);
    });

    it('у общей папки другое число кадров — отказ: это уже не та съёмка', async () => {
        const id = await seedItem('sequence', 174);
        const { storage } = fakeStorage();

        expect(
            await updateItem(
                prisma,
                storage,
                id,
                edit({ folder: 'sequence', frames: 12 })
            )
        ).toEqual({ ok: false, code: 'BAD_SPIN' });
    });

    it('«Заменить съёмку» — у вещи новая папка, sequence не удаляется', async () => {
        const id = await seedItem('sequence', 174);
        const { storage, uploaded, folders, removed } = fakeStorage();
        const folder = spinFolder(id);
        uploaded(folder, 12);

        const result = await updateItem(
            prisma,
            storage,
            id,
            edit({ folder, frames: 12 })
        );

        expect(result).toMatchObject({ ok: true });
        expect(await spinOf(id)).toEqual({
            sequenceFolder: folder,
            sequenceFrameCount: 12,
        });
        expect(folders).toEqual([]);
        expect(removed).toEqual([]);
    });

    it('«Убрать съёмку» — папка пустая, кадров 0, sequence на месте', async () => {
        const id = await seedItem('sequence', 174);
        const { storage, folders } = fakeStorage();

        const result = await updateItem(prisma, storage, id, edit(null));

        expect(result).toMatchObject({ ok: true });
        expect(await spinOf(id)).toEqual({
            sequenceFolder: '',
            sequenceFrameCount: 0,
        });
        expect(folders).toEqual([]);
    });
});

describe('сценарий 8: вещь со своей съёмкой', () => {
    it('замена — старая папка удалена после записи', async () => {
        const id = randomUUID();
        const old = spinFolder(id, 'old1');
        await seedItemWithId(id, old, 12);
        const { storage, uploaded, folders } = fakeStorage();
        const fresh = spinFolder(id, 'new1');
        uploaded(fresh, 24);

        const result = await updateItem(
            prisma,
            storage,
            id,
            edit({ folder: fresh, frames: 24 })
        );

        expect(result).toMatchObject({ ok: true });
        expect(await spinOf(id)).toEqual({
            sequenceFolder: fresh,
            sequenceFrameCount: 24,
        });
        expect(folders).toEqual([old]);
    });

    it('«Убрать съёмку» — своя папка удалена', async () => {
        const id = randomUUID();
        const old = spinFolder(id, 'old2');
        await seedItemWithId(id, old, 12);
        const { storage, folders } = fakeStorage();

        await updateItem(prisma, storage, id, edit(null));

        expect(folders).toEqual([old]);
    });

    it('сохранение без смены съёмки — папку не трогаем', async () => {
        const id = randomUUID();
        const own = spinFolder(id, 'keep');
        await seedItemWithId(id, own, 12);
        const { storage, folders, listed } = fakeStorage();

        await updateItem(
            prisma,
            storage,
            id,
            edit({ folder: own, frames: 12 })
        );

        expect(folders).toEqual([]);
        expect(listed).toEqual([]);
    });

    it('удаление вещи — удаляется вся папка вещи (со вложенными — в хранилище)', async () => {
        const id = randomUUID();
        await seedItemWithId(id, spinFolder(id), 12);
        const { storage, folders } = fakeStorage();

        expect(await deleteItem(prisma, storage, id)).toMatchObject({
            ok: true,
        });
        expect(folders).toEqual([`shop/${id}`]);
    });

    it('форма правки получает съёмку вещи', async () => {
        const id = randomUUID();
        const own = spinFolder(id);
        await seedItemWithId(id, own, 12);

        expect(await loadItemForEdit(prisma, id)).toMatchObject({
            sequenceFolder: own,
            sequenceFrameCount: 12,
        });
    });
});

describe('сценарий 9: черновик со съёмкой', () => {
    it('черновик хранит загруженную целиком съёмку', async () => {
        const id = newDraftId();
        const { storage, uploaded } = fakeStorage();
        const folder = spinFolder(id);
        uploaded(folder, 12);

        const result = await saveDraft(
            prisma,
            storage,
            id,
            draft({ folder, frames: 12 }),
            'new'
        );

        expect(result).toEqual({ ok: true });
        expect(await loadDraftForEdit(prisma, id)).toMatchObject({
            sequenceFolder: folder,
            sequenceFrameCount: 12,
        });
    });

    it('сценарий 5: съёмка не догружена — черновик сохраняется без неё', async () => {
        const id = newDraftId();
        const { storage } = fakeStorage();

        // Форма шлёт `spin: null`: в черновик идёт только загруженная целиком.
        expect(
            await saveDraft(prisma, storage, id, draft(null), 'new')
        ).toEqual({ ok: true });
        expect(await loadDraftForEdit(prisma, id)).toMatchObject({
            sequenceFolder: '',
            sequenceFrameCount: 0,
        });
    });

    it('черновик: не хватает файла или чужая папка — отказ, черновик прежний', async () => {
        const id = newDraftId();
        const { storage, uploaded, files } = fakeStorage();
        await saveDraft(prisma, storage, id, draft(null), 'new');
        const folder = spinFolder(id);
        uploaded(folder, 12);
        files.delete(`${folder}/desktop`);

        expect(
            await saveDraft(
                prisma,
                storage,
                id,
                draft({ folder, frames: 12 }),
                'draft'
            )
        ).toEqual({ ok: false, code: 'SPIN_MISSING' });
        expect(
            await saveDraft(
                prisma,
                storage,
                id,
                draft({
                    folder: 'shop/11111111-2222-4333-8444-555555555555/360-a1',
                    frames: 12,
                }),
                'draft'
            )
        ).toEqual({ ok: false, code: 'BAD_SPIN' });
        expect(await loadDraftForEdit(prisma, id)).toMatchObject({
            sequenceFolder: '',
        });
    });

    it('замена съёмки в черновике — старая папка удалена', async () => {
        const id = newDraftId();
        const { storage, uploaded, folders } = fakeStorage();
        const old = spinFolder(id, 'old');
        const fresh = spinFolder(id, 'new');
        uploaded(old, 12);
        uploaded(fresh, 12);
        await saveDraft(
            prisma,
            storage,
            id,
            draft({ folder: old, frames: 12 }),
            'new'
        );

        await saveDraft(
            prisma,
            storage,
            id,
            draft({ folder: fresh, frames: 12 }),
            'draft'
        );

        expect(folders).toEqual([old]);
    });

    it('публикация черновика переносит съёмку на вещь — без повторной проверки той же папки', async () => {
        const id = newDraftId();
        const { storage, uploaded, listed, folders } = fakeStorage();
        const folder = spinFolder(id);
        uploaded(folder, 12);
        await saveDraft(
            prisma,
            storage,
            id,
            draft({ folder, frames: 12 }),
            'new'
        );
        listed.length = 0;

        const result = await publishDraft(prisma, storage, id, {
            ...item(id, { folder, frames: 12 }),
            ...draftPhotos(id),
        });

        expect(result).toMatchObject({ ok: true });
        expect(await spinOf(id)).toEqual({
            sequenceFolder: folder,
            sequenceFrameCount: 12,
        });
        expect(listed).toEqual([]);
        expect(folders).toEqual([]);
        expect(await prisma.draft.findUnique({ where: { id } })).toBeNull();
    });

    it('публикация черновика с новой съёмкой — проверка хранилища и удаление прежней', async () => {
        const id = newDraftId();
        const { storage, uploaded, files, folders } = fakeStorage();
        const old = spinFolder(id, 'old');
        const fresh = spinFolder(id, 'new');
        uploaded(old, 12);
        await saveDraft(
            prisma,
            storage,
            id,
            draft({ folder: old, frames: 12 }),
            'new'
        );

        // Новая не догружена — отказ, черновик на месте.
        uploaded(fresh, 12);
        files.delete(`${fresh}/tablet`);
        expect(
            await publishDraft(prisma, storage, id, {
                ...item(id, { folder: fresh, frames: 12 }),
                ...draftPhotos(id),
            })
        ).toEqual({ ok: false, code: 'SPIN_MISSING' });
        expect(await prisma.draft.findUnique({ where: { id } })).not.toBeNull();

        uploaded(fresh, 12);
        const result = await publishDraft(prisma, storage, id, {
            ...item(id, { folder: fresh, frames: 12 }),
            ...draftPhotos(id),
        });

        expect(result).toMatchObject({ ok: true });
        expect(await spinOf(id)).toMatchObject({ sequenceFolder: fresh });
        expect(folders).toEqual([old]);
    });

    it('удаление черновика со съёмкой — его папка удаляется целиком', async () => {
        const id = newDraftId();
        const { storage, uploaded, folders } = fakeStorage();
        const folder = spinFolder(id);
        uploaded(folder, 12);
        await saveDraft(
            prisma,
            storage,
            id,
            draft({ folder, frames: 12 }),
            'new'
        );

        expect(await deleteDraft(prisma, storage, id)).toEqual({ ok: true });
        expect(folders).toEqual([`shop/${id}`]);
    });
});

async function seedItemWithId(id: string, folder: string, frames: number) {
    await prisma.product.create({
        data: {
            id,
            title: `E2E ${tag} ${id.slice(0, 6)}`,
            slug: `${prefix}-${id.slice(0, 8)}`,
            description: 'Вещь для теста съёмки.',
            price: 12500,
            size: 'L (Oversize)',
            thumbnailFront: SEED_FRONT,
            thumbnailBack: SEED_BACK,
            sequenceFolder: folder,
            sequenceFrameCount: frames,
            categoryId,
            publishedAt: new Date(Date.now() - 60_000),
        },
    });
}

function newDraftId() {
    const id = randomUUID();
    draftIds.push(id);
    return id;
}

/** Фото публикуемого черновика — только что загруженные в его папку. */
function draftPhotos(id: string) {
    return {
        front: `shop/${id}/front-a1.webp`,
        back: `shop/${id}/back-a1.webp`,
    };
}
