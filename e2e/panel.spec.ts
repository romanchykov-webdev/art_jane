import { expect, test } from './fixtures';
import {
    type APIRequestContext,
    type Locator,
    type Page,
} from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';

import { PHOTOS } from '../prisma/seed-data';
import { grantAdmin, revokeAdmin } from '../src/lib/admin-role';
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
 * Панель владельца: доступ и «Вещи» (задача 34, листы `b40`, `b43`).
 * Сценарии 1–9 утверждены владельцем 22 декабря; логика сетки — также
 * юнит-тестами `src/lib/panel-items.test.ts`, живой счёт подвала —
 * `src/lib/panel-query.db.test.ts`, роль — `src/lib/admin-role.db.test.ts`.
 *
 * **Владелец — свой**, `e2e-…@example.test` с ролью `ADMIN`: роль
 * выдаётся той же функцией, что у `npm run admin:grant`, и только этой
 * тестовой учётной записи. Покупатель — общий из `setup` (`BUYER_STATE`).
 * Проект Playwright `panel` идёт после `setup`, чтобы тот не снёс
 * владельца посреди прогона.
 *
 * Вещи — своя категория `e2e-…` из шести вещей (в продаже три, живая
 * бронь, истёкшая, продана) и пустая категория рядом. Панель показывает
 * весь магазин, поэтому спек ищет свои секции по имени. Снятие роли
 * (сценарий 4) — последним: после него панель закрыта.
 */

test.describe.configure({ mode: 'serial', timeout: 60_000 });

const PANEL_STATE = 'playwright/.auth/panel.json';

const owner = {
    email: newBuyerEmail(randomUUID()),
    password: randomBytes(18).toString('base64url'),
    name: 'E2E Owner',
};

const id = randomBytes(3).toString('hex');
const categorySlug = `${STOREFRONT_SLUG_PREFIX}${id}`;
const emptySlug = `${categorySlug}-empty`;
const categoryName = `E2E ${id}`;
const emptyName = `E2E ${id} пустая`;
/** Слово для поиска — есть во всех шести названиях, больше нигде. */
const token = `Notte${id}`;
const titles = {
    liked: `${token} Лайки`,
    plain: `${token} Тихая`,
    third: `${token} Третья`,
    held: `${token} Бронь`,
    stale: `${token} Истёкшая`,
    sold: `${token} Продана`,
} as const;

async function signUp(api: APIRequestContext, origin: string) {
    // Лимит better-auth — три запроса за 10 секунд на путь, и его делят
    // все спеки прогона (см. `auth-dialog.spec.ts`): на 429 ждём и снова.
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
    // Пустое состояние явно: иначе контекст возьмёт `storageState` из
    // `test.use` ниже, а файла ещё нет — его пишет этот же хук.
    const api = await playwright.request.newContext({
        baseURL: baseURL!,
        storageState: { cookies: [], origins: [] },
    });
    try {
        await signUp(api, baseURL!);
        await api.storageState({ path: PANEL_STATE });
    } finally {
        await api.dispose();
    }

    await withPrisma(async prisma => {
        await grantAdmin(prisma, owner.email);

        const category = await prisma.category.create({
            data: { slug: categorySlug, name: categoryName },
        });
        await prisma.category.create({
            data: { slug: emptySlug, name: emptyName },
        });

        const base = {
            description: 'Вещь для e2e-теста панели.',
            price: 15000,
            size: 'M (Unisex)',
            thumbnailFront: PHOTOS.woman.front,
            thumbnailBack: PHOTOS.woman.back,
            sequenceFolder: 'sequence',
            categoryId: category.id,
        };
        // Новее сверху: первые четыре — `liked`, `plain`, `held`, `stale`;
        // `third` и проданная прячутся за «Показать все (6)».
        const rows = [
            { key: 'liked', status: 'AVAILABLE' },
            { key: 'plain', status: 'AVAILABLE' },
            { key: 'held', status: 'RESERVED', minutes: 120 },
            { key: 'stale', status: 'RESERVED', minutes: -5 },
            { key: 'third', status: 'AVAILABLE' },
            { key: 'sold', status: 'SOLD' },
        ] as const;
        const ids: Record<string, string> = {};
        for (const [i, row] of rows.entries()) {
            const product = await prisma.product.create({
                data: {
                    ...base,
                    title: titles[row.key],
                    slug: `${categorySlug}-${row.key}`,
                    status: row.status,
                    createdAt: new Date(Date.now() - (i + 1) * 60_000),
                    // Сетка ставит новое сверху по дате выхода (задача 36);
                    // явно и в прошлом — часы базы спешат.
                    publishedAt: new Date(Date.now() - (i + 1) * 60_000),
                    ...('minutes' in row
                        ? {
                              reservedUntil: new Date(
                                  Date.now() + row.minutes * 60_000
                              ),
                          }
                        : {}),
                },
            });
            ids[row.key] = product.id;
        }

        // Сценарий 5: две строки избранного и одна корзины — от гостей.
        const guests = [randomUUID(), randomUUID()];
        await prisma.favorite.createMany({
            data: guests.map(guestId => ({ productId: ids.liked, guestId })),
        });
        await prisma.cartItem.create({
            data: { productId: ids.liked, guestId: guests[0] },
        });
    });
});

