import { expect, test } from '../fixtures';
import { type Page, type Response } from '@playwright/test';

import { SHOT_WIDTHS, setWidth, shot } from './shots';

/**
 * Оформление под входом (задача 24): одна вещь в корзину, страница
 * оформления открывается, форма и сводка на месте. До кнопки оплаты —
 * тесты не платят и заказов не создают. Вещь в конце убирается из
 * корзины. Гость на оформлении — в smoke.
 */

const isServerAction = (response: Response) =>
    response.request().method() === 'POST' &&
    response.request().headers()['next-action'] !== undefined;

/**
 * Открыть страницу и дождаться слияния гостевых данных. У вошедшего
 * `GuestSyncBridge` при каждой загрузке зовёт серверное действие
 * `syncGuestDataToUser` и перезаписывает корзину в сторе его ответом:
 * нажми на корзину раньше — ответ затрёт нажатие.
 */
async function gotoSynced(page: Page, url: string) {
    const synced = page.waitForResponse(isServerAction);
    await page.goto(url);
    await synced;
}

/**
 * Кнопка корзины в карточке (`article`, задача 25): «В корзину» или «В
 * корзине». У проданной и забронированной вещи кнопки нет — там подпись.
 */
const cartButtonIn = (page: Page, title?: string) => {
    const card = page.locator('article').filter(
        title
            ? {
                  has: page.getByRole('heading', {
                      name: title,
                      exact: true,
                  }),
              }
            : {
                  has: page.getByRole('button', { name: 'В корзину' }),
                  // Не вещи спеков витрины: соседний спек удалит их посреди
                  // этого (`e2e/storefront-db.ts`).
                  hasNot: page.getByRole('heading', { name: /^E2E / }),
              }
    );
    return {
        card: card.first(),
        button: card.first().getByRole('button', { name: /^В корзин(у|е)$/ }),
    };
};

async function toggleCart(page: Page, title: string, inCart: boolean) {
    const { button } = cartButtonIn(page, title);
    await expect(button).toHaveAttribute('aria-pressed', String(!inCart));
    const saved = page.waitForResponse(isServerAction);
    await button.click();
    await saved;
    await expect(button).toHaveAttribute('aria-pressed', String(inCart));
}

test('оформление: вещь в корзине, форма и сводка на месте', async ({
    page,
}) => {
    await gotoSynced(page, '/ru/shop');

    // Первая вещь, которую можно положить в корзину.
    const { card } = cartButtonIn(page);
    const title = (await card.locator('h3').textContent())!.trim();
    await toggleCart(page, title, true);

    try {
        await page.goto('/ru/checkout');
        await expect(page).toHaveURL('/ru/checkout');

        await expect(
            page.getByRole('heading', { level: 1, name: 'Checkout' })
        ).toBeVisible();
        await expect(
            page.getByRole('heading', {
                level: 2,
                name: 'Contact Information',
            })
        ).toBeVisible();
        await expect(page.locator('form')).toBeVisible();

        const summary = page.locator('aside');
        await expect(
            summary.getByRole('heading', { name: 'Order Summary' })
        ).toBeVisible();
        await expect(summary.getByRole('img', { name: title })).toBeVisible();

        for (const width of SHOT_WIDTHS) {
            await setWidth(page, width);
            await shot(page, 'checkout', width);
        }
    } finally {
        await setWidth(page, 1440);
        await gotoSynced(page, '/ru/shop');
        await toggleCart(page, title, false);
    }
});
