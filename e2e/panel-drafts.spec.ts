import { expect, test } from './fixtures';
import { type APIRequestContext, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { randomBytes, randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

import { publicPhotoUrl } from '../src/lib/item-photos';
import { grantAdmin } from '../src/lib/admin-role';
import { deleteUsersByEmail, withPrisma } from './buyer-db';
import { BUYER_STATE, newBuyerEmail } from './buyer-user';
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
 * Панель: «Черновики» (задача 37, листы `b42`, `b41`, `b43`). Сценарии
 * 1–10 утверждены владельцем 23 декабря; логика — также
 * `src/lib/panel-draft-service.db.test.ts` (база: 1, 3–8),
 * `src/lib/panel-drafts.test.ts` (строка «Не хватает», поиск, проверка
 * введённого) и `src/actions/panel-drafts.test.ts` (замок, сценарий 10).
 *
 * **Владелец — свой**, `e2e-…@example.test` с ролью `ADMIN`. Своя
 * категория `e2e-…` со старой вещью (опубликованный черновик встаёт выше
 * неё) и свои черновики `E2E <id> …`. Черновики с фото «из своей папки»
 * заводятся прямо в базе: сервер проверяет путь, а не файл, — публикация
 * идёт и без хранилища. Настоящие файлы — в сценарии 7 (удаление папки):
 * нужен `SUPABASE_SERVICE_ROLE_KEY`, в CI сценарий пропускается с
 * причиной.
 */

test.describe.configure({ mode: 'serial', timeout: 90_000 });

const STATE = 'playwright/.auth/panel-drafts.json';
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
    front: publicPhotoUrl('shop/woman/woman_front.webp', supabaseUrl),
    back: publicPhotoUrl('shop/woman/woman_back.webp', supabaseUrl),
};
const own = (draftId: string, name: string) =>
    publicPhotoUrl(`shop/${draftId}/${name}.webp`, supabaseUrl);

const owner = {
    email: newBuyerEmail(randomUUID()),
    password: randomBytes(18).toString('base64url'),
    name: 'E2E Owner',
};

const id = randomBytes(3).toString('hex');
const categorySlug = `${STOREFRONT_SLUG_PREFIX}${id}`;
const categoryName = `E2E ${id}`;
const titles = {
    older: `E2E ${id} Старая`,
    named: `E2E ${id} Notte`,
    full: `E2E ${id} Ombra`,
    ready: `E2E ${id} Готовая`,
    later: `E2E ${id} Позже`,
    twice: `E2E ${id} Дважды`,
    priced: `E2E ${id} Цена`,
    guarded: `E2E ${id} Уход`,
    doomed: `E2E ${id} Удаляемый`,
    fresh: `E2E ${id} Только название`,
    files: `E2E ${id} С файлами`,
} as const;
/** Id черновиков, заведённых в базе; `nameless` — без единого поля. */
const drafts = {
    nameless: randomUUID(),
    named: randomUUID(),
    full: randomUUID(),
    ready: randomUUID(),
    later: randomUUID(),
    twice: randomUUID(),
    priced: randomUUID(),
    guarded: randomUUID(),
    doomed: randomUUID(),
};
/** Все id, которые прогон мог превратить в черновик или вещь. */
const made = new Set<string>(Object.values(drafts));
const folders = new Set<string>();
let categoryId = '';

function storage() {
    return createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
    }).storage.from(BUCKET);
}

async function filesIn(folder: string): Promise<string[]> {
    const { data, error } = await storage().list(folder, { limit: 100 });
    if (error) throw error;
    return (data ?? []).map(file => `${folder}/${file.name}`);
}

