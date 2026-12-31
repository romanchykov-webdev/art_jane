import { expect, test } from './fixtures';
import { type Locator, type Page } from '@playwright/test';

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
 * Карточка вещи по листу `b31` — задача 44, сценарии 1–3 и 5–7 из задания
 * (сценарий 4, «кнопки у низа», — в `product-page.spec.ts`, сценарий 6
 * задачи 26).
 *
 * Ряд кнопок: «В корзину» или подпись статуса — на всю оставшуюся ширину,
 * сердце — круг 44 × 44, промежуток 8 px (`.sp-acts` на `b31`). Подъём при
 * наведении — как у карточки панели (`b40`). Высота строк категории,
 * размера и цены — `normal`, как на борде.
 *
 * Данные — своя категория из четырёх вещей (`storefront-db.ts`).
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
function card(scope: Page | Locator, title: string) {
    const page = 'page' in scope ? scope.page() : scope;
    return scope.locator('article').filter({
        has: page.getByRole('heading', { name: title, exact: true }),
    });
}

/**
 * Тень наведения — последним слоем: перед ней Tailwind ставит пустые слои
 * колец (`rgba(0, 0, 0, 0) 0px 0px 0px 0px`).
 */
const HOVER_SHADOW = /rgba\(69, 42, 8, 0\.3\) 0px 14px 38px -12px$/;
const NO_HOVER_SHADOW = /^(?!.*14px 38px -12px)/;

function openCategory(page: Page) {
    return page.goto(`/ru/shop?category=${shop.category.slug}`);
}

function heart(item: Locator) {
    return item.getByRole('button', { name: /избранно/ });
}

/** Левая часть ряда: кнопка корзины или подпись статуса. */
function left(item: Locator) {
    return item
        .getByTestId('card-status')
        .or(item.getByRole('button', { name: /^В корзин/ }));
}

async function box(l: Locator) {
    const b = await l.boundingBox();
    expect(b).not.toBeNull();
    return b!;
}

/**
 * Ряд кнопок по `b31`: левая часть от левого края ряда до сердца минус
 * 8 px, сердце — круг 44 × 44 у правого края, всё 44 в высоту.
 *
 * Все размеры — одним замером: после нажатия курсор стоит на карточке, и
 * она поднимается (200 мс) — замеры по очереди ловили бы её на ходу.
 */
async function expectBoardRow(item: Locator, label: string) {
    await expect(left(item)).toBeVisible();
    const m = await heart(item).evaluate(h => {
        const row = h.parentElement!;
        const l = [...row.children].find(c => c !== h)!;
        const r = (e: Element) => e.getBoundingClientRect();
        return {
            row: r(row),
            left: r(l),
            heart: r(h),
            radius: parseFloat(getComputedStyle(h).borderTopLeftRadius),
        };
    });
    const { row: rb, left: lb, heart: hb } = m;

    expect(hb.width, `${label}: ширина сердца`).toBeCloseTo(44, 0);
    expect(hb.height, `${label}: высота сердца`).toBeCloseTo(44, 0);
    expect(m.radius, `${label}: сердце круглое`).toBeGreaterThanOrEqual(22);

    expect(lb.height, `${label}: высота левой части`).toBeCloseTo(44, 0);
    expect(lb.x, `${label}: левая часть от края ряда`).toBeCloseTo(rb.x, 0);
    expect(hb.x - (lb.x + lb.width), `${label}: промежуток`).toBeCloseTo(8, 0);
    expect(hb.x + hb.width, `${label}: сердце у правого края`).toBeCloseTo(
        rb.x + rb.width,
        0
    );
    // Сердце и левая часть — на одной линии.
    expect(hb.y, `${label}: одна линия`).toBeCloseTo(lb.y, 0);
}

/** Цвет `--acc` в виде `rgb(…)`, как его отдаёт `getComputedStyle`. */
function accent(page: Page) {
    return page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--acc)';
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
    });
}

