import { expect, test } from './fixtures';
import { type BrowserContext, type Locator, type Page } from '@playwright/test';

import { PHOTOS } from '../prisma/seed-data';
import { withPrisma } from './buyer-db';
import {
    createStorefront,
    deleteStaleStorefronts,
    deleteStorefront,
    type Storefront,
} from './storefront-db';
import {
    STOREFRONT_WIDTHS,
    THEMES,
    setTheme,
    setWidth,
    shotsEnabled,
    storefrontShot,
} from './storefront-shots';

/**
 * Шторки корзины и избранного, уведомления и кнопки на телефоне гостем —
 * задача 27, сценарии 1–6; вошедший покупатель (сценарий 2, «Перейти к
 * оплате») — `e2e/buyer/sheets.spec.ts`. Склонение счётчика —
 * `src/i18n/items-count.test.ts`, чтение корзины без записи куки —
 * `src/actions/shop-state.test.ts`.
 *
 * Данные — своя категория (`storefront-db.ts`: в продаже, продана, живая
 * бронь, истёкшая) и ещё две вещи в продаже: для корзины из двух нужны две,
 * которые можно купить. Корзину и избранное гостя спек кладёт прямо в базу
 * по его куке — так состояние шторки не зависит от кнопок карточки.
 */

let shop: Storefront;
let extra: { title: string; id: string }[];

test.beforeAll(async () => {
    await deleteStaleStorefronts();
    shop = await createStorefront();
    extra = await addAvailable(shop.category.slug, ['Ещё одна', 'И ещё']);
});

test.afterAll(async () => {
    // Корзина и избранное гостей уходят вместе с вещами каскадом.
    if (shop) await deleteStorefront(shop.category.slug);
});

test.use({ viewport: { width: 1440, height: 900 } });

const GUEST_COOKIE = 'jane_guest_id';

// ─── данные ────────────────────────────────────────────────────────────

async function addAvailable(categorySlug: string, names: string[]) {
    return withPrisma(async prisma => {
        const category = await prisma.category.findUniqueOrThrow({
            where: { slug: categorySlug },
        });
        const made = [];
        for (const [i, name] of names.entries()) {
            const title = `${category.name} ${name}`;
            const product = await prisma.product.create({
                data: {
                    title,
                    slug: `${categorySlug}-extra-${i}`,
                    description: 'Вещь для e2e-теста шторок.',
                    price: 12500,
                    size: 'L (Oversize)',
                    thumbnailFront: PHOTOS.woman.front,
                    thumbnailBack: PHOTOS.woman.back,
                    sequenceFolder: 'sequence',
                    categoryId: category.id,
                    status: 'AVAILABLE',
                    // Витрина ставит по дате выхода (задача 36) — та же дата.
                    createdAt: new Date(Date.now() - (70 + i) * 1000),
                    publishedAt: new Date(Date.now() - (70 + i) * 1000),
                },
            });
            made.push({ title, id: product.id });
        }
        return made;
    });
}

async function guestId(context: BrowserContext) {
    const cookie = (await context.cookies()).find(c => c.name === GUEST_COOKIE);
    expect(cookie, 'кука гостя').toBeDefined();
    return cookie!.value;
}

/** Корзина и избранное гостя — прямо в базу, по его куке. */
async function seedGuest(
    page: Page,
    { cart = [], favorites = [] }: { cart?: string[]; favorites?: string[] }
) {
    const id = await guestId(page.context());
    await withPrisma(async prisma => {
        const ids = async (titles: string[]) =>
            (
                await prisma.product.findMany({
                    where: { title: { in: titles } },
                    select: { id: true },
                })
            ).map(p => p.id);
        // Порядок избранного — «сначала новые»: создаём по одному.
        for (const productId of await ids(cart)) {
            await prisma.cartItem.create({
                data: { productId, guestId: id },
            });
        }
        for (const productId of await ids(favorites)) {
            await prisma.favorite.create({
                data: { productId, guestId: id },
            });
        }
    });
    await page.reload();
}

// ─── страница и шторки ─────────────────────────────────────────────────

