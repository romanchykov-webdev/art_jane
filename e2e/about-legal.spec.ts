import { expect, test } from './fixtures';
import { type Page } from '@playwright/test';

import {
    STOREFRONT_WIDTHS,
    THEMES,
    setTheme,
    setWidth,
    shotsEnabled,
    storefrontShot,
} from './storefront-shots';

/**
 * «О художнице» и «Документы» гостем — задача 33, сценарии 1–7 (листы
 * `b49`, `b50`). Сценарий 5 без одной и без обеих вещей — на базе, в
 * `src/lib/about-products.db.test.ts`; здесь — обе сидовые вещи.
 *
 * Своих данных спек не заводит: «Вещи из рассказа» — вещи сида
 * (`distressed-t-shirt-guardian-cat`, `longsleeve-il-mio-mondo`).
 */

test.use({ viewport: { width: 1440, height: 900 } });

const SECTIONS = [
    ['seller', 'Продавец'],
    ['payment', 'Цены и оплата'],
    ['delivery', 'Доставка'],
    ['returns', 'Возврат'],
    ['custom', 'Вещи на заказ'],
    ['reviews', 'Отзывы'],
    ['data', 'Данные и куки'],
    ['contact', 'Связь'],
] as const;

/** Кнопка раздела «Документов» по якорю раздела. */
const trigger = (page: Page, id: string) =>
    page.locator(`#${id}`).getByRole('button').first();

const toc = (page: Page) =>
    page.getByRole('navigation', { name: 'Разделы документа' });

const footer = (page: Page) => page.getByRole('contentinfo');

// Строка из раздела «Возврат» и из «Доставки» — видна только открытой.
const RETURNS_TEXT =
    'Отправьте вещь обратно в течение 14 дней после того, как сообщили об отказе.';
const DELIVERY_TEXT = 'Отправляем по Италии и в страны Евросоюза.';

// ─── «Документы» ───────────────────────────────────────────────────────

test.describe('«Документы»', () => {
    test('сценарий 1: восемь разделов, оглавление, редакция; всё свёрнуто', async ({
        page,
    }) => {
        const response = await page.goto('/ru/legal');
        expect(response?.status()).toBe(200);

        await expect(page).toHaveTitle('Документы | Jane Art');
        await expect(
            page.getByRole('heading', { level: 1, name: 'Покупка и данные' })
        ).toBeVisible();
        await expect(
            page.getByText('Редакция от 15 ноября 2026')
        ).toBeVisible();

        const links = toc(page).getByRole('link');
        await expect(links).toHaveCount(8);
        for (const [i, [id, title]] of SECTIONS.entries()) {
            await expect(links.nth(i)).toHaveText(`${i + 1}${title}`);
            await expect(links.nth(i)).toHaveAttribute('href', `#${id}`);
            await expect(trigger(page, id)).toContainText(title);
            await expect(trigger(page, id)).toHaveAttribute(
                'aria-expanded',
                'false'
            );
        }
        await expect(page.getByText(RETURNS_TEXT)).toBeHidden();
        await expect(toc(page).locator('[aria-current]')).toHaveCount(0);
    });

    for (const [id, title] of [
        ['returns', 'Возврат'],
        ['contact', 'Связь'],
    ] as const) {
        test(`сценарий 2: /ru/legal#${id} открывает «${title}»`, async ({
            page,
        }) => {
            await page.goto(`/ru/legal#${id}`);

            await expect(trigger(page, id)).toHaveAttribute(
                'aria-expanded',
                'true'
            );
            await expect(trigger(page, id)).toBeInViewport();
            await expect(
                toc(page).getByRole('link', { name: title })
            ).toHaveAttribute('aria-current', 'location');
            // Остальные — свёрнуты.
            await expect(trigger(page, 'payment')).toHaveAttribute(
                'aria-expanded',
                'false'
            );
        });
    }

    test('сценарий 2: «Возврат» по якорю показывает свой текст', async ({
        page,
    }) => {
        await page.goto('/ru/legal#returns');
        await expect(page.getByText(RETURNS_TEXT)).toBeVisible();
    });

    test('сценарий 2: нажатие в оглавлении открывает раздел и подсвечивает его', async ({
        page,
    }) => {
        await page.goto('/ru/legal');
        await page.evaluate(() => window.scrollTo(0, 0));

        await toc(page).getByRole('link', { name: 'Доставка' }).click();

        await expect(page).toHaveURL('/ru/legal#delivery');
        await expect(trigger(page, 'delivery')).toHaveAttribute(
            'aria-expanded',
            'true'
        );
        await expect(page.getByText(DELIVERY_TEXT)).toBeInViewport();
        await expect(
            toc(page).getByRole('link', { name: 'Доставка' })
        ).toHaveAttribute('aria-current', 'location');

        // Второй раздел: открыт и подсвечен он, первый остаётся открытым.
        await toc(page).getByRole('link', { name: 'Возврат' }).click();
        await expect(trigger(page, 'returns')).toHaveAttribute(
            'aria-expanded',
            'true'
        );
        await expect(page.getByText(RETURNS_TEXT)).toBeInViewport();
        await expect(
            toc(page).getByRole('link', { name: 'Возврат' })
        ).toHaveAttribute('aria-current', 'location');
        await expect(
            toc(page).getByRole('link', { name: 'Доставка' })
        ).not.toHaveAttribute('aria-current', 'location');
        await expect(trigger(page, 'delivery')).toHaveAttribute(
            'aria-expanded',
            'true'
        );
    });

    test('сценарий 2: раздел открывается и закрывается нажатием на него', async ({
        page,
    }) => {
        await page.goto('/ru/legal');

        await trigger(page, 'returns').click();
        await expect(trigger(page, 'returns')).toHaveAttribute(
            'aria-expanded',
            'true'
        );
        await expect(page.getByText(RETURNS_TEXT)).toBeVisible();
        await expect(
            toc(page).getByRole('link', { name: 'Возврат' })
        ).toHaveAttribute('aria-current', 'location');

        await trigger(page, 'returns').click();
        await expect(page.getByText(RETURNS_TEXT)).toBeHidden();
        await expect(toc(page).locator('[aria-current]')).toHaveCount(0);
    });

    test('сценарий 3: «Продавец» и «Связь» — те же сведения, что в футере', async ({
        page,
    }) => {
        await page.goto('/ru/legal#seller');
        const seller = footer(page).getByTestId('footer-seller');
        const parts = await seller.locator(':scope > span').allTextContents();
        expect(parts).toHaveLength(3);
        const [name, vat, email] = parts as [string, string, string];

        const section = page.locator('#seller');
        await expect(section).toContainText(name);
        await expect(section).toContainText(vat);
        await expect(section).toContainText(email);
        await expect(section).toContainText('+39 123 456 7890');

        await toc(page).getByRole('link', { name: 'Связь' }).click();
        await expect(page.locator('#contact')).toContainText(email);
        // До К8 сообщений с сайта нет — и строки о них нет (решение
        // владельца 20 декабря).
        await expect(page.locator('#contact')).not.toContainText(
            'Сообщение с сайта'
        );
    });
});

