import { expect, test } from './fixtures';
import {
    type APIRequestContext,
    type Locator,
    type Page,
} from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { randomBytes, randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

import { publicPhotoUrl } from '../src/lib/item-photos';
import { grantAdmin } from '../src/lib/admin-role';
import { deleteUsersByEmail, withPrisma } from './buyer-db';
import { newBuyerEmail } from './buyer-user';
import { STOREFRONT_SLUG_PREFIX } from './storefront-db';
import {
    setTheme,
    setWidth,
    shotsEnabled,
    STOREFRONT_WIDTHS,
    storefrontShot,
    THEMES,
} from './storefront-shots';

/**
 * Панель: «Эта вещь в соцсетях» и строка «В соцсетях» на странице вещи
 * (задача 38, листы `b41`, `b29`, `b30`). Сценарии 1–10 утверждены
 * владельцем 24 декабря; логика — также `src/lib/social-links.test.ts`
 * (правила, сценарий 5), `src/actions/panel-items.test.ts` и
 * `src/actions/panel-drafts.test.ts` (сервер на прямой вызов и замок,
 * сценарии 6 и 10), `src/lib/panel-social-links.db.test.ts` (база).
 *
 * **Владелец — свой**, `e2e-…@example.test` с ролью `ADMIN`. Своя
 * категория `e2e-…` с вещами и черновики по своим id. Черновики и вещи
 * со ссылками заводятся прямо в базе: сервер проверяет путь фото, а не
 * файл. Новая вещь (сценарий 1) грузит настоящие фото — нужен
 * `SUPABASE_SERVICE_ROLE_KEY`, в CI сценарий пропускается с причиной.
 * Настоящие сети тесты не открывают: ссылка проверяется по адресу, у
 * ссылки на странице — `target` и `rel`.
 */

test.describe.configure({ mode: 'serial', timeout: 90_000 });

const STATE = 'playwright/.auth/panel-social.json';
const BUCKET = 'jane-art';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const hasStorage =
    serviceKey !== '' &&
    supabaseUrl !== '' &&
    !supabaseUrl.includes('placeholder');
const NO_STORAGE =
    'нет хранилища: SUPABASE_SERVICE_ROLE_KEY не задан или Supabase — заглушка CI';
const SEED_PHOTOS = {
    thumbnailFront: publicPhotoUrl('shop/woman/woman_front.webp', supabaseUrl),
    thumbnailBack: publicPhotoUrl('shop/woman/woman_back.webp', supabaseUrl),
};
const own = (draftId: string, name: string) =>
    publicPhotoUrl(`shop/${draftId}/${name}.webp`, supabaseUrl);

const TIKTOK = 'https://vm.tiktok.com/ZNd8Jw2aQ/';
const INSTAGRAM = 'https://www.instagram.com/reel/C9xK2LmN4pQ/';
const FACEBOOK = 'https://fb.watch/s9Kp2LmQ1x/';
const YOUTUBE = 'https://youtube.com/shorts/aB3dE5fG7hI';

const owner = {
    email: newBuyerEmail(randomUUID()),
    password: randomBytes(18).toString('base64url'),
    name: 'E2E Owner',
};

const id = randomBytes(3).toString('hex');
const categorySlug = `${STOREFRONT_SLUG_PREFIX}${id}`;
const categoryName = `E2E ${id}`;
const titles = {
    created: `E2E ${id} Новая со ссылкой`,
    ordered: `E2E ${id} Порядок`,
    trimmed: `E2E ${id} Правка`,
    sold: `E2E ${id} Продана`,
    channel: `E2E ${id} Канал`,
    moved: `E2E ${id} Перенос`,
} as const;
/** Вещи, заведённые в базе: адрес на витрине — `${categorySlug}-<ключ>`. */
const products = {
    ordered: randomUUID(),
    trimmed: randomUUID(),
    sold: randomUUID(),
};
const drafts = { channel: randomUUID(), moved: randomUUID() };
/** Все id, которые прогон мог превратить в черновик или вещь. */
const made = new Set<string>([
    ...Object.values(products),
    ...Object.values(drafts),
]);
const folders = new Set<string>();
let categoryId = '';

function storage() {
    return createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
    }).storage.from(BUCKET);
}

