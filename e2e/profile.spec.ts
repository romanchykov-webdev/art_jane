import {
    expect,
    test,
    type APIRequestContext,
    type Locator,
    type Page,
} from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';

import { PHOTOS } from '../prisma/seed-data';
import { deleteUsersByEmail, withPrisma } from './buyer-db';
import { newBuyerEmail } from './buyer-user';
import { STOREFRONT_SLUG_PREFIX } from './storefront-db';
import {
    setTheme,
    setWidth,
    shotsEnabled,
    STOREFRONT_WIDTHS,
    storefrontShot,
    THEMES,
} from './storefront-shots';

/**
 * Профиль (задача 30, листы `b35`, `b36`). Сценарии 2–8 — из задания,
 * утверждены владельцем 17 декабря; сценарий 1 (итог) — юнит-тест
 * `src/lib/cart-total.test.ts`, здесь итог сверяется на экране.
 *
 * **Свой покупатель, а не общий `buyer`** (решение владельца 17 декабря):
 * сценарий 6 нажимает «Выйти» и гасит сессию, а пустым вкладкам
 * (сценарий 5) нужны пустые избранное и корзина — у общего покупателя их
 * меняют соседние спеки. Покупатель — `e2e-…@example.test`, уборка — по
 * точному адресу, как в `auth-dialog.spec.ts`; проект Playwright
 * `profile` идёт после `setup`, чтобы тот не снёс покупателя посреди
 * прогона.
 *
 * Вещи — своя категория `e2e-…`: две в продаже, проданная и
 * забронированная. Избранное и корзина ставятся прямо в базу перед
 * каждым тестом, профиль читает их при загрузке. Тесты файла идут по
 * порядку в одном процессе; выход — последним.
 */

test.describe.configure({ timeout: 60_000 });

const PROFILE_STATE = 'playwright/.auth/profile.json';

const buyer = {
    email: newBuyerEmail(randomUUID()),
    password: randomBytes(18).toString('base64url'),
    name: 'E2E Profile',
};

const id = randomBytes(3).toString('hex');
const categorySlug = `${STOREFRONT_SLUG_PREFIX}${id}`;
const titles = {
    first: `E2E ${id} Лонгслив`,
    second: `E2E ${id} Футболка`,
    sold: `E2E ${id} Продана`,
    held: `E2E ${id} Бронь`,
} as const;
type Item = keyof typeof titles;

let userId = '';
const productIds = {} as Record<Item, string>;

/**
 * Номера заказов спека — свои, по ним же уборка: `JA-E2E<id>-NNN`. Вид
 * номера проверяют юнит-тесты (`order-number*.test.ts`), здесь — что
 * карточка показывает номер из базы.
 */
const orderPrefix = `JA-E2E${id}-`;

async function signUp(api: APIRequestContext, origin: string) {
    // Лимит better-auth — три запроса за 10 секунд на путь, и его делят
    // все спеки прогона (см. `auth-dialog.spec.ts`): на 429 ждём и снова.
    for (let attempt = 1; attempt <= 4; attempt++) {
        const response = await api.post('/api/auth/sign-up/email', {
            data: buyer,
            headers: { origin },
        });
        if (response.status() === 429) {
            const seconds = Number(response.headers()['x-retry-after'] ?? 10);
            await new Promise(done => setTimeout(done, seconds * 1000 + 250));
            continue;
        }
        expect(response.ok(), await response.text()).toBe(true);
        return;
    }
    throw new Error('лимит better-auth не отпустил регистрацию');
}

