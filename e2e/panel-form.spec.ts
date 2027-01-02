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
 * Панель: форма вещи (задача 35, лист `b41`). Сценарии 1–8 утверждены
 * владельцем 22 декабря; логика — также `src/lib/panel-item-service.db.test.ts`
 * (база), `src/actions/panel-items.test.ts` (отказ экшенов без роли,
 * сценарий 8) и `src/lib/admin-grant.test.ts` (сценарий 9).
 *
 * **Владелец — свой**, `e2e-…@example.test` с ролью `ADMIN`, как в
 * `panel.spec.ts`. Своя категория `e2e-…` с вещами для правки, продажи и
 * удаления; новая категория и размер заводятся формой (сценарий 3).
 *
 * **Файлы — настоящие**: фото грузятся в хранилище в папку тестовой вещи
 * `shop/<id>/`, после прогона папки удаляются. Для этого нужен
 * `SUPABASE_SERVICE_ROLE_KEY`; в CI хранилище — заглушка, и сценарии с
 * файлами там пропускаются с названной причиной.
 */

test.describe.configure({ mode: 'serial', timeout: 90_000 });

const FORM_STATE = 'playwright/.auth/panel-form.json';
const BUCKET = 'jane-art';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const hasStorage =
    serviceKey !== '' &&
    supabaseUrl !== '' &&
    !supabaseUrl.includes('placeholder');
/**
 * Фото тестовых вещей — сидовые снимки, но адрес строится от
 * `NEXT_PUBLIC_SUPABASE_URL` той же функцией, что у сервера: правка
 * принимает только фото нашего бакета, а в CI бакет — заглушка
 * `ci-placeholder`. Картинка с заглушки не загрузится, но правке это не
 * мешает: проверяется адрес, а не файл.
 */
const SEED_PHOTOS = {
    front: publicPhotoUrl('shop/woman/woman_front.webp', supabaseUrl),
    back: publicPhotoUrl('shop/woman/woman_back.webp', supabaseUrl),
};
const NO_STORAGE =
    'нет хранилища: SUPABASE_SERVICE_ROLE_KEY не задан или Supabase — заглушка CI';

const owner = {
    email: newBuyerEmail(randomUUID()),
    password: randomBytes(18).toString('base64url'),
    name: 'E2E Owner',
};

const id = randomBytes(3).toString('hex');
const categorySlug = `${STOREFRONT_SLUG_PREFIX}${id}`;
const categoryName = `E2E ${id}`;
/** Категория, которую заводит форма (сценарий 3): адрес — `e2e-<id>-new`. */
const newCategoryName = `E2E ${id} new`;
const newSize = `E2E-${id}`;
const titles = {
    created: `E2E ${id} Новая`,
    renamed: `E2E ${id} Переименована`,
    edit: `E2E ${id} Правка`,
    held: `E2E ${id} Бронь`,
    paying: `E2E ${id} Оплата`,
    ordered: `E2E ${id} В заказе`,
    doomed: `E2E ${id} Удаляемая`,
    refused: `E2E ${id} Отказ`,
} as const;
const ids: Record<keyof typeof titles, string> = {
    created: '',
    renamed: '',
    edit: '',
    held: '',
    paying: '',
    ordered: '',
    doomed: '',
    refused: '',
};
/** Папки хранилища, которые прогон мог наполнить: убираются в конце. */
const folders = new Set<string>();
const orderNumbers: string[] = [];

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
    header[8] = 8; // бит на канал
    header[9] = 2; // RGB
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

