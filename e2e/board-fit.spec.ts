import { expect, test } from './fixtures';
import { type Locator, type Page } from '@playwright/test';

import { withPrisma } from './buyer-db';
import {
    createStorefront,
    deleteStaleStorefronts,
    deleteStorefront,
    type Storefront,
} from './storefront-db';
import { setTheme, setWidth } from './storefront-shots';

/**
 * Сделанные экраны витрины, доведённые до борда, гостем (задача 46).
 * Сценарии 1–4 и 6–8 из задания; профиль (сценарии 3, 5, 6) —
 * `e2e/profile.spec.ts`, панель (сценарии 1, 6, 9) — в спеках панели;
 * и там и там — блоки «задача 46».
 *
 * Значения сняты с борда по вычисленным стилям (аудит, задача 45). Высота
 * строк на борде — `normal`: у кода она совпадает, когда стоит
 * `leading-[normal]`.
 *
 * Данные — своя категория (`storefront-db.ts`); корзину и избранное гостя
 * спек кладёт прямо в базу по его куке, как `sheets.spec.ts`.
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

const GUEST_COOKIE = 'jane_guest_id';

/** Вещь из своей категории — в корзину и в избранное гостя. */
async function seedGuest(page: Page) {
    const cookie = (await page.context().cookies()).find(
        c => c.name === GUEST_COOKIE
    );
    expect(cookie, 'кука гостя').toBeDefined();
    await withPrisma(async prisma => {
        const product = await prisma.product.findFirstOrThrow({
            where: { title: shop.titles.available },
            select: { id: true },
        });
        await prisma.cartItem.create({
            data: { productId: product.id, guestId: cookie!.value },
        });
        await prisma.favorite.create({
            data: { productId: product.id, guestId: cookie!.value },
        });
    });
    await page.reload();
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

async function closeSheet(page: Page, sheet: Locator) {
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
}

const style = (l: Locator, prop: string) =>
    l.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

test.describe('сценарий 1: заголовки окон и шторок — вес 900', () => {
    for (const width of [1440, 390]) {
        test(`«Корзина», «Избранное», «Вход» — ${width}`, async ({ page }) => {
            await setWidth(page, width);
            await page.goto('/ru');
            await seedGuest(page);

            for (const which of ['Корзина', 'Избранное'] as const) {
                const sheet = await openSheet(page, which);
                await expect(
                    sheet.getByRole('heading', { name: which }),
                    which
                ).toHaveCSS('font-weight', '900');
                await closeSheet(page, sheet);
            }

            await page
                .getByRole('button', { name: 'Профиль' })
                .filter({ visible: true })
                .first()
                .click();
            const dialog = page.getByRole('dialog');
            await expect(dialog).toBeVisible();
            await expect(dialog.getByRole('heading').first()).toHaveCSS(
                'font-weight',
                '900'
            );
        });
    }
});

test.describe('сценарий 2: слоган героя', () => {
    for (const [width, size] of [
        [1440, '42px'],
        [834, '29px'],
        [390, '19px'],
    ] as const) {
        test(`${size} на ${width}, разрядка 0,16em, высота строки normal`, async ({
            page,
        }) => {
            await setWidth(page, width);
            await page.goto('/ru');
            const slogan = page.getByRole('heading', {
                level: 1,
                name: 'Arte da indossare',
            });
            await expect(slogan).toHaveCSS('font-size', size);
            await expect(slogan).toHaveCSS(
                'letter-spacing',
                `${Math.round(parseFloat(size) * 0.16 * 100) / 100}px`
            );
            await expect(slogan).toHaveCSS('line-height', 'normal');
        });
    }

    test('в тёмной теме цвет другой, чем в светлой', async ({ page }) => {
        await page.goto('/ru');
        const slogan = page.getByRole('heading', {
            level: 1,
            name: 'Arte da indossare',
        });
        const light = await style(slogan, 'color');
        await setTheme(page, 'dark');
        await expect.poll(() => style(slogan, 'color')).not.toBe(light);
    });
});

test.describe('сценарии 3 и 6: строка шторки', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('скругление 14, фото 10; цена и размер — высота строки normal', async ({
        page,
    }) => {
        await page.goto('/ru');
        await seedGuest(page);

        for (const which of ['Корзина', 'Избранное'] as const) {
            const sheet = await openSheet(page, which);
            const row = sheet.getByRole('listitem').first();
            await expect(row, `${which}: строка`).toHaveCSS(
                'border-top-left-radius',
                '14px'
            );
            await expect(
                row.locator('a[aria-hidden="true"]'),
                `${which}: фото`
            ).toHaveCSS('border-top-left-radius', '10px');
            await expect(row.getByText(/€/), `${which}: цена`).toHaveCSS(
                'line-height',
                'normal'
            );
            await expect(
                row.getByText(/^Размер/),
                `${which}: размер`
            ).toHaveCSS('line-height', 'normal');
            await closeSheet(page, sheet);
        }
    });
});

