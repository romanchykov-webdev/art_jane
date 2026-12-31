import { expect, test } from './fixtures';
import {
    type APIRequestContext,
    type Page,
    type Route,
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
    THEMES,
} from './storefront-shots';

/**
 * Панель: съёмка 360° в форме вещи (задача 39, лист `b41`). Сценарии
 * утверждены владельцем 24 декабря; логика без браузера —
 * `src/lib/three-sixty.test.ts` (сортировка, 12–360), `spin-upload.test.ts`
 * (пачки, повтор), `spin-node.test.ts` (замки), `panel-spin.db.test.ts`
 * (сервер: папка, файлы, удаление), `src/actions/panel-items.test.ts`
 * (ссылки только владельцу, сценарий 11).
 *
 * **Владелец — свой**, `e2e-…@example.test` с ролью `ADMIN`. Своя
 * категория `e2e-…`, вещь сида с общей съёмкой `sequence` (её файлы
 * только читаются, списком), вещи и черновики, которые заводит прогон.
 *
 * **Файлы — настоящие**, но маленькие: 12 кадров 64 × 36, из каждого
 * браузер делает три WebP. После прогона папки `shop/<id>` этих вещей
 * удаляются целиком, со вложенными. В CI хранилище — заглушка, и
 * сценарии с файлами там пропускаются с названной причиной.
 */

test.describe.configure({ mode: 'serial', timeout: 120_000 });

const STATE = 'playwright/.auth/panel-spin.json';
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

const owner = {
    email: newBuyerEmail(randomUUID()),
    password: randomBytes(18).toString('base64url'),
    name: 'E2E Owner',
};

const id = randomBytes(3).toString('hex');
const categorySlug = `${STOREFRONT_SLUG_PREFIX}${id}`;
const categoryName = `E2E ${id}`;
const titles = {
    seeded: `E2E ${id} Сид`,
    created: `E2E ${id} Вращение`,
    partial: `E2E ${id} Недогруз`,
    doomed: `E2E ${id} Черновик под снос`,
} as const;
const ids = {
    seeded: randomUUID(),
    doomed: randomUUID(),
    created: '',
};
/** Все id, которые прогон мог превратить в вещь или черновик. */
const made = new Set<string>([ids.seeded, ids.doomed]);
let categoryId = '';

const SPIN_FOLDER = /^shop\/[0-9a-f-]{36}\/360-[a-z0-9]+$/;

function storage() {
    return createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
    }).storage.from(BUCKET);
}

/** Все файлы под папкой, со вложенными. */
async function filesUnder(folder: string): Promise<string[]> {
    const { data, error } = await storage().list(folder, { limit: 1000 });
    if (error) throw error;
    const out: string[] = [];
    for (const entry of data ?? []) {
        const path = `${folder}/${entry.name}`;
        if (entry.id === null) out.push(...(await filesUnder(path)));
        else out.push(path);
    }
    return out;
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

/**
 * Кадры `1.png … N.png` (как `1.jpg … 12.jpg` сценария 1), отданные
 * **не по порядку**: сначала чётные с конца, потом нечётные — сортировку
 * по числу проверяет полоска «первый, средний, последний».
 */
function frames(count: number) {
    const list = Array.from({ length: count }, (_, i) => ({
        name: `${i + 1}.png`,
        mimeType: 'image/png',
        buffer: png(64, 36, [(i * 20) % 255, 120, 255 - ((i * 20) % 255)]),
    }));
    return [
        ...list.filter((_, i) => i % 2 === 1).reverse(),
        ...list.filter((_, i) => i % 2 === 0),
    ];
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
        await prisma.product.create({
            data: {
                id: ids.seeded,
                title: titles.seeded,
                slug: `${categorySlug}-seeded`,
                description: 'Вещь сида с общей съёмкой.',
                price: 9000,
                size: 'M (Unisex)',
                ...SEED_PHOTOS,
                sequenceFolder: 'sequence',
                sequenceFrameCount: 174,
                categoryId,
                createdAt: at,
                publishedAt: at,
            },
        });
        await prisma.draft.create({
            data: { id: ids.doomed, title: titles.doomed },
        });
    });
});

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
        for (const madeId of made) {
            const files = await filesUnder(`shop/${madeId}`);
            for (let i = 0; i < files.length; i += 1000) {
                await storage().remove(files.slice(i, i + 1000));
            }
        }
    }
});

