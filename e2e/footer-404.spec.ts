import { expect, test } from './fixtures';
import { type Locator, type Page } from '@playwright/test';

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
 * Футер и 404 гостем — задача 28, сценарии 1–7 (листы `b48`, `b51`).
 * Профиль и оформление под входом — `e2e/buyer/footer.spec.ts`.
 *
 * Данные — своя категория из `storefront-db.ts`: страница вещи для
 * сценария 4 и вещь в корзину и в избранное, чтобы на телефоне появились
 * плавающие кнопки (сценарий 6).
 */

let shop: Storefront;

test.beforeAll(async () => {
    await deleteStaleStorefronts();
    shop = await createStorefront();
});

test.afterAll(async () => {
    // Корзина и избранное гостя уходят вместе с вещами каскадом.
    if (shop) await deleteStorefront(shop.category.slug);
});

test.use({ viewport: { width: 1440, height: 900 } });

const GO_HOME = 'Вернуться на главную';

const footer = (page: Page) => page.getByRole('contentinfo');

/** Прозрачность с учётом всех предков: видно ли элемент на самом деле. */
function effectiveOpacity(target: Locator) {
    return target.evaluate(el => {
        let opacity = 1;
        for (let n: Element | null = el; n; n = n.parentElement) {
            opacity *= Number(getComputedStyle(n).opacity);
        }
        return opacity;
    });
}

/** Конец самой поздней анимации на странице, мс от её начала. */
function latestAnimationEnd(page: Page) {
    return page
        .locator('main')
        .evaluate(el =>
            Math.max(
                0,
                ...el
                    .getAnimations({ subtree: true })
                    .map(a =>
                        Number(a.effect?.getComputedTiming().endTime ?? 0)
                    )
            )
        );
}

function animationsFinished(page: Page) {
    return page
        .locator('main')
        .evaluate(el =>
            Promise.all(
                el.getAnimations({ subtree: true }).map(a => a.finished)
            )
        );
}

// ─── 404 ───────────────────────────────────────────────────────────────

test.describe('404', () => {
    test('сценарий 1: битый адрес — «Страницы нет», кнопка ведёт на главную', async ({
        page,
    }) => {
        const response = await page.goto('/ru/nope');

        expect(response?.status()).toBe(404);
        await expect(
            page.getByRole('heading', { level: 1, name: 'Страницы нет' })
        ).toBeVisible();
        await expect(
            page.getByText(
                'Такого адреса у нас не существует. Похоже, ссылка устарела или в ней опечатка.'
            )
        ).toBeVisible();

        await page.getByRole('link', { name: GO_HOME }).click();
        await expect(page).toHaveURL('/ru');
    });

    test('сценарий 2: несуществующая вещь — «Вещи больше нет»', async ({
        page,
    }) => {
        const response = await page.goto('/ru/product/nope');

        expect(response?.status()).toBe(404);
        await expect(
            page.getByRole('heading', { level: 1, name: 'Вещи больше нет' })
        ).toBeVisible();
        await expect(
            page.getByText(
                'Она продана или снята с витрины. Каждая вещь у нас в единственном экземпляре — второй такой не будет.'
            )
        ).toBeVisible();
        await expect(page.getByRole('link', { name: GO_HOME })).toHaveAttribute(
            'href',
            '/ru'
        );
    });

    test('сценарий 3: кнопка видна и нажимается не позже 0,4 с', async ({
        page,
    }) => {
        await page.goto('/ru/nope');
        const button = page.getByRole('link', { name: GO_HOME });
        await expect(button).toBeVisible();

        // Было: появление по очереди, кнопка — на 1,6 с (до 2,0 с).
        expect(await latestAnimationEnd(page)).toBeLessThanOrEqual(400);

        await animationsFinished(page);
        expect(await effectiveOpacity(button)).toBe(1);
        await button.click();
        await expect(page).toHaveURL('/ru');
    });

    test('сценарий 3: при уменьшенном движении — сразу, без анимации', async ({
        page,
    }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto('/ru/product/nope');
        const button = page.getByRole('link', { name: GO_HOME });
        await expect(button).toBeVisible();

        // Ни одной анимации длиннее мгновения, и кнопка уже непрозрачна —
        // без ожидания.
        expect(await latestAnimationEnd(page)).toBeLessThanOrEqual(1);
        expect(await effectiveOpacity(button)).toBe(1);
    });
});

// ─── футер ─────────────────────────────────────────────────────────────