async function signUp(api: APIRequestContext, origin: string) {
    // Лимит better-auth общий для спеков прогона: на 429 ждём и снова.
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
        await api.storageState({ path: FORM_STATE });
    } finally {
        await api.dispose();
    }

    await withPrisma(async prisma => {
        await grantAdmin(prisma, owner.email);
        const category = await prisma.category.create({
            data: { slug: categorySlug, name: categoryName },
        });
        const base = {
            description: 'Вещь для e2e-теста формы.',
            price: 12000,
            size: 'M (Unisex)',
            thumbnailFront: SEED_PHOTOS.front,
            thumbnailBack: SEED_PHOTOS.back,
            sequenceFolder: '',
            categoryId: category.id,
        };
        // Даты — явно, в прошлом и по порядку заведения: витрина и сетка
        // ставят по дате выхода (задача 36), а `DEFAULT now()` дал бы всем
        // одно «сейчас» по часам базы, которые спешат, — вещь первые доли
        // секунды «ещё не вышла».
        const start = Date.now() - 10 * 60_000;
        let made = 0;
        const make = async (
            key: keyof typeof titles,
            extra: Record<string, unknown> = {}
        ) => {
            const at = new Date(start + made++ * 1000);
            const product = await prisma.product.create({
                data: {
                    ...base,
                    title: titles[key],
                    slug: `${categorySlug}-${key}`,
                    createdAt: at,
                    publishedAt: at,
                    ...extra,
                },
            });
            ids[key] = product.id;
            folders.add(`shop/${product.id}`);
        };
        await make('edit');
        await make('held', {
            status: 'RESERVED',
            reservedUntil: new Date(Date.now() + 60 * 60_000),
        });
        await make('paying', {
            status: 'RESERVED',
            reservedUntil: new Date(Date.now() + 30 * 60_000),
        });
        await make('ordered', { status: 'SOLD' });
        await make('doomed');
        await make('refused');

        // Идущая оплата у `paying`: заказ ждёт, срок — через 30 минут.
        const paying = `E2E-${id}-1`;
        const ordered = `E2E-${id}-2`;
        orderNumbers.push(paying, ordered);
        await prisma.order.create({
            data: {
                number: paying,
                status: 'PENDING',
                expiresAt: new Date(Date.now() + 30 * 60_000),
                stripeSessionId: `cs_test_e2e_${id}_1`,
                totalAmount: 12000,
                items: {
                    create: {
                        productId: ids.paying,
                        priceAtOrder: 12000,
                        titleAtOrder: titles.paying,
                    },
                },
            },
        });
        await prisma.order.create({
            data: {
                number: ordered,
                status: 'PAID',
                totalAmount: 12000,
                items: {
                    create: {
                        productId: ids.ordered,
                        priceAtOrder: 12000,
                        titleAtOrder: titles.ordered,
                    },
                },
            },
        });

        // У удаляемой — чужие корзина и избранное (гости).
        const guest = randomUUID();
        await prisma.favorite.create({
            data: { productId: ids.doomed, guestId: guest },
        });
        await prisma.cartItem.create({
            data: { productId: ids.doomed, guestId: guest },
        });
    });
});