/** Однотонный PNG — настоящая картинка, которую браузер сожмёт в WebP. */
function png(rgb: [number, number, number]) {
    const [width, height] = [600, 800];
    const chunk = (type: string, data: Buffer) => {
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(body));
        return Buffer.concat([length, body, crc]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8;
    header[9] = 2;
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) row.set(rgb, 1 + x * 3);
    const raw = Buffer.concat(Array.from({ length: height }, () => row));
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(raw)),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

async function signUp(api: APIRequestContext, origin: string) {
    for (let attempt = 1; attempt <= 4; attempt++) {
        const response = await api.post('/api/auth/sign-up/email', {
            data: owner,
            headers: { origin },
        });
        if (response.status() === 429) {
            const seconds = Number(response.headers()['x-retry-after'] ?? 10);
            await new Promise(done => setTimeout(done, seconds * 1000 + 250));
            continue;
        }
        expect(response.ok(), await response.text()).toBe(true);
        return;
    }
    throw new Error('лимит better-auth не отпустил регистрацию');
}

test.beforeAll(async ({ playwright, baseURL }) => {
    const api = await playwright.request.newContext({
        baseURL: baseURL!,
        storageState: { cookies: [], origins: [] },
    });
    try {
        await signUp(api, baseURL!);
        await api.storageState({ path: STATE });
    } finally {
        await api.dispose();
    }

    await withPrisma(async prisma => {
        await grantAdmin(prisma, owner.email);
        const category = await prisma.category.create({
            data: { slug: categorySlug, name: categoryName },
        });
        categoryId = category.id;
        // Явно в прошлом: часы базы спешат (задача 36).
        const at = new Date(Date.now() - 60 * 60_000);
        const item = (key: keyof typeof products, status = 'AVAILABLE') => ({
            id: products[key],
            title: titles[key],
            slug: `${categorySlug}-${key}`,
            description: 'Вещь для e2e-теста ссылок на публикации.',
            price: 9000,
            size: 'M (Unisex)',
            status: status as 'AVAILABLE' | 'SOLD',
            ...SEED_PHOTOS,
            sequenceFolder: '',
            categoryId,
            createdAt: at,
            publishedAt: at,
        });
        const links = (productId: string, urls: [string, string][]) =>
            prisma.productSocialLink.createMany({
                data: urls.map(([network, url], position) => ({
                    productId,
                    network: network as 'TIKTOK',
                    url,
                    position,
                })),
            });

        await prisma.product.create({ data: item('ordered') });
        await links(products.ordered, [
            ['INSTAGRAM', INSTAGRAM],
            ['TIKTOK', TIKTOK],
        ]);
        await prisma.product.create({ data: item('trimmed') });
        await links(products.trimmed, [
            ['TIKTOK', TIKTOK],
            ['YOUTUBE', YOUTUBE],
        ]);
        await prisma.product.create({ data: item('sold', 'SOLD') });
        await links(products.sold, [['INSTAGRAM', INSTAGRAM]]);

        const complete = (draftId: string, title: string) => ({
            id: draftId,
            title,
            description: 'Черновик для e2e-теста ссылок.',
            price: 12500,
            size: 'L (Oversize)',
            categoryId,
            thumbnailFront: own(draftId, 'front-a1'),
            thumbnailBack: own(draftId, 'back-a1'),
        });
        await prisma.draft.create({
            data: complete(drafts.channel, titles.channel),
        });
        await prisma.draft.create({
            data: {
                ...complete(drafts.moved, titles.moved),
                socialLinks: [
                    { network: 'YOUTUBE', url: 'youtu.be/aB3dE5fG7hI' },
                    { network: 'TIKTOK', url: 'vm.tiktok.com/ZNd8Jw2aQ/' },
                ],
            },
        });
    });
});