test.beforeAll(async ({ playwright, baseURL }) => {
    // Пустое состояние явно: иначе контекст возьмёт `storageState` из
    // `test.use` ниже, а файла ещё нет — его пишет этот же хук.
    const api = await playwright.request.newContext({
        baseURL: baseURL!,
        storageState: { cookies: [], origins: [] },
    });
    try {
        await signUp(api, baseURL!);
        await api.storageState({ path: PROFILE_STATE });
    } finally {
        await api.dispose();
    }

    await withPrisma(async prisma => {
        const user = await prisma.user.findUniqueOrThrow({
            where: { email: buyer.email },
        });
        userId = user.id;

        const category = await prisma.category.create({
            data: { slug: categorySlug, name: `E2E ${id}` },
        });
        const base = {
            description: 'Вещь для e2e-теста профиля.',
            thumbnailFront: PHOTOS.woman.front,
            thumbnailBack: PHOTOS.woman.back,
            gallery: [PHOTOS.woman.front, PHOTOS.woman.back],
            sequenceFolder: 'sequence',
            categoryId: category.id,
        };
        const rows: Record<
            Item,
            {
                price: number;
                size: string;
                status: 'AVAILABLE' | 'SOLD' | 'RESERVED';
            }
        > = {
            first: { price: 15000, size: 'M (Unisex)', status: 'AVAILABLE' },
            second: { price: 12500, size: 'L (Oversize)', status: 'AVAILABLE' },
            sold: { price: 12500, size: 'L (Oversize)', status: 'SOLD' },
            held: { price: 15000, size: 'M (Unisex)', status: 'RESERVED' },
        };
        for (const key of Object.keys(rows) as Item[]) {
            const product = await prisma.product.create({
                data: {
                    ...base,
                    ...rows[key],
                    title: titles[key],
                    slug: `${categorySlug}-${key}`,
                    ...(key === 'held'
                        ? {
                              reservedUntil: new Date(
                                  Date.now() + 2 * 60 * 60 * 1000
                              ),
                          }
                        : {}),
                },
            });
            productIds[key] = product.id;
        }
    });
});

test.afterAll(async () => {
    // Заказы — первыми: при удалении пользователя они остались бы без
    // владельца (`onDelete: SetNull`), а их строки держат вещи без каскада.
    await withPrisma(prisma =>
        prisma.order.deleteMany({
            where: { number: { startsWith: orderPrefix } },
        })
    );
    await deleteUsersByEmail([buyer.email]);
    await withPrisma(async prisma => {
        await prisma.product.deleteMany({
            where: { category: { slug: categorySlug } },
        });
        await prisma.category.deleteMany({ where: { slug: categorySlug } });
    });
});

test.use({ storageState: PROFILE_STATE });

/** Избранное и корзина покупателя — прямо в базе, до загрузки профиля. */
async function setShop(
    { favorites, cart }: { favorites: Item[]; cart: Item[] },
    image: string | null = null
) {
    await withPrisma(async prisma => {
        await prisma.order.deleteMany({ where: { userId } });
        await prisma.favorite.deleteMany({ where: { userId } });
        await prisma.cartItem.deleteMany({ where: { userId } });
        await prisma.user.update({ where: { id: userId }, data: { image } });
        // По одной, с шагом во времени: порядок строк твёрдый.
        for (const [i, key] of favorites.entries()) {
            await prisma.favorite.create({
                data: {
                    userId,
                    productId: productIds[key],
                    createdAt: new Date(
                        Date.now() - (favorites.length - i) * 1000
                    ),
                },
            });
        }
        for (const [i, key] of cart.entries()) {
            await prisma.cartItem.create({
                data: {
                    userId,
                    productId: productIds[key],
                    createdAt: new Date(Date.now() - (cart.length - i) * 1000),
                },
            });
        }
    });
}

async function openProfile(page: Page) {
    await page.goto('/ru/profile');
    await expect(page).toHaveURL('/ru/profile');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        buyer.name
    );
}

function tab(page: Page, name: 'Избранное' | 'Корзина' | 'Заказы') {
    return page.getByRole('tab', { name: new RegExp(`^${name}`) });
}

/** Число в пилюле вкладки (`b35`, `.pf-n`). */
function tabCount(page: Page, name: 'Избранное' | 'Корзина' | 'Заказы') {
    return tab(page, name).getByTestId('tab-count');
}

function row(panel: Locator, item: Item) {
    return panel.locator('li').filter({
        has: panel.page().getByText(titles[item], { exact: true }),
    });
}

/** Видимые тосты: уходящий остаётся в DOM с `data-removed="true"`. */
function toast(page: Page): Locator {
    return page.locator('[data-sonner-toast]:not([data-removed="true"])');
}