/** Однотонный PNG — настоящая картинка, которую браузер сожмёт в WebP. */
function png(width: number, height: number, rgb: [number, number, number]) {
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
        const olderId = randomUUID();
        made.add(olderId);
        // Явно в прошлом: часы базы спешат (задача 36).
        const at = new Date(Date.now() - 60 * 60_000);
        await prisma.product.create({
            data: {
                id: olderId,
                title: titles.older,
                slug: `${categorySlug}-older`,
                description: 'Вещь для e2e-теста черновиков.',
                price: 9000,
                size: 'M (Unisex)',
                thumbnailFront: SEED_PHOTOS.front,
                thumbnailBack: SEED_PHOTOS.back,
                sequenceFolder: '',
                categoryId,
                createdAt: at,
                publishedAt: at,
            },
        });
    });
});

/** Черновики сценариев — после проверки пустого раздела. */
async function seedDrafts() {
    const complete = (draftId: string, title: string) => ({
        id: draftId,
        title,
        description: 'Черновик для e2e-теста.',
        price: 12500,
        size: 'L (Oversize)',
        categoryId,
        thumbnailFront: own(draftId, 'front-a1'),
        thumbnailBack: own(draftId, 'back-a1'),
    });
    // Порядок заведения — порядок в разделе снизу вверх: новые сверху.
    const start = Date.now() - 10 * 60_000;
    const rows = [
        complete(drafts.ready, titles.ready),
        complete(drafts.later, titles.later),
        complete(drafts.twice, titles.twice),
        { id: drafts.priced, title: titles.priced },
        { id: drafts.guarded, title: titles.guarded },
        { id: drafts.doomed, title: titles.doomed },
        {
            id: drafts.full,
            title: titles.full,
            description: 'Всё заполнено.',
            price: 12500,
            size: 'L (Oversize)',
            categoryId,
            thumbnailFront: SEED_PHOTOS.front,
            thumbnailBack: SEED_PHOTOS.back,
        },
        {
            id: drafts.named,
            title: titles.named,
            size: 'M (Unisex)',
            categoryId,
            thumbnailFront: SEED_PHOTOS.front,
        },
        { id: drafts.nameless },
    ];
    await withPrisma(async prisma => {
        let n = 0;
        for (const row of rows) {
            await prisma.draft.create({
                data: { ...row, createdAt: new Date(start + n++ * 1000) },
            });
        }
    });
}

test.afterAll(async () => {
    await deleteUsersByEmail([owner.email]);
    await withPrisma(async prisma => {
        await prisma.draft.deleteMany({
            where: {
                OR: [
                    { id: { in: [...made] } },
                    { title: { startsWith: `E2E ${id} ` } },
                ],
            },
        });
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
            const files = await filesIn(folder);
            if (files.length > 0) await storage().remove(files);
        }
    }
});

test.use({ storageState: STATE, viewport: { width: 1440, height: 900 } });

async function expectNotFound(page: Page, path: string) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(
        page.getByRole('heading', { name: 'Страницы нет' })
    ).toBeVisible();
    expect(await page.title()).not.toMatch(/панель/i);
}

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

function nav(page: Page) {
    return page.getByRole('navigation', { name: 'Разделы панели' });
}

function card(page: Page, draftId: string) {
    return page.locator(
        `[data-testid="draft-card"][data-draft-id="${draftId}"]`
    );
}

async function draftRow(draftId: string) {
    return withPrisma(prisma =>
        prisma.draft.findUnique({ where: { id: draftId } })
    );
}

async function upload(page: Page, side: 'Лицо' | 'Спина') {
    await page.getByLabel(`Фотография: ${side}`).setInputFiles({
        name: `${side}.png`,
        mimeType: 'image/png',
        buffer: png(
            600,
            800,
            side === 'Лицо' ? [180, 120, 60] : [60, 120, 180]
        ),
    });
    const slot = page.getByTestId(
        side === 'Лицо' ? 'photo-slot-front' : 'photo-slot-back'
    );
    await expect(slot).toHaveAttribute('data-filled', 'true', {
        timeout: 20_000,
    });
}