// ─── «О художнице» ─────────────────────────────────────────────────────

test.describe('«О художнице»', () => {
    test('сценарий 4: блоки по порядку, у цитаты оригинал и перевод', async ({
        page,
    }) => {
        const response = await page.goto('/ru/about');
        expect(response?.status()).toBe(200);
        await expect(page).toHaveTitle('О художнице | Jane Art');

        const headings = page.locator('main').locator('h1, h2');
        await expect(headings).toHaveText([
            'Jane',
            'История',
            'Как рождается вещь',
            'Подпись и коробка',
            'Нарисует под вас',
            'Вещи из рассказа',
        ]);

        // Внизу — «Написать Jane», ниже общий футер.
        const write = page.getByRole('region', { name: 'Написать Jane' });
        await expect(write).toBeVisible();
        const items = page.getByRole('region', { name: 'Вещи из рассказа' });
        const [itemsBox, writeBox, footerBox] = await Promise.all([
            items.boundingBox(),
            write.boundingBox(),
            footer(page).boundingBox(),
        ]);
        expect(writeBox!.y).toBeGreaterThan(itemsBox!.y);
        expect(footerBox!.y).toBeGreaterThan(writeBox!.y);

        // Цитата: кто и где сказал, оригинал на итальянском, перевод.
        const quote = page.locator('main figure').filter({
            has: page.locator('blockquote[lang="it"]'),
        });
        const first = quote.first();
        await expect(first).toContainText('Jane');
        await expect(first).toContainText('итальянский');
        await expect(first.locator('blockquote[lang="it"]')).toHaveText(
            'Creo opere d’arte che si possono indossare.'
        );
        await expect(first).toContainText(
            'Перевод: Создаю произведения искусства, которые можно носить.'
        );

        // Крупная фраза — одна на всю страницу.
        await expect(
            page.getByText('Qui ogni capo racconta la tua storia personale.')
        ).toHaveCount(1);
    });

    test('сценарий 5: обе вещи есть — две карточки', async ({ page }) => {
        await page.goto('/ru/about');
        const items = page.getByRole('region', { name: 'Вещи из рассказа' });

        await expect(items.getByRole('article')).toHaveCount(2);
        await expect(items.getByRole('heading', { level: 3 })).toHaveText([
            'Distressed T-Shirt «Guardian Cat»',
            'Longsleeve «Il Mio Mondo»',
        ]);
        await expect(
            items.getByRole('link', { name: 'Весь каталог' })
        ).toHaveAttribute('href', '/ru/shop');

        // Фото знакомства — миниатюра Guardian Cat, подпись при нём.
        // Без снимка подписи нет (ветка в коде; база общая, вещь не убираем).
        const hero = page
            .locator('header figure')
            .filter({ has: page.locator('img') });
        await expect(
            hero.getByRole('img', { name: 'Distressed T-Shirt «Guardian Cat»' })
        ).toBeVisible();
        await expect(hero.locator('figcaption')).toContainText(
            'На ней Guardian Cat'
        );
    });

    test('сценарий 6: «Написать Jane» ведёт в «Связь» и открывает её', async ({
        page,
    }) => {
        await page.goto('/ru/about');
        const buttons = page.getByRole('link', { name: 'Написать Jane' });
        await expect(buttons).toHaveCount(2);
        for (const i of [0, 1]) {
            await expect(buttons.nth(i)).toHaveAttribute(
                'href',
                '/ru/legal#contact'
            );
        }

        await buttons.first().click();
        await expect(page).toHaveURL('/ru/legal#contact');
        await expect(trigger(page, 'contact')).toHaveAttribute(
            'aria-expanded',
            'true'
        );
        await expect(trigger(page, 'contact')).toBeInViewport();
    });

    test('сценарий 6: «Свой заказ» ведёт к «Нарисует под вас»', async ({
        page,
    }) => {
        await page.goto('/ru/legal');
        const nav = page.getByRole('navigation', {
            name: 'Навигация страницы',
        });
        await expect(
            nav.getByRole('link', { name: 'Каталог' })
        ).toHaveAttribute('href', '/ru/shop');
        await expect(
            nav.getByRole('link', { name: 'Jane Art' })
        ).toHaveAttribute('href', '/ru');

        await nav.getByRole('link', { name: 'Свой заказ' }).click();
        await expect(page).toHaveURL('/ru/about#custom');
        await expect(
            page.getByRole('heading', { level: 2, name: 'Нарисует под вас' })
        ).toBeInViewport();
    });
});