test.afterAll(async () => {
    await deleteUsersByEmail([owner.email]);
    await withPrisma(async prisma => {
        await prisma.product.deleteMany({
            where: { category: { slug: categorySlug } },
        });
        await prisma.category.deleteMany({
            where: { slug: { in: [categorySlug, emptySlug] } },
        });
    });
});

test.use({ storageState: PANEL_STATE });

function section(page: Page, name: string) {
    return page.getByRole('region', { name, exact: true });
}

function card(scope: Locator, title: string) {
    // Вложенный локатор в `has` ищется внутри карточки, поэтому — от
    // страницы, а не от секции.
    return scope.locator('article').filter({
        has: scope.page().getByRole('heading', { name: title, exact: true }),
    });
}

function pill(page: Page, name: string) {
    return page
        .getByRole('navigation', { name: 'Категории' })
        .getByRole('link', { name: new RegExp(`^${name}\\s*\\d+$`) });
}

async function expectNotFound(page: Page) {
    const response = await page.goto('/ru/panel');
    expect(response?.status()).toBe(404);
    await expect(
        page.getByRole('heading', { name: 'Страницы нет' })
    ).toBeVisible();
    // Панель себя ничем не выдаёт: ни разделов, ни своего заголовка.
    await expect(page.getByText('Панель', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Вещи' })).toHaveCount(0);
    expect(await page.title()).not.toMatch(/панель/i);
}

test.describe('без роли владельца', () => {
    test.describe('гость', () => {
        test.use({ storageState: { cookies: [], origins: [] } });

        test('сценарий 1: гость видит «Страницы нет»', async ({ page }) => {
            await expectNotFound(page);
        });
    });

    test.describe('покупатель', () => {
        test.use({ storageState: BUYER_STATE });

        test('сценарий 2: вошедший покупатель — то же самое', async ({
            page,
        }) => {
            await expectNotFound(page);
        });
    });
});

test.describe('владелец', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('сценарий 3: шапка с разделом, числа совпадают с базой, все категории видны', async ({
        page,
    }) => {
        // Соседние спеки заводят и убирают свои вещи параллельно — числа
        // сверяются, пока база не постоит между запросом и страницей.
        await expect(async () => {
            // Отложенные (задача 36) — отдельным числом «ждут своего
            // часа», в остальные три не входят: их заводит параллельно
            // `panel-schedule.spec.ts`.
            const db = await withPrisma(async prisma => {
                const now = new Date();
                const out = { publishedAt: { lte: now } };
                const [
                    items,
                    categories,
                    available,
                    reserved,
                    sold,
                    scheduled,
                ] = await Promise.all([
                    prisma.product.count(),
                    prisma.category.count(),
                    prisma.product.count({
                        where: { status: 'AVAILABLE', ...out },
                    }),
                    prisma.product.count({
                        where: { status: 'RESERVED', ...out },
                    }),
                    prisma.product.count({ where: { status: 'SOLD', ...out } }),
                    prisma.product.count({
                        where: { publishedAt: { gt: now } },
                    }),
                ]);
                return {
                    items,
                    categories,
                    available,
                    reserved,
                    sold,
                    scheduled,
                };
            });

            await page.goto('/ru/panel');
            const summary = page.getByTestId('panel-summary');
            await expect(summary).toContainText(
                new RegExp(`^${db.items} работ\\S* в ${db.categories} категори`)
            );
            await expect(summary).toContainText(
                `${db.available} в продаже, ${db.reserved} забронирован`
            );
            await expect(summary).toContainText(`${db.sold} продан`);
            if (db.scheduled > 0) {
                await expect(summary).toContainText(
                    new RegExp(`${db.scheduled} жд\\S+ своего часа`)
                );
            } else {
                await expect(summary).not.toContainText('своего часа');
            }
        }).toPass({ timeout: 30_000 });

        await expect(page).toHaveTitle(/Панель/);
        const sections = page.getByRole('navigation', {
            name: 'Разделы панели',
        });
        // «Вещи» и «Черновики» (задача 37); активный — «Вещи».
        await expect(sections.getByRole('link')).toHaveCount(2);
        await expect(
            sections.getByRole('link', { name: /^Вещи\s*\d+$/ })
        ).toHaveAttribute('aria-current', 'page');
        await expect(
            sections.getByRole('link', { name: /^Черновики\s*\d+$/ })
        ).not.toHaveAttribute('aria-current', 'page');
        await expect(
            page.getByRole('heading', { name: 'Вещи', level: 1 })
        ).toBeVisible();

        // Футера витрины в панели нет.
        await expect(page.getByRole('contentinfo')).toHaveCount(0);

        // Обе свои категории — и пустая тоже.
        await expect(section(page, categoryName)).toBeVisible();
        const empty = section(page, emptyName);
        await expect(empty).toBeVisible();
        await expect(empty).toContainText('пусто');
        await expect(empty).toContainText('В этой категории пока ничего нет');
        await expect(pill(page, emptyName)).toBeVisible();
    });

    test('сценарий 5: подвал карточки — живой счёт', async ({ page }) => {
        await page.goto('/ru/panel');
        const own = section(page, categoryName);

        const liked = card(own, titles.liked);
        // Подпись — и для чтеца, не только в `title`.
        await expect(liked.getByTitle('В избранном')).toHaveText(
            'В избранном: 2'
        );
        await expect(liked.getByTitle('В корзинах')).toHaveText(
            'В корзинах: 1'
        );

        const plain = card(own, titles.plain);
        await expect(plain.getByTitle('В избранном')).toHaveText(
            'В избранном: 0'
        );
        await expect(plain.getByTitle('В корзинах')).toHaveText(
            'В корзинах: 0'
        );
        await expect(plain.getByTitle('Съёмка 360° загружена')).toBeVisible();
        // Дата без точки, как на `b40`: «22 дек».
        await expect(plain.getByTitle('Добавлена')).toHaveText(/^\d{1,2} \S+$/);
        await expect(plain.getByTitle('Добавлена')).not.toContainText('.');
    });

    test('сценарий 6: у каждого состояния своя пометка, у вещи в продаже — нет', async ({
        page,
    }) => {
        await page.goto('/ru/panel');
        const own = section(page, categoryName);
        await own.getByRole('button', { name: 'Показать все (6)' }).click();

        await expect(
            card(own, titles.plain).getByTestId('card-badge')
        ).toHaveCount(0);
        await expect(
            card(own, titles.held).getByTestId('card-badge')
        ).toHaveText('Забронирована');
        await expect(
            card(own, titles.stale).getByTestId('card-badge')
        ).toHaveText('Бронь истекла');
        await expect(
            card(own, titles.sold).getByTestId('card-badge')
        ).toHaveText('Продана');

        // Стрелки лицо-спина видны всегда, без наведения.
        await expect(
            card(own, titles.plain).getByRole('button', {
                name: 'Другая сторона',
            })
        ).toHaveCount(2);
        await expect(
            card(own, titles.plain)
                .getByRole('button', { name: 'Другая сторона' })
                .first()
        ).toBeVisible();
    });

    test('сценарий 7: «Проданные» — только проданные, пилюли пересчитаны и на месте', async ({
        page,
    }) => {
        await page.goto('/ru/panel');
        const filter = page.getByRole('group', { name: 'Состояние' });
        await filter.getByRole('button', { name: /^Проданные/ }).click();
        await expect(
            filter.getByRole('button', { name: /^Проданные/ })
        ).toHaveAttribute('aria-pressed', 'true');

        const own = section(page, categoryName);
        await expect(own.locator('article')).toHaveCount(1);
        await expect(card(own, titles.sold)).toBeVisible();
        await expect(own).toContainText('1 из 1');

        await expect(pill(page, categoryName)).toHaveText(
            new RegExp(`${categoryName}\\s*1$`)
        );
        // Пустая категория: секции нет, пилюля погасла, но на месте.
        await expect(section(page, emptyName)).toHaveCount(0);
        await expect(pill(page, emptyName)).toHaveAttribute(
            'aria-disabled',
            'true'
        );
    });

    test('сценарий 8: поиск подсвечивает, раскрывает и сбрасывается', async ({
        page,
    }) => {
        await page.goto('/ru/panel');
        const search = page.getByRole('searchbox', {
            name: 'Поиск по названию',
        });
        await search.fill(token.slice(2).toLowerCase());

        const own = section(page, categoryName);
        // Раскрыта целиком: все шесть, без «Показать все».
        await expect(own.locator('article')).toHaveCount(6);
        await expect(own).toContainText('6 из 6 — показаны все совпадения');
        await expect(
            own.getByRole('button', { name: /Показать все/ })
        ).toHaveCount(0);
        await expect(card(own, titles.liked).locator('mark')).toHaveText(
            token.slice(2)
        );

        // Остальные секции скрыты.
        await expect(section(page, emptyName)).toHaveCount(0);
        await expect(page.locator('section[aria-labelledby]')).toHaveCount(1);

        await search.fill(`пальто-${id}`);
        await expect(page.locator('section[aria-labelledby]')).toHaveCount(0);
        await expect(
            page.getByText(`«пальто-${id}» — ничего не нашлось`)
        ).toBeVisible();

        await page.getByRole('button', { name: 'Сбросить поиск' }).click();
        await expect(search).toHaveValue('');
        await expect(section(page, categoryName)).toBeVisible();
        await expect(section(page, emptyName)).toBeVisible();
    });

    test('сценарий 9: «Показать все (N)» раскрывает категорию', async ({
        page,
    }) => {
        await page.goto('/ru/panel');
        const own = section(page, categoryName);
        await expect(own.locator('article')).toHaveCount(4);
        await expect(own).toContainText('4 из 6');

        await own.getByRole('button', { name: 'Показать все (6)' }).click();
        await expect(own.locator('article')).toHaveCount(6);
        await expect(card(own, titles.sold)).toBeVisible();
    });

    test('на телефоне: фильтр шторкой, поиск значком', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/ru/panel');

        await expect(
            page.getByRole('group', { name: 'Состояние' })
        ).toBeHidden();
        const open = page.getByRole('button', { name: /^Показать: Все/ });
        await open.click();
        const sheet = page.getByRole('dialog', { name: 'Показать' });
        // Только ручка, без круглой «Закрыть» (`b43`).
        await expect(
            sheet.getByRole('button', { name: 'Закрыть' })
        ).toHaveCount(0);
        await sheet.getByRole('button', { name: /^Проданные/ }).click();
        await expect(sheet).toBeHidden();
        await expect(
            page.getByRole('button', { name: /^Показать: Проданные/ })
        ).toBeVisible();
        await expect(
            section(page, categoryName).locator('article')
        ).toHaveCount(1);

        // Поиск сжат в значок и раскрывается нажатием.
        const search = page.getByRole('searchbox', {
            name: 'Поиск по названию',
        });
        await expect(search).toBeHidden();
        await page.getByRole('button', { name: 'Поиск по названию' }).click();
        await expect(search).toBeFocused();
    });

    // Задача 46, сценарии 6 и 9: значения `b40` (досверка главного окна,
    // задача 45). Высота строк на борде — `normal`.
    test('задача 46: логотип, разделы, цена — высота строки normal; «Добавить вещь» — отступы 20', async ({
        page,
    }) => {
        await page.goto('/ru/panel');

        await expect(
            page.locator('header').getByText('Jane Art', { exact: true }),
            'логотип'
        ).toHaveCSS('line-height', 'normal');
        await expect(
            page.getByTestId('panel-nav-items'),
            'раздел шапки'
        ).toHaveCSS('line-height', 'normal');
        await expect(
            card(section(page, categoryName), titles.plain).getByText(/€/),
            'цена на карточке'
        ).toHaveCSS('line-height', 'normal');

        const add = page.getByRole('link', { name: 'Добавить вещь' }).first();
        await expect(add).toHaveCSS('padding-left', '20px');
        await expect(add).toHaveCSS('padding-right', '20px');
    });

    test('снимки для сверки с b40 и b43', async ({ page }) => {
        test.skip(!shotsEnabled(), 'только с E2E_SHOTS');
        for (const width of STOREFRONT_WIDTHS) {
            await setWidth(page, width);
            await page.goto('/ru/panel');
            for (const theme of THEMES) {
                await setTheme(page, theme);
                await storefrontShot(page, `panel-${width}-${theme}`, {
                    full: false,
                });
                await section(page, categoryName).scrollIntoViewIfNeeded();
                await storefrontShot(page, `panel-${width}-${theme}-own`, {
                    full: false,
                });
                await page.evaluate(() => window.scrollTo(0, 0));
            }
        }
        await setTheme(page, 'light');
    });

    test('сценарий 4: снятая роль действует сразу', async ({ page }) => {
        await page.goto('/ru/panel');
        await expect(
            page.getByRole('heading', { name: 'Вещи', level: 1 })
        ).toBeVisible();

        await withPrisma(prisma => revokeAdmin(prisma, owner.email));

        await expectNotFound(page);
    });
});
