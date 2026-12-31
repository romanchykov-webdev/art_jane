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
 * Страница товара гостем — задача 26, сценарии 1–6 из задания; чистая
 * логика плашки — `src/lib/product-page-actions.test.ts`.
 *
 * Данные — своя категория из четырёх вещей (`storefront-db.ts`): в продаже,
 * продана, живая бронь и истёкшая. «Похожие вещи» сначала берутся из той
 * же категории — у проданной первой окажется вещь «в продаже» этой
 * категории.
 */

let shop: Storefront;

test.beforeAll(async () => {
    await deleteStaleStorefronts();
    shop = await createStorefront();
});

test.afterAll(async () => {
    if (shop) await deleteStorefront(shop.category.slug);
});

function openProduct(page: Page, slug: string) {
    return page.goto(`/ru/product/${slug}`);
}

/** Правая колонка: название, цена, характеристики, кнопки или плашка. */
function info(page: Page) {
    return page.getByTestId('product-info');
}

async function expectHeartWorks(scope: Locator) {
    const heart = scope.getByRole('button', { name: 'В избранное' });
    await expect(heart).toHaveAttribute('aria-pressed', 'false');
    await heart.click();
    await expect(
        scope.getByRole('button', { name: 'Убрать из избранного' })
    ).toHaveAttribute('aria-pressed', 'true');
}

test.describe('страница товара', () => {
    test('сценарий 1: в наличии — «В корзину» кладёт и убирает, сердце нажимается', async ({
        page,
    }) => {
        await openProduct(page, shop.slugs.available);
        const scope = info(page);

        const add = scope.getByRole('button', { name: 'В корзину' });
        await expect(add).toHaveAttribute('aria-pressed', 'false');
        await add.click();

        const inCart = scope.getByRole('button', { name: 'В корзине' });
        await expect(inCart).toHaveAttribute('aria-pressed', 'true');
        await inCart.click();
        await expect(
            scope.getByRole('button', { name: 'В корзину' })
        ).toHaveAttribute('aria-pressed', 'false');

        await expectHeartWorks(scope);
        await expect(page.getByTestId('product-badge')).toHaveCount(0);
    });

    test('сценарий 2: продана — плашка вместо кнопки, бейдж красный, сердце нажимается', async ({
        page,
    }) => {
        await openProduct(page, shop.slugs.sold);
        const scope = info(page);

        await expect(scope.getByRole('button', { name: /корзин/ })).toHaveCount(
            0
        );
        await expect(scope.getByTestId('product-gone')).toContainText(
            'Эта вещь продана.'
        );
        await expect(
            scope.getByRole('link', { name: 'Посмотреть похожие вещи' })
        ).toBeVisible();

        const badge = page.getByTestId('product-badge');
        await expect(badge).toHaveText('Продана');
        await expect(badge).toHaveClass(/pr-badge--sold/);

        await expectHeartWorks(scope);
    });

    test('сценарий 3: «Посмотреть похожие вещи» прокручивает к похожим той же категории', async ({
        page,
    }) => {
        await openProduct(page, shop.slugs.sold);

        const similar = page.locator('#similar');
        await expect(
            similar.getByRole('heading', { name: 'Похожие вещи' })
        ).toBeAttached();
        // Сначала — та же категория: единственная её вещь в продаже.
        await expect(
            similar.getByRole('heading', {
                name: shop.titles.available,
                exact: true,
            })
        ).toBeAttached();
        await expect(similar).not.toBeInViewport();

        await info(page)
            .getByRole('link', { name: 'Посмотреть похожие вещи' })
            .click();
        await expect(similar).toBeInViewport();
    });

    test('сценарий 4: забронирована — плашка о брони, бейдж янтарный, сердце нажимается', async ({
        page,
    }) => {
        await openProduct(page, shop.slugs.held);
        const scope = info(page);

        await expect(scope.getByRole('button', { name: /корзин/ })).toHaveCount(
            0
        );
        await expect(scope.getByTestId('product-gone')).toContainText(
            'Вещь забронирована другим покупателем.'
        );
        await expect(
            scope.getByRole('link', { name: 'Посмотреть похожие вещи' })
        ).toHaveCount(0);

        const badge = page.getByTestId('product-badge');
        await expect(badge).toHaveText('Забронирована');
        await expect(badge).toHaveClass(/pr-badge--hold/);

        await expectHeartWorks(scope);
    });

    test('сценарий 5: ни одной английской подписи статуса', async ({
        page,
    }) => {
        for (const slug of [
            shop.slugs.available,
            shop.slugs.sold,
            shop.slugs.held,
        ]) {
            await openProduct(page, slug);
            await expect(info(page)).toBeVisible();
            // `innerText` — только видимый текст: без данных в скриптах
            // страницы, где статус `RESERVED` лежит законно. Регистр не
            // важен: подписи пишутся заглавными через CSS.
            const text = await page.locator('body').innerText();
            expect(text, slug).not.toMatch(
                /sold out|reserved|\bsize\b|complete the look|description is temporarily|\bphoto\b|\bswipe\b/i
            );
            await expect(info(page)).toContainText('Единственный экземпляр');
        }
    });
});