test.describe('сценарии 1–3: ряд кнопок как на b31', () => {
    for (const width of STOREFRONT_WIDTHS) {
        test(`четыре состояния — ${width}`, async ({ page }) => {
            await setWidth(page, width);
            await openCategory(page);

            // 1. В наличии.
            const available = card(page, shop.titles.available);
            await expect(
                available.getByRole('button', { name: 'В корзину' })
            ).toHaveAttribute('aria-pressed', 'false');
            await expectBoardRow(available, 'в наличии');

            // 2. В корзине и в избранном.
            await available.getByRole('button', { name: 'В корзину' }).click();
            await heart(available).click();
            // Курсор — прочь: у сердца под ним заливка наведения.
            await page.mouse.move(0, 0);
            const inCart = available.getByRole('button', { name: 'В корзине' });
            await expect(inCart).toHaveAttribute('aria-pressed', 'true');
            await expect(heart(available)).toHaveAttribute(
                'aria-pressed',
                'true'
            );
            await expectBoardRow(available, 'в корзине и в избранном');
            // «В корзине» — обводкой, без заливки.
            await expect(inCart).toHaveCSS('border-top-width', '1px');
            await expect(inCart).toHaveCSS(
                'background-color',
                'rgba(0, 0, 0, 0)'
            );
            // Сердце залито акцентом, значок закрашен.
            await expect(heart(available)).toHaveCSS(
                'background-color',
                await accent(page)
            );
            await expect(heart(available).locator('svg')).toHaveAttribute(
                'fill',
                'currentColor'
            );

            // 3. Продана и забронирована: подпись вместо кнопки, сердце
            // нажимается.
            for (const [title, text] of [
                [shop.titles.sold, 'Продана'],
                [shop.titles.held, /^Бронь до \d{2}:\d{2}$/],
            ] as const) {
                const item = card(page, title);
                await expect(item.getByTestId('card-status')).toHaveText(text);
                await expectBoardRow(item, String(text));

                await heart(item).click();
                await expect(heart(item)).toHaveAttribute(
                    'aria-pressed',
                    'true'
                );
                await expectBoardRow(item, `${String(text)}, в избранном`);
            }
        });
    }
});

test.describe('сценарий 5: подъём при наведении', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('мышь: карточка поднимается на 2 px и тень глубже; мышь ушла — вернулась', async ({
        page,
    }) => {
        await openCategory(page);
        const item = card(page, shop.titles.available);
        await item.scrollIntoViewIfNeeded();
        const before = await box(item);
        await expect(item).toHaveCSS('box-shadow', NO_HOVER_SHADOW);

        // Наводим на текст, а не на кнопки и не на фото-ссылку.
        await item.getByRole('heading').hover();
        await expect
            .poll(async () => (await box(item)).y - before.y)
            .toBeCloseTo(-2, 1);
        await expect(item).toHaveCSS('box-shadow', HOVER_SHADOW);
        // Стрелки на фото появляются, как и раньше.
        await item.getByTestId('card-photo').hover();
        await expect(
            item.getByRole('button', { name: 'Другая сторона' }).first()
        ).toHaveCSS('opacity', '1');

        await page.mouse.move(0, 0);
        await expect
            .poll(async () => (await box(item)).y - before.y)
            .toBeCloseTo(0, 1);
        await expect(item).toHaveCSS('box-shadow', NO_HOVER_SHADOW);
    });

    test('«уменьшить движение»: при наведении карточка на месте', async ({
        page,
    }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await openCategory(page);
        const item = card(page, shop.titles.available);
        await item.scrollIntoViewIfNeeded();
        const before = await box(item);

        await item.getByRole('heading').hover();
        // Тень наведения появилась — значит, наведение сработало.
        await expect(item).toHaveCSS('box-shadow', HOVER_SHADOW);
        expect((await box(item)).y).toBeCloseTo(before.y, 1);
    });

    test.describe('сенсорный экран', () => {
        test.use({
            hasTouch: true,
            isMobile: true,
            viewport: { width: 390, height: 844 },
        });

        test('касание не поднимает карточку', async ({ page }) => {
            await openCategory(page);
            expect(
                await page.evaluate(() => matchMedia('(hover: hover)').matches)
            ).toBe(false);

            const item = card(page, shop.titles.available);
            const title = item.getByRole('heading');
            await title.scrollIntoViewIfNeeded();
            const before = await box(item);

            await title.tap();
            // Переход — 200 мс: подождать дольше и убедиться, что ничего
            // не сдвинулось.
            await page.waitForTimeout(400);
            expect((await box(item)).y).toBeCloseTo(before.y, 1);
            await expect(item).toHaveCSS('box-shadow', NO_HOVER_SHADOW);
        });
    });
});

