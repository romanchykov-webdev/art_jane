import { expect, test } from '../fixtures';
import { type Page, type Response } from '@playwright/test';

import {
    createStorefront,
    deleteStorefront,
    type Storefront,
} from '../storefront-db';
import {
    STOREFRONT_WIDTHS,
    THEMES,
    setTheme,
    setWidth,
    storefrontShot,
} from '../storefront-shots';

/**
 * Шторка корзины у вошедшего покупателя (задача 27, сценарий 2): «Перейти
 * к оплате» ведёт на оформление. Гость и остальные сценарии —
 * `e2e/sheets.spec.ts`.
 *
 * Корзина покупателя общая для спеков `buyer`, поэтому здесь не считаются
 * строки: соседний спек может положить свою вещь в то же время.
 */

let shop: Storefront;

test.beforeAll(async () => {
    shop = await createStorefront();
});

test.afterAll(async () => {
    // Корзина покупателя уходит вместе с вещами каскадом.
    if (shop) await deleteStorefront(shop.category.slug);
});

test.use({ viewport: { width: 1440, height: 900 } });

const isServerAction = (response: Response) =>
    response.request().method() === 'POST' &&
    response.request().headers()['next-action'] !== undefined;

/** Открыть страницу и дождаться слияния гостевых данных (см. checkout). */
async function gotoSynced(page: Page, url: string) {
    const synced = page.waitForResponse(isServerAction);
    await page.goto(url);
    await synced;
}

function card(page: Page) {
    return page.locator('article').filter({
        has: page.getByRole('heading', {
            name: shop.titles.available,
            exact: true,
        }),
    });
}

async function setInCart(page: Page, inCart: boolean) {
    const button = card(page).getByRole('button', { name: /^В корзин/ });
    await expect(button).toHaveAttribute('aria-pressed', String(!inCart));
    const saved = page.waitForResponse(isServerAction);
    await button.click();
    await saved;
    await expect(button).toHaveAttribute('aria-pressed', String(inCart));
}

test('сценарий 2: вошедший — «Перейти к оплате» ведёт на оформление', async ({
    page,
}) => {
    await gotoSynced(page, `/ru/shop?category=${shop.category.slug}`);
    await setInCart(page, true);

    try {
        // Кнопки шторок на компьютере — в липком меню главной.
        await gotoSynced(page, '/ru');
        await page.getByRole('button', { name: /^Корзина/ }).click();
        const sheet = page.getByRole('dialog', { name: 'Корзина' });
        await expect(sheet).toBeVisible();
        await expect(
            sheet.getByRole('listitem').filter({
                has: sheet
                    .page()
                    .getByText(shop.titles.available, { exact: true }),
            })
        ).toBeVisible();
        await expect(
            sheet.getByRole('button', { name: 'Войти и оформить' })
        ).toHaveCount(0);
        await expect(sheet).not.toContainText('Вещи в корзине сохранятся');

        for (const width of STOREFRONT_WIDTHS) {
            await setWidth(page, width);
            for (const theme of THEMES) {
                await setTheme(page, theme);
                await storefrontShot(page, `cart-buyer-${width}-${theme}`, {
                    full: false,
                });
            }
        }
        await setTheme(page, 'light');
        await setWidth(page, 1440);

        await sheet.getByRole('link', { name: 'Перейти к оплате' }).click();
        await expect(page).toHaveURL('/ru/checkout');
    } finally {
        await gotoSynced(page, `/ru/shop?category=${shop.category.slug}`);
        await setInCart(page, false);
    }
});