function openCategory(page: Page) {
    return page.goto(`/ru/shop?category=${shop.category.slug}`);
}

/**
 * Главная: на компьютере кнопки шторок есть только в её липком меню
 * (`nav-actions.tsx`); в каталоге шапки нет, а плавающие кнопки — ниже 768.
 */
function openHome(page: Page) {
    return page.goto('/ru');
}

/** Кнопка в шапке (с 768) или плавающая кнопка (ниже 768). */
async function openSheet(page: Page, which: 'Корзина' | 'Избранное') {
    await page
        .getByRole('button', { name: new RegExp(`^${which}`) })
        .filter({ visible: true })
        .click();
    const sheet = page.getByRole('dialog', { name: which });
    await expect(sheet).toBeVisible();
    return sheet;
}

const rows = (sheet: Locator) => sheet.getByRole('listitem');

function row(sheet: Locator, title: string) {
    return rows(sheet).filter({
        has: sheet.page().getByText(title, { exact: true }),
    });
}

/** Счётчик в шапке шторки равен числу строк. */
async function expectCount(sheet: Locator, n: number, text: string) {
    await expect(rows(sheet)).toHaveCount(n);
    await expect(sheet.getByTestId('sheet-count')).toHaveText(text);
}

/** Ответ серверного действия (корзина, избранное) — до перезагрузки. */
function serverAction(page: Page) {
    return page.waitForResponse(
        r =>
            r.request().method() === 'POST' &&
            r.request().headers()['next-action'] !== undefined
    );
}

/** Дождаться, пока анимации появления плавающей кнопки закончатся. */
async function settled(button: Locator) {
    await button.evaluate(el =>
        Promise.all(
            (el.closest('.fixed') ?? el)
                .getAnimations({ subtree: true })
                .map(a => a.finished)
        )
    );
}

function toast(page: Page, text: string) {
    return page.locator('[data-sonner-toast]').filter({ hasText: text });
}

// ─── сценарии ─────────────────────────────────────────────────────────

test.describe('шторка корзины', () => {
    test('сценарий 6: первый заход сразу на /ru — кука есть, шторки пустые', async ({
        page,
    }) => {
        await openHome(page);
        await guestId(page.context());

        const cart = await openSheet(page, 'Корзина');
        await expect(cart).toContainText(
            'В корзине пока пусто. Каждая вещь у нас в единственном экземпляре — выбирайте не спеша.'
        );
        await expect(rows(cart)).toHaveCount(0);
        await expect(cart.getByTestId('sheet-count')).toHaveCount(0);
        await cart.getByRole('button', { name: 'Продолжить покупки' }).click();
        await expect(cart).toBeHidden();

        const fav = await openSheet(page, 'Избранное');
        await expect(fav).toContainText(
            'В избранном пока пусто. Отмечайте вещи, к которым захотите вернуться.'
        );
        await expect(
            fav.getByRole('link', { name: 'Смотреть каталог' })
        ).toHaveAttribute('href', '/ru/shop');
    });

    test('сценарий 6: после «В корзину» и перезагрузки вещь на месте', async ({
        page,
    }) => {
        await openCategory(page);
        const card = page.locator('article').filter({
            has: page.getByRole('heading', {
                name: shop.titles.available,
                exact: true,
            }),
        });
        const saved = serverAction(page);
        await card.getByRole('button', { name: 'В корзину' }).click();
        await saved;
        await expect(
            card.getByRole('button', { name: 'В корзине' })
        ).toBeVisible();
        await expect(
            toast(page, `${shop.titles.available} добавлена в корзину`)
        ).toHaveClass(/ds-toast--ok/);

        await openHome(page);
        const cart = await openSheet(page, 'Корзина');
        await expectCount(cart, 1, '1 вещь');
        await expect(row(cart, shop.titles.available)).toBeVisible();
    });

    test('сценарий 2: гость — «Войти и оформить» открывает окно входа, вещи сохранятся', async ({
        page,
    }) => {
        await openHome(page);
        await seedGuest(page, { cart: [shop.titles.available] });

        const cart = await openSheet(page, 'Корзина');
        await expectCount(cart, 1, '1 вещь');
        await expect(
            cart.getByRole('link', { name: 'Перейти к оплате' })
        ).toHaveCount(0);
        await expect(cart).toContainText(
            'Вещи в корзине сохранятся — мы перенесём их в ваш аккаунт.'
        );

        await cart.getByRole('button', { name: 'Войти и оформить' }).click();
        await expect(page.locator('#login-email')).toBeVisible();
    });

    test('сценарии 1 и 3: счётчик равен строкам; убрать — нейтральное уведомление', async ({
        page,
    }) => {
        await openHome(page);
        await seedGuest(page, {
            cart: [shop.titles.available, extra[0]!.title],
        });

        const cart = await openSheet(page, 'Корзина');
        await expectCount(cart, 2, '2 вещи');
        await expect(cart).toContainText('Итого');

        // Кнопка удаления нейтральная — не красная.
        const remove = row(cart, extra[0]!.title).getByRole('button', {
            name: 'Убрать из корзины',
        });
        await expect(remove).toHaveClass(/ds-x/);
        const saved = serverAction(page);
        await remove.click();
        await saved;

        await expectCount(cart, 1, '1 вещь');
        await expect(row(cart, extra[0]!.title)).toHaveCount(0);
        const note = toast(page, 'Убрали из корзины');
        await expect(note).toHaveClass(/ds-toast--info/);
        await expect(note).not.toHaveClass(/ds-toast--err/);

        // Удаление дошло до сервера.
        await page.reload();
        await expectCount(await openSheet(page, 'Корзина'), 1, '1 вещь');
    });
});