// ─── футер ─────────────────────────────────────────────────────────────

test.describe('ссылки футера', () => {
    test('сценарий 7: «О художнице», «Документы», «Связь» — страницы, а не 404', async ({
        page,
    }) => {
        await page.goto('/ru');

        await footer(page).getByRole('link', { name: 'О художнице' }).click();
        await expect(page).toHaveURL('/ru/about');
        await expect(
            page.getByRole('heading', { level: 1, name: 'Jane' })
        ).toBeVisible();

        await footer(page).getByRole('link', { name: 'Документы' }).click();
        await expect(page).toHaveURL('/ru/legal');
        await expect(
            page.getByRole('heading', { level: 1, name: 'Покупка и данные' })
        ).toBeVisible();

        // «Связь» с той же страницы — раздел открывается и без перехода.
        await footer(page).getByRole('link', { name: 'Связь' }).click();
        await expect(page).toHaveURL('/ru/legal#contact');
        await expect(trigger(page, 'contact')).toHaveAttribute(
            'aria-expanded',
            'true'
        );
        await expect(trigger(page, 'contact')).toBeInViewport();
    });

    test('сценарий 7: «Связь» с другой страницы открывает раздел', async ({
        page,
    }) => {
        await page.goto('/ru/shop');
        await footer(page).getByRole('link', { name: 'Связь' }).click();
        await expect(page).toHaveURL('/ru/legal#contact');
        await expect(trigger(page, 'contact')).toHaveAttribute(
            'aria-expanded',
            'true'
        );
        await expect(trigger(page, 'contact')).toBeInViewport();
    });
});

// ─── снимки ────────────────────────────────────────────────────────────

/** Прокрутить страницу до низа и обратно: фото карточек грузятся лениво. */
async function loadLazyImages(page: Page) {
    await page.evaluate(async () => {
        const step = window.innerHeight / 2;
        for (let y = 0; y < document.body.scrollHeight; y += step) {
            window.scrollTo(0, y);
            await new Promise(resolve => setTimeout(resolve, 150));
        }
        window.scrollTo(0, 0);
    });
}

test.describe('снимки для сверки с b49, b50', () => {
    test.skip(!shotsEnabled(), 'только при E2E_SHOTS');

    for (const width of STOREFRONT_WIDTHS) {
        for (const theme of THEMES) {
            test(`«О художнице» и «Документы» — ${width}, ${theme}`, async ({
                page,
            }) => {
                await setWidth(page, width);

                await page.goto('/ru/about');
                await setTheme(page, theme);
                await loadLazyImages(page);
                await storefrontShot(page, `about-${width}-${theme}`);

                await page.goto('/ru/legal');
                await setTheme(page, theme);
                await storefrontShot(page, `legal-${width}-${theme}`);

                // С открытыми разделами — как на листе.
                for (const [id] of SECTIONS) await trigger(page, id).click();
                // Оглавление липкое: снимок всей страницы — от её верха.
                await page.evaluate(() => window.scrollTo(0, 0));
                await storefrontShot(page, `legal-open-${width}-${theme}`);
            });
        }
    }
});