test.describe('сценарий 6: высота строк как на b31', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('категория, размер и цена — normal; цена на одной нижней линии с размером', async ({
        page,
    }) => {
        await openCategory(page);
        const item = card(page, shop.titles.available);

        const category = item.getByText(shop.category.name, { exact: true });
        const size = item.getByText(/^Размер/);
        const price = item.getByText(/€/);

        for (const [name, l] of [
            ['категория', category],
            ['размер', size],
            ['цена', price],
        ] as const) {
            await expect(l, name).toHaveCSS('line-height', 'normal');
        }

        // Нижняя линия — низ строки, как на борде (ряд прижат книзу,
        // `align-items: flex-end`). Базовые линии при этом расходятся на
        // ≈2 px: у Inter низ букв стоит над низом строки на 0,24 кегля, а
        // кегли 19 и 12 — так же и на `b31`.
        const [pb, sb] = [await box(price), await box(size)];
        expect(
            Math.abs(pb.y + pb.height - (sb.y + sb.height)),
            'низ строки цены и размера'
        ).toBeLessThanOrEqual(1);
        // Строки — высотой `normal` у Inter (≈1,21 кегля), а не 1,5.
        expect(pb.height, 'высота строки цены').toBeLessThan(19 * 1.3);
        expect(sb.height, 'высота строки размера').toBeLessThan(12 * 1.3);
    });
});

test.describe('сценарий 7: везде, где есть карточка', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    async function expectBoardCard(page: Page, item: Locator, label: string) {
        await item.scrollIntoViewIfNeeded();
        await expectBoardRow(item, label);
        await expect(item.getByRole('heading')).toBeVisible();

        const before = await box(item);
        await item.getByRole('heading').hover();
        await expect
            .poll(async () => (await box(item)).y - before.y, label)
            .toBeCloseTo(-2, 1);
        await page.mouse.move(0, 0);
    }

    test('главная, каталог, «Похожие вещи», «О художнице»', async ({
        page,
    }) => {
        await page.goto('/ru');
        await expectBoardCard(
            page,
            card(
                page.locator(`section#${shop.category.slug}`),
                shop.titles.held
            ),
            'главная'
        );

        await openCategory(page);
        await expectBoardCard(page, card(page, shop.titles.sold), 'каталог');

        await page.goto(`/ru/product/${shop.slugs.sold}`);
        await expectBoardCard(
            page,
            card(page.locator('#similar'), shop.titles.available),
            '«Похожие вещи»'
        );

        await page.goto('/ru/about');
        await expectBoardCard(
            page,
            page
                .getByRole('region', { name: 'Вещи из рассказа' })
                .getByRole('article')
                .first(),
            '«О художнице»'
        );
    });
});

test.describe('снимки для сверки с b31 и b40', () => {
    test.skip(!shotsEnabled(), 'только при E2E_SHOTS');

    test('четыре состояния и наведение — 1440, 834, 390, обе темы', async ({
        page,
    }) => {
        test.setTimeout(240_000);

        for (const width of STOREFRONT_WIDTHS) {
            await setWidth(page, width);
            await openCategory(page);

            // Третье состояние — в корзине и в избранном — на вещи в
            // продаже; после снимков убрать, чтобы ширины не мешали.
            const available = card(page, shop.titles.available);
            await available.getByRole('button', { name: 'В корзину' }).click();
            await heart(available).click();
            // Тосты «в корзине» и «в избранном» закрыли бы ряд кнопок.
            await page.mouse.move(0, 0);
            await expect(
                page.locator('[data-sonner-toast]:not([data-removed="true"])')
            ).toHaveCount(0, { timeout: 15_000 });

            const sold = card(page, shop.titles.sold);
            for (const theme of THEMES) {
                await setTheme(page, theme);
                await storefrontShot(page, `card-${width}-${theme}`);
                if (width >= 834) {
                    // Наведение — снимок окна: снимок элемента обрезал бы тень.
                    await sold.scrollIntoViewIfNeeded();
                    await sold.getByRole('heading').hover();
                    await storefrontShot(page, `card-hover-${width}-${theme}`, {
                        full: false,
                    });
                    await page.mouse.move(0, 0);
                }
            }
            await setTheme(page, 'light');

            await available.getByRole('button', { name: 'В корзине' }).click();
            await heart(available).click();
        }
    });
});