test.describe('шторка избранного', () => {
    test.beforeEach(async ({ page }) => {
        await openHome(page);
        await seedGuest(page, {
            favorites: [
                shop.titles.sold,
                shop.titles.held,
                shop.titles.available,
            ],
        });
    });

    test('сценарий 3: убрать из избранного — нейтральное уведомление', async ({
        page,
    }) => {
        const fav = await openSheet(page, 'Избранное');
        await expectCount(fav, 3, '3 вещи');

        await row(fav, shop.titles.available)
            .getByRole('button', { name: 'Убрать из избранного' })
            .click();

        await expectCount(fav, 2, '2 вещи');
        const note = toast(page, 'Убрали из избранного');
        await expect(note).toHaveClass(/ds-toast--info/);
        await expect(note).not.toHaveClass(/ds-toast--err/);
    });

    test('сценарий 4: «В корзину» кладёт в корзину, вещь остаётся в избранном', async ({
        page,
    }) => {
        const fav = await openSheet(page, 'Избранное');
        const item = row(fav, shop.titles.available);

        await item.getByRole('button', { name: 'В корзину' }).click();
        await expect(
            item.getByRole('button', { name: 'В корзине' })
        ).toHaveAttribute('aria-pressed', 'true');
        await expectCount(fav, 3, '3 вещи');
        await expect(
            toast(page, `${shop.titles.available} добавлена в корзину`)
        ).toHaveClass(/ds-toast--ok/);

        await page.keyboard.press('Escape');
        const cart = await openSheet(page, 'Корзина');
        await expectCount(cart, 1, '1 вещь');
        await expect(row(cart, shop.titles.available)).toBeVisible();
    });

    test('сценарий 5: проданная — «Продана», в корзину нельзя; внизу «В каталог»', async ({
        page,
    }) => {
        const fav = await openSheet(page, 'Избранное');

        const sold = row(fav, shop.titles.sold);
        await expect(sold.getByText('Продана', { exact: true })).toHaveClass(
            /ds-badge--sold/
        );
        await expect(
            sold.getByRole('button', { name: /^В корзин/ })
        ).toHaveCount(0);

        const held = row(fav, shop.titles.held);
        await expect(
            held.getByText('Забронирована', { exact: true })
        ).toHaveClass(/ds-badge--hold/);
        await expect(
            held.getByRole('button', { name: /^В корзин/ })
        ).toHaveCount(0);

        await expect(
            fav.getByRole('link', { name: 'В каталог' })
        ).toHaveAttribute('href', '/ru/shop');
    });
});