test.describe('сценарий 6: кнопки карточки', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('в ряду каталога кнопки на одной высоте у низа карточки, сердце — круг 44, корзина на остальное', async ({
        page,
    }) => {
        await page.goto(`/ru/shop?category=${shop.category.slug}`);

        const rows = new Map<number, Card[]>();
        for (const article of await page.locator('article').all()) {
            const card = await measure(article);
            const key = Math.round(card.article.y);
            rows.set(key, [...(rows.get(key) ?? []), card]);
        }
        const row = [...rows.values()].find(cards => cards.length === 3);
        expect(row, 'нет ряда из трёх карточек').toBeDefined();
        const cards = row!;

        // Ряд нарочно разный: одно название в строку, другое в три.
        const lines = cards.map(c => Math.round(c.title.height / c.lineHeight));
        expect(Math.min(...lines)).toBe(1);
        expect(Math.max(...lines)).toBeGreaterThanOrEqual(3);

        const bottom = cards[0]!.article.y + cards[0]!.article.height;
        for (const c of cards) {
            const label = c.titleText;
            // Карточка тянется на высоту ячейки сетки.
            expect(c.article.y + c.article.height, label).toBeCloseTo(
                bottom,
                0
            );
            // Низ кнопок у всех на одной высоте — у низа карточки.
            const heartBottom = c.heart.y + c.heart.height;
            expect(bottom - heartBottom, label).toBeLessThanOrEqual(15);
            expect(
                Math.abs(
                    heartBottom - (cards[0]!.heart.y + cards[0]!.heart.height)
                ),
                label
            ).toBeLessThanOrEqual(1);
            // Решение 31 декабря (задача 44): сердце — круг 44 × 44,
            // корзина (или подпись статуса) — на всё остальное, через 8 px.
            expect(c.heart.width, label).toBeCloseTo(44, 0);
            expect(c.heart.x - (c.left.x + c.left.width), label).toBeCloseTo(
                8,
                0
            );
            expect(c.left.width, label).toBeGreaterThan(c.heart.width * 2);
        }
    });
});

interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}

interface Card {
    titleText: string;
    article: Box;
    title: Box;
    lineHeight: number;
    left: Box;
    heart: Box;
}

async function measure(article: Locator): Promise<Card> {
    const title = article.getByRole('heading');
    const left = article
        .getByTestId('card-status')
        .or(article.getByRole('button', { name: /^В корзин/ }));
    const heart = article.getByRole('button', { name: /избранно/ });

    const box = async (l: Locator) => {
        const b = await l.boundingBox();
        expect(b).not.toBeNull();
        return b!;
    };

    return {
        titleText: (await title.textContent()) ?? '',
        article: await box(article),
        title: await box(title),
        lineHeight: await title.evaluate(el =>
            parseFloat(getComputedStyle(el).lineHeight)
        ),
        left: await box(left),
        heart: await box(heart),
    };
}

test.describe('снимки для сверки с b29, b30', () => {
    test.skip(!shotsEnabled(), 'только при E2E_SHOTS');

    test('три состояния — 1440, 834, 390, обе темы', async ({ page }) => {
        test.setTimeout(300_000);

        const states = [
            ['available', shop.slugs.available],
            ['sold', shop.slugs.sold],
            ['held', shop.slugs.held],
        ] as const;

        for (const width of STOREFRONT_WIDTHS) {
            await setWidth(page, width);
            for (const [name, slug] of states) {
                await openProduct(page, slug);
                for (const theme of THEMES) {
                    await setTheme(page, theme);
                    await storefrontShot(
                        page,
                        `product-${name}-${width}-${theme}`
                    );
                }
            }
            await page.goto(`/ru/shop?category=${shop.category.slug}`);
            await storefrontShot(page, `cards-${width}`);
        }
    });
});
