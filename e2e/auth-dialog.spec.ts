import { expect, test } from '@playwright/test';

/**
 * Окно входа не должно закрываться, когда человек уходит с вкладки
 * браузера и возвращается (задача 23, доводка 13 декабря, пункт 4).
 *
 * При возврате на вкладку better-auth заново спрашивает сессию, и у гостя
 * `isPending` снова становится `true`: в `query.mjs` он равен
 * `currentValue.data === null`, а у гостя данных нет. Раньше
 * `auth-dialog.tsx` в этот момент подменял всё крутилкой — окно
 * размонтировалось, набранное в полях пропадало.
 */
test('окно входа переживает возврат на вкладку', async ({ page }) => {
    await page.goto('/ru');

    // Кнопка входа — первая в липком меню категорий. Пока сессия
    // загружается в первый раз, на её месте недоступная крутилка.
    const trigger = page.locator('nav:has(a[href^="#"]) button').first();
    await expect(trigger).toBeEnabled();
    await trigger.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const email = dialog.locator('#login-email');
    await email.fill('jane@example.com');

    // Возврат на вкладку: better-auth слушает `visibilitychange` при
    // `visibilityState === 'visible'`. Перезапрос сессии — два ответа:
    // сначала сам `get-session`, потом повторный запрос хука сессии, во
    // время которого `isPending` и становится `true`.
    let sessionResponses = 0;
    page.on('response', response => {
        if (response.url().includes('/api/auth/get-session')) {
            sessionResponses += 1;
        }
    });
    await page.evaluate(() => {
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => sessionResponses).toBeGreaterThanOrEqual(2);

    // Окно при ошибке появляется снова (`isOpen` живёт выше), а набранное
    // — нет: поле размонтировалось вместе с формой.
    await expect(dialog).toBeVisible();
    await expect(email).toHaveValue('jane@example.com');
});