test('сценарий 2: без снимка — значок человека, со снимком — снимок', async ({
    page,
}) => {
    await setShop({ favorites: [], cart: [] });
    await openProfile(page);

    const avatar = page.getByTestId('profile-avatar');
    await expect(avatar).toHaveAttribute('data-avatar', 'icon');
    await expect(avatar.locator('svg')).toBeVisible();
    await expect(avatar.getByRole('img')).toHaveCount(0);

    await setShop({ favorites: [], cart: [] }, PHOTOS.cat.front);
    await openProfile(page);

    await expect(avatar).toHaveAttribute('data-avatar', 'image');
    await expect(avatar.getByRole('img', { name: buyer.name })).toBeVisible();
});

test('сценарий 3: счётчики вкладок и итог меняются сразу', async ({ page }) => {
    await setShop({
        favorites: ['first', 'sold', 'held'],
        cart: ['first', 'second'],
    });
    await openProfile(page);

    await expect(tabCount(page, 'Избранное')).toHaveText('3');
    await expect(tabCount(page, 'Корзина')).toHaveText('2');
    await expect(tabCount(page, 'Заказы')).toHaveText('0');

    // Избранное: строка шторки, проданная и бронь — бейджем статуса.
    const favorites = page.getByRole('tabpanel');
    await expect(row(favorites, 'sold')).toContainText('Продана');
    await expect(row(favorites, 'held')).toContainText('Забронирована');
    await expect(
        row(favorites, 'first').getByRole('button', { name: /^В корзин/ })
    ).toBeVisible();

    await row(favorites, 'sold')
        .getByRole('button', { name: 'Убрать из избранного' })
        .click();
    await expect(tabCount(page, 'Избранное')).toHaveText('2');
    await expect(row(favorites, 'sold')).toHaveCount(0);
    await expect(
        toast(page).filter({ hasText: 'Убрали из избранного' })
    ).toBeVisible();

    await tab(page, 'Корзина').click();
    const cart = page.getByRole('tabpanel');
    await expect(cart.getByTestId('cart-total')).toHaveText('275 €');

    await row(cart, 'second')
        .getByRole('button', { name: 'Убрать из корзины' })
        .click();
    await expect(tabCount(page, 'Корзина')).toHaveText('1');
    await expect(cart.getByTestId('cart-total')).toHaveText('150 €');
    await expect(
        toast(page).filter({ hasText: 'Убрали из корзины' })
    ).toBeVisible();

    // Без перезагрузки — и после неё то же: удаление дошло до базы.
    await openProfile(page);
    await expect(tabCount(page, 'Избранное')).toHaveText('2');
    await expect(tabCount(page, 'Корзина')).toHaveText('1');
});

test('сценарий 4: итог и «Оформить заказ» — только в корзине', async ({
    page,
}) => {
    await setShop({ favorites: ['first', 'second'], cart: ['first'] });
    await openProfile(page);

    const favorites = page.getByRole('tabpanel');
    await expect(row(favorites, 'first')).toBeVisible();
    await expect(
        page.getByRole('link', { name: 'Оформить заказ' })
    ).toHaveCount(0);
    await expect(favorites.getByTestId('cart-total')).toHaveCount(0);

    await tab(page, 'Корзина').click();
    const cart = page.getByRole('tabpanel');
    await expect(cart).toContainText('Итого');
    await expect(cart.getByTestId('cart-total')).toHaveText('150 €');

    const checkout = cart.getByRole('link', { name: 'Оформить заказ' });
    await expect(checkout).toHaveAttribute('href', '/ru/checkout');
    await checkout.click();
    await expect(page).toHaveURL('/ru/checkout');
});

const EMPTY = {
    Избранное:
        'В избранном пока пусто. Отмечайте вещи сердцем — они соберутся здесь и дождутся решения.',
    Корзина:
        'Корзина пуста. Каждая вещь у нас в единственном экземпляре — выбирайте не спеша.',
    Заказы: 'Заказов пока нет. Когда оформите первый, он появится здесь — со статусом, адресом и суммой.',
} as const;

test('сценарий 5: пустая вкладка — свой текст и «В каталог»', async ({
    page,
}) => {
    await setShop({ favorites: [], cart: [] });

    for (const name of Object.keys(EMPTY) as (keyof typeof EMPTY)[]) {
        await openProfile(page);
        await tab(page, name).click();
        const panel = page.getByRole('tabpanel');
        await expect(panel).toContainText(EMPTY[name]);

        const toCatalog = panel.getByRole('link', { name: 'В каталог' });
        await expect(toCatalog).toHaveAttribute('href', '/ru/shop');
        await toCatalog.click();
        await expect(page).toHaveURL('/ru/shop');
    }
});