test.afterAll(async () => {
    await deleteUsersByEmail([owner.email]);
    await withPrisma(async prisma => {
        await prisma.draft.deleteMany({ where: { id: { in: [...made] } } });
        await prisma.product.deleteMany({
            where: {
                OR: [
                    { id: { in: [...made] } },
                    { category: { slug: { startsWith: categorySlug } } },
                ],
            },
        });
        await prisma.category.deleteMany({
            where: { slug: { startsWith: categorySlug } },
        });
    });
    if (hasStorage) {
        for (const folder of folders) {
            const { data } = await storage().list(folder, { limit: 100 });
            const files = (data ?? []).map(file => `${folder}/${file.name}`);
            if (files.length > 0) await storage().remove(files);
        }
    }
});

test.use({ storageState: STATE, viewport: { width: 1440, height: 900 } });

/** Как в `panel-form.spec.ts`: дождаться перерисовки после слияния гостя. */
async function gotoSettled(page: Page, path: string) {
    const refreshed = page
        .waitForResponse(
            response =>
                response.request().method() === 'GET' &&
                response.request().headers()['rsc'] === '1' &&
                new URL(response.url()).pathname === path,
            { timeout: 10_000 }
        )
        .catch(() => null);
    await page.goto(path);
    await refreshed;
    await page.waitForLoadState('networkidle');
}

/** Вставка из буфера, как «Поделиться» → «Копировать ссылку» → вставить. */
async function paste(field: Locator, text: string) {
    await field.focus();
    await field.evaluate((element, value) => {
        const data = new DataTransfer();
        data.setData('text/plain', value);
        element.dispatchEvent(
            new ClipboardEvent('paste', {
                clipboardData: data,
                bubbles: true,
                cancelable: true,
            })
        );
    }, text);
}

function field(page: Page, network: string) {
    return page.getByLabel(network, { exact: true });
}

async function addLink(page: Page, network: string) {
    await page.getByTestId('add-link').click();
    await page
        .getByTestId('network-picker')
        .getByRole('button', { name: network, exact: true })
        .click();
    await expect(field(page, network)).toBeFocused();
}

function rows(page: Page) {
    return page.getByTestId('link-row');
}

async function socialOnPage(page: Page, slug: string) {
    await page.goto(`/ru/product/${slug}`);
    await expect(page.getByTestId('product-info')).toBeVisible();
    return page.getByTestId('product-social');
}

function storedLinks(productId: string) {
    return withPrisma(prisma =>
        prisma.productSocialLink.findMany({
            where: { productId },
            orderBy: { position: 'asc' },
            select: { network: true, url: true },
        })
    );
}

/** Снимки шага формы — 1440, 834, 390 и обе темы. */
async function formShots(
    page: Page,
    name: string,
    before?: () => Promise<void>
) {
    if (!shotsEnabled()) return;
    for (const width of STOREFRONT_WIDTHS) {
        await setWidth(page, width);
        await before?.();
        for (const theme of THEMES) {
            await setTheme(page, theme);
            await storefrontShot(page, `b41-links-${name}-${width}-${theme}`, {
                full: !before,
            });
        }
        if (before) await page.keyboard.press('Escape');
    }
    await setTheme(page, 'light');
    await setWidth(page, 1440);
}

