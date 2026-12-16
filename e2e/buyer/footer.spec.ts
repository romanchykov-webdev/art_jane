import { expect, test } from '@playwright/test';

/**
 * Футер под входом — задача 28, сценарий 4: в профиле он есть, на
 * оформлении заказа его нет (там в К3 встанет короткая строка). Остальные
 * страницы и сценарии — гостем, `e2e/footer-404.spec.ts`.
 */

test('сценарий 4: футер есть в профиле', async ({ page }) => {
    await page.goto('/ru/profile');
    await expect(page).toHaveURL('/ru/profile');

    await expect(page.getByRole('contentinfo')).toBeVisible();
});

test('сценарий 4: на оформлении заказа футера нет', async ({ page }) => {
    await page.goto('/ru/checkout');
    await expect(page).toHaveURL('/ru/checkout');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await expect(page.getByRole('contentinfo')).toHaveCount(0);
});