test.describe('футер', () => {
    test('сценарий 4: есть на главной, в каталоге, на вещи и на 404', async ({
        page,
    }) => {
        const pages = [
            '/ru',
            '/ru/shop',
            `/ru/product/${shop.slugs.available}`,
            '/ru/nope',
            '/ru/product/nope',
            // 404 без языка в адресе — `global-not-found.tsx`.
            '/xx/shop',
        ];
        for (const url of pages) {
            await page.goto(url);
            await expect(footer(page), url).toBeVisible();
            await expect(footer(page), url).toContainText('Jane Art');
        }
    });

    test('сценарий 5: ссылки — «О художнице», «Документы», «Связь», TikTok', async ({
        page,
    }) => {
        await page.goto('/ru/shop');
        const f = footer(page);

        await expect(
            f.getByRole('link', { name: 'О художнице' })
        ).toHaveAttribute('href', '/ru/about');
        await expect(
            f.getByRole('link', { name: 'Документы' })
        ).toHaveAttribute('href', '/ru/legal');
        await expect(f.getByRole('link', { name: 'Связь' })).toHaveAttribute(
            'href',
            '/ru/legal#contact'
        );

        const tiktok = f.getByRole('link', { name: /^TikTok/ });
        await expect(tiktok).toHaveAttribute(
            'href',
            'https://www.tiktok.com/@jane.art24'
        );
        await expect(tiktok).toHaveAttribute('target', '_blank');
        await expect(tiktok).toHaveAttribute('rel', /\bnoopener\b/);

        // С К6 (задача 33) — страница, а не 404; подробно —
        // `about-legal.spec.ts`.
        await f.getByRole('link', { name: 'О художнице' }).click();
        await expect(page).toHaveURL('/ru/about');
        await expect(
            page.getByRole('heading', { level: 1, name: 'Jane' })
        ).toBeVisible();
    });

    test('сценарий 6: на телефоне продавца не закрывают плавающие кнопки', async ({
        page,
    }) => {
        await setWidth(page, 390);
        await page.goto(`/ru/shop?category=${shop.category.slug}`);
        await seedGuest(page, shop.titles.available);

        const fabs = [
            page.getByRole('button', { name: /^Корзина, / }),
            page.getByRole('button', { name: /^Избранное, / }),
        ];
        for (const fab of fabs) await expect(fab).toBeVisible();
        await settled(fabs[0]!);

        await page.evaluate(() =>
            window.scrollTo(0, document.documentElement.scrollHeight)
        );
        const seller = footer(page).getByTestId('footer-seller');
        await expect(seller).toBeVisible();
        await expect(seller).toContainText('hello@janeart.example');

        const sellerBox = (await seller.boundingBox())!;
        for (const fab of fabs) {
            const box = (await fab.boundingBox())!;
            expect(
                overlaps(sellerBox, box),
                `строка продавца ${JSON.stringify(sellerBox)} и кнопка ${JSON.stringify(box)}`
            ).toBe(false);
        }
    });
});

// ─── значки на компьютере ──────────────────────────────────────────────

test.describe('вариант А: значки в каталоге и на вещи', () => {
    for (const [name, url] of [
        ['каталог', () => '/ru/shop'],
        ['вещь', () => `/ru/product/${shop.slugs.available}`],
    ] as const) {
        test(`сценарий 7: ${name} — профиль, избранное, корзина`, async ({
            page,
        }) => {
            await page.goto(url());

            await expect(
                page.getByRole('button', { name: 'Профиль' })
            ).toBeVisible();
            await expect(
                page.getByRole('button', { name: /^Избранное/ })
            ).toBeVisible();
            const cart = page.getByRole('button', { name: /^Корзина/ });
            await expect(cart).toBeVisible();

            await cart.click();
            await expect(
                page.getByRole('dialog', { name: 'Корзина' })
            ).toBeVisible();
        });
    }
});

// ─── снимки для сверки с b48, b51 ──────────────────────────────────────

test('снимки: 404 в двух состояниях, футер, значки', async ({ page }) => {
    test.skip(!shotsEnabled(), 'только при E2E_SHOTS');
    test.setTimeout(240_000);

    for (const width of STOREFRONT_WIDTHS) {
        await setWidth(page, width);
        for (const theme of THEMES) {
            for (const [name, url] of [
                ['404-page', '/ru/nope'],
                ['404-item', '/ru/product/nope'],
            ] as const) {
                await page.goto(url);
                await setTheme(page, theme);
                await storefrontShot(page, `${name}-${width}-${theme}`);
            }

            await page.goto(`/ru/shop?category=${shop.category.slug}`);
            await setTheme(page, theme);
            await storefrontShot(page, `shop-${width}-${theme}`);

            await page.goto(`/ru/product/${shop.slugs.available}`);
            await setTheme(page, theme);
            await storefrontShot(page, `product-${width}-${theme}`, {
                full: false,
            });
            await footer(page).scrollIntoViewIfNeeded();
            await storefrontShot(page, `footer-${width}-${theme}`, {
                full: false,
            });
        }
    }
});

// ─── помощники ─────────────────────────────────────────────────────────

const GUEST_COOKIE = 'jane_guest_id';

/** Вещь в корзину и в избранное гостя — прямо в базу, по его куке. */
async function seedGuest(page: Page, title: string) {
    const cookie = (await page.context().cookies()).find(
        c => c.name === GUEST_COOKIE
    );
    expect(cookie, 'кука гостя').toBeDefined();
    await withPrisma(async prisma => {
        const { id: productId } = await prisma.product.findFirstOrThrow({
            where: { title },
            select: { id: true },
        });
        await prisma.cartItem.create({
            data: { productId, guestId: cookie!.value },
        });
        await prisma.favorite.create({
            data: { productId, guestId: cookie!.value },
        });
    });
    await page.reload();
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

type Box = { x: number; y: number; width: number; height: number };

function overlaps(a: Box, b: Box) {
    return (
        a.x < b.x + b.width &&
        b.x < a.x + a.width &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height
    );
}
