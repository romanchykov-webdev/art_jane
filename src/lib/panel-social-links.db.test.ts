import 'dotenv/config';

import { randomBytes, randomUUID } from 'node:crypto';

import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaClient } from '@/generated/prisma';

import { publicPhotoUrl, storagePathOf } from './item-photos';
import {
    loadDraftForEdit,
    publishDraft,
    saveDraft,
} from './panel-draft-service';
import { draftToForm, parseDraftInput } from './panel-drafts';
import {
    emptyItemForm,
    parseItemInput,
    type ItemFormValues,
    type ParsedItem,
} from './panel-item-form';
import {
    deleteItem,
    loadItemLinks,
    publishItem,
    updateItem,
    type ItemStorage,
} from './panel-item-service';
import type { SocialLinkRow } from './social-links';
import { findStorefrontProduct } from './storefront-queries';

/**
 * «Эта вещь в соцсетях» на настоящей базе (задача 38, сценарии 1–3, 6–9).
 * Ссылки идут тем же путём, что из экшенов: значения формы — через
 * `parseItemInput` / `parseDraftInput`, потом сервис. Хранилище —
 * заглушка: файлы здесь не нужны, сервер проверяет путь фото.
 *
 * Данные — свои: категория `e2e-<случайное>`, вещи в ней, черновики по
 * своим id. Всё убирается за собой.
 */
const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const BASE = 'https://nnmvfkxukiifiucgjdra.supabase.co';
const storage: ItemStorage = {
    publicUrl: path => publicPhotoUrl(path, BASE),
    pathOf: url => storagePathOf(url, BASE),
    remove: async () => {},
    removeFolder: async () => {},
    list: async () => [],
};

const tag = randomBytes(3).toString('hex');
const prefix = `e2e-${tag}`;
let categoryId = '';
const drafts = new Set<string>();

const TIKTOK = 'https://vm.tiktok.com/ZNd8Jw2aQ/';
const INSTAGRAM = 'https://www.instagram.com/reel/C9xK2LmN4pQ/';
const YOUTUBE = 'https://youtu.be/aB3dE5fG7hI';

function form(id: string, links: SocialLinkRow[]): ItemFormValues {
    return {
        ...emptyItemForm(),
        front: `shop/${id}/front-a1.webp`,
        back: `shop/${id}/back-a1.webp`,
        title: `E2E ${tag} Notte`,
        category: { kind: 'existing', id: categoryId },
        size: 'M (Unisex)',
        price: '150',
        description: 'Вещь для теста ссылок на публикации.',
        links,
    };
}

/** Как экшен: значения формы проверяются той же функцией. */
function parsed(id: string, links: SocialLinkRow[]): ParsedItem {
    const result = parseItemInput(form(id, links));
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    return result.data;
}

async function published(links: SocialLinkRow[]) {
    const id = randomUUID();
    const result = await publishItem(prisma, storage, id, parsed(id, links));
    if (!result.ok) throw new Error(result.code);
    return { id, slug: result.slug };
}

/** Что видит покупатель на странице вещи. */
async function storefrontLinks(slug: string) {
    const product = await findStorefrontProduct(prisma, slug, new Date());
    return product?.socialLinks;
}

function tableRows(productId: string) {
    return prisma.productSocialLink.findMany({
        where: { productId },
        orderBy: { position: 'asc' },
        select: { network: true, url: true, position: true },
    });
}

beforeAll(async () => {
    const category = await prisma.category.create({
        data: { slug: prefix, name: `E2E ${tag}` },
    });
    categoryId = category.id;
});

afterAll(async () => {
    await prisma.draft.deleteMany({ where: { id: { in: [...drafts] } } });
    await prisma.product.deleteMany({
        where: { category: { slug: { startsWith: prefix } } },
    });
    await prisma.category.deleteMany({
        where: { slug: { startsWith: prefix } },
    });
    await prisma.$disconnect();
});

describe('сценарий 1: новая вещь со ссылкой', () => {
    it('хвост отрезан, ссылка — у вещи и на её странице', async () => {
        const { id, slug } = await published([
            {
                network: 'TIKTOK',
                url: 'vm.tiktok.com/ZNd8Jw2aQ/?_t=ZN-8sXyzAbC&_r=1',
            },
        ]);

        expect(await tableRows(id)).toEqual([
            { network: 'TIKTOK', url: TIKTOK, position: 0 },
        ]);
        expect(await storefrontLinks(slug)).toEqual([
            { network: 'TIKTOK', url: TIKTOK },
        ]);
    });

    it('без ссылок — у вещи пусто, строки «В соцсетях» нет', async () => {
        const { id, slug } = await published([]);

        expect(await tableRows(id)).toEqual([]);
        expect(await storefrontLinks(slug)).toEqual([]);
    });
});