// ── Вкладка «Заказы» (задача 31, лист `b37`) ─────────────────────────────

const MINUTE = 60_000;

/** Снимок доставки — как его пишет `checkout.ts`. */
const SHIPPING = {
    customerEmail: 'anna@example.test',
    customerName: 'Anna Rossi',
    customerPhone: '+393201234567',
    shippingStreet: 'Via Roma 12, App. 4',
    shippingPostalCode: '20121',
    shippingCity: 'Milano',
    shippingState: 'Lombardia',
    shippingCountry: 'Italia',
} as const;

type OrderRow = {
    n: number;
    status: 'PENDING' | 'PAID' | 'SHIPPED' | 'CANCELLED';
    createdAt: Date;
    /** Для отменённого — момент отмены. */
    updatedAt?: Date;
    items: Item[];
    /** Снимок суммы; без него — сумма вещей. */
    totalAmount?: number;
};

const orderNo = (n: number) => `${orderPrefix}${String(n).padStart(3, '0')}`;

const PRICES: Record<Item, number> = {
    first: 15000,
    second: 12500,
    sold: 12500,
    held: 15000,
};

/** Заказы покупателя — прямо в базу, как избранное и корзина. */
async function setOrders(rows: OrderRow[]) {
    await setShop({ favorites: [], cart: [] });
    await withPrisma(async prisma => {
        for (const row of rows) {
            const total = row.items.reduce((sum, i) => sum + PRICES[i], 0);
            await prisma.order.create({
                data: {
                    ...SHIPPING,
                    number: orderNo(row.n),
                    userId,
                    status: row.status,
                    createdAt: row.createdAt,
                    updatedAt: row.updatedAt ?? row.createdAt,
                    expiresAt: new Date(row.createdAt.getTime() + 40 * MINUTE),
                    totalAmount: row.totalAmount ?? total,
                    items: {
                        create: row.items.map(i => ({
                            productId: productIds[i],
                            priceAtOrder: PRICES[i],
                            titleAtOrder: titles[i],
                        })),
                    },
                },
            });
        }
    });
}

function orderCard(page: Page, n: number) {
    return page
        .getByTestId('order-card')
        .filter({ has: page.getByText(orderNo(n), { exact: true }) });
}

async function openOrders(page: Page) {
    await openProfile(page);
    await tab(page, 'Заказы').click();
}

test('заказы, сценарий 5: номер, дата по-русски, статус, доставка, итог из снимка', async ({
    page,
}) => {
    await setOrders([
        {
            n: 1,
            status: 'PAID',
            createdAt: new Date('2026-09-24T10:00:00Z'),
            items: ['first', 'second'],
            // Нарочно не сумма вещей (275 €): карточка показывает то, что
            // заплачено, а не пересчёт (решение 8 октября).
            totalAmount: 30000,
        },
        {
            n: 2,
            status: 'SHIPPED',
            createdAt: new Date('2026-09-11T10:00:00Z'),
            items: ['second'],
        },
    ]);
    await openOrders(page);
    await expect(tabCount(page, 'Заказы')).toHaveText('2');

    const paid = orderCard(page, 1);
    await expect(paid).toContainText('24 сентября 2026');
    await expect(paid).not.toContainText('г.');
    await expect(paid.getByTestId('order-status')).toHaveText(
        'Готовим к отправке'
    );
    await expect(paid).toContainText('Anna Rossi · +39 320 123 4567');
    await expect(paid).toContainText('Via Roma 12, App. 4');
    await expect(paid).toContainText('20121 Milano, Lombardia · Italia');
    await expect(paid.getByTestId('order-total')).toHaveText('300 €');
    await expect(paid.getByText(titles.first)).toBeVisible();
    await expect(paid.getByText(titles.second)).toBeVisible();
    await expect(paid.getByRole('link', { name: 'Оплатить' })).toHaveCount(0);

    await expect(orderCard(page, 2).getByTestId('order-status')).toHaveText(
        'Отправлен'
    );
});