test.use({ storageState: STATE, viewport: { width: 1440, height: 900 } });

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

const spin = (page: Page) => page.getByTestId('spin');

async function pick(page: Page, files: ReturnType<typeof frames>) {
    await page.getByTestId('spin-input').setInputFiles(files);
}

/** Через кнопку узла («Заменить съёмку») — окно выбора файлов. */
async function pickVia(
    page: Page,
    button: string,
    files: ReturnType<typeof frames>
) {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: button }).click();
    await (await chooser).setFiles(files);
}

/**
 * Сжатие держится на пятом кадре, пока тест не отпустит: фаза 1
 * успевает показаться и сняться. Воркер сжатия перехватывается в
 * странице до её скриптов: сообщения после четвёртого ждут сигнала.
 */
async function holdCompression(page: Page) {
    await page.addInitScript(() => {
        const w = window as unknown as {
            __releaseCompress?: () => void;
            __compressGate?: Promise<void>;
        };
        w.__compressGate = new Promise<void>(resolve => {
            w.__releaseCompress = resolve;
        });
        const Original = window.Worker;
        let sent = 0;
        window.Worker = class extends Original {
            postMessage(message: unknown, options?: unknown) {
                sent += 1;
                const send = () =>
                    super.postMessage(
                        message,
                        options as StructuredSerializeOptions
                    );
                if (sent <= 4) send();
                else void w.__compressGate!.then(send);
            }
        };
    });
}

async function releaseCompression(page: Page) {
    await page.evaluate(() =>
        (
            window as unknown as { __releaseCompress: () => void }
        ).__releaseCompress()
    );
}

const UPLOAD = '**/storage/v1/object/upload/sign/**';

/** Загрузка держится, пока тест не отпустит (фаза 2, уход со страницы). */
async function holdUploads(page: Page) {
    let release!: () => void;
    const gate = new Promise<void>(resolve => (release = resolve));
    await page.route(UPLOAD, async (route: Route) => {
        await gate;
        await route.fallback();
    });
    // Перехват не снимается: после сигнала он пропускает запросы сам.
    // `unroute` посреди задержанных запросов отдавал их Playwright дважды
    // («Route is already handled») — с `E2E_SHOTS` задержка дольше.
    return async () => release();
}

/** Эти файлы при первой попытке получают отказ хранилища. */
async function failOnce(page: Page, paths: string[]) {
    const left = new Set(paths);
    await page.route(UPLOAD, async (route: Route) => {
        const hit = [...left].find(path =>
            route.request().url().includes(path)
        );
        if (hit) {
            left.delete(hit);
            await route.fulfill({
                status: 500,
                contentType: 'application/json',
                body: JSON.stringify({ statusCode: '500', error: 'e2e' }),
            });
            return;
        }
        await route.fallback();
    });
}

/** Обязательные поля формы — чтобы запирала только съёмка. */
async function fillRequired(page: Page, title: string) {
    for (const [side, rgb] of [
        ['Лицо', [200, 120, 40]],
        ['Спина', [40, 120, 200]],
    ] as const) {
        await page.getByLabel(`Фотография: ${side}`).setInputFiles({
            name: `${side}.png`,
            mimeType: 'image/png',
            buffer: png(60, 80, [...rgb]),
        });
        await expect(
            page.getByTestId(
                side === 'Лицо' ? 'photo-slot-front' : 'photo-slot-back'
            )
        ).toHaveAttribute('data-filled', 'true', { timeout: 20_000 });
    }
    await page.getByLabel('Категория', { exact: true }).click();
    await page.getByRole('option', { name: new RegExp(categoryName) }).click();
    await page.getByLabel('Размер', { exact: true }).click();
    await page.getByRole('option', { name: /M \(Unisex\)/ }).click();
    await page.getByLabel('Цена', { exact: true }).fill('150');
    await page.getByLabel('Название', { exact: true }).fill(title);
    await page.getByLabel('Описание', { exact: true }).fill('Со съёмкой.');
}

