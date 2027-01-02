import { expect, test } from './fixtures';
import {
    type APIRequestContext,
    type Browser,
    type Locator,
    type Page,
} from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { randomBytes, randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

import { grantAdmin } from '../src/lib/admin-role';
import { publicPhotoUrl } from '../src/lib/item-photos';
import { romeWallToUtc } from '../src/lib/rome-time';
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
 * Панель: дата выхода и «Править категории» (задача 36, листы `b40`,
 * `b41`). Сценарии 1–9 утверждены владельцем 23 декабря; логика — также
 * `src/lib/panel-schedule.db.test.ts`, `src/lib/storefront-queries.db.test.ts`,
 * `src/lib/panel-category-service.db.test.ts` (база), `src/lib/rome-time.test.ts`
 * (сценарий 5), `src/actions/panel-*.test.ts` (сценарий 9),
 * `src/actions/shop-toggle.test.ts` и `src/actions/checkout-release.test.ts`
 * (прямые вызовы из сценария 3).
 *
 * **База одна с живым сайтом**: отложенная вещь, заведённая здесь, видна на
 * `main` — там нового условия нет. Поэтому только свои владелец, покупатель,
 * категории `e2e-<id>…` и вещи `E2E <id> …`; после прогона ничего не
 * остаётся, сидовые категории не трогаются.
 *
 * Браузер — в Нью-Йорке: поле даты обязано показывать и принимать время
 * Рима при любом поясе браузера (п. 5).
 */

test.describe.configure({ mode: 'serial', timeout: 90_000 });

const OWNER_STATE = 'playwright/.auth/panel-schedule-owner.json';
const BUYER_STATE = 'playwright/.auth/panel-schedule-buyer.json';
const BUCKET = 'jane-art';
const BROWSER_ZONE = 'America/New_York';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const hasStorage =
    serviceKey !== '' &&
    supabaseUrl !== '' &&
    !supabaseUrl.includes('placeholder');
const SEED_PHOTOS = {
    front: publicPhotoUrl('shop/woman/woman_front.webp', supabaseUrl),
    back: publicPhotoUrl('shop/woman/woman_back.webp', supabaseUrl),
};

const newUser = (name: string) => ({
    email: newBuyerEmail(randomUUID()),
    password: randomBytes(18).toString('base64url'),
    name,
});
const owner = newUser('E2E Owner');
const buyer = newUser('E2E Buyer');

const id = randomBytes(3).toString('hex');
const categorySlug = `${STOREFRONT_SLUG_PREFIX}${id}`;
const categoryName = `E2E ${id}`;
const cats = {
    full: `E2E ${id} Cats Full`,
    empty: `E2E ${id} Cats Empty`,
    race: `E2E ${id} Cats Race`,
    zed: `E2E ${id} Cats Zed`,
    added: `E2E ${id} Cats New`,
} as const;
const titles = {
    soon: `E2E ${id} Скоро`,
    old: `E2E ${id} Старая`,
    kept: `E2E ${id} В корзине`,
    moved: `E2E ${id} Перенесённая`,
    paying: `E2E ${id} Оплата`,
    inside: `E2E ${id} Внутри`,
    intruder: `E2E ${id} Успела`,
} as const;
const ids: Partial<Record<keyof typeof titles, string>> = {};
const slugs: Partial<Record<keyof typeof titles, string>> = {};
const folders = new Set<string>();
const orderNumbers: string[] = [];
let payingUntil: Date;

const DAY = 24 * 60 * 60_000;
const ago = (ms: number) => new Date(Date.now() - ms);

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

/** Однотонный PNG — как в `panel-form.spec.ts`. */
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

const photo = (name: string, rgb: [number, number, number]) => ({
    name,
    mimeType: 'image/png',
    buffer: png(600, 800, rgb),
});

async function signUp(
    api: APIRequestContext,
    origin: string,
    user: typeof owner
) {
    for (let attempt = 1; attempt <= 4; attempt++) {
        const response = await api.post('/api/auth/sign-up/email', {
            data: user,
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

/** Стена Рима «завтра, 10:00» — то, что форма подставляет сама. */
function tomorrowAtTenInRome(): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Rome',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date(Date.now() + DAY));
    return `${parts}T10:00`;
}

test.beforeAll(async ({ playwright, baseURL }) => {
    for (const [user, path] of [
        [owner, OWNER_STATE],
        [buyer, BUYER_STATE],
    ] as const) {
        const api = await playwright.request.newContext({
            baseURL: baseURL!,
            storageState: { cookies: [], origins: [] },
        });
        try {
            await signUp(api, baseURL!, user);
            await api.storageState({ path });
        } finally {
            await api.dispose();
        }
    }

    await withPrisma(async prisma => {
        await grantAdmin(prisma, owner.email);
        const buyerRow = await prisma.user.findUniqueOrThrow({
            where: { email: buyer.email },
        });

        const category = await prisma.category.create({
            data: { slug: categorySlug, name: categoryName },
        });
        const full = await prisma.category.create({
            data: { slug: `${categorySlug}-cats-full`, name: cats.full },
        });
        await prisma.category.createMany({
            data: [
                { slug: `${categorySlug}-cats-empty`, name: cats.empty },
                { slug: `${categorySlug}-cats-race`, name: cats.race },
            ],
        });

        const base = {
            description: 'Вещь для e2e-теста даты выхода.',
            price: 12000,
            size: 'M (Unisex)',
            thumbnailFront: SEED_PHOTOS.front,
            thumbnailBack: SEED_PHOTOS.back,
            sequenceFolder: '',
        };
        const make = async (
            key: keyof typeof titles,
            categoryId: string,
            extra: Record<string, unknown> = {}
        ) => {
            const product = await prisma.product.create({
                data: {
                    ...base,
                    categoryId,
                    title: titles[key],
                    slug: `${categorySlug}-${key}`,
                    ...extra,
                },
            });
            ids[key] = product.id;
            slugs[key] = product.slug;
        };
        // Порядок выхода: «Перенесённая» старше всех, «В корзине» новее.
        await make('moved', category.id, {
            createdAt: ago(5 * DAY),
            publishedAt: ago(5 * DAY),
        });
        await make('old', category.id, {
            createdAt: ago(4 * DAY),
            publishedAt: ago(4 * DAY),
        });
        await make('paying', category.id, {
            status: 'RESERVED',
            reservedUntil: new Date(Date.now() + 40 * 60_000),
            createdAt: ago(3 * DAY),
            publishedAt: ago(3 * DAY),
        });
        await make('kept', category.id, {
            createdAt: ago(2 * DAY),
            publishedAt: ago(2 * DAY),
        });
        await make('inside', full.id, {
            createdAt: ago(6 * DAY),
            publishedAt: ago(6 * DAY),
        });

        // Корзина и избранное покупателя: перенесённая и оставшаяся.
        await prisma.cartItem.createMany({
            data: [
                { userId: buyerRow.id, productId: ids.moved! },
                { userId: buyerRow.id, productId: ids.kept! },
            ],
        });
        await prisma.favorite.create({
            data: { userId: buyerRow.id, productId: ids.moved! },
        });

        // Идущая оплата у «Оплаты»: заказ ждёт, срок — через 30 минут.
        payingUntil = new Date(Date.now() + 30 * 60_000);
        const number = `E2E-${id}-1`;
        orderNumbers.push(number);
        await prisma.order.create({
            data: {
                number,
                status: 'PENDING',
                expiresAt: payingUntil,
                stripeSessionId: `cs_test_e2e_${id}_1`,
                totalAmount: 12000,
                items: {
                    create: {
                        productId: ids.paying!,
                        priceAtOrder: 12000,
                        titleAtOrder: titles.paying,
                    },
                },
            },
        });
    });
});

test.afterAll(async () => {
    await deleteUsersByEmail([owner.email, buyer.email]);
    await withPrisma(async prisma => {
        await prisma.order.deleteMany({
            where: { number: { in: orderNumbers } },
        });
        await prisma.product.deleteMany({
            where: {
                OR: [
                    { category: { slug: { startsWith: categorySlug } } },
                    { title: { startsWith: `E2E ${id} ` } },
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

test.use({
    storageState: OWNER_STATE,
    viewport: { width: 1440, height: 900 },
    timezoneId: BROWSER_ZONE,
});

// ─── помощники ─────────────────────────────────────────────────────────

function form(page: Page) {
    return page.locator('form[data-item-id]');
}

function region(page: Page, name: string) {
    return page.getByRole('region', { name, exact: true });
}

function card(scope: Locator, title: string) {
    return scope.locator('article').filter({
        has: scope.page().getByRole('heading', { name: title, exact: true }),
    });
}

function pills(page: Page) {
    return page
        .getByRole('navigation', { name: 'Категории' })
        .getByRole('link');
}

function pill(page: Page, name: string) {
    return pills(page).filter({ hasText: new RegExp(`^${name}\\s*\\d+$`) });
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

/**
 * Адрес невышедшей вещи — 404 с общей заглушкой «Страницы нет», а не
 * «Вещи больше нет» (решение владельца 23 декабря); самой вещи нет.
 */
async function expectNotFound(page: Page, path: string, title: string) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(
        page.getByRole('heading', { level: 1, name: 'Страницы нет' })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: title })).toHaveCount(0);
}

async function upload(
    page: Page,
    side: 'Лицо' | 'Спина',
    file: ReturnType<typeof photo>
) {
    await page.getByLabel(`Фотография: ${side}`).setInputFiles(file);
    const slot = page.getByTestId(
        side === 'Лицо' ? 'photo-slot-front' : 'photo-slot-back'
    );
    await expect(slot).toHaveAttribute('data-filled', 'true', {
        timeout: 20_000,
    });
    await expect(slot.getByText('Загружаем…')).toHaveCount(0, {
        timeout: 20_000,
    });
}

async function chooseFromList(page: Page, field: string, option: RegExp) {
    await page.getByLabel(field, { exact: true }).click();
    await page.getByRole('option', { name: option }).click();
}

function later(page: Page) {
    return page.getByRole('radio', { name: /Отложить до даты/ });
}

function releaseField(page: Page) {
    return page.getByLabel('Дата и время выхода', { exact: true });
}

/** Страница покупателя в своём контексте — в Риме, как живой покупатель. */
async function asBuyer<T>(
    browser: Browser,
    fn: (page: Page) => Promise<T>
): Promise<T> {
    const context = await browser.newContext({
        storageState: BUYER_STATE,
        viewport: { width: 1440, height: 900 },
        timezoneId: 'Europe/Rome',
        extraHTTPHeaders: { 'x-forwarded-for': '192.0.2.8' },
    });
    // Картинки хранилища — мимо, как в общем `test` (`fixtures.ts`).
    await context.route(
        /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/(?:object|render)\//,
        route => route.abort('blockedbyclient')
    );
    try {
        return await fn(await context.newPage());
    } finally {
        await context.close();
    }
}

async function openSheet(page: Page, which: 'Корзина' | 'Избранное') {
    await page
        .getByRole('button', { name: new RegExp(`^${which}`) })
        .filter({ visible: true })
        .click();
    const sheet = page.getByRole('dialog', { name: which });
    await expect(sheet).toBeVisible();
    return sheet;
}

async function setPublishedAt(key: keyof typeof titles, at: Date) {
    await withPrisma(prisma =>
        prisma.product.update({
            where: { id: ids[key]! },
            data: { publishedAt: at },
        })
    );
}

function categorySheet(page: Page) {
    return page.getByRole('dialog', { name: 'Категории' });
}

/** Строка нынешней категории — по имени в базе (`data-was`), правка его не меняет. */
function sheetRow(sheet: Locator, was: string) {
    return sheet.locator(`[data-testid="category-row"][data-was="${was}"]`);
}

/** Новая строка — по имени, которое ей дали. */
function newRow(sheet: Locator, name: string) {
    return sheet.locator(
        `[data-testid="category-row"]:not([data-was])[data-name="${name}"]`
    );
}

async function openCategorySheet(page: Page) {
    await gotoSettled(page, '/ru/panel');
    await page.getByTestId('edit-categories').click();
    const sheet = categorySheet(page);
    await expect(sheet).toBeVisible();
    return sheet;
}

// ─── дата выхода ───────────────────────────────────────────────────────

test.describe('дата выхода', () => {
    test('сценарии 1 и 5: новая вещь «Отложить до даты» — в панели запланирована, на витрине её нет', async ({
        page,
    }) => {
        const wall = tomorrowAtTenInRome();
        const expectedUtc = romeWallToUtc(wall)!;

        if (hasStorage) {
            await gotoSettled(page, '/ru/panel/items/new');
            const itemId = (await form(page).getAttribute('data-item-id'))!;
            folders.add(`shop/${itemId}`);

            // Поле спит, пока выбрано «сразу».
            await expect(releaseField(page)).toBeDisabled();
            await later(page).check({ force: true });
            await expect(releaseField(page)).toBeEnabled();
            // Подставлено «завтра, 10:00» по Риму, хотя браузер в Нью-Йорке.
            await expect(releaseField(page)).toHaveValue(wall);

            await upload(page, 'Лицо', photo('front.png', [200, 120, 40]));
            await upload(page, 'Спина', photo('back.png', [40, 120, 200]));
            await page
                .getByLabel('Название', { exact: true })
                .fill(titles.soon);
            await page.getByLabel('Цена', { exact: true }).fill('150');
            await page
                .getByLabel('Описание', { exact: true })
                .fill('Отложенная вещь из e2e.');
            await chooseFromList(
                page,
                'Категория',
                new RegExp(`^${categoryName}\\s*\\d+$`)
            );
            await chooseFromList(page, 'Размер', /^M \(Unisex\)/);

            // Кнопка — по-прежнему «Опубликовать» (тексты утверждены).
            await page.getByRole('button', { name: 'Опубликовать' }).click();
            await expect(page).toHaveURL(
                new RegExp(`/ru/panel/items/${itemId}$`)
            );
            await expect(page.getByText('Вещь запланирована')).toBeVisible();
            await expect(
                page.getByText(/^Выйдет .+, 10:00 — сама\.$/)
            ).toBeVisible();
            ids.soon = itemId;
        } else {
            // Без хранилища форму с фото не пройти — вещь кладём в базу,
            // чтобы остальные сценарии шли; форма с датой — в сценарии 3.
            await withPrisma(async prisma => {
                const category = await prisma.category.findUniqueOrThrow({
                    where: { slug: categorySlug },
                });
                const row = await prisma.product.create({
                    data: {
                        title: titles.soon,
                        slug: `${categorySlug}-soon`,
                        description: 'Отложенная вещь из e2e.',
                        price: 15000,
                        size: 'M (Unisex)',
                        thumbnailFront: SEED_PHOTOS.front,
                        thumbnailBack: SEED_PHOTOS.back,
                        sequenceFolder: '',
                        categoryId: category.id,
                        publishedAt: expectedUtc,
                    },
                });
                ids.soon = row.id;
            });
        }

        const row = await withPrisma(prisma =>
            prisma.product.findUniqueOrThrow({ where: { id: ids.soon! } })
        );
        slugs.soon = row.slug;
        // Сценарий 5: в базу ушёл UTC той римской стены.
        expect(row.publishedAt.toISOString()).toBe(expectedUtc.toISOString());

        // «Состояние»: «Выйдет …», «Опубликована» нет, подпись «Откроется …».
        await gotoSettled(page, `/ru/panel/items/${ids.soon}`);
        await expect(page.getByTestId('item-status')).toHaveText(
            /^Выйдет .+, 10:00$/
        );
        await expect(page.getByTestId('item-published')).toHaveCount(0);
        await expect(page.getByTestId('address-note')).toHaveText(
            /^Откроется .+ в 10:00, до этого по ссылке — «Страницы нет»\. Можно заранее вставить в подпись к публикации\.$/
        );
        // Форма помнит выбор и дату.
        await expect(later(page)).toBeChecked();
        await expect(releaseField(page)).toHaveValue(wall);

        // «Вещи»: плашка, фильтр, заголовок.
        await gotoSettled(page, '/ru/panel');
        const own = region(page, categoryName);
        const plate = card(own, titles.soon).getByTestId('card-release');
        await expect(plate).toContainText(/Выйдет .+, 10:00/);
        await expect(plate).toBeVisible();
        // Отложенная — первой в своей категории (порядок по выходу).
        await expect(own.locator('article').first()).toContainText(titles.soon);
        const filter = page.getByRole('group', { name: 'Состояние' });
        const scheduled = filter.getByRole('button', {
            name: /^Запланированные/,
        });
        await expect(scheduled).toHaveText(/Запланированные\s*1$/);
        await expect(page.getByTestId('panel-summary')).toContainText(
            /, 1 ждёт своего часа\.$/
        );
        await scheduled.click();
        await expect(own.locator('article')).toHaveCount(1);
        await expect(card(own, titles.soon)).toBeVisible();

        // Витрина: главная, каталог, «Похожие» — без неё; адрес — 404.
        await page.goto('/ru');
        await expect(page.locator(`section#${categorySlug}`)).toBeAttached();
        await expect(
            page.getByRole('heading', { name: titles.soon })
        ).toHaveCount(0);
        await page.goto(`/ru/shop?category=${categorySlug}`);
        await expect(
            page.getByRole('heading', { name: titles.old }).first()
        ).toBeAttached();
        await expect(
            page.getByRole('heading', { name: titles.soon })
        ).toHaveCount(0);
        await page.goto(`/ru/product/${slugs.old}`);
        const similar = page.locator('#similar');
        await expect(
            similar.getByRole('heading', { name: titles.kept })
        ).toBeAttached();
        await expect(
            similar.getByRole('heading', { name: titles.soon })
        ).toHaveCount(0);
        await expectNotFound(page, `/ru/product/${slugs.soon}`, titles.soon);
    });

    test('сценарий 2: дата наступила — первая среди доступных, страница открывается без пересборки', async ({
        page,
    }) => {
        await setPublishedAt('soon', ago(60_000));

        await page.goto('/ru');
        const section = page.locator(`section#${categorySlug}`);
        await expect(section.locator('article').first()).toContainText(
            titles.soon
        );

        await page.goto(`/ru/shop?category=${categorySlug}`);
        await expect(page.locator('article').first()).toContainText(
            titles.soon
        );

        const response = await page.goto(`/ru/product/${slugs.soon}`);
        expect(response?.status()).toBe(200);
        await expect(
            page.getByRole('heading', { name: titles.soon }).first()
        ).toBeVisible();
    });

    test('сценарий 3: опубликованная перенесена в будущее — у покупателя её нет, записи целы, с выходом вернулась', async ({
        page,
        browser,
    }) => {
        // До переноса покупатель её видит.
        await asBuyer(browser, async shopper => {
            await gotoSettled(shopper, '/ru');
            const cart = await openSheet(shopper, 'Корзина');
            await expect(cart.getByText(titles.moved)).toBeVisible();
        });

        await gotoSettled(page, `/ru/panel/items/${ids.moved}`);
        await later(page).check({ force: true });
        const wall = tomorrowAtTenInRome();
        await expect(releaseField(page)).toHaveValue(wall);
        await expect(
            page.getByText(
                /^Вещь уже на витрине\. После сохранения она пропадёт с неё до .+, 10:00 — корзины и избранное покупателей останутся и вернутся вместе с ней\.$/
            )
        ).toBeVisible();
        await page.getByRole('button', { name: 'Сохранить' }).click();
        await expect(page.getByText('Сохранено')).toBeVisible();
        await expect(page.getByTestId('item-status')).toHaveText(
            /^Выйдет .+, 10:00$/
        );
        const moved = await withPrisma(prisma =>
            prisma.product.findUniqueOrThrow({ where: { id: ids.moved! } })
        );
        expect(moved.publishedAt.toISOString()).toBe(
            romeWallToUtc(wall)!.toISOString()
        );

        await asBuyer(browser, async shopper => {
            await gotoSettled(shopper, '/ru');
            await expect(
                shopper.getByRole('heading', { name: titles.moved })
            ).toHaveCount(0);

            const cart = await openSheet(shopper, 'Корзина');
            await expect(cart.getByText(titles.kept)).toBeVisible();
            await expect(cart.getByText(titles.moved)).toHaveCount(0);
            await shopper.keyboard.press('Escape');
            await expect(cart).toBeHidden();
            const favorites = await openSheet(shopper, 'Избранное');
            await expect(favorites.getByText(titles.moved)).toHaveCount(0);
            await shopper.keyboard.press('Escape');

            // Профиль: в числах вкладок её нет, во вкладке «Корзина» — тоже.
            await gotoSettled(shopper, '/ru/profile');
            const tab = (name: string) =>
                shopper.getByRole('tab', { name: new RegExp(`^${name}`) });
            await expect(tab('Избранное')).toHaveAccessibleName('Избранное 0');
            await expect(tab('Корзина')).toHaveAccessibleName('Корзина 1');
            await tab('Корзина').click();
            await expect(
                shopper.getByRole('tabpanel').getByText(titles.kept).first()
            ).toBeVisible();
            await expect(shopper.getByText(titles.moved)).toHaveCount(0);

            await gotoSettled(shopper, '/ru/checkout');
            await expect(shopper).toHaveURL('/ru/checkout');
            await expect(shopper.getByText(titles.kept).first()).toBeVisible();
            await expect(shopper.getByText(titles.moved)).toHaveCount(0);

            await expectNotFound(
                shopper,
                `/ru/product/${slugs.moved}`,
                titles.moved
            );
        });

        // Записи в базе целы.
        const kept = await withPrisma(async prisma => {
            const user = await prisma.user.findUniqueOrThrow({
                where: { email: buyer.email },
            });
            return Promise.all([
                prisma.cartItem.count({
                    where: { userId: user.id, productId: ids.moved! },
                }),
                prisma.favorite.count({
                    where: { userId: user.id, productId: ids.moved! },
                }),
            ]);
        });
        expect(kept).toEqual([1, 1]);

        // Вещь вышла — снова в корзине и избранном покупателя.
        await setPublishedAt('moved', ago(60_000));
        await asBuyer(browser, async shopper => {
            await gotoSettled(shopper, '/ru');
            const cart = await openSheet(shopper, 'Корзина');
            await expect(cart.getByText(titles.moved)).toBeVisible();
            await shopper.keyboard.press('Escape');
            await expect(cart).toBeHidden();
            const favorites = await openSheet(shopper, 'Избранное');
            await expect(favorites.getByText(titles.moved)).toBeVisible();
        });
    });

    test('сценарий 4: пока вещь оплачивают — отложить нельзя; прошедшая дата — строка под полем', async ({
        page,
    }) => {
        await gotoSettled(page, `/ru/panel/items/${ids.paying}`);
        await later(page).check({ force: true });
        await page.getByRole('button', { name: 'Сохранить' }).click();
        const until = new Intl.DateTimeFormat('ru', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Europe/Rome',
        }).format(payingUntil);
        const refusal = `Эту вещь сейчас оплачивают — отложить её нельзя. Покупатель завершает до ${until}.`;
        await expect(page.getByTestId('form-refusal')).toHaveText(refusal);
        const paying = await withPrisma(prisma =>
            prisma.product.findUniqueOrThrow({ where: { id: ids.paying! } })
        );
        expect(paying.publishedAt.getTime()).toBeLessThan(Date.now());

        await gotoSettled(page, `/ru/panel/items/${ids.old}`);
        await later(page).check({ force: true });
        await releaseField(page).fill('2020-01-01T10:00');
        await expect(
            page.getByText('Это время уже прошло — выберите дату в будущем.')
        ).toBeVisible();
        await expect(releaseField(page)).toHaveAttribute(
            'aria-invalid',
            'true'
        );
        await expect(
            page.getByRole('button', { name: 'Сохранить' })
        ).toBeDisabled();
    });
});

// ─── «Править категории» ───────────────────────────────────────────────

test.describe('«Править категории»', () => {
    // Задача 46, сценарий 1: заголовок шторки — вес 900, как у всех
    // заголовков `font-jane` на борде.
    for (const width of [1440, 390]) {
        test(`задача 46: заголовок шторки — вес 900 — ${width}`, async ({
            page,
        }) => {
            await page.setViewportSize({
                width,
                height: width < 640 ? 844 : 900,
            });
            const sheet = await openCategorySheet(page);
            await expect(
                sheet.getByRole('heading', { name: 'Категории' })
            ).toHaveCSS('font-weight', '900');
        });
    }

    test('сценарий 7: вещь появилась между открытием шторки и «Сохранить» — отказ, ничего не изменено', async ({
        page,
    }) => {
        const sheet = await openCategorySheet(page);
        await sheetRow(sheet, cats.race)
            .getByRole('button', { name: 'Удалить категорию' })
            .click();
        await sheetRow(sheet, cats.full)
            .getByLabel('Название категории')
            .fill(cats.zed);

        // Пока шторка открыта, в удаляемую положили вещь.
        await withPrisma(async prisma => {
            const race = await prisma.category.findUniqueOrThrow({
                where: { slug: `${categorySlug}-cats-race` },
            });
            const row = await prisma.product.create({
                data: {
                    title: titles.intruder,
                    slug: `${categorySlug}-intruder`,
                    description: 'Успела в удаляемую категорию.',
                    price: 12000,
                    size: 'M (Unisex)',
                    thumbnailFront: SEED_PHOTOS.front,
                    thumbnailBack: SEED_PHOTOS.back,
                    sequenceFolder: '',
                    categoryId: race.id,
                    publishedAt: ago(60_000),
                },
            });
            ids.intruder = row.id;
        });

        await sheet.getByRole('button', { name: 'Сохранить' }).click();
        await expect(sheet.getByTestId('categories-refusal')).toHaveText(
            `В «${cats.race}» успели положить вещь — удалить её нельзя. Ничего не изменено.`
        );

        const names = await withPrisma(prisma =>
            prisma.category.findMany({
                where: { slug: { startsWith: categorySlug } },
                select: { name: true },
                orderBy: { name: 'asc' },
            })
        );
        expect(names.map(c => c.name)).toEqual([
            categoryName,
            cats.empty,
            cats.full,
            cats.race,
        ]);

        // Убрать вещь-гостя — дальше «Race» снова пустая.
        await withPrisma(prisma =>
            prisma.product.delete({ where: { id: ids.intruder! } })
        );
    });

    test('сценарии 6–8: правка, замок, удаление и новая — одной транзакцией; витрина с новым именем и адресом', async ({
        page,
    }) => {
        const sheet = await openCategorySheet(page);
        await expect(sheet.getByTestId('categories-count')).toBeVisible();

        // Замок у непустой: строка — по нажатию.
        const full = sheetRow(sheet, cats.full);
        await expect(full).toContainText('1 вещь');
        await expect(full.getByTestId('category-why')).toHaveCount(0);
        await full.getByRole('button', { name: 'Удалить нельзя' }).click();
        await expect(full.getByTestId('category-why')).toHaveText(
            'Внутри 1 вещь — удалить нельзя, пока она там.'
        );

        // Правка имени — «Было …» и замок той же строкой.
        await full.getByLabel('Название категории').fill(cats.zed);
        await expect(full.getByTestId('category-why')).toHaveText(
            `Было ${cats.full}. Внутри 1 вещь — удалить нельзя, пока она там.`
        );

        // Пустая: корзина зачёркивает, «Вернуть» снимает отметку.
        const empty = sheetRow(sheet, cats.empty);
        await expect(empty).toContainText('пусто');
        await empty.getByRole('button', { name: 'Удалить категорию' }).click();
        await expect(empty).toHaveAttribute('data-removed', 'true');
        await expect(empty.getByTestId('category-why')).toHaveText(
            'Удалится при сохранении.'
        );
        await empty.getByRole('button', { name: 'Вернуть' }).click();
        await expect(empty).not.toHaveAttribute('data-removed', 'true');
        await empty.getByRole('button', { name: 'Удалить категорию' }).click();

        // Новая: пустое имя и повтор — ошибка у строки.
        const draft = sheet.getByRole('textbox', {
            name: 'Название новой категории',
        });
        await sheet.getByRole('button', { name: 'Добавить' }).click();
        await expect(sheet.getByText('Введите название.')).toBeVisible();
        await draft.fill(cats.race.toLowerCase());
        await sheet.getByRole('button', { name: 'Добавить' }).click();
        const dup = newRow(sheet, cats.race.toLowerCase());
        await expect(dup).toContainText('Такая категория уже есть.');
        await dup.getByRole('button', { name: 'Удалить категорию' }).click();
        await expect(dup).toHaveCount(0);
        await draft.fill(cats.added);
        await draft.press('Enter');
        await expect(newRow(sheet, cats.added)).toContainText('пусто');

        await sheet.getByRole('button', { name: 'Сохранить' }).click();
        await expect(page.getByText('Категории сохранены')).toBeVisible();
        await expect(sheet).toBeHidden();

        // База: одна транзакция применила всё.
        const rows = await withPrisma(prisma =>
            prisma.category.findMany({
                where: { slug: { startsWith: categorySlug } },
                select: { name: true, slug: true },
                orderBy: { name: 'asc' },
            })
        );
        expect(rows).toEqual([
            { name: categoryName, slug: categorySlug },
            { name: cats.added, slug: `${categorySlug}-cats-new` },
            { name: cats.race, slug: `${categorySlug}-cats-race` },
            { name: cats.zed, slug: `${categorySlug}-cats-zed` },
        ]);

        // Панель: новая пилюля с нулём, пустая секция; пилюли по алфавиту.
        await expect(pill(page, cats.added)).toHaveText(/\s*0$/);
        await expect(region(page, cats.added)).toContainText(
            'В этой категории пока ничего нет'
        );
        await expect(pill(page, cats.empty)).toHaveCount(0);
        // Пилюля — имя и число вплотную; порядок своих — по позициям.
        const texts = await pills(page).allTextContents();
        const order = [categoryName, cats.added, cats.race, cats.zed].map(
            name =>
                texts.findIndex(text =>
                    new RegExp(`^${name}\\s*\\d+$`).test(text)
                )
        );
        expect(order.every(index => index >= 0)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);

        // Витрина: новое имя и новый адрес.
        await page.goto('/ru');
        const section = page.locator(`section#${categorySlug}-cats-zed`);
        await expect(section).toContainText(cats.zed);
        await expect(section).toContainText(titles.inside);
        await page.goto(`/ru/shop?category=${categorySlug}-cats-zed`);
        await expect(
            page.getByRole('heading', { name: titles.inside }).first()
        ).toBeAttached();
    });
});

// ─── снимки ────────────────────────────────────────────────────────────

test('снимки для сверки с b40 и b41', async ({ page }) => {
    test.skip(!shotsEnabled(), 'только с E2E_SHOTS');
    test.setTimeout(600_000);
    await setPublishedAt('old', new Date(Date.now() + DAY));

    for (const width of STOREFRONT_WIDTHS) {
        await setWidth(page, width);
        for (const theme of THEMES) {
            const tag = `${width}-${theme}`;

            // «Вещи»: «Запланированные» и плашка.
            await gotoSettled(page, '/ru/panel');
            await setTheme(page, theme);
            await region(page, categoryName).scrollIntoViewIfNeeded();
            await storefrontShot(page, `schedule-panel-${tag}`, {
                full: false,
            });

            // Шторка категорий: правка, замок, новая (без сохранения).
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.getByTestId('edit-categories').click();
            const sheet = categorySheet(page);
            await sheetRow(sheet, cats.race)
                .getByLabel('Название категории')
                .fill(`E2E ${id} Cats Rush`);
            await sheetRow(sheet, cats.zed)
                .getByRole('button', { name: 'Удалить нельзя' })
                .click();
            await sheet
                .getByRole('textbox', { name: 'Название новой категории' })
                .fill('Jackets');
            await storefrontShot(page, `schedule-cats-${tag}`, { full: false });
            await page.keyboard.press('Escape');

            // Форма отложенной вещи: «Состояние» и шаг «Публикация».
            await gotoSettled(page, `/ru/panel/items/${ids.old}`);
            await setTheme(page, theme);
            await storefrontShot(page, `schedule-state-${tag}`, {
                full: false,
            });
            await releaseField(page).scrollIntoViewIfNeeded();
            await storefrontShot(page, `schedule-publication-${tag}`, {
                full: false,
            });

            // Отказ «идёт оплата».
            await gotoSettled(page, `/ru/panel/items/${ids.paying}`);
            await setTheme(page, theme);
            await later(page).check({ force: true });
            await page.getByRole('button', { name: 'Сохранить' }).click();
            await expect(page.getByTestId('form-refusal')).toBeVisible();
            await releaseField(page).scrollIntoViewIfNeeded();
            await storefrontShot(page, `schedule-paying-${tag}`, {
                full: false,
            });
        }
    }
    await setTheme(page, 'light');
});