test('заказы, сценарий 4: отменён раньше 32 минут — «Отменён», позже — «Бронь истекла»', async ({
    page,
}) => {
    const short = new Date('2026-09-07T10:00:00Z');
    const long = new Date('2026-09-03T10:00:00Z');
    await setOrders([
        {
            n: 1,
            status: 'CANCELLED',
            createdAt: short,
            updatedAt: new Date(short.getTime() + 5 * MINUTE),
            items: ['first'],
        },
        {
            n: 2,
            status: 'CANCELLED',
            createdAt: long,
            updatedAt: new Date(long.getTime() + 32 * MINUTE),
            items: ['second'],
        },
    ]);
    await openOrders(page);

    await expect(orderCard(page, 1).getByTestId('order-status')).toHaveText(
        'Отменён'
    );
    await expect(orderCard(page, 2).getByTestId('order-status')).toHaveText(
        'Бронь истекла'
    );
});

test('заказы, сценарий 6: минуты и «Оплатить»; срок прошёл — кнопки и минут нет', async ({
    page,
}) => {
    // Часы страницы — под управлением теста: таймер карточки идёт по ним.
    await page.clock.install();
    const now = Date.now();
    await setOrders([
        // 14 минут 20 секунд назад: до конца сессии Stripe (32 минуты) —
        // 17 минут 40 секунд, неполная минута считается целой — «18». Запас
        // на прогон — 40 секунд.
        {
            n: 1,
            status: 'PENDING',
            createdAt: new Date(now - 14 * MINUTE - 20_000),
            items: ['first'],
        },
        // Сессия кончилась, а заказ ещё PENDING: вебхук не дошёл.
        {
            n: 2,
            status: 'PENDING',
            createdAt: new Date(now - 50 * MINUTE),
            items: ['second'],
        },
    ]);
    await openOrders(page);

    const live = orderCard(page, 1);
    await expect(live.getByTestId('order-status')).toHaveText('Ожидает оплаты');
    await expect(live).toContainText('Бронь снимется через 18 минут');
    const pay = live.getByRole('link', { name: 'Оплатить' });
    await expect(pay).toHaveAttribute('href', '/ru/checkout');

    const stale = orderCard(page, 2);
    await expect(stale.getByTestId('order-status')).toHaveText('Бронь истекла');
    await expect(stale.getByRole('link', { name: 'Оплатить' })).toHaveCount(0);
    await expect(stale).not.toContainText('минут');

    // Без перезагрузки: срок вышел — карточка сама становится «Бронь истекла».
    await page.clock.fastForward('20:00');
    await expect(live.getByTestId('order-status')).toHaveText('Бронь истекла');
    await expect(live.getByRole('link', { name: 'Оплатить' })).toHaveCount(0);
    await expect(live).not.toContainText('минут');

    // Ход в живую сессию — та же корзина и /checkout (сверено с
    // `collectPendingOrders`); здесь — что кнопка ведёт на оформление.
    await setOrders([
        {
            n: 3,
            status: 'PENDING',
            createdAt: new Date(Date.now() - 5 * MINUTE),
            items: ['first'],
        },
    ]);
    await openOrders(page);
    await orderCard(page, 3).getByRole('link', { name: 'Оплатить' }).click();
    await expect(page).toHaveURL('/ru/checkout');
});

test('сценарий 7: на 390 плавающие кнопки не закрывают кнопки профиля', async ({
    page,
}) => {
    await setShop({
        favorites: ['first', 'sold', 'held', 'second'],
        cart: ['first', 'second'],
    });
    await setWidth(page, 390);
    await openProfile(page);

    for (const name of ['Избранное', 'Корзина'] as const) {
        await tab(page, name).click();
        await page.evaluate(() =>
            window.scrollTo({
                top: document.body.scrollHeight,
                behavior: 'instant',
            })
        );
        await page.waitForTimeout(400);

        const overlaps = await page.evaluate(() => {
            const fabs = [
                ...document.querySelectorAll<HTMLElement>(
                    'button[aria-label^="Избранное,"], button[aria-label^="Корзина,"]'
                ),
            ].map(fab => fab.getBoundingClientRect());
            if (fabs.length < 2) return ['кнопок на телефоне не две'];

            const hit = (a: DOMRect, b: DOMRect) =>
                a.left < b.right &&
                b.left < a.right &&
                a.top < b.bottom &&
                b.top < a.bottom;

            return [
                ...document.querySelectorAll<HTMLElement>(
                    'main button, main a, main [role="tab"]'
                ),
            ]
                .filter(el => el.offsetParent !== null)
                .filter(el => {
                    const r = el.getBoundingClientRect();
                    return (
                        r.bottom > 0 &&
                        r.top < window.innerHeight &&
                        fabs.some(fab => hit(r, fab))
                    );
                })
                .map(el => el.getAttribute('aria-label') ?? el.textContent);
        });
        expect(overlaps, name).toEqual([]);
    }
});