function storedSpin(where: 'product' | 'draft', key: string) {
    return withPrisma(async prisma => {
        const select = { sequenceFolder: true, sequenceFrameCount: true };
        const row =
            where === 'product'
                ? await prisma.product.findUnique({
                      where: { id: key },
                      select,
                  })
                : await prisma.draft.findUnique({ where: { id: key }, select });
        return row
            ? { folder: row.sequenceFolder, frames: row.sequenceFrameCount }
            : null;
    });
}

/** Снимки узла — 1440, 834, 390 и обе темы (`b41`). */
async function spinShots(page: Page, name: string) {
    if (!shotsEnabled()) return;
    for (const width of STOREFRONT_WIDTHS) {
        await setWidth(page, width);
        await spin(page).scrollIntoViewIfNeeded();
        for (const theme of THEMES) {
            await setTheme(page, theme);
            const dir = process.env.E2E_SHOTS!;
            await page.waitForTimeout(400);
            await page.locator('form[data-item-id]').screenshot({
                path: `${dir}/b41-spin-${name}-${width}-${theme}.png`,
            });
        }
    }
    await setTheme(page, 'light');
    await setWidth(page, 1440);
}

/** Запросы кадров к хранилищу (чтения отклоняет фикстура, но они видны). */
function frameRequests(page: Page) {
    const urls: string[] = [];
    page.on('request', request => {
        if (/\/(desktop|tablet|mobile)\/\d{3}\.webp/.test(request.url())) {
            urls.push(request.url());
        }
    });
    return urls;
}

