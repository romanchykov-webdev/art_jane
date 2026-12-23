import { expect, test } from '../fixtures';
import { type Page } from '@playwright/test';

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
 * Витрина под входом (задача 25): второе состояние `b31` — «в корзине и в
 * избранном» — у вошедшего покупателя, и снимки каталога в четырёх
 * состояниях карточки. Гость — в `e2e/storefront.spec.ts`.
 */

let shop: Storefront;

test.beforeAll(async () => {
    shop = await createStorefront();
});

test.afterAll(async () => {
    // Корзина и избранное покупателя уходят вместе с вещами каскадом.
    if (shop) await deleteStorefront(shop.category.slug);
});

/**
 * Ответ серверного экшена (корзина, избранное). Next выполняет экшены по
 * очереди: «в избранное» уходит, только когда ответил «в корзину», а
 * кнопка меняется сразу. Перезагрузка до ответа теряла избранное
 * (найдено в задаче 36; бывало и раньше).
 */
function serverAction(page: Page) {
    return page.waitForResponse(
        r =>
            r.request().method() === 'POST' &&
            r.request().headers()['next-action'] !== undefined
    );
}

function card(page: Page, title: string) {
    return page.locator('article').filter({
        has: page.getByRole('heading', { name: title, exact: true }),
    });
}

test('в корзине и в избранном — оба держатся после перезагрузки', async ({
    page,
}) => {
    await page.goto(`/ru/shop?category=${shop.category.slug}`);
    // Слияние гостевых данных при загрузке — тоже экшен: дождаться его,
    // чтобы ответ ниже был ответом корзины, а не его.
    await page.waitForLoadState('networkidle');
    const item = card(page, shop.titles.available);

    const cartSaved = serverAction(page);
    await item.getByRole('button', { name: 'В корзину' }).click();
    await expect(
        item.getByRole('button', { name: 'В корзине' })
    ).toHaveAttribute('aria-pressed', 'true');
    await cartSaved;

    const favoriteSaved = serverAction(page);
    await item.getByRole('button', { name: 'В избранное' }).click();
    await expect(
        item.getByRole('button', { name: 'Убрать из избранного' })
    ).toHaveAttribute('aria-pressed', 'true');
    await favoriteSaved;

    // У покупателя корзина и избранное — в базе: после перезагрузки те же.
    await page.reload();
    const again = card(page, shop.titles.available);
    await expect(
        again.getByRole('button', { name: 'В корзине' })
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
        again.getByRole('button', { name: 'Убрать из избранного' })
    ).toHaveAttribute('aria-pressed', 'true');

    for (const width of STOREFRONT_WIDTHS) {
        await setWidth(page, width);
        for (const theme of THEMES) {
            await setTheme(page, theme);
            await storefrontShot(page, `buyer-cards-${width}-${theme}`);
        }
    }
    await setTheme(page, 'light');

    // Убрать за собой, не дожидаясь каскада: корзина общая для спеков.
    await again.getByRole('button', { name: 'В корзине' }).click();
    await again.getByRole('button', { name: 'Убрать из избранного' }).click();
    await expect(
        again.getByRole('button', { name: 'В корзину' })
    ).toBeVisible();
});
