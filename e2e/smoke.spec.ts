import { expect, test } from '@playwright/test';

/**
 * Смок-набор: проверяет, что приложение вообще поднимается и отдаёт ключевые
 * страницы. Здесь намеренно нет проверок бизнес-логики оплаты — платёжный
 * флоу покрыт юнит-тестами, а провести настоящий платёж в CI нельзя.
 *
 * Задача набора — ловить поломки, которые не видят ни tsc, ни сборка:
 * упавший рендер, необработанное исключение в серверном компоненте,
 * сломанный редирект.
 */

test('голый адрес ведёт на язык по умолчанию', async ({ page }) => {
    const response = await page.goto('/');

    // Пока язык один, `/` всегда ведёт на `/ru` (src/i18n/routing.ts).
    await expect(page).toHaveURL('/ru');
    expect(response?.status()).toBe(200);
});

test('перенаправление на язык сохраняет параметры адреса', async ({ page }) => {
    await page.goto('/shop?category=bags');

    await expect(page).toHaveURL('/ru/shop?category=bags');
});

test('гостевая кука ставится при первом заходе', async ({ page }) => {
    await page.goto('/');

    const cookies = await page.context().cookies();
    expect(cookies.some(c => c.name === 'jane_guest_id')).toBe(true);
});

test('главная страница открывается', async ({ page }) => {
    const response = await page.goto('/ru');

    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/Jane Art/i);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
});

test('каталог открывается и показывает товары', async ({ page }) => {
    await page.goto('/ru/shop');

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Карточка товара — ссылка на /ru/product/<slug>. Если каталог не
    // отрендерился или запрос к БД упал, ссылок не будет ни одной.
    const productLinks = page.locator('a[href^="/ru/product/"]');
    await expect(productLinks.first()).toBeVisible();
});

test('карточка товара открывается из каталога', async ({ page }) => {
    await page.goto('/ru/shop');

    const firstProduct = page.locator('a[href^="/ru/product/"]').first();
    await expect(firstProduct).toBeVisible();
    await firstProduct.click();

    await expect(page).toHaveURL(/\/ru\/product\/.+/);
    await expect(page.getByRole('heading').first()).toBeVisible();
});

test('гостя не пускают на оформление заказа', async ({ page }) => {
    // Гард в checkout/page.tsx: без сессии — редирект на главную. Без него
    // гость заполнил бы форму и упёрся в UNAUTHORIZED из server action.
    await page.goto('/ru/checkout');

    await expect(page).toHaveURL('/ru');
});

test('несуществующая страница отдаёт 404', async ({ page }) => {
    // Голый адрес сначала уходит на `/ru/…`, там его ловит [...rest].
    const response = await page.goto('/stranica-kotoroy-net');

    expect(response?.status()).toBe(404);
    await expect(page.getByText('404')).toBeVisible();
});

test('незнакомый язык в адресе отдаёт 404', async ({ page }) => {
    const response = await page.goto('/xx/shop');

    expect(response?.status()).toBe(404);
});