test.describe('владелец', () => {
    test('сценарий 3: 11 файлов, 361 и не картинка — ошибка до сжатия, ничего не отправлено', async ({
        page,
    }) => {
        const sent: string[] = [];
        page.on('request', request => {
            if (request.url().includes('/storage/v1/object/upload/sign/')) {
                sent.push(request.url());
            }
        });
        await gotoSettled(page, '/ru/panel/items/new');
        await expect(
            page.getByRole('heading', { name: '4. Вращение 360°' })
        ).toBeVisible();
        await expect(spin(page)).toHaveAttribute('data-state', 'off');
        await expect(page.getByTestId('spin-lead')).toHaveText(
            'Съёмки нет — на странице вещи покажем только две фотографии. Включите, если снимали вещь по кругу.'
        );
        await expect(page.getByTestId('readiness-spin')).toHaveText(
            'Съёмка 360°необязательно'
        );
        await spinShots(page, 'off');

        await pick(page, frames(11));
        await expect(page.getByTestId('spin-error')).toHaveText(
            'Выбрано 11 файлов — для вращения нужно не меньше 12 кадров.'
        );
        await expect(spin(page)).toHaveAttribute('data-state', 'off');

        await pick(page, frames(361));
        await expect(page.getByTestId('spin-error')).toHaveText(
            'Выбрано 361 файл — больше 360 кадров вращение не берёт.'
        );

        await pick(page, [
            ...frames(12),
            {
                name: 'notes.txt',
                mimeType: 'text/plain',
                buffer: Buffer.from('не кадр'),
            },
        ]);
        await expect(page.getByTestId('spin-error')).toHaveText(
            '«notes.txt» — не картинка. Выберите только кадры съёмки: JPEG, PNG, WebP или AVIF.'
        );
        await expect(spin(page)).toHaveAttribute('data-state', 'off');

        // Решение владельца по проверке (24 декабря): HEIC — свой отказ до
        // сжатия, а не «Попробуйте ещё раз» после него.
        await pick(page, [
            ...frames(12),
            {
                name: 'IMG_0013.HEIC',
                mimeType: 'image/heic',
                buffer: Buffer.from('не кадр'),
            },
        ]);
        await expect(page.getByTestId('spin-error')).toHaveText(
            '«IMG_0013.HEIC» — HEIC. Кадры в формате HEIC браузер не открывает — сохраните их как JPEG (на iPhone: Настройки → Камера → Форматы → «Наиболее совместимый»).'
        );
        await expect(spin(page)).toHaveAttribute('data-state', 'off');
        await spinShots(page, 'error');
        expect(sent).toEqual([]);
    });

    test('сценарии 1 и 10: две фазы по очереди, уход спрашивает, «на месте», вращение на странице вещи', async ({
        page,
    }) => {
        test.skip(!hasStorage, NO_STORAGE);
        await holdCompression(page);
        await gotoSettled(page, '/ru/panel/items/new');
        const itemId = (await page
            .locator('form[data-item-id]')
            .getAttribute('data-item-id'))!;
        ids.created = itemId;
        made.add(itemId);
        await fillRequired(page, titles.created);

        await pick(page, frames(12));
        await expect(spin(page)).toHaveAttribute('data-state', 'selected');
        await expect(page.getByTestId('spin-lead')).toHaveText(
            'Выбрано 12 файлов — столько кадров у вещи и будет. Ничего ещё не отправлено.'
        );
        await expect(page.getByTestId('readiness-spin')).toHaveText(
            'Съёмка 360°не загружена'
        );
        await expect(page.getByTestId('spin-lock')).toHaveText(
            'Съёмка выбрана, но не загружена — нажмите «Загрузить съёмку». Черновиком вещь сохранится без неё.'
        );
        await expect(
            page.getByRole('button', { name: 'Опубликовать' })
        ).toBeDisabled();
        await expect(page.getByTestId('save-draft')).toBeEnabled();
        await spinShots(page, 'selected');

        // Фаза 1 — сжатие: держится на пятом кадре.
        const releaseUploads = await holdUploads(page);
        await page.getByTestId('spin-upload').click();
        await expect(spin(page)).toHaveAttribute('data-state', 'compressing');
        await expect(page.getByTestId('spin-phase')).toContainText(
            'Сжатие — 4 из 12'
        );
        await expect(page.getByTestId('spin-lock')).toHaveText(
            'Идёт сжатие съёмки: 4 из 12 кадров. Кнопка откроется, когда дойдёт последний кадр.'
        );
        await expect(
            page.getByRole('button', { name: 'Опубликовать' })
        ).toBeDisabled();
        await expect(page.getByTestId('save-draft')).toBeDisabled();
        // Форма не заблокирована: поле правится.
        await page.getByLabel('Материалы', { exact: true }).fill('Хлопок');
        await expect(page.getByLabel('Материалы', { exact: true })).toHaveValue(
            'Хлопок'
        );
        await spinShots(page, 'compressing');

        // Сценарий 10: уход во время сжатия спрашивает.
        await page
            .getByRole('navigation', { name: 'Разделы панели' })
            .getByRole('link', { name: /Черновики/ })
            .click();
        await expect(page.getByTestId('leave-dialog')).toBeVisible();
        await page
            .getByTestId('leave-dialog')
            .getByRole('button', { name: 'Остаться' })
            .click();

        // Фаза 2 — загрузка: держится, пока не отпустим.
        await releaseCompression(page);
        await expect(spin(page)).toHaveAttribute('data-state', 'uploading');
        await expect(page.getByTestId('spin-phase')).toContainText(
            'Загрузка — 0 из 36'
        );
        await expect(page.getByTestId('spin-lock')).toHaveText(
            'Идёт загрузка съёмки: 0 из 36 файлов. Кнопка откроется, когда дойдёт последний кадр.'
        );
        await expect(page.getByTestId('readiness-spin')).toHaveText(
            'Съёмка 360°загружается'
        );
        await spinShots(page, 'uploading');

        // И во время загрузки — тоже.
        await page
            .getByRole('navigation', { name: 'Разделы панели' })
            .getByRole('link', { name: /Черновики/ })
            .click();
        await expect(page.getByTestId('leave-dialog')).toBeVisible();
        await page
            .getByTestId('leave-dialog')
            .getByRole('button', { name: 'Остаться' })
            .click();

        await releaseUploads();
        await expect(spin(page)).toHaveAttribute('data-state', 'placed', {
            timeout: 60_000,
        });
        await expect(page.getByTestId('spin-lead')).toHaveText(
            /^Съёмка на месте: 12 кадров, три набора, \d+(,\d)? МБ\.$/
        );
        await expect(page.getByTestId('spin-phase')).toHaveText(
            /Загружено полностью\s*36 из 36/
        );
        // Порядок — по числу в имени: первый, средний и последний.
        await expect(page.getByTestId('spin-strip').locator('b')).toHaveText([
            '001',
            '006',
            '012',
        ]);
        await expect(page.getByTestId('readiness-spin')).toHaveText(
            'Съёмка 360°12 кадров'
        );
        await expect(page.getByTestId('spin-lock')).toHaveCount(0);
        await spinShots(page, 'placed');

        await page.getByRole('button', { name: 'Опубликовать' }).click();
        await expect(page).toHaveURL(new RegExp(`/ru/panel/items/${itemId}$`));
        const stored = await storedSpin('product', itemId);
        expect(stored?.frames).toBe(12);
        expect(stored?.folder).toMatch(SPIN_FOLDER);
        expect(stored?.folder.startsWith(`shop/${itemId}/`)).toBe(true);
        expect((await filesUnder(stored!.folder)).sort()).toEqual(
            ['desktop', 'mobile', 'tablet'].flatMap(set =>
                Array.from(
                    { length: 12 },
                    (_, i) =>
                        `${stored!.folder}/${set}/${String(i + 1).padStart(3, '0')}.webp`
                )
            )
        );

        // Страница вещи: вкладка 360°, кадры — из папки вещи.
        const { slug } = await withPrisma(prisma =>
            prisma.product.findUniqueOrThrow({
                where: { id: itemId },
                select: { slug: true },
            })
        );
        const requested = frameRequests(page);
        await page.goto(`/ru/product/${slug}`);
        await page.getByRole('tab', { name: '360°' }).click();
        await expect
            .poll(() =>
                requested.some(url => url.includes(`${stored!.folder}/`))
            )
            .toBe(true);
        expect(requested.every(url => url.includes(`${stored!.folder}/`))).toBe(
            true
        );

        // Снимки: вращение новой вещи — 1440 и 390, обе темы.
        if (shotsEnabled()) {
            for (const width of [1440, 390]) {
                await setWidth(page, width);
                for (const theme of THEMES) {
                    await setTheme(page, theme);
                    await page.waitForTimeout(800);
                    await page.screenshot({
                        path: `${process.env.E2E_SHOTS}/b41-spin-product-${width}-${theme}.png`,
                    });
                }
            }
            await setTheme(page, 'light');
            await setWidth(page, 1440);
        }
    });

    test('сценарии 4, 5 и 9: часть не дошла — повтор только их; заперта только «Опубликовать»; черновик со съёмкой → публикация', async ({
        page,
    }) => {
        test.skip(!hasStorage, NO_STORAGE);
        await gotoSettled(page, '/ru/panel/items/new');
        const itemId = (await page
            .locator('form[data-item-id]')
            .getAttribute('data-item-id'))!;
        made.add(itemId);
        await fillRequired(page, titles.partial);

        const broken = [
            'desktop/004.webp',
            'tablet/009.webp',
            'mobile/011.webp',
        ];
        await failOnce(page, broken);
        await pick(page, frames(12));
        await page.getByTestId('spin-upload').click();
        await expect(spin(page)).toHaveAttribute('data-state', 'failed', {
            timeout: 60_000,
        });
        await expect(page.getByTestId('spin-lead')).toHaveText(
            '3 кадра не дошли. Остальные на месте.'
        );
        await expect(page.getByTestId('spin-phase')).toHaveText(
            /Не дошло 3 файла\s*33 из 36/
        );
        await expect(page.getByTestId('spin-failed-frames')).toHaveText(
            'Повтор идёт только для непрошедших: 004, 009 и 011. Гнать всю пачку заново из-за 3 файлов незачем.'
        );
        await expect(page.getByTestId('spin-retry')).toHaveText(
            'Повторить 3 кадра'
        );

        // Сценарий 5: заперта только «Опубликовать», строка у кнопок.
        await expect(
            page.getByRole('button', { name: 'Опубликовать' })
        ).toBeDisabled();
        await expect(page.getByTestId('save-draft')).toBeEnabled();
        await expect(page.getByTestId('spin-lock')).toHaveText(
            'Съёмка не догружена — в черновик она не попадёт. Повторите не дошедшие кадры, чтобы сохранить её.'
        );
        await expect(page.getByTestId('readiness-spin')).toHaveText(
            'Съёмка 360°не догружена'
        );
        await spinShots(page, 'failed');

        await page.getByTestId('save-draft').click();
        await expect(page).toHaveURL(new RegExp(`/ru/panel/drafts/${itemId}$`));
        expect(await storedSpin('draft', itemId)).toEqual({
            folder: '',
            frames: 0,
        });

        // В черновике: снова часть не дошла — черновик сохраняется без неё,
        // узел остаётся «часть не дошла», повтор грузит только их.
        await gotoSettled(page, `/ru/panel/drafts/${itemId}`);
        await expect(spin(page)).toHaveAttribute('data-state', 'off');
        await page.unroute(UPLOAD);
        await failOnce(page, broken);
        const sent: string[] = [];
        page.on('request', request => {
            if (request.url().includes('/storage/v1/object/upload/sign/')) {
                sent.push(new URL(request.url()).pathname);
            }
        });
        await pick(page, frames(12));
        await page.getByTestId('spin-upload').click();
        await expect(spin(page)).toHaveAttribute('data-state', 'failed', {
            timeout: 60_000,
        });
        await page.getByTestId('save-draft').click();
        await expect(page.getByText('Черновик сохранён')).toBeVisible();
        expect(await storedSpin('draft', itemId)).toEqual({
            folder: '',
            frames: 0,
        });
        await expect(spin(page)).toHaveAttribute('data-state', 'failed');

        sent.length = 0;
        await page.getByTestId('spin-retry').click();
        await expect(spin(page)).toHaveAttribute('data-state', 'placed', {
            timeout: 60_000,
        });
        expect(
            sent.map(path => path.split('/').slice(-2).join('/')).sort()
        ).toEqual([...broken].sort());

        // Сценарий 9: черновик со съёмкой → публикация → вращение.
        await page.getByTestId('save-draft').click();
        await expect
            .poll(async () => (await storedSpin('draft', itemId))?.frames)
            .toBe(12);
        const drafted = (await storedSpin('draft', itemId))!;
        expect(drafted.folder).toMatch(SPIN_FOLDER);

        await page.getByRole('button', { name: 'Опубликовать' }).click();
        const dialog = page.getByTestId('publish-draft-dialog');
        await expect(dialog).toContainText(
            'Фотографии и съёмка останутся на своих местах, перекладывать их не придётся'
        );
        await page.getByTestId('publish-draft-confirm').click();
        await expect(page).toHaveURL(new RegExp(`/ru/panel/items/${itemId}$`));
        expect(await storedSpin('product', itemId)).toEqual(drafted);
        expect(await filesUnder(drafted.folder)).toHaveLength(36);

        const { slug } = await withPrisma(prisma =>
            prisma.product.findUniqueOrThrow({
                where: { id: itemId },
                select: { slug: true },
            })
        );
        await page.goto(`/ru/product/${slug}`);
        await expect(page.getByRole('tab', { name: '360°' })).toBeVisible();
    });

    test('сценарий 7: вещь сида — замена и «Убрать», sequence на месте', async ({
        page,
    }) => {
        test.skip(!hasStorage, NO_STORAGE);
        const sequenceBefore = (
            await Promise.all(
                ['desktop', 'tablet', 'mobile'].map(set =>
                    storage()
                        .list(`sequence/${set}`, { limit: 1000 })
                        .then(r => r.data?.length ?? 0)
                )
            )
        ).reduce((a, b) => a + b, 0);
        expect(sequenceBefore).toBeGreaterThan(0);

        await gotoSettled(page, `/ru/panel/items/${ids.seeded}`);
        await expect(spin(page)).toHaveAttribute('data-state', 'placed');
        await expect(page.getByTestId('spin-lead')).toHaveText(
            /^Съёмка на месте: 174 кадра, три набора, \d+(,\d)? МБ\.$/
        );
        await spinShots(page, 'placed-seed');

        await pickVia(page, 'Заменить съёмку', frames(12));
        await expect(spin(page)).toHaveAttribute('data-state', 'selected');
        // Правка: строка без слов про черновик.
        await expect(page.getByTestId('spin-lock')).toHaveText(
            'Съёмка выбрана, но не загружена — нажмите «Загрузить съёмку».'
        );
        await expect(
            page.getByRole('button', { name: 'Сохранить' })
        ).toBeDisabled();
        await page.getByTestId('spin-upload').click();
        await expect(spin(page)).toHaveAttribute('data-state', 'placed', {
            timeout: 60_000,
        });
        await page.getByRole('button', { name: 'Сохранить' }).click();
        await expect
            .poll(async () => (await storedSpin('product', ids.seeded))?.folder)
            .toMatch(SPIN_FOLDER);
        const replaced = (await storedSpin('product', ids.seeded))!;
        expect(replaced.frames).toBe(12);

        await gotoSettled(page, `/ru/panel/items/${ids.seeded}`);
        await page.getByTestId('spin-remove').click();
        await expect(spin(page)).toHaveAttribute('data-state', 'off');
        await page.getByRole('button', { name: 'Сохранить' }).click();
        await expect
            .poll(() => storedSpin('product', ids.seeded))
            .toEqual({ folder: '', frames: 0 });
        // Своя папка ушла после записи, общая sequence — на месте.
        await expect.poll(() => filesUnder(replaced.folder)).toEqual([]);
        const sequenceAfter = (
            await Promise.all(
                ['desktop', 'tablet', 'mobile'].map(set =>
                    storage()
                        .list(`sequence/${set}`, { limit: 1000 })
                        .then(r => r.data?.length ?? 0)
                )
            )
        ).reduce((a, b) => a + b, 0);
        expect(sequenceAfter).toBe(sequenceBefore);

        await page.goto(`/ru/product/${categorySlug}-seeded`);
        await expect(page.getByTestId('product-info')).toBeVisible();
        await expect(page.getByRole('tab', { name: '360°' })).toHaveCount(0);
    });

    test('сценарий 8: своя съёмка — замена удаляет старую; удаление вещи — папка пуста со вложенными', async ({
        page,
    }) => {
        test.skip(!hasStorage || !ids.created, NO_STORAGE);
        const before = (await storedSpin('product', ids.created))!;
        expect(before.folder).toMatch(SPIN_FOLDER);

        await gotoSettled(page, `/ru/panel/items/${ids.created}`);
        await expect(spin(page)).toHaveAttribute('data-state', 'placed');
        await pickVia(page, 'Заменить съёмку', frames(12));
        await page.getByTestId('spin-upload').click();
        await expect(spin(page)).toHaveAttribute('data-state', 'placed', {
            timeout: 60_000,
        });
        await page.getByRole('button', { name: 'Сохранить' }).click();
        await expect
            .poll(
                async () => (await storedSpin('product', ids.created))?.folder
            )
            .not.toBe(before.folder);
        await expect.poll(() => filesUnder(before.folder)).toEqual([]);

        await page.goto(`/ru/panel/items/${ids.created}`);
        await page.getByTestId('delete-item').click();
        await page
            .getByRole('dialog', { name: 'Удалить вещь?' })
            .getByRole('button', { name: 'Удалить' })
            .click();
        await expect(page).toHaveURL(/\/ru\/panel$/);
        await expect.poll(() => filesUnder(`shop/${ids.created}`)).toEqual([]);
    });

    test('сценарий 9: удаление черновика со съёмкой — его папка пуста', async ({
        page,
    }) => {
        test.skip(!hasStorage, NO_STORAGE);
        await gotoSettled(page, `/ru/panel/drafts/${ids.doomed}`);
        await pick(page, frames(12));
        await page.getByTestId('spin-upload').click();
        await expect(spin(page)).toHaveAttribute('data-state', 'placed', {
            timeout: 60_000,
        });
        await page.getByTestId('save-draft').click();
        await expect
            .poll(async () => (await storedSpin('draft', ids.doomed))?.frames)
            .toBe(12);
        expect(await filesUnder(`shop/${ids.doomed}`)).toHaveLength(36);

        await page.getByTestId('delete-draft').click();
        await page.getByTestId('delete-draft-confirm').click();
        await expect(page).toHaveURL(/\/ru\/panel\/drafts$/);
        await expect.poll(() => filesUnder(`shop/${ids.doomed}`)).toEqual([]);
    });
});
