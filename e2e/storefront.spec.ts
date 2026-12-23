import { expect, test } from './fixtures';
import { type Page } from '@playwright/test';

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
 * Витрина гостем — задача 25: карточка, каталог, главная. Сценарии 1–6 из
 * задания; чистая логика тех же сценариев — юнит-тесты в `src/lib/`.
 *
 * Данные — своя категория из четырёх вещей (`storefront-db.ts`): в продаже,
 * продана, живая бронь и истёкшая. Каталог открывается с фильтром по ней,
 * чтобы не зависеть от сида.
 */

let shop: Storefront;

test.beforeAll(async () => {
    await deleteStaleStorefronts();
    shop = await createStorefront();
});

test.afterAll(async () => {
    if (shop) await deleteStorefront(shop.category.slug);
});

/** Карточка — `article` с заголовком-названием вещи. */
function card(page: Page, title: string) {
    return page.locator('article').filter({
        has: page.getByRole('heading', { name: title, exact: true }),
    });
}

function openCategory(page: Page) {
    return page.goto(`/ru/shop?category=${shop.category.slug}`);
}

test.describe('карточка в каталоге', () => {
    test('сценарий 1: «В корзину» кладёт, повторное нажатие убирает', async ({
        page,
    }) => {
        await openCategory(page);
        const item = card(page, shop.titles.available);

        const add = item.getByRole('button', { name: 'В корзину' });
        await expect(add).toBeVisible();
        await expect(add).toHaveAttribute('aria-pressed', 'false');

        await add.click();
        const inCart = item.getByRole('button', { name: 'В корзине' });
        await expect(inCart).toHaveAttribute('aria-pressed', 'true');

        await inCart.click();
        await expect(
            item.getByRole('button', { name: 'В корзину' })
        ).toHaveAttribute('aria-pressed', 'false');
    });

    test('сценарий 2: продана — подпись вместо кнопки, фото обесцвечено, сердце работает', async ({
        page,
    }) => {
        await openCategory(page);
        const item = card(page, shop.titles.sold);

        await expect(item.getByRole('button', { name: /корзин/ })).toHaveCount(
            0
        );
        await expect(item.getByTestId('card-status')).toHaveText('Продана');
        await expect(item.getByTestId('card-badge')).toHaveText('Продана');

        const photo = item.locator('img').first();
        await expect(photo).toHaveCSS('filter', /grayscale/);

        const heart = item.getByRole('button', { name: 'В избранное' });
        await heart.click();
        const saved = item.getByRole('button', {
            name: 'Убрать из избранного',
        });
        await expect(saved).toHaveAttribute('aria-pressed', 'true');
        await saved.click();
        await expect(
            item.getByRole('button', { name: 'В избранное' })
        ).toHaveAttribute('aria-pressed', 'false');
    });

    test('сценарий 4: бронь истекла, уборка не прошла — без времени и без кнопки', async ({
        page,
    }) => {
        await openCategory(page);
        const item = card(page, shop.titles.stale);

        await expect(item.getByTestId('card-status')).toHaveText(
            'Забронирована'
        );
        await expect(item.getByRole('button', { name: /корзин/ })).toHaveCount(
            0
        );
    });
});

for (const timezoneId of ['Europe/Moscow', 'Europe/Rome']) {
    test.describe(`сценарий 3: бронь по часам покупателя — ${timezoneId}`, () => {
        test.use({ timezoneId });

        test('«Бронь до ЧЧ:ММ» своего пояса, в корзину нельзя', async ({
            page,
        }) => {
            await openCategory(page);
            const item = card(page, shop.titles.held);

            const time = new Intl.DateTimeFormat('ru', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: timezoneId,
            }).format(shop.heldUntil);

            await expect(item.getByTestId('card-status')).toHaveText(
                `Бронь до ${time}`
            );
            await expect(item.getByTestId('card-badge')).toHaveText(
                'Забронирована'
            );
            await expect(
                item.getByRole('button', { name: /корзин/ })
            ).toHaveCount(0);
        });
    });
}

test.describe('сценарий 3: сервер время брони не подставляет', () => {
    test.use({ javaScriptEnabled: false });

    test('страница без скриптов — «Забронирована» без часа', async ({
        page,
    }) => {
        await openCategory(page);
        await expect(
            card(page, shop.titles.held).getByTestId('card-status')
        ).toHaveText('Забронирована');
    });
});