test.afterAll(async () => {
    await deleteUsersByEmail([owner.email]);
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

test.use({ storageState: FORM_STATE, viewport: { width: 1440, height: 900 } });

async function expectNotFound(page: Page, path: string) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(
        page.getByRole('heading', { name: 'Страницы нет' })
    ).toBeVisible();
    expect(await page.title()).not.toMatch(/панель/i);
}

/** Кнопка набрана Inter, а не шрифтом Jane (`.ds-btn` на листе перебивает `.jane`). */
async function expectInter(locator: Locator) {
    const family = await locator.evaluate(
        el => getComputedStyle(el).fontFamily
    );
    expect(family).toMatch(/inter/i);
    expect(family).not.toMatch(/shantell|rush/i);
}

/**
 * Открыть страницу и дождаться её перерисовки после слияния гостевых
 * данных (`GuestSyncBridge` зовёт `router.refresh()` вошедшему). Тест,
 * который меняет базу под открытой страницей, иначе ловит эту
 * перерисовку посреди себя.
 */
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

function form(page: Page) {
    return page.locator('form[data-item-id]');
}

async function chooseFromList(page: Page, field: string, option: RegExp) {
    await page.getByLabel(field, { exact: true }).click();
    await page.getByRole('option', { name: option }).click();
}

async function addToList(
    page: Page,
    field: 'Категория' | 'Размер',
    name: string
) {
    const [add, placeholder] =
        field === 'Категория'
            ? ['Добавить категорию', 'Название новой категории']
            : ['Добавить размер', 'Новый размер'];
    await page.getByLabel(field, { exact: true }).click();
    await page.getByRole('button', { name: add }).click();
    await page.getByRole('textbox', { name: placeholder }).fill(name);
    await page.getByRole('button', { name: 'Добавить', exact: true }).click();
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

test.describe('без роли владельца (сценарий 8)', () => {
    test.describe('гость', () => {
        test.use({ storageState: { cookies: [], origins: [] } });

        test('новая вещь и правка — «Страницы нет»', async ({ page }) => {
            await expectNotFound(page, '/ru/panel/items/new');
            await expectNotFound(page, `/ru/panel/items/${ids.edit}`);
        });
    });

    test.describe('покупатель', () => {
        test.use({ storageState: BUYER_STATE });

        test('новая вещь и правка — «Страницы нет»', async ({ page }) => {
            await expectNotFound(page, '/ru/panel/items/new');
            await expectNotFound(page, `/ru/panel/items/${ids.edit}`);
        });
    });
});

test.describe('владелец', () => {
    test('чужой или удалённый id — «Страницы нет»', async ({ page }) => {
        await expectNotFound(page, `/ru/panel/items/${randomUUID()}`);
        await expectNotFound(page, '/ru/panel/items/not-an-id');
    });

    test('сетка: «Добавить вещь» в заголовке, карточка ведёт на правку', async ({
        page,
    }) => {
        await page.goto('/ru/panel');
        await expectInter(
            page.getByRole('link', { name: 'Добавить вещь' }).first()
        );
        await page.getByRole('link', { name: 'Добавить вещь' }).first().click();
        await expect(page).toHaveURL(/\/ru\/panel\/items\/new$/);
        await expect(
            page.getByRole('heading', { name: 'Новая вещь', level: 1 })
        ).toBeVisible();
        await expect(page).toHaveTitle(/Новая вещь · Панель/);

        await page.goto('/ru/panel');
        const own = page.getByRole('region', {
            name: categoryName,
            exact: true,
        });
        // Вещей в категории больше четырёх — «Правка» за «Показать все».
        await own.getByRole('button', { name: /^Показать все/ }).click();
        await own
            .getByRole('link', { name: titles.edit, exact: true })
            .first()
            .click();
        await expect(page).toHaveURL(
            new RegExp(`/ru/panel/items/${ids.edit}$`)
        );
        await expect(
            page.getByRole('heading', { name: titles.edit, level: 1 })
        ).toBeVisible();
    });

    // Задача 46, сценарии 6 и 9: значения `b41` (досверка главного окна,
    // задача 45). Высота строк на борде — `normal`; значения в строках
    // готовности — 13,5 px / 500 (`.fm-line > span:last-child`).
    test('задача 46: заголовки шагов и подписи полей — высота строки normal; готовность — 13,5 / 500', async ({
        page,
    }) => {
        await gotoSettled(page, '/ru/panel/items/new');

        for (const step of ['1. Фотографии', '2. Основное', '3. Описание']) {
            await expect(
                form(page).getByRole('heading', { name: step, level: 3 }),
                step
            ).toHaveCSS('line-height', 'normal');
        }
        await expect(
            form(page)
                .locator('label.ds-label')
                .filter({ visible: true })
                .first(),
            'подпись поля'
        ).toHaveCSS('line-height', 'normal');

        const rows = page.getByTestId('readiness').getByRole('listitem');
        for (const name of ['Фотография лица', 'Название', 'Цена']) {
            const value = rows
                .filter({ hasText: name })
                .locator(':scope > span')
                .last();
            await expect(value, name).toHaveCSS('font-size', '13.5px');
            await expect(value, name).toHaveCSS('font-weight', '500');
        }
    });

    test('id новой вещи не меняется, когда страница перерисовывается', async ({
        page,
    }) => {
        // После загрузки страницы вошедшему `GuestSyncBridge` сливает
        // гостевые данные и зовёт `router.refresh()`: сервер заново
        // рисует страницу — и раньше выдавал форме новый id. Фото уже
        // лежали в папке прежнего id, публикация получала `BAD_PHOTO`.
        const refreshed = page.waitForResponse(
            response =>
                response.request().method() === 'GET' &&
                response.request().headers()['rsc'] === '1' &&
                response.url().includes('/panel/items/new')
        );
        await page.goto('/ru/panel/items/new');
        const before = await form(page).getAttribute('data-item-id');
        expect(before).toBeTruthy();
        await refreshed;
        // Ждём, не сменится ли id, — до 3 секунд после ответа перерисовки.
        await page
            .waitForFunction(
                prev =>
                    document
                        .querySelector('form[data-item-id]')
                        ?.getAttribute('data-item-id') !== prev,
                before,
                { timeout: 3000 }
            )
            .catch(() => undefined);
        expect(await form(page).getAttribute('data-item-id')).toBe(before);
    });

    test('сценарий 2: пока чего-то не хватает, «Опубликовать» заперта и названо, чего', async ({
        page,
    }) => {
        await page.goto('/ru/panel/items/new');
        const publish = page.getByRole('button', { name: 'Опубликовать' });
        const summary = page.getByTestId('readiness-summary');

        await expect(publish).toBeDisabled();
        await expectInter(publish);

        // «Добавить категорию» закреплена внизу списка, вне прокрутки.
        await page.getByLabel('Категория', { exact: true }).click();
        const options = page.getByTestId(
            `${await page.getByLabel('Категория', { exact: true }).getAttribute('id')}-options`
        );
        await expect(options).toHaveCSS('overflow-y', 'auto');
        const add = page.getByRole('button', { name: 'Добавить категорию' });
        await expect(add).toBeVisible();
        expect(
            await options.evaluate(
                (box, label) =>
                    [...box.querySelectorAll('button')].some(b =>
                        b.textContent?.includes(label)
                    ),
                'Добавить категорию'
            )
        ).toBe(false);
        await options.evaluate(box => box.scrollTo(0, box.scrollHeight));
        await expect(add).toBeInViewport();
        await page.keyboard.press('Escape');
        await expect(summary).toHaveText(
            'Не хватает: фотография лица, цена, фотография спины, описание, название, категория и размер. Черновиком сохранится и так.'
        );

        await page.getByLabel('Название', { exact: true }).fill(titles.created);
        await page.getByLabel('Цена', { exact: true }).fill('0');
        await expect(
            page.getByText('Цена должна быть больше нуля.')
        ).toBeVisible();
        await page.getByLabel('Цена', { exact: true }).fill('150');
        await expect(page.getByTestId('price-cents')).toHaveText('15000');
        await page.getByLabel('Описание', { exact: true }).fill('Описание.');
        await chooseFromList(page, 'Категория', new RegExp(`^${categoryName}`));
        await chooseFromList(page, 'Размер', /^M \(Unisex\)/);

        await expect(summary).toHaveText(
            'Не хватает: фотография лица, фотография спины. Черновиком сохранится и так.'
        );
        await expect(publish).toBeDisabled();
        const back = page
            .getByTestId('readiness')
            .getByRole('listitem')
            .filter({ hasText: 'Фотография спины' });
        await expect(back).toContainText('не загружена');

        test.skip(!hasStorage, NO_STORAGE);
        folders.add(`shop/${await form(page).getAttribute('data-item-id')}`);
        await upload(page, 'Лицо', photo('front.png', [200, 120, 40]));
        await expect(summary).toHaveText(
            'Не хватает одного: фотографии спины. Черновиком сохранится и так.'
        );
        await expect(publish).toBeDisabled();
    });

    /**
     * Решение владельца по доводке задачи 39 (24 декабря): фото лица и
     * спины в HEIC браузер не подготовит — отказ до сжатия, с именем файла
     * и советом, тост и строка у кнопок, ничего не отправлено. Раньше —
     * общее «Не удалось загрузить фото. Попробуйте ещё раз» после сжатия.
     */
    test('фото лица и спины в HEIC — отказ до сжатия, ничего не отправлено', async ({
        page,
    }) => {
        const sent: string[] = [];
        page.on('request', request => {
            if (request.url().includes('/storage/v1/object/')) {
                sent.push(request.url());
            }
        });
        await page.goto('/ru/panel/items/new');
        await expect(form(page)).toBeVisible();
        const refusal = page.getByTestId('form-refusal');
        const toasts = page.locator(
            '[data-sonner-toast]:not([data-removed="true"])'
        );

        for (const [side, slotId, name] of [
            ['Лицо', 'photo-slot-front', 'IMG_0001.HEIC'],
            ['Спина', 'photo-slot-back', 'IMG_0002.heif'],
        ] as const) {
            const text = `«${name}» — HEIC. Фото в формате HEIC браузер не открывает — сохраните его как JPEG (на iPhone: Настройки → Камера → Форматы → «Наиболее совместимый»).`;
            await page.getByLabel(`Фотография: ${side}`).setInputFiles({
                name,
                mimeType: name.endsWith('heif') ? 'image/heif' : 'image/heic',
                buffer: Buffer.from('не фото'),
            });
            await expect(refusal).toHaveText(text);
            await expect(refusal).toHaveAttribute('role', 'alert');
            await expect(toasts.filter({ hasText: text })).toHaveCount(1);
            await expect(page.getByTestId(slotId)).not.toHaveAttribute(
                'data-filled',
                'true'
            );
        }
        await expect(
            page.getByText('Не удалось загрузить фото. Попробуйте ещё раз.')
        ).toHaveCount(0);
        expect(sent).toEqual([]);
    });

    test('сценарии 1 и 3: новая вещь в новой категории — сразу на витрине', async ({
        page,
    }) => {
        test.skip(!hasStorage, NO_STORAGE);
        await page.goto('/ru/panel/items/new');
        const itemId = (await form(page).getAttribute('data-item-id'))!;
        folders.add(`shop/${itemId}`);
        ids.created = itemId;

        await upload(page, 'Лицо', photo('front.png', [200, 120, 40]));
        await upload(page, 'Спина', photo('back.png', [40, 120, 200]));
        await addToList(page, 'Категория', newCategoryName);
        await expect(page.getByLabel('Категория', { exact: true })).toHaveText(
            new RegExp(newCategoryName)
        );
        await addToList(page, 'Размер', newSize);
        await expect(page.getByLabel('Размер', { exact: true })).toHaveText(
            new RegExp(newSize)
        );
        await page.getByLabel('Цена', { exact: true }).fill('150');
        await expect(page.getByTestId('price-cents')).toHaveText('15000');
        await page.getByLabel('Название', { exact: true }).fill(titles.created);
        await page
            .getByLabel('Описание', { exact: true })
            .fill('Новая вещь из e2e.');
        await expect(page.getByTestId('readiness-summary')).toHaveText(
            'Всё на месте — вещь готова выйти на витрину.'
        );

        await page.getByRole('button', { name: 'Опубликовать' }).click();
        await expect(page).toHaveURL(new RegExp(`/ru/panel/items/${itemId}$`));
        await expect(page.getByText('Вещь опубликована')).toBeVisible();

        const row = await withPrisma(prisma =>
            prisma.product.findUniqueOrThrow({
                where: { id: itemId },
                include: { category: true },
            })
        );
        expect(row).toMatchObject({
            price: 15000,
            size: newSize,
            sequenceFolder: '',
            sequenceFrameCount: 0,
        });
        expect(row.category.name).toBe(newCategoryName);
        expect(row.thumbnailFront).toContain(`/shop/${itemId}/front-`);
        expect(await filesIn(`shop/${itemId}`)).toHaveLength(2);

        // Витрина: своя страница — цена, без вкладки 360°.
        await page.goto(`/ru/product/${row.slug}`);
        await expect(
            page.getByRole('heading', { name: titles.created })
        ).toBeVisible();
        await expect(page.getByText(/150\s€/).first()).toBeVisible();
        await expect(page.getByRole('tab', { name: '360°' })).toHaveCount(0);

        // Главная, каталог и «Вещи» панели.
        for (const path of ['/ru', '/ru/shop']) {
            await page.goto(path);
            await expect(
                page.getByRole('heading', { name: titles.created }).first()
            ).toBeAttached();
        }
        await page.goto('/ru/panel');
        await expect(
            page
                .getByRole('region', { name: newCategoryName, exact: true })
                .getByRole('heading', { name: titles.created })
        ).toBeVisible();
    });

    test('сценарий 4: правка — витрина сразу новая, адрес прежний', async ({
        page,
    }) => {
        await page.goto(`/ru/panel/items/${ids.edit}`);
        const address = page.getByTestId('storefront-url');
        await expect(address).toContainText(`/ru/product/${categorySlug}-edit`);

        await page.getByLabel('Название', { exact: true }).fill(titles.renamed);
        await page.getByLabel('Цена', { exact: true }).fill('99,50');
        await expect(page.getByTestId('price-cents')).toHaveText('9950');
        await expectInter(page.getByRole('button', { name: 'Сохранить' }));
        await page.getByRole('button', { name: 'Сохранить' }).click();
        await expect(page.getByText('Сохранено')).toBeVisible();
        await expect(
            page.getByRole('heading', { name: titles.renamed, level: 1 })
        ).toBeVisible();
        await expect(address).toContainText(`/ru/product/${categorySlug}-edit`);

        await page.goto(`/ru/product/${categorySlug}-edit`);
        await expect(
            page.getByRole('heading', { name: titles.renamed })
        ).toBeVisible();
        await expect(page.getByText(/99,50?\s€/).first()).toBeVisible();
    });

    test('отказ сервера доходит до владельца: строка под кнопкой и тост', async ({
        page,
    }) => {
        await gotoSettled(page, `/ru/panel/items/${ids.refused}`);
        const save = page.getByRole('button', { name: 'Сохранить' });
        const refusal = page.getByTestId('form-refusal');

        // Пока форма открыта, фото в базе сменилось на чужое: форма шлёт
        // прежний адрес, сервер отвечает `BAD_PHOTO`.
        await withPrisma(prisma =>
            prisma.product.update({
                where: { id: ids.refused },
                data: { thumbnailBack: 'https://example.test/x.webp' },
            })
        );
        await save.click();
        await expect(refusal).toHaveText(
            'Фотография не загрузилась — выберите её ещё раз.'
        );
        await expect(refusal).toHaveAttribute('role', 'alert');

        // Вещь удалили, пока форма открыта, — `NOT_FOUND`.
        await withPrisma(prisma =>
            prisma.product.delete({ where: { id: ids.refused } })
        );
        // Правка поля убирает прежний отказ.
        await page
            .getByLabel('Название', { exact: true })
            .fill(`${titles.refused} 2`);
        await expect(refusal).toHaveCount(0);
        await save.click();
        await expect(refusal).toHaveText(
            'Вещи больше нет — возможно, её удалили.'
        );
    });

    test('сценарий 5: замена фото спины — новое на витрине, сидовые на месте', async ({
        page,
        request,
    }) => {
        test.skip(!hasStorage, NO_STORAGE);
        await page.goto(`/ru/panel/items/${ids.edit}`);
        await upload(page, 'Спина', photo('back-2.png', [30, 160, 90]));
        await page.getByRole('button', { name: 'Сохранить' }).click();
        await expect(page.getByText('Сохранено')).toBeVisible();

        const row = await withPrisma(prisma =>
            prisma.product.findUniqueOrThrow({ where: { id: ids.edit } })
        );
        expect(row.thumbnailBack).toContain(`/shop/${ids.edit}/back-`);
        expect(row.thumbnailFront).toBe(SEED_PHOTOS.front);
        // Общий сидовый снимок не удалён.
        expect((await request.get(SEED_PHOTOS.back)).status()).toBe(200);

        // Ещё одна замена: прошлое своё фото удаляется из папки.
        const first = row.thumbnailBack;
        await upload(page, 'Спина', photo('back-3.png', [90, 30, 160]));
        await page.getByRole('button', { name: 'Сохранить' }).click();
        await expect(page.getByText('Сохранено').first()).toBeVisible();
        await expect(async () => {
            const files = await filesIn(`shop/${ids.edit}`);
            expect(files).toHaveLength(1);
            expect(first.endsWith(files[0])).toBe(false);
        }).toPass({ timeout: 15_000 });

        await page.goto(`/ru/product/${categorySlug}-edit`);
        const current = await withPrisma(prisma =>
            prisma.product.findUniqueOrThrow({ where: { id: ids.edit } })
        );
        const html = await page.content();
        expect(
            html.includes(current.thumbnailBack) ||
                html.includes(encodeURIComponent(current.thumbnailBack))
        ).toBe(true);
    });

    test('сценарий 6: «Продана» у забронированной — SOLD, бронь пустая, плашка на витрине', async ({
        page,
    }) => {
        await page.goto(`/ru/panel/items/${ids.held}`);
        await expect(page.getByTestId('item-status')).toHaveText(
            'Забронирована'
        );
        await expect(page.getByTestId('checkout-warning')).toHaveCount(0);

        await page.getByRole('checkbox', { name: /Продана/ }).click();
        await expect(page.getByText('Вещь отмечена проданной')).toBeVisible();
        await expect(page.getByTestId('item-status')).toHaveText('Продана');

        const row = await withPrisma(prisma =>
            prisma.product.findUniqueOrThrow({ where: { id: ids.held } })
        );
        expect(row).toMatchObject({ status: 'SOLD', reservedUntil: null });

        await page.goto(`/ru/product/${categorySlug}-held`);
        await expect(page.getByTestId('product-badge')).toHaveText('Продана');

        // Отметку можно снять: вещь продана не через заказ.
        await page.goto(`/ru/panel/items/${ids.held}`);
        await page.getByRole('checkbox', { name: /Продана/ }).click();
        await expect(page.getByTestId('item-status')).toHaveText('В продаже');
    });

    test('сценарий 6: при идущей оплате — предупреждение со временем', async ({
        page,
    }) => {
        await page.goto(`/ru/panel/items/${ids.paying}`);
        const warning = page.getByTestId('checkout-warning');
        await expect(warning).toContainText(
            'На эту вещь прямо сейчас идёт оформление заказа.'
        );
        await expect(warning).toContainText('оборвётся оплата');
        await expect(warning).toContainText(/Он завершает до \d{2}:\d{2}\./);
    });

    test('сценарий 7: удаление заперто у вещи из заказа', async ({ page }) => {
        await page.goto(`/ru/panel/items/${ids.ordered}`);
        await expect(page.getByTestId('delete-item')).toBeDisabled();
        await expect(
            page.getByText('Эта вещь есть в заказе — удалить её нельзя.')
        ).toBeVisible();
        // Продана заказом — снять отметку нельзя.
        await expect(
            page.getByRole('checkbox', { name: /Продана/ })
        ).toBeDisabled();
    });

    test('сценарий 7: удаление — вещь исчезла из сетки, витрины, корзин и избранного', async ({
        page,
    }) => {
        await page.goto(`/ru/panel/items/${ids.doomed}`);
        await expect(page.getByText(/молча, у 1 человека/)).toBeVisible();
        await page.getByTestId('delete-item').click();
        const dialog = page.getByRole('dialog', { name: 'Удалить вещь?' });
        await expect(dialog).toContainText(titles.doomed);
        await dialog.getByRole('button', { name: 'Удалить' }).click();

        await expect(page).toHaveURL(/\/ru\/panel$/);
        await expect(page.getByText('Вещь удалена')).toBeVisible();
        await expect(
            page.getByRole('heading', { name: titles.doomed })
        ).toHaveCount(0);

        const left = await withPrisma(async prisma => ({
            product: await prisma.product.count({ where: { id: ids.doomed } }),
            carts: await prisma.cartItem.count({
                where: { productId: ids.doomed },
            }),
            favorites: await prisma.favorite.count({
                where: { productId: ids.doomed },
            }),
        }));
        expect(left).toEqual({ product: 0, carts: 0, favorites: 0 });

        const response = await page.goto(`/ru/product/${categorySlug}-doomed`);
        expect(response?.status()).toBe(404);
    });

    test('сценарий 7: опубликованная формой — с файлами в хранилище', async ({
        page,
    }) => {
        test.skip(!hasStorage || !ids.created, NO_STORAGE);
        await page.goto(`/ru/panel/items/${ids.created}`);
        await page.getByTestId('delete-item').click();
        await page
            .getByRole('dialog', { name: 'Удалить вещь?' })
            .getByRole('button', { name: 'Удалить' })
            .click();
        await expect(page).toHaveURL(/\/ru\/panel$/);
        await expect(async () => {
            expect(await filesIn(`shop/${ids.created}`)).toEqual([]);
        }).toPass({ timeout: 15_000 });
    });
});

test.describe('снимки b41', () => {
    test.skip(!shotsEnabled(), 'снимки — только с E2E_SHOTS');

    for (const theme of THEMES) {
        for (const width of STOREFRONT_WIDTHS) {
            test(`форма — ${width}, ${theme}`, async ({ page }) => {
                await setWidth(page, width);
                await page.goto('/ru/panel/items/new');
                await setTheme(page, theme);
                await storefrontShot(page, `b41-new-empty-${width}-${theme}`);

                await page
                    .getByLabel('Название', { exact: true })
                    .fill(titles.created);
                await page.getByLabel('Цена', { exact: true }).fill('150');
                await storefrontShot(page, `b41-new-partial-${width}-${theme}`);

                await page.getByLabel('Категория', { exact: true }).click();
                await storefrontShot(page, `b41-list-${width}-${theme}`, {
                    full: false,
                });
                await page.keyboard.press('Escape');

                if (hasStorage) {
                    folders.add(
                        `shop/${await form(page).getAttribute('data-item-id')}`
                    );
                    await upload(page, 'Лицо', photo('f.png', [200, 120, 40]));
                    await upload(page, 'Спина', photo('b.png', [40, 120, 200]));
                    // Имя строки — название и число вещей («E2E <id> 6»).
                    // Без числа в шаблоне подошла бы и «E2E <id> new»,
                    // которую завёл сценарий 3.
                    await chooseFromList(
                        page,
                        'Категория',
                        new RegExp(`^${categoryName}\\s*\\d+$`)
                    );
                    await chooseFromList(page, 'Размер', /^M \(Unisex\)/);
                    await page
                        .getByLabel('Описание', { exact: true })
                        .fill('Описание для снимка.');
                    await storefrontShot(
                        page,
                        `b41-new-ready-${width}-${theme}`
                    );
                }

                await page.goto(`/ru/panel/items/${ids.paying}`);
                await setTheme(page, theme);
                await storefrontShot(page, `b41-edit-paying-${width}-${theme}`);

                await page.goto(`/ru/panel/items/${ids.ordered}`);
                await setTheme(page, theme);
                await storefrontShot(page, `b41-edit-locked-${width}-${theme}`);

                await page.goto(`/ru/panel/items/${ids.edit}`);
                await setTheme(page, theme);
                await page.getByTestId('delete-item').click();
                await storefrontShot(page, `b41-delete-${width}-${theme}`, {
                    full: false,
                });
            });
        }
    }
});