test('сценарий 8: на странице один <main>', async ({ page }) => {
    await setShop({ favorites: [], cart: [] });
    await openProfile(page);
    await expect(page.locator('main')).toHaveCount(1);
});

test('снимки: избранное, корзина, пустые — три ширины, обе темы', async ({
    page,
}) => {
    test.skip(!shotsEnabled(), 'только при E2E_SHOTS');

    const all = async (name: string) => {
        for (const width of STOREFRONT_WIDTHS) {
            await setWidth(page, width);
            for (const theme of THEMES) {
                await setTheme(page, theme);
                await storefrontShot(page, `profile-${name}-${width}-${theme}`);
            }
        }
        await setTheme(page, 'light');
        await setWidth(page, 1440);
    };

    await setShop({
        favorites: ['first', 'sold', 'held', 'second'],
        cart: ['first', 'second'],
    });
    await openProfile(page);
    await all('favorites');
    await tab(page, 'Корзина').click();
    await all('cart');

    await setShop({ favorites: [], cart: [] });
    for (const name of ['Избранное', 'Корзина', 'Заказы'] as const) {
        await openProfile(page);
        await tab(page, name).click();
        await all(`empty-${name}`);
    }

    // Заказы (`b37`): все статусы карточки, один — из двух вещей.
    const now = Date.now();
    const at = (iso: string) => new Date(iso);
    await setOrders([
        {
            n: 41,
            status: 'PENDING',
            createdAt: new Date(now - 14 * MINUTE - 20_000),
            items: ['first'],
        },
        {
            n: 18,
            status: 'PAID',
            createdAt: at('2026-09-24T10:00:00Z'),
            items: ['first', 'second'],
        },
        {
            n: 7,
            status: 'SHIPPED',
            createdAt: at('2026-09-11T10:00:00Z'),
            items: ['second'],
        },
        {
            n: 3,
            status: 'CANCELLED',
            createdAt: at('2026-09-07T10:00:00Z'),
            updatedAt: at('2026-09-07T10:05:00Z'),
            items: ['first'],
        },
        {
            n: 1,
            status: 'CANCELLED',
            createdAt: at('2026-09-03T10:00:00Z'),
            updatedAt: at('2026-09-03T10:32:00Z'),
            items: ['second'],
        },
    ]);
    await openOrders(page);
    await all('orders');

    // Кнопка «Домой» и логотип — общие со страницей товара.
    await page.goto(`/ru/product/${categorySlug}-first`);
    for (const width of STOREFRONT_WIDTHS) {
        await setWidth(page, width);
        for (const theme of THEMES) {
            await setTheme(page, theme);
            await storefrontShot(page, `product-top-${width}-${theme}`, {
                full: false,
            });
        }
    }
});

// Последним: выход гасит сессию этого файла.
test('сценарий 6: «Выйти» — «До встречи!», главная, гостевой значок', async ({
    page,
}) => {
    await setShop({ favorites: [], cart: [] });
    await openProfile(page);

    await page.getByRole('button', { name: 'Выйти' }).click();
    await expect(toast(page)).toContainText('До встречи!');
    await expect(page).toHaveURL('/ru');

    // Гость: значок профиля — кнопка, открывающая окно входа, а не ссылка.
    await expect(page.getByRole('link', { name: 'Профиль' })).toHaveCount(0);
    await expect(
        page.getByRole('button', { name: 'Профиль' }).first()
    ).toBeVisible();
});