test.describe('владелец', () => {
    test('сценарий 1: новая вещь, TikTok с хвостом → «В соцсетях: TikTok»', async ({
        page,
    }) => {
        await gotoSettled(page, '/ru/panel/items/new');
        await expect(
            page.getByRole('heading', { name: '4. Эта вещь в соцсетях' })
        ).toBeVisible();
        await expect(
            page.getByRole('heading', { name: '5. Публикация' })
        ).toBeVisible();
        await expect(page.getByTestId('add-link')).toBeVisible();
        await expect(
            page.getByText(
                'На странице вещи — в порядке добавления. Можно добавить: TikTok, Instagram, Facebook, YouTube.'
            )
        ).toBeVisible();
        await formShots(page, 'empty');

        await addLink(page, 'TikTok');
        await paste(
            field(page, 'TikTok'),
            'https://vm.tiktok.com/ZNd8Jw2aQ/?_t=ZN-8sXyzAbC&_r=1'
        );
        await expect(field(page, 'TikTok')).toHaveValue(
            'vm.tiktok.com/ZNd8Jw2aQ/'
        );
        await expect(page.getByTestId('link-tail')).toHaveText(
            'Хвост ?_t=…&_r=1 от кнопки «Поделиться» убран — ссылка сохранится такой.'
        );
        await expect(
            page.getByText('Можно добавить: Instagram, Facebook, YouTube.')
        ).toBeVisible();
        await formShots(page, 'tail');

        test.skip(!hasStorage, NO_STORAGE);
        const itemId = (await page
            .locator('form[data-item-id]')
            .getAttribute('data-item-id'))!;
        made.add(itemId);
        folders.add(`shop/${itemId}`);
        for (const [side, rgb] of [
            ['Лицо', [200, 120, 40]],
            ['Спина', [40, 120, 200]],
        ] as const) {
            await page.getByLabel(`Фотография: ${side}`).setInputFiles({
                name: `${side}.png`,
                mimeType: 'image/png',
                buffer: png([...rgb]),
            });
            await expect(
                page.getByTestId(
                    side === 'Лицо' ? 'photo-slot-front' : 'photo-slot-back'
                )
            ).toHaveAttribute('data-filled', 'true', { timeout: 20_000 });
        }
        await page.getByLabel('Категория', { exact: true }).click();
        await page
            .getByRole('option', { name: new RegExp(categoryName) })
            .click();
        await page.getByLabel('Размер', { exact: true }).click();
        await page.getByRole('option', { name: /M \(Unisex\)/ }).click();
        await page.getByLabel('Цена', { exact: true }).fill('150');
        await page.getByLabel('Название', { exact: true }).fill(titles.created);
        await page.getByLabel('Описание', { exact: true }).fill('Со ссылкой.');

        await page.getByRole('button', { name: 'Опубликовать' }).click();
        await expect(page).toHaveURL(new RegExp(`/ru/panel/items/${itemId}$`));
        expect(await storedLinks(itemId)).toEqual([
            { network: 'TIKTOK', url: TIKTOK },
        ]);

        const { slug } = await withPrisma(prisma =>
            prisma.product.findUniqueOrThrow({
                where: { id: itemId },
                select: { slug: true },
            })
        );
        const social = await socialOnPage(page, slug);
        await expect(social).toContainText('В соцсетях');
        const link = social.getByRole('link', { name: /TikTok/ });
        await expect(link).toHaveAttribute('href', TIKTOK);
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        await expect(link).toHaveAccessibleName(
            /^TikTok\s*, откроется в новой вкладке$/
        );
    });

    test('сценарий 2: порядок добавления; все четыре — «Добавить ссылку» нет', async ({
        page,
    }) => {
        const slug = `${categorySlug}-ordered`;
        const social = await socialOnPage(page, slug);
        await expect(social.getByRole('link')).toHaveText([
            /Instagram/,
            /TikTok/,
        ]);

        await gotoSettled(page, `/ru/panel/items/${products.ordered}`);
        await expect(rows(page)).toHaveCount(2);
        await expect(field(page, 'Instagram')).toHaveValue(
            'www.instagram.com/reel/C9xK2LmN4pQ/'
        );
        await page.getByRole('button', { name: 'Убрать Instagram' }).click();
        await expect(rows(page)).toHaveCount(1);

        // Выбор: TikTok уже есть — бледной строкой, не кнопкой.
        await page.getByTestId('add-link').click();
        const picker = page.getByTestId('network-picker');
        await expect(picker.getByText('уже добавлена')).toHaveCount(1);
        await expect(
            picker.getByRole('button', { name: 'TikTok', exact: true })
        ).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(picker).toHaveCount(0);
        await formShots(page, 'picker', async () => {
            await page.keyboard.press('Escape');
            await page.getByTestId('add-link').click();
            await expect(picker).toBeVisible();
        });
        await page.getByTestId('add-link').click();
        await picker
            .getByRole('button', { name: 'Instagram', exact: true })
            .click();
        await paste(field(page, 'Instagram'), INSTAGRAM);

        await page.getByRole('button', { name: 'Сохранить' }).click();
        await expect(page.getByText('Сохранено').first()).toBeVisible();
        await expect
            .poll(() => storedLinks(products.ordered))
            .toEqual([
                { network: 'TIKTOK', url: TIKTOK },
                { network: 'INSTAGRAM', url: INSTAGRAM },
            ]);
        await expect(
            (await socialOnPage(page, slug)).getByRole('link')
        ).toHaveText([/TikTok/, /Instagram/]);

        await gotoSettled(page, `/ru/panel/items/${products.ordered}`);
        await addLink(page, 'Facebook');
        await paste(field(page, 'Facebook'), FACEBOOK);
        await addLink(page, 'YouTube');
        await paste(field(page, 'YouTube'), YOUTUBE);
        await expect(rows(page)).toHaveCount(4);
        await expect(page.getByTestId('add-link')).toHaveCount(0);
        await expect(page.getByTestId('links-all')).toHaveText(
            'Добавлены все четыре сети. Чтобы поменять порядок на странице вещи, уберите ссылку и добавьте её снова — она встанет последней.'
        );
        await formShots(page, 'all');
    });

    test('сценарий 3: ссылка на канал — заперта «Опубликовать», черновиком сохраняется', async ({
        page,
    }) => {
        await gotoSettled(page, `/ru/panel/drafts/${drafts.channel}`);
        await expect(
            page.getByRole('button', { name: 'Опубликовать' })
        ).toBeEnabled();

        await addLink(page, 'TikTok');
        await paste(field(page, 'TikTok'), 'tiktok.com/@jane.art24');
        const error =
            'Это ссылка на канал, нужна ссылка на публикацию. Откройте публикацию и нажмите «Поделиться» → «Копировать ссылку».';
        await expect(page.getByTestId('link-error')).toHaveText(error);
        await expect(field(page, 'TikTok')).toHaveAttribute(
            'aria-invalid',
            'true'
        );
        await expect(
            page.getByRole('button', { name: 'Опубликовать' })
        ).toBeDisabled();
        await expect(page.getByTestId('links-lock')).toHaveText(
            'Ссылка в строке TikTok — на канал, а не на публикацию. Исправьте или уберите строку; черновиком сохранится и так.'
        );
        await formShots(page, 'channel');

        await page.getByTestId('save-draft').click();
        await expect(page.getByText('Черновик сохранён').first()).toBeVisible();
        await expect
            .poll(async () =>
                withPrisma(async prisma => {
                    const row = await prisma.draft.findUnique({
                        where: { id: drafts.channel },
                        select: { socialLinks: true },
                    });
                    return row?.socialLinks;
                })
            )
            .toEqual([{ network: 'TIKTOK', url: 'tiktok.com/@jane.art24' }]);

        await gotoSettled(page, `/ru/panel/drafts/${drafts.channel}`);
        await expect(field(page, 'TikTok')).toHaveValue(
            'tiktok.com/@jane.art24'
        );
        await expect(page.getByTestId('link-error')).toHaveText(error);
        await expect(
            page.getByRole('button', { name: 'Опубликовать' })
        ).toBeDisabled();
    });

    test('сценарий 4: YouTube в строке Instagram — «не на Instagram»', async ({
        page,
    }) => {
        await gotoSettled(page, `/ru/panel/drafts/${drafts.channel}`);
        await page.getByRole('button', { name: 'Убрать TikTok' }).click();
        await addLink(page, 'Instagram');
        await paste(field(page, 'Instagram'), 'youtube.com/shorts/aB3dE5fG7hI');

        await expect(page.getByTestId('link-error')).toHaveText(
            'Это ссылка не на Instagram. Нужна такая: instagram.com/reel/… или instagram.com/p/…'
        );
        await expect(page.getByTestId('links-lock')).toHaveText(
            'Ссылка в строке Instagram — не на Instagram. Исправьте или уберите строку; черновиком сохранится и так.'
        );
        await expect(
            page.getByRole('button', { name: 'Опубликовать' })
        ).toBeDisabled();
        await formShots(page, 'network');

        // Убрали строку — кнопка снова открыта.
        await page.getByRole('button', { name: 'Убрать Instagram' }).click();
        await expect(
            page.getByRole('button', { name: 'Опубликовать' })
        ).toBeEnabled();
    });

    test('сценарий 7: черновик с двумя ссылками → публикация → у вещи в том же порядке', async ({
        page,
    }) => {
        await gotoSettled(page, `/ru/panel/drafts/${drafts.moved}`);
        await expect(rows(page)).toHaveCount(2);
        await expect(rows(page).first()).toHaveAttribute(
            'data-network',
            'YOUTUBE'
        );

        await page.getByRole('button', { name: 'Опубликовать' }).click();
        await page.getByTestId('publish-draft-confirm').click();
        await expect(page).toHaveURL(
            new RegExp(`/ru/panel/items/${drafts.moved}$`)
        );

        expect(await storedLinks(drafts.moved)).toEqual([
            { network: 'YOUTUBE', url: 'https://youtu.be/aB3dE5fG7hI' },
            { network: 'TIKTOK', url: TIKTOK },
        ]);
        expect(
            await withPrisma(prisma =>
                prisma.draft.findUnique({ where: { id: drafts.moved } })
            )
        ).toBeNull();
    });

    test('сценарий 8: правка — убрали одну, потом все; уход спрашивает', async ({
        page,
    }) => {
        const slug = `${categorySlug}-trimmed`;
        await gotoSettled(page, `/ru/panel/items/${products.trimmed}`);
        await page.getByRole('button', { name: 'Убрать TikTok' }).click();

        // Изменённые ссылки — несохранённое (задача 37).
        await page
            .getByRole('navigation', { name: 'Разделы панели' })
            .getByRole('link', { name: /Черновики/ })
            .click();
        const leave = page.getByTestId('leave-dialog');
        await expect(leave).toBeVisible();
        await leave.getByRole('button', { name: 'Остаться' }).click();

        await page.getByRole('button', { name: 'Сохранить' }).click();
        await expect
            .poll(() => storedLinks(products.trimmed))
            .toEqual([{ network: 'YOUTUBE', url: YOUTUBE }]);
        await expect(
            (await socialOnPage(page, slug)).getByRole('link')
        ).toHaveText([/YouTube/]);

        await gotoSettled(page, `/ru/panel/items/${products.trimmed}`);
        await page.getByRole('button', { name: 'Убрать YouTube' }).click();
        await page.getByRole('button', { name: 'Сохранить' }).click();
        await expect.poll(() => storedLinks(products.trimmed)).toEqual([]);
        await socialOnPage(page, slug);
        await expect(page.getByTestId('product-social')).toHaveCount(0);
        await expect(page.getByText('В соцсетях')).toHaveCount(0);
    });

    test('сценарий 9: у проданной вещи строка «В соцсетях» есть', async ({
        page,
    }) => {
        const social = await socialOnPage(page, `${categorySlug}-sold`);
        await expect(page.getByTestId('product-gone')).toBeVisible();
        await expect(social.getByRole('link')).toHaveText([/Instagram/]);

        if (shotsEnabled()) {
            for (const [key, sheet] of [
                ['ordered', 'b29'],
                ['sold', 'b30'],
            ] as const) {
                await socialOnPage(page, `${categorySlug}-${key}`);
                for (const width of STOREFRONT_WIDTHS) {
                    await setWidth(page, width);
                    for (const theme of THEMES) {
                        await setTheme(page, theme);
                        await storefrontShot(
                            page,
                            `${sheet}-social-${width}-${theme}`
                        );
                    }
                }
                await setTheme(page, 'light');
                await setWidth(page, 1440);
            }
        }
    });
});