test.describe('сценарий 6: стрелки и свайп', () => {
    test('мышь: стрелки появляются при наведении и меняют сторону', async ({
        page,
    }) => {
        await openCategory(page);
        const item = card(page, shop.titles.available);
        const photo = item.getByTestId('card-photo');
        const arrow = item.getByRole('button', { name: 'Другая сторона' });

        await expect(arrow).toHaveCount(2);
        await expect(arrow.first()).toHaveCSS('opacity', '0');

        await photo.hover();
        await expect(arrow.first()).toHaveCSS('opacity', '1');

        await expect(photo).toHaveAttribute('data-side', 'front');
        await arrow.last().click();
        await expect(photo).toHaveAttribute('data-side', 'back');
        // Стрелка лежит на фото-ссылке, но на страницу вещи не уводит.
        await expect(page).toHaveURL(/\/ru\/shop\?category=/);
    });

    test.describe('сенсорный экран', () => {
        test.use({
            hasTouch: true,
            isMobile: true,
            viewport: { width: 390, height: 844 },
        });

        test('стрелок нет, свайп влево и вправо меняет сторону', async ({
            page,
        }) => {
            await openCategory(page);
            expect(
                await page.evaluate(() => matchMedia('(hover: hover)').matches)
            ).toBe(false);

            const item = card(page, shop.titles.available);
            const photo = item.getByTestId('card-photo');
            await photo.scrollIntoViewIfNeeded();

            for (const arrow of await item
                .getByRole('button', { name: 'Другая сторона' })
                .all()) {
                await expect(arrow).toBeHidden();
            }

            await expect(photo).toHaveAttribute('data-side', 'front');
            await swipe(page, photo, -1);
            await expect(photo).toHaveAttribute('data-side', 'back');
            await swipe(page, photo, 1);
            await expect(photo).toHaveAttribute('data-side', 'front');
            // Свайп — не нажатие: страница вещи не открылась.
            await expect(page).toHaveURL(/\/ru\/shop\?category=/);
        });
    });
});

test.describe('сценарий 5: секции главной', () => {
    test('больше четырёх — видно 4 и «Показать все (N − 4)»; четыре — кнопки нет', async ({
        page,
    }) => {
        await page.goto('/ru');

        const own = page.locator(`section#${shop.category.slug}`);
        await expect(own.locator('article')).toHaveCount(4);
        await expect(
            own.getByRole('button', { name: /Показать все/ })
        ).toHaveCount(0);

        // Любая секция, где вещей больше четырёх: число берём со счётчика
        // у заголовка, чтобы не зависеть от сида.
        const sections = page.locator('main section[id]');
        let checked = false;
        for (const section of await sections.all()) {
            const total = Number(
                await section.getByTestId('section-count').textContent()
            );
            if (total <= 4) continue;

            await expect(section.locator('article')).toHaveCount(4);
            await expect(
                section.getByRole('button', {
                    name: `Показать все (${total - 4})`,
                })
            ).toBeVisible();
            checked = true;
            break;
        }
        expect(checked, 'на главной нет секции больше 4 вещей').toBe(true);
    });
});

test.describe('снимки для сверки с b31–b33', () => {
    test.skip(!shotsEnabled(), 'только при E2E_SHOTS');

    test('каталог, карточки и главная — 1440, 834, 390, обе темы', async ({
        page,
    }) => {
        test.setTimeout(240_000);

        for (const width of STOREFRONT_WIDTHS) {
            await setWidth(page, width);

            await page.goto('/ru/shop');
            for (const theme of THEMES) {
                await setTheme(page, theme);
                await storefrontShot(page, `shop-${width}-${theme}`);
            }

            await openCategory(page);
            for (const theme of THEMES) {
                await setTheme(page, theme);
                await storefrontShot(page, `cards-${width}-${theme}`);
            }

            // Главная: герой — отдельным снимком окна, дальше — меню и
            // секции. Целиком страницу не снимаем: герой — 400vh прокрутки.
            await page.goto('/ru');
            await storefrontShot(page, `home-hero-${width}`, { full: false });
            const sections = page.locator('main section[id]');
            await sections.nth(1).scrollIntoViewIfNeeded();
            await page.mouse.wheel(0, 1);
            for (const theme of THEMES) {
                await setTheme(page, theme);
                await storefrontShot(page, `home-${width}-${theme}`, {
                    full: false,
                });
            }
            await setTheme(page, 'light');
        }
    });
});

/** Свайп пальцем по элементу через протокол Chromium: dir −1 влево, 1 вправо. */
async function swipe(
    page: Page,
    target: ReturnType<Page['locator']>,
    dir: -1 | 1
) {
    const box = (await target.boundingBox())!;
    const y = box.y + box.height / 2;
    const from = box.x + box.width / 2 - (dir * box.width) / 4;
    const to = box.x + box.width / 2 + (dir * box.width) / 4;

    const cdp = await page.context().newCDPSession(page);
    const point = (x: number) => [{ x, y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: point(from),
    });
    for (let i = 1; i <= 6; i++) {
        await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: point(from + ((to - from) * i) / 6),
        });
    }
    await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
    });
    await cdp.detach();
}