describe('сценарий 2: порядок — порядок добавления', () => {
    it('Instagram, потом TikTok — на странице в этом порядке', async () => {
        const { slug } = await published([
            { network: 'INSTAGRAM', url: INSTAGRAM },
            { network: 'TIKTOK', url: TIKTOK },
        ]);

        expect(await storefrontLinks(slug)).toEqual([
            { network: 'INSTAGRAM', url: INSTAGRAM },
            { network: 'TIKTOK', url: TIKTOK },
        ]);
    });

    it('убрали Instagram и добавили снова — он последний', async () => {
        const { id, slug } = await published([
            { network: 'INSTAGRAM', url: INSTAGRAM },
            { network: 'TIKTOK', url: TIKTOK },
        ]);

        const result = await updateItem(
            prisma,
            storage,
            id,
            parsed(id, [
                { network: 'TIKTOK', url: TIKTOK },
                { network: 'INSTAGRAM', url: INSTAGRAM },
            ])
        );

        expect(result).toMatchObject({ ok: true });
        expect(await storefrontLinks(slug)).toEqual([
            { network: 'TIKTOK', url: TIKTOK },
            { network: 'INSTAGRAM', url: INSTAGRAM },
        ]);
    });

    it('правка вещи открывает ссылки в том же порядке', async () => {
        const { id } = await published([
            { network: 'YOUTUBE', url: YOUTUBE },
            { network: 'TIKTOK', url: TIKTOK },
        ]);

        expect(await loadItemLinks(prisma, id)).toEqual([
            { network: 'YOUTUBE', url: YOUTUBE },
            { network: 'TIKTOK', url: TIKTOK },
        ]);
    });
});

describe('сценарий 3: черновик хранит неверную ссылку', () => {
    it('сохранился как ввели, открытый снова — та же ссылка', async () => {
        const id = randomUUID();
        drafts.add(id);
        const input = parseDraftInput({
            ...emptyItemForm(),
            title: `E2E ${tag} Черновик`,
            links: [{ network: 'TIKTOK', url: 'tiktok.com/@jane.art24' }],
        });
        if (!input.ok) throw new Error('черновик не разобран');

        expect(await saveDraft(prisma, storage, id, input.data, 'new')).toEqual(
            { ok: true }
        );

        const draft = await loadDraftForEdit(prisma, id);
        expect(draftToForm(draft!).links).toEqual([
            { network: 'TIKTOK', url: 'tiktok.com/@jane.art24' },
        ]);
    });
});

describe('сценарий 6: отказ — ничего не записано', () => {
    it('исчезнувшая категория — ни вещи, ни ссылок', async () => {
        const id = randomUUID();
        const data = {
            ...parsed(id, [{ network: 'TIKTOK', url: TIKTOK }]),
            category: { kind: 'existing' as const, id: randomUUID() },
        };

        expect(await publishItem(prisma, storage, id, data)).toEqual({
            ok: false,
            code: 'NO_CATEGORY',
        });
        expect(await tableRows(id)).toEqual([]);
    });
});

describe('сценарий 7: публикация черновика переносит ссылки', () => {
    it('две ссылки — у вещи в том же порядке, черновика нет', async () => {
        const id = randomUUID();
        drafts.add(id);
        const links: SocialLinkRow[] = [
            { network: 'YOUTUBE', url: 'youtu.be/aB3dE5fG7hI?si=Xy12AbCd' },
            {
                network: 'INSTAGRAM',
                url: 'www.instagram.com/reel/C9xK2LmN4pQ/',
            },
        ];
        const input = parseDraftInput({ ...form(id, links), price: '150' });
        if (!input.ok) throw new Error('черновик не разобран');
        await saveDraft(prisma, storage, id, input.data, 'new');

        // Форма черновика — из сохранённого, публикуется то, что в форме.
        const draft = await loadDraftForEdit(prisma, id);
        const values = draftToForm(draft!);
        const item = parseItemInput({
            ...values,
            front: `shop/${id}/front-a1.webp`,
            back: `shop/${id}/back-a1.webp`,
        });
        if (!item.ok) throw new Error(JSON.stringify(item.errors));

        const result = await publishDraft(prisma, storage, id, item.data);

        expect(result).toMatchObject({ ok: true });
        expect(await tableRows(id)).toEqual([
            { network: 'YOUTUBE', url: YOUTUBE, position: 0 },
            { network: 'INSTAGRAM', url: INSTAGRAM, position: 1 },
        ]);
        expect(await prisma.draft.findUnique({ where: { id } })).toBeNull();
    });
});

describe('сценарий 8: правка опубликованной вещи', () => {
    it('убрали одну — её нет; убрали все — строки нет', async () => {
        const { id, slug } = await published([
            { network: 'TIKTOK', url: TIKTOK },
            { network: 'YOUTUBE', url: YOUTUBE },
        ]);

        await updateItem(
            prisma,
            storage,
            id,
            parsed(id, [{ network: 'YOUTUBE', url: YOUTUBE }])
        );
        expect(await storefrontLinks(slug)).toEqual([
            { network: 'YOUTUBE', url: YOUTUBE },
        ]);

        await updateItem(prisma, storage, id, parsed(id, []));
        expect(await storefrontLinks(slug)).toEqual([]);
        expect(await tableRows(id)).toEqual([]);
    });
});

describe('сценарий 9: у проданной вещи ссылки остаются', () => {
    it('продана — на странице «В соцсетях» есть', async () => {
        const { id, slug } = await published([
            { network: 'INSTAGRAM', url: INSTAGRAM },
        ]);
        await prisma.product.update({
            where: { id },
            data: { status: 'SOLD' },
        });

        expect(await storefrontLinks(slug)).toEqual([
            { network: 'INSTAGRAM', url: INSTAGRAM },
        ]);
    });
});

describe('удаление вещи уносит её ссылки', () => {
    it('каскад: строк в таблице не остаётся', async () => {
        const { id } = await published([{ network: 'TIKTOK', url: TIKTOK }]);

        expect(await deleteItem(prisma, storage, id)).toMatchObject({
            ok: true,
        });
        expect(await tableRows(id)).toEqual([]);
    });
});