test.describe('без роли владельца (сценарий 10)', () => {
    test.describe('гость', () => {
        test.use({ storageState: { cookies: [], origins: [] } });

        test('раздел и черновик — «Страницы нет»', async ({ page }) => {
            await expectNotFound(page, '/ru/panel/drafts');
            await expectNotFound(page, `/ru/panel/drafts/${drafts.named}`);
        });
    });

    test.describe('покупатель', () => {
        test.use({ storageState: BUYER_STATE });

        test('раздел и черновик — «Страницы нет»', async ({ page }) => {
            await expectNotFound(page, '/ru/panel/drafts');
            await expectNotFound(page, `/ru/panel/drafts/${drafts.named}`);
        });
    });
});

test.describe('владелец', () => {
    test('пусто: «Черновиков нет» и «Добавить вещь»', async ({ page }) => {
        const count = await withPrisma(prisma => prisma.draft.count());
        test.skip(
            count > 0,
            `в базе уже есть черновики (${count}) — пустой раздел не показать`
        );

        await page.goto('/ru/panel/drafts');
        await expect(page.getByTestId('drafts-count')).toHaveText(
            /^Черновики\s*0$/
        );
        await expect(page.getByText('Черновиков нет.')).toBeVisible();
        await expect(
            page.getByText('неполная вещь сохраняется в любом виде')
        ).toBeVisible();
        await expect(
            page.getByRole('searchbox', { name: 'Поиск по названию' })
        ).toHaveCount(0);

        if (shotsEnabled()) {
            for (const width of STOREFRONT_WIDTHS) {
                await setWidth(page, width);
                for (const theme of THEMES) {
                    await setTheme(page, theme);
                    await storefrontShot(page, `b42-empty-${width}-${theme}`);
                }
            }
            await setTheme(page, 'light');
            await setWidth(page, 1440);
        }

        await page
            .getByRole('main')
            .getByRole('link', { name: 'Добавить вещь' })
            .click();
        await expect(page).toHaveURL(/\/ru\/panel\/items\/new$/);
    });

    test('черновики заводятся', async () => {
        await seedDrafts();
    });

    // Задача 46, сценарий 9: плашка «Лицо» на фото черновика — как
    // `.dr-half-tag` на `b42`: снаружи скругление карточки (18), у фото 10.
    test('задача 46: плашка «Лицо» — скругление 18 снаружи, 10 у фото', async ({
        page,
    }) => {
        await gotoSettled(page, '/ru/panel/drafts');
        const tag = card(page, drafts.named).getByText('Лицо', {
            exact: true,
        });
        await expect(tag).toHaveCSS('border-top-left-radius', '18px');
        await expect(tag).toHaveCSS('border-bottom-right-radius', '10px');
    });

    test('чужой, опубликованный или кривой id черновика — «Страницы нет»', async ({
        page,
    }) => {
        await expectNotFound(page, `/ru/panel/drafts/${randomUUID()}`);
        await expectNotFound(page, '/ru/panel/drafts/not-an-id');
    });

    test('сценарий 1: новая вещь только с названием → черновик', async ({
        page,
    }) => {
        await gotoSettled(page, '/ru/panel/items/new');
        const form = page.locator('form[data-item-id]');
        const freshId = (await form.getAttribute('data-item-id'))!;
        made.add(freshId);

        await page.getByLabel('Название', { exact: true }).fill(titles.fresh);
        await expect(page.getByTestId('readiness-summary')).toContainText(
            'Черновиком сохранится и так.'
        );
        await expect(page.getByTestId('readiness-draft')).toHaveText(
            /Черновиком\s*сохранится в любом виде/
        );
        await expect(
            page.getByRole('button', { name: 'Опубликовать' })
        ).toBeDisabled();
        await page.getByTestId('save-draft').click();

        await expect(page).toHaveURL(
            new RegExp(`/ru/panel/drafts/${freshId}$`)
        );
        await expect(page.getByText('Черновик сохранён')).toBeVisible();
        await expect(
            page.getByRole('heading', { level: 1, name: titles.fresh })
        ).toBeVisible();

        const total = await withPrisma(prisma => prisma.draft.count());
        await page.goto('/ru/panel/drafts');
        await expect(
            nav(page).getByRole('link', { name: /^Черновики/ })
        ).toHaveText(new RegExp(`^Черновики\\s*${total}$`));
        await expect(
            nav(page).getByRole('link', { name: /^Черновики/ })
        ).toHaveAttribute('aria-current', 'page');
        await expect(page.getByTestId('drafts-count')).toHaveText(
            new RegExp(`^Черновики\\s*${total}$`)
        );
        // Новые сверху.
        await expect(page.getByTestId('draft-card').first()).toHaveAttribute(
            'data-draft-id',
            freshId
        );
        const fresh = card(page, freshId);
        await expect(fresh).toContainText('Фотографий ещё нет');
        await expect(fresh).toContainText('категории нет');
        await expect(fresh).toContainText('размер не указан');
        await expect(fresh).toContainText('цена не указана');
        await expect(fresh.getByTestId('draft-gaps')).toHaveText(
            'Не хватает: фотографии, цена, категория, размер, описание'
        );

        // В «Вещах» и на витрине его нет.
        await page.goto('/ru/panel');
        await expect(page.getByText(titles.fresh)).toHaveCount(0);
        await page.goto('/ru/shop');
        await expect(page.getByText(titles.fresh)).toHaveCount(0);
    });

    test('сценарий 2: черновик без названия; поиск по названию', async ({
        page,
    }) => {
        await page.goto('/ru/panel/drafts');
        const nameless = card(page, drafts.nameless);
        await expect(nameless).toContainText('Без названия');
        await expect(nameless.getByTestId('draft-gaps')).toHaveText(
            'Не хватает: фотографии, название, цена, категория, размер, описание'
        );
        const named = card(page, drafts.named);
        await expect(named).toContainText('Лицо');
        await expect(named).toContainText('Спины нет');
        await expect(named).toContainText(categoryName);
        await expect(named).toContainText('Размер: M (Unisex)');
        await expect(named.getByTestId('draft-gaps')).toHaveText(
            'Не хватает: фотография спины, цена, описание'
        );
        await expect(
            card(page, drafts.full).getByTestId('draft-gaps')
        ).toHaveText('Всё заполнено — можно публиковать');

        if (shotsEnabled()) {
            for (const width of STOREFRONT_WIDTHS) {
                await setWidth(page, width);
                for (const theme of THEMES) {
                    await setTheme(page, theme);
                    await storefrontShot(page, `b42-grid-${width}-${theme}`);
                }
            }
            await setTheme(page, 'light');
            await setWidth(page, 1440);
        }

        const search = page.getByRole('searchbox', {
            name: 'Поиск по названию',
        });
        await search.fill('notte');
        await expect(page.getByTestId('draft-card')).toHaveCount(1);
        await expect(card(page, drafts.named)).toBeVisible();
        await expect(card(page, drafts.named).locator('mark')).toHaveText(
            'Notte'
        );

        await search.fill('Без названия');
        await expect(page.getByTestId('draft-card')).toHaveCount(0);
        await expect(
            page.getByText('среди черновиков такого названия нет')
        ).toBeVisible();
        await page.getByRole('button', { name: 'Сбросить поиск' }).click();
        await expect(card(page, drafts.nameless)).toBeVisible();

        await card(page, drafts.named)
            .getByRole('heading', { name: titles.named })
            .getByRole('link')
            .click();
        await expect(page).toHaveURL(
            new RegExp(`/ru/panel/drafts/${drafts.named}$`)
        );
    });

    test('сценарий 6: неполный — «Опубликовать» заперта; неверная цена держит и черновик', async ({
        page,
    }) => {
        await gotoSettled(page, `/ru/panel/drafts/${drafts.priced}`);
        await expect(
            page.getByRole('button', { name: 'Опубликовать' })
        ).toBeDisabled();
        await expect(page.getByTestId('readiness-summary')).toContainText(
            /^Не хватает: .+\. Черновиком сохранится и так\.$/
        );

        await page.getByLabel('Цена', { exact: true }).fill('сто');
        await page.getByTestId('save-draft').click();
        await expect(
            page.getByText('Введите число в евро, например 150 или 150,50.')
        ).toBeVisible();
        expect((await draftRow(drafts.priced))?.price).toBeNull();

        await page.getByLabel('Цена', { exact: true }).fill('150');
        const saved = page.waitForResponse(
            r =>
                r.request().method() === 'POST' &&
                r.url().includes('/panel/drafts/')
        );
        await page.getByTestId('save-draft').click();
        await saved;
        await expect(page.getByText('Черновик сохранён')).toBeVisible();
        await expect
            .poll(async () => (await draftRow(drafts.priced))?.price)
            .toBe(15000);

        if (shotsEnabled()) {
            for (const width of STOREFRONT_WIDTHS) {
                await setWidth(page, width);
                for (const theme of THEMES) {
                    await setTheme(page, theme);
                    await storefrontShot(page, `b41-draft-${width}-${theme}`);
                }
            }
            await setTheme(page, 'light');
            await setWidth(page, 1440);
        }
    });

    test('сценарий 3: дозаполненный черновик → «Опубликовать» → вещь сверху своей категории', async ({
        page,
    }) => {
        await gotoSettled(page, `/ru/panel/drafts/${drafts.ready}`);
        await expect(page.getByTestId('readiness-summary')).toHaveText(
            'Всё на месте — вещь готова выйти на витрину.'
        );
        await page.getByRole('button', { name: 'Опубликовать' }).click();

        const dialog = page.getByTestId('publish-draft-dialog');
        await expect(
            dialog.getByRole('heading', { name: 'Опубликовать вещь?' })
        ).toBeVisible();
        await expect(dialog).toContainText(
            `${titles.ready} · ${categoryName} · 125 €`
        );
        await expect(dialog).toContainText(
            `Вещь появится в разделе «Вещи», в категории «${categoryName}»`
        );
        await expect(dialog).toContainText(
            'На витрине встанет сверху — новое идёт первым'
        );
        await expect(dialog).toContainText(
            'Черновик исчезнет из этого раздела'
        );
        await expect(dialog).toContainText(
            'Фотографии останутся на своих местах, перекладывать их не придётся'
        );
        if (shotsEnabled()) {
            for (const width of STOREFRONT_WIDTHS) {
                await setWidth(page, width);
                for (const theme of THEMES) {
                    await setTheme(page, theme);
                    await storefrontShot(
                        page,
                        `b42-publish-${width}-${theme}`,
                        {
                            full: false,
                        }
                    );
                }
            }
            await setTheme(page, 'light');
            await setWidth(page, 1440);
        }

        await dialog.getByTestId('publish-draft-confirm').click();
        await expect(page).toHaveURL(
            new RegExp(`/ru/panel/items/${drafts.ready}$`)
        );
        await expect(page.getByText('Вещь опубликована')).toBeVisible();

        const product = await withPrisma(prisma =>
            prisma.product.findUnique({ where: { id: drafts.ready } })
        );
        expect(product).toMatchObject({
            title: titles.ready,
            thumbnailFront: own(drafts.ready, 'front-a1'),
            thumbnailBack: own(drafts.ready, 'back-a1'),
            categoryId,
        });
        expect(await draftRow(drafts.ready)).toBeNull();

        await page.goto('/ru/panel/drafts');
        await expect(card(page, drafts.ready)).toHaveCount(0);

        await page.goto(`/ru/shop?category=${categorySlug}`);
        await expect(page.locator('article').first()).toContainText(
            titles.ready
        );
    });

    test('сценарий 4: публикация с «Отложить до даты» — вещь запланирована', async ({
        page,
    }) => {
        await gotoSettled(page, `/ru/panel/drafts/${drafts.later}`);
        await page.getByText('Отложить до даты', { exact: true }).click();
        await page.getByRole('button', { name: 'Опубликовать' }).click();

        const dialog = page.getByTestId('publish-draft-dialog');
        // Год — когда дата выхода (по умолчанию завтра) в другом году,
        // чем сегодня: 31 декабря окно пишет «1 янв 2027 в 10:00»
        // (`releaseParts`; доводка задачи 39).
        await expect(dialog).toContainText(
            /Выйдет на витрину \d+ \S+( \d{4})? в 10:00 — сама, до этого покупатели её не увидят/
        );
        await expect(dialog).not.toContainText('встанет сверху');
        await dialog.getByTestId('publish-draft-confirm').click();

        // Переход на страницу вещи — после записи и пересборки витрины:
        // под нагрузкой полного прогона 5 секунд по умолчанию изредка не
        // хватало (доводка задачи 38).
        await expect(page).toHaveURL(
            new RegExp(`/ru/panel/items/${drafts.later}$`),
            { timeout: 15_000 }
        );
        await expect(page.getByText('Вещь запланирована')).toBeVisible();
        const product = await withPrisma(prisma =>
            prisma.product.findUniqueOrThrow({
                where: { id: drafts.later },
                select: { publishedAt: true },
            })
        );
        expect(product.publishedAt.getTime()).toBeGreaterThan(Date.now());
        expect(await draftRow(drafts.later)).toBeNull();
    });

    test('сценарий 5: вторая вкладка публикует тот же черновик — отказ, вещь одна', async ({
        page,
        context,
    }) => {
        const other = await context.newPage();
        await gotoSettled(page, `/ru/panel/drafts/${drafts.twice}`);
        await gotoSettled(other, `/ru/panel/drafts/${drafts.twice}`);

        await page.getByRole('button', { name: 'Опубликовать' }).click();
        await page.getByTestId('publish-draft-confirm').click();
        await expect(page).toHaveURL(
            new RegExp(`/ru/panel/items/${drafts.twice}$`)
        );

        await other.getByRole('button', { name: 'Опубликовать' }).click();
        await other.getByTestId('publish-draft-confirm').click();
        await expect(other.getByTestId('form-refusal')).toHaveText(
            'Черновика уже нет — его опубликовали или удалили.'
        );
        await other.close();

        expect(
            await withPrisma(prisma =>
                prisma.product.count({ where: { id: drafts.twice } })
            )
        ).toBe(1);
    });

    test('сценарий 9: несохранённое — «Уйти без сохранения?»; после сохранения — не спрашивает', async ({
        page,
    }) => {
        await gotoSettled(page, `/ru/panel/drafts/${drafts.guarded}`);
        // Без правок — уходит молча.
        await nav(page).getByRole('link', { name: /^Вещи/ }).click();
        await expect(page).toHaveURL(/\/ru\/panel$/);

        await gotoSettled(page, `/ru/panel/drafts/${drafts.guarded}`);
        await page
            .getByLabel('Название', { exact: true })
            .fill(`${titles.guarded} правка`);
        await nav(page).getByRole('link', { name: /^Вещи/ }).click();
        const leave = page.getByTestId('leave-dialog');
        await expect(
            leave.getByRole('heading', { name: 'Уйти без сохранения?' })
        ).toBeVisible();
        await expect(leave).toContainText(
            'Несохранённые правки в форме пропадут.'
        );
        if (shotsEnabled()) {
            for (const width of STOREFRONT_WIDTHS) {
                await setWidth(page, width);
                for (const theme of THEMES) {
                    await setTheme(page, theme);
                    await storefrontShot(page, `b42-leave-${width}-${theme}`, {
                        full: false,
                    });
                }
            }
            await setTheme(page, 'light');
            await setWidth(page, 1440);
        }
        await leave.getByRole('button', { name: 'Остаться' }).click();
        await expect(page).toHaveURL(
            new RegExp(`/ru/panel/drafts/${drafts.guarded}$`)
        );
        await expect(page.getByLabel('Название', { exact: true })).toHaveValue(
            `${titles.guarded} правка`
        );

        // Закрытие вкладки — вопрос браузера.
        const unload = new Promise<string>(resolve =>
            page.once('dialog', async dialog => {
                resolve(dialog.type());
                await dialog.dismiss();
            })
        );
        await page.close({ runBeforeUnload: true });
        expect(await unload).toBe('beforeunload');
    });

    test('сценарий 9: после сохранения черновиком — уходит молча', async ({
        page,
    }) => {
        await gotoSettled(page, `/ru/panel/drafts/${drafts.guarded}`);
        await page
            .getByLabel('Название', { exact: true })
            .fill(`${titles.guarded} сохранена`);
        await page.getByTestId('save-draft').click();
        await expect(page.getByText('Черновик сохранён')).toBeVisible();
        await nav(page).getByRole('link', { name: /^Вещи/ }).click();
        await expect(page).toHaveURL(/\/ru\/panel$/);
        await expect(page.getByTestId('leave-dialog')).toHaveCount(0);
    });

    test('сценарий 7: удаление черновика — запись исчезла', async ({
        page,
    }) => {
        await gotoSettled(page, `/ru/panel/drafts/${drafts.doomed}`);
        await expect(
            page.getByRole('heading', { name: 'Удалить черновик' })
        ).toBeVisible();
        await page.getByTestId('delete-draft').click();
        await expect(
            page.getByRole('heading', { name: 'Удалить черновик?' })
        ).toBeVisible();
        await expect(page.getByRole('dialog')).toContainText(
            `«${titles.doomed}» исчезнет из раздела, его фотографии — из хранилища.`
        );
        if (shotsEnabled()) {
            for (const width of STOREFRONT_WIDTHS) {
                await setWidth(page, width);
                for (const theme of THEMES) {
                    await setTheme(page, theme);
                    await storefrontShot(page, `b42-delete-${width}-${theme}`, {
                        full: false,
                    });
                }
            }
            await setTheme(page, 'light');
            await setWidth(page, 1440);
        }
        await page.getByTestId('delete-draft-confirm').click();
        await expect(page).toHaveURL(/\/ru\/panel\/drafts$/);
        await expect(page.getByText('Черновик удалён')).toBeVisible();
        await expect(card(page, drafts.doomed)).toHaveCount(0);
        expect(await draftRow(drafts.doomed)).toBeNull();
    });

    test('сценарий 7: файлы папки черновика удалены, чужие не тронуты', async ({
        page,
    }) => {
        test.skip(!hasStorage, NO_STORAGE);

        await gotoSettled(page, '/ru/panel/items/new');
        const draftId = (await page
            .locator('form[data-item-id]')
            .getAttribute('data-item-id'))!;
        made.add(draftId);
        folders.add(`shop/${draftId}`);
        await page.getByLabel('Название', { exact: true }).fill(titles.files);
        await upload(page, 'Лицо');
        await upload(page, 'Спина');
        await page.getByTestId('save-draft').click();
        await expect(page).toHaveURL(
            new RegExp(`/ru/panel/drafts/${draftId}$`)
        );
        expect(await filesIn(`shop/${draftId}`)).toHaveLength(2);
        // Чужая папка — файлы опубликованной вещи сценария 3.
        const before = await filesIn('shop/woman');

        await page.getByTestId('delete-draft').click();
        await page.getByTestId('delete-draft-confirm').click();
        await expect(page).toHaveURL(/\/ru\/panel\/drafts$/);
        await expect
            .poll(() => filesIn(`shop/${draftId}`), { timeout: 10_000 })
            .toEqual([]);
        expect(await filesIn('shop/woman')).toEqual(before);
        expect(await draftRow(draftId)).toBeNull();
    });
});