test.describe('кнопки на телефоне', () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('одинаковый размер, симметричные отступы, число в углу', async ({
        page,
    }) => {
        await openHome(page);
        await seedGuest(page, {
            cart: [shop.titles.available, extra[0]!.title],
            favorites: [shop.titles.sold, shop.titles.held, extra[1]!.title],
        });

        const cart = page.getByRole('button', { name: 'Корзина, 2 вещи' });
        const fav = page.getByRole('button', { name: 'Избранное, 3 вещи' });
        // Кнопки въезжают снизу (`slide-in-from-bottom`, 300 мс). Мерить —
        // в покое: два `boundingBox` подряд на медленной машине (CI)
        // попадают в разные кадры анимации, и кнопки «расходятся» на
        // 0,5–1,3 px (доводка после CI, 14 декабря).
        await settled(cart);
        await settled(fav);
        const c = (await cart.boundingBox())!;
        const f = (await fav.boundingBox())!;

        expect(c.width).toBe(56);
        expect(c.height).toBe(56);
        expect(f.width).toBe(56);
        expect(f.height).toBe(56);
        // Отступы от краёв и от низа — одинаковые: 18 от края и от низа.
        expect(f.x).toBeCloseTo(390 - (c.x + c.width), 0);
        expect(f.y).toBeCloseTo(c.y, 0);
        expect(c.y + c.height).toBeCloseTo(844 - 18, 0);

        // Число — в правом верхнем углу, а не поверх значка.
        const badge = (await cart
            .getByText('2', { exact: true })
            .boundingBox())!;
        expect(badge.x + badge.width).toBeGreaterThan(c.x + c.width - 4);
        expect(badge.y).toBeLessThan(c.y + 4);
    });
});

// ─── снимки ────────────────────────────────────────────────────────────

test.describe('снимки для сверки с b26–b28', () => {
    test.skip(!shotsEnabled(), 'только при E2E_SHOTS');

    test('шторки во всех состояниях, уведомления, кнопки — 1440, 834, 390, обе темы', async ({
        page,
    }) => {
        test.setTimeout(600_000);

        // Пустые шторки на 390 не открыть: плавающих кнопок без вещей нет.
        const shoot = async (
            name: string,
            sheet: 'Корзина' | 'Избранное',
            widths: readonly number[] = STOREFRONT_WIDTHS
        ) => {
            for (const width of widths) {
                await setWidth(page, width);
                const open = await openSheet(page, sheet);
                for (const theme of THEMES) {
                    await setTheme(page, theme);
                    await storefrontShot(page, `${name}-${width}-${theme}`, {
                        full: false,
                    });
                }
                await setTheme(page, 'light');
                await page.keyboard.press('Escape');
                await expect(open).toBeHidden();
            }
        };

        await openHome(page);
        await shoot('cart-empty', 'Корзина', [1440, 834]);
        await shoot('fav-empty', 'Избранное', [1440, 834]);

        await seedGuest(page, {
            cart: [shop.titles.available, extra[0]!.title],
            favorites: [shop.titles.sold, extra[1]!.title],
        });
        await shoot('fav-items', 'Избранное');
        await shoot('cart-guest', 'Корзина');

        // Уведомления: «добавлена» и «убрали».
        await setWidth(page, 1440);
        const fav = await openSheet(page, 'Избранное');
        await row(fav, extra[1]!.title)
            .getByRole('button', { name: 'В корзину' })
            .click();
        await row(fav, extra[1]!.title)
            .getByRole('button', { name: 'Убрать из избранного' })
            .click();
        for (const theme of THEMES) {
            await setTheme(page, theme);
            await storefrontShot(page, `toasts-${theme}`, { full: false });
        }
        await setTheme(page, 'light');
        await page.keyboard.press('Escape');

        await setWidth(page, 390);
        for (const theme of THEMES) {
            await setTheme(page, theme);
            await storefrontShot(page, `fabs-${theme}`, { full: false });
        }
    });
});