test.describe('сценарий 4: главная — счётчики и заголовок секции', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('счётчики — RushZone, 10,5 px; заголовок секции — вес 700', async ({
        page,
    }) => {
        await page.goto('/ru');
        const section = page.locator(`section#${shop.category.slug}`);
        const heading = section.getByRole('heading', { level: 2 });
        await expect(heading).toHaveCSS('font-weight', '700');

        const counters = [
            ['у заголовка секции', section.getByTestId('section-count')],
            [
                'на пилюле',
                page
                    .getByRole('navigation', { name: 'Категории' })
                    .getByRole('link', { name: new RegExp(shop.category.name) })
                    .locator('span')
                    .first(),
            ],
        ] as const;
        for (const [name, counter] of counters) {
            await expect(counter, name).toHaveCSS('font-family', /rushZone/);
            await expect(counter, name).toHaveCSS('font-size', '10.5px');
            await expect(counter, name).toHaveCSS('height', '18px');
        }
    });

    for (const [width, size] of [
        [1440, '24px'],
        [834, '20px'],
        [390, '18px'],
    ] as const) {
        test(`заголовок секции — ${size}, высота строки normal на ${width}`, async ({
            page,
        }) => {
            await setWidth(page, width);
            await page.goto('/ru');
            const heading = page
                .locator(`section#${shop.category.slug}`)
                .getByRole('heading', { level: 2 });
            await expect(heading).toHaveCSS('font-size', size);
            await expect(heading).toHaveCSS('line-height', 'normal');
        });
    }
});

test.describe('сценарий 6: высота строк как на борде', () => {
    for (const width of [1440, 390]) {
        test(`h1 каталога и 404, подпись футера, ярлыки полей — ${width}`, async ({
            page,
        }) => {
            await setWidth(page, width);

            await page.goto('/ru/shop');
            await expect(
                page.getByRole('heading', { level: 1 }),
                'h1 каталога'
            ).toHaveCSS('line-height', 'normal');
            await expect(
                page
                    .locator('footer')
                    .getByText('Каждая вещь в одном экземпляре', {
                        exact: true,
                    }),
                'подпись футера'
            ).toHaveCSS('line-height', 'normal');

            await page.goto('/ru/no-such-page-task-46');
            await expect(
                page.getByRole('heading', { level: 1 }),
                'h1 страницы 404'
            ).toHaveCSS('line-height', 'normal');

            await page.goto('/ru');
            await page
                .getByRole('button', { name: 'Профиль' })
                .filter({ visible: true })
                .first()
                .click();
            const dialog = page.getByRole('dialog');
            await expect(
                dialog.getByText('Электронная почта', { exact: true }),
                'ярлык поля'
            ).toHaveCSS('line-height', 'normal');
        });
    }
});

test.describe('сценарий 7: «О художнице»', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    const pull = (page: Page) =>
        page.locator('blockquote').filter({ hasText: 'la tua storia' });

    test('подписи кадров — 13,5 px цветом t-1', async ({ page }) => {
        await page.goto('/ru/about');
        const caption = page
            .getByRole('listitem')
            .filter({ hasText: 'Набросок карандашом' })
            .locator('span')
            .filter({ hasText: /^Набросок карандашом$/ })
            .last();
        await expect(caption).toHaveCSS('font-size', '13.5px');
        const t1 = await page.evaluate(() => {
            const probe = document.createElement('span');
            probe.style.color = 'var(--t-1)';
            document.body.append(probe);
            const color = getComputedStyle(probe).color;
            probe.remove();
            return color;
        });
        await expect(caption).toHaveCSS('color', t1);
    });

    test('фраза — RushZone и на ru, и на it; другие заголовки на it — Shantell Sans', async ({
        page,
    }) => {
        await page.goto('/ru/about');
        await expect(pull(page), 'ru').toHaveCSS('font-family', /^rushZone/);

        // Итальянского словаря ещё нет (К11): язык страницы — как у
        // `<html lang="it">`, который он поставит.
        await page.evaluate(() => {
            document.documentElement.lang = 'it';
        });
        await expect(pull(page), 'it').toHaveCSS('font-family', /^rushZone/);
        await expect(
            page.getByRole('heading', { level: 1 }),
            'заголовок страницы на it'
        ).toHaveCSS('font-family', /^shantell/);
    });
});

test.describe('сценарий 8: значок числа в шапке', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('цвет из токенов: светлая — янтарь, в тёмной меняется', async ({
        page,
    }) => {
        await page.goto('/ru');
        await seedGuest(page);

        const badges = [
            [
                'избранное',
                page
                    .getByRole('button', { name: /^Избранное, / })
                    .filter({ visible: true })
                    .locator('span'),
            ],
            [
                'корзина',
                page
                    .getByRole('button', { name: /^Корзина, / })
                    .filter({ visible: true })
                    .locator('span'),
            ],
        ] as const;

        for (const [name, badge] of badges) {
            await expect(badge, name).toHaveText('1');
            // `--acc` и `--acc-on` светлой темы.
            await expect(badge, name).toHaveCSS(
                'background-color',
                'rgb(245, 158, 11)'
            );
            await expect(badge, name).toHaveCSS('color', 'rgb(28, 25, 23)');
        }

        await setTheme(page, 'dark');
        for (const [name, badge] of badges) {
            // `--acc` тёмной темы.
            await expect(badge, `${name}, тёмная`).toHaveCSS(
                'background-color',
                'rgb(245, 165, 36)'
            );
        }
    });
});
