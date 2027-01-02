import { expect, test } from './fixtures';
import {
    type APIRequestContext,
    type Locator,
    type Page,
    type Response,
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
                    // Дата выхода — явно в прошлом (задача 36): часы базы
                    // спешат, `DEFAULT now()` дал бы «ещё не вышедшую».
                    publishedAt: new Date(Date.now() - 60_000),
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

/** Ответ серверного экшена (POST с заголовком `next-action`). */
function isServerAction(response: Response) {
    return (
        response.request().method() === 'POST' &&
        response.request().headers()['next-action'] !== undefined
    );
}

test('сценарий 3: счётчики вкладок и итог меняются сразу', async ({ page }) => {
    await setShop({
        favorites: ['first', 'sold', 'held'],
        cart: ['first', 'second'],
    });
    await openProfile(page);
    // Слияние гостевых данных при загрузке — тоже экшен: дождаться его,
    // чтобы ответы ниже были ответами удаления.
    await page.waitForLoadState('networkidle');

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

    // Удаление — экшен в фоне: перед перезагрузкой ниже ждём его ответа,
    // иначе переход обрывает запрос и база ещё помнит вещь. Тост же
    // появляется сразу по нажатию и живёт 4 с — проверять его до ответа
    // экшена: под нагрузкой полного прогона ответ бывает дольше.
    const favoriteSaved = page.waitForResponse(isServerAction);
    await row(favorites, 'sold')
        .getByRole('button', { name: 'Убрать из избранного' })
        .click();
    await expect(
        toast(page).filter({ hasText: 'Убрали из избранного' })
    ).toBeVisible();
    await expect(tabCount(page, 'Избранное')).toHaveText('2');
    await expect(row(favorites, 'sold')).toHaveCount(0);
    await favoriteSaved;

    await tab(page, 'Корзина').click();
    const cart = page.getByRole('tabpanel');
    await expect(cart.getByTestId('cart-total')).toHaveText('275 €');

    const cartSaved = page.waitForResponse(isServerAction);
    await row(cart, 'second')
        .getByRole('button', { name: 'Убрать из корзины' })
        .click();
    await expect(
        toast(page).filter({ hasText: 'Убрали из корзины' })
    ).toBeVisible();
    await expect(tabCount(page, 'Корзина')).toHaveText('1');
    await expect(cart.getByTestId('cart-total')).toHaveText('150 €');
    await cartSaved;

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

// ── Плашка «Мои данные» (задача 32, лист `b38`) ──────────────────────────

/** Восемь полей доставки `User` — то, что пишет плашка. */
const NO_DETAILS = {
    firstName: null,
    lastName: null,
    phone: null,
    street: null,
    city: null,
    state: null,
    country: null,
    postalCode: null,
} as const;

type Details = Record<keyof typeof NO_DETAILS, string | null>;

const ANNA: Details = {
    firstName: 'Anna',
    lastName: 'Rossi',
    phone: '+393201234567',
    street: 'Via Roma 12, App. 4',
    city: 'Milano',
    state: 'Lombardia',
    country: 'Italia',
    postalCode: '20121',
};

/** Данные доставки покупателя — прямо в базу; остальное не меняется. */
async function setDetails(details: Partial<Details>) {
    await setShop({ favorites: [], cart: [] });
    await withPrisma(prisma =>
        prisma.user.update({
            where: { id: userId },
            data: { ...NO_DETAILS, ...details },
        })
    );
}

function readUser() {
    return withPrisma(prisma =>
        prisma.user.findUniqueOrThrow({
            where: { id: userId },
            select: {
                ...Object.fromEntries(
                    Object.keys(NO_DETAILS).map(key => [key, true])
                ),
                email: true,
                name: true,
            },
        })
    ) as Promise<Details & { email: string; name: string }>;
}

function detailsTrigger(page: Page) {
    return page.getByRole('button', {
        name: /^(Мои данные|Заполнить данные для доставки)/,
    });
}

async function openDetails(page: Page) {
    await openProfile(page);
    await detailsTrigger(page).click();
    await expect(detailsTrigger(page)).toHaveAttribute('aria-expanded', 'true');
}

function detailsSection(page: Page, name: 'Получатель' | 'Адрес доставки') {
    return page.getByRole('tabpanel', { name });
}

/**
 * Отправки плашки: серверный экшен, в аргументах которого — раздел. Другие
 * экшены страницы (сверка корзины и избранного при загрузке) не в счёт.
 */
function watchDetailsSaves(page: Page) {
    const sent: string[] = [];
    page.on('request', request => {
        const body = request.postData() ?? '';
        if (
            request.method() === 'POST' &&
            request.headers()['next-action'] &&
            /"(recipient|address)"/.test(body)
        ) {
            sent.push(body);
        }
    });
    return sent;
}

test('мои данные, сценарий 3: без данных зовёт, с данными — тихая строка; раскрытие отжимает вкладки', async ({
    page,
}) => {
    await setDetails({});
    await openProfile(page);

    const trigger = detailsTrigger(page);
    await expect(trigger).toContainText('Заполнить данные для доставки');
    await expect(trigger).toContainText(
        'Чтобы в следующий раз не набирать их заново'
    );
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    const tabs = page.getByRole('tablist', { name: 'Разделы профиля' });
    const closedTop = (await tabs.boundingBox())!.y;

    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('tab', { name: 'Получатель' })).toBeVisible();
    await expect(
        page.getByRole('tab', { name: 'Адрес доставки' })
    ).toBeVisible();

    // Отжимает, а не накрывает: вкладки уехали вниз, и плашка кончается
    // выше них.
    await expect
        .poll(async () => (await tabs.boundingBox())!.y)
        .toBeGreaterThan(closedTop + 200);
    const header = (await page.getByTestId('profile-header').boundingBox())!;
    expect(header.y + header.height).toBeLessThanOrEqual(
        (await tabs.boundingBox())!.y
    );

    // Закрывается нажатием — вкладки возвращаются на место.
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect
        .poll(async () => Math.round((await tabs.boundingBox())!.y))
        .toBe(Math.round(closedTop));

    // Хватает одного поля из восьми — строка тихая.
    await setDetails({ city: 'Milano' });
    await openProfile(page);
    await expect(trigger).toHaveText('Мои данные');
    await expect(page.getByText('Заполнить данные для доставки')).toHaveCount(
        0
    );
});

test('мои данные, сценарий 4: «Сохранить», ошибка под полем, сохранение и тосты', async ({
    page,
}) => {
    await setDetails(ANNA);
    const saves = watchDetailsSaves(page);
    await openDetails(page);

    const recipient = detailsSection(page, 'Получатель');
    const save = recipient.getByRole('button', { name: 'Сохранить' });

    // Погашена до первого изменения; вернули как было — снова погашена.
    await expect(save).toBeDisabled();
    const lastName = recipient.getByLabel('Фамилия');
    await expect(lastName).toHaveValue('Rossi');
    await lastName.fill('Rossini');
    await expect(save).toBeEnabled();
    await lastName.fill('Rossi');
    await expect(save).toBeDisabled();

    // Проверка не пропустила: ошибка под полем, запроса и тоста нет,
    // кнопка живая.
    const phone = recipient.getByLabel('Телефон');
    await phone.fill('+39 320 12');
    await save.click();
    await expect(recipient.getByText('Введите номер полностью')).toBeVisible();
    await expect(phone).toHaveAttribute('aria-invalid', 'true');
    await expect(save).toBeEnabled();
    await page.waitForTimeout(500);
    expect(saves).toEqual([]);
    await expect(toast(page)).toHaveCount(0);

    // В пути: поля и кнопка погашены, «Сохраняем». Ответ держим, пока не
    // проверим.
    let release!: () => void;
    const held = new Promise<void>(resolve => (release = resolve));
    await page.route('**/ru/profile', async route => {
        if (route.request().method() === 'POST') await held;
        await route.continue();
    });

    await phone.fill('+39 320 765 4321');
    await save.click();
    const busy = recipient.getByRole('button', { name: 'Сохраняем' });
    await expect(busy).toBeDisabled();
    await expect(phone).toBeDisabled();
    await expect(recipient.getByLabel('Имя')).toBeDisabled();
    await expect(lastName).toBeDisabled();

    release();
    await expect(
        toast(page).filter({ hasText: 'Данные получателя сохранены' })
    ).toContainText('Форма оформления подставит их сама');
    await expect(detailsTrigger(page)).toHaveAttribute('aria-expanded', 'true');
    // Парная проверка: счётчик видит настоящую отправку, значит его «0»
    // выше — правда, а не слепота фильтра.
    expect(saves).toHaveLength(1);
    await expect(recipient.getByLabel('Имя')).toBeEnabled();
    await expect(save).toBeDisabled();
    await page.unroute('**/ru/profile');

    // Свой тост у адреса.
    await page.getByRole('tab', { name: 'Адрес доставки' }).click();
    const address = detailsSection(page, 'Адрес доставки');
    const saveAddress = address.getByRole('button', { name: 'Сохранить' });
    await address.getByLabel('Почтовый индекс').fill('80100');
    await saveAddress.click();
    await expect(
        toast(page).filter({ hasText: 'Адрес доставки сохранён' })
    ).toContainText('Следующий заказ поедет сюда');
    await expect(detailsTrigger(page)).toHaveAttribute('aria-expanded', 'true');

    // Отказ: связь оборвалась — тост отказа, плашка раскрыта, кнопка живая.
    await page.route('**/ru/profile', route =>
        route.request().method() === 'POST' ? route.abort() : route.continue()
    );
    await address.getByLabel('Город').fill('Napoli');
    await saveAddress.click();
    await expect(
        toast(page).filter({ hasText: 'Не удалось сохранить' })
    ).toContainText('Проверьте соединение и попробуйте ещё раз');
    await expect(detailsTrigger(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(saveAddress).toBeEnabled();
    await page.unroute('**/ru/profile');

    const saved = await readUser();
    expect(saved).toMatchObject({
        ...ANNA,
        phone: '+393207654321',
        postalCode: '80100',
        city: 'Milano',
    });
});

test('мои данные, сценарий 5: сохранённое видно после перезагрузки и подставляется в оформление', async ({
    page,
}) => {
    await setDetails({});
    await openDetails(page);

    // Пусто — сохранять нечего; почта показана и не правится.
    const recipient = detailsSection(page, 'Получатель');
    const saveRecipient = recipient.getByRole('button', { name: 'Сохранить' });
    await expect(saveRecipient).toBeDisabled();
    const email = recipient.getByLabel('Почта');
    await expect(email).toHaveValue(buyer.email);
    await expect(email).not.toBeEditable();

    await recipient.getByLabel('Имя').fill('Anna');
    await recipient.getByLabel('Фамилия').fill('Rossi');
    await recipient.getByLabel('Телефон').fill('+39 320 123 4567');
    await saveRecipient.click();
    await expect(
        toast(page).filter({ hasText: 'Данные получателя сохранены' })
    ).toBeVisible();

    await page.getByRole('tab', { name: 'Адрес доставки' }).click();
    const address = detailsSection(page, 'Адрес доставки');
    await address.getByLabel('Улица, дом, квартира').fill(ANNA.street!);
    await address.getByLabel('Город').fill(ANNA.city!);
    await address.getByLabel('Область или регион').fill(ANNA.state!);
    await address.getByLabel('Страна').fill(ANNA.country!);
    await address.getByLabel('Почтовый индекс').fill(ANNA.postalCode!);
    await address.getByRole('button', { name: 'Сохранить' }).click();
    await expect(
        toast(page).filter({ hasText: 'Адрес доставки сохранён' })
    ).toBeVisible();

    // В базе — восемь полей; почта и имя учётной записи прежние.
    expect(await readUser()).toEqual({
        ...ANNA,
        email: buyer.email,
        name: buyer.name,
    });

    // После перезагрузки: строка тихая, значения на месте.
    await openProfile(page);
    await expect(detailsTrigger(page)).toHaveText('Мои данные');
    await detailsTrigger(page).click();
    await expect(recipient.getByLabel('Имя')).toHaveValue('Anna');
    await expect(recipient.getByLabel('Фамилия')).toHaveValue('Rossi');
    await expect(recipient.getByLabel('Телефон')).toHaveValue(
        '+39 320 123 4567'
    );
    await page.getByRole('tab', { name: 'Адрес доставки' }).click();
    await expect(address.getByLabel('Улица, дом, квартира')).toHaveValue(
        ANNA.street!
    );
    await expect(address.getByLabel('Почтовый индекс')).toHaveValue(
        ANNA.postalCode!
    );

    // Форма оформления подставляет сама (её не трогали — К3).
    await page.goto('/ru/checkout');
    const form = page.locator('#checkout-form');
    for (const field of [
        'firstName',
        'lastName',
        'street',
        'city',
        'state',
        'country',
        'postalCode',
    ] as const) {
        await expect(form.locator(`input[name="${field}"]`)).toHaveValue(
            ANNA[field]!
        );
    }
    await expect(form.locator('input[name="email"]')).toHaveValue(buyer.email);
    await expect(form.locator('input[type="tel"]')).toHaveValue(
        '+39 320 123 4567'
    );
});

// ── Доводка плашки (решения владельца 20 декабря) ────────────────────────

test('мои данные, сценарий 6: телефон как на борде — без выбора страны, итальянский без «+», два текста ошибки', async ({
    page,
}) => {
    await setDetails({});
    const saves = watchDetailsSaves(page);
    await openDetails(page);

    const recipient = detailsSection(page, 'Получатель');
    const phone = recipient.getByLabel('Телефон');
    const save = recipient.getByRole('button', { name: 'Сохранить' });

    // Простое поле: ни флага, ни списка стран; пустое — с подсказкой
    // борда; ниша во всю колонку, как соседние.
    await expect(recipient.getByRole('combobox')).toHaveCount(0);
    await expect(phone).toHaveValue('');
    await expect(phone).toHaveAttribute('placeholder', '+39 320 123 4567');
    const phoneWidth = (await phone.boundingBox())!.width;
    const nameWidth = (await recipient.getByLabel('Имя').boundingBox())!.width;
    expect(Math.round(phoneWidth)).toBe(Math.round(nameWidth));

    await recipient.getByLabel('Имя').fill('Anna');
    await recipient.getByLabel('Фамилия').fill('Rossi');

    // Короткий — «Введите номер полностью».
    await phone.fill('320 12');
    await save.click();
    await expect(recipient.getByText('Введите номер полностью')).toBeVisible();
    await expect(phone).toHaveAttribute('aria-invalid', 'true');

    // Полный, но такого не бывает — «Проверьте номер».
    await phone.fill('+39 123 456 7890');
    await save.click();
    await expect(
        recipient.getByText('Проверьте номер', { exact: true })
    ).toBeVisible();
    await expect(recipient.getByText('Введите номер полностью')).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(saves).toEqual([]);

    // Набранный без «+» — итальянский: в базу E.164, показан как на борде.
    await phone.fill('3201234567');
    await save.click();
    await expect(
        toast(page).filter({ hasText: 'Данные получателя сохранены' })
    ).toBeVisible();
    expect((await readUser()).phone).toBe('+393201234567');

    await openDetails(page);
    await expect(phone).toHaveValue('+39 320 123 4567');

    // Номер другой страны — со своим кодом.
    await phone.fill('+33 6 12 34 56 78');
    await save.click();
    await expect
        .poll(async () => (await readUser()).phone)
        .toBe('+33612345678');
    await openDetails(page);
    await expect(phone).toHaveValue('+33 6 12 34 56 78');
});

test('мои данные, сценарий 7: очищенный целиком раздел стирается; оба пусты — плашка зовёт', async ({
    page,
}) => {
    await setDetails(ANNA);
    await openDetails(page);

    const recipient = detailsSection(page, 'Получатель');
    const saveRecipient = recipient.getByRole('button', { name: 'Сохранить' });

    // Частично стереть обязательное по-прежнему нельзя.
    await recipient.getByLabel('Имя').fill('');
    await saveRecipient.click();
    await expect(
        recipient.getByText('Имя должно содержать минимум 2 символа')
    ).toBeVisible();

    // Очищен целиком, а в базе было — «Сохранить» живая, раздел стирается.
    await recipient.getByLabel('Фамилия').fill('');
    await recipient.getByLabel('Телефон').fill('');
    await expect(saveRecipient).toBeEnabled();
    await saveRecipient.click();
    await expect(
        toast(page).filter({ hasText: 'Данные получателя удалены' })
    ).toContainText('Форма оформления больше не подставит их');
    await expect(saveRecipient).toBeDisabled();
    expect(await readUser()).toMatchObject({
        ...ANNA,
        firstName: null,
        lastName: null,
        phone: null,
    });

    // Адрес цел — строка тихая, плашка раскрыта.
    await expect(detailsTrigger(page)).toHaveText('Мои данные');
    await expect(detailsTrigger(page)).toHaveAttribute('aria-expanded', 'true');

    await page.getByRole('tab', { name: 'Адрес доставки' }).click();
    const address = detailsSection(page, 'Адрес доставки');
    for (const label of [
        'Улица, дом, квартира',
        'Город',
        'Область или регион',
        'Страна',
        'Почтовый индекс',
    ]) {
        await address.getByLabel(label).fill('');
    }
    await address.getByRole('button', { name: 'Сохранить' }).click();
    await expect(
        toast(page).filter({ hasText: 'Адрес доставки удалён' })
    ).toContainText('Следующий адрес введёте при оформлении');
    expect(await readUser()).toMatchObject(NO_DETAILS);

    // Оба раздела пусты — плашка снова зовёт, оставаясь раскрытой.
    await expect(detailsTrigger(page)).toContainText(
        'Заполнить данные для доставки'
    );
    await expect(detailsTrigger(page)).toHaveAttribute('aria-expanded', 'true');

    await openProfile(page);
    await expect(detailsTrigger(page)).toContainText(
        'Заполнить данные для доставки'
    );
});

test('мои данные, сценарий 8: набранное переживает сворачивание, пробел не оживляет «Сохранить», длинная почта читается целиком', async ({
    page,
}) => {
    await setDetails(ANNA);
    await openDetails(page);

    const recipient = detailsSection(page, 'Получатель');
    const lastName = recipient.getByLabel('Фамилия');
    const save = recipient.getByRole('button', { name: 'Сохранить' });

    // Пробелы по краям — не изменение.
    await lastName.fill('Rossi ');
    await expect(save).toBeDisabled();
    await lastName.fill('  Rossi');
    await expect(save).toBeDisabled();

    // Набранное не пропадает при сворачивании — как при смене раздела.
    await lastName.fill('Rossini');
    await expect(save).toBeEnabled();
    await page.getByRole('tab', { name: 'Адрес доставки' }).click();
    const address = detailsSection(page, 'Адрес доставки');
    await address.getByLabel('Город').fill('Napoli');

    await detailsTrigger(page).click();
    await expect(detailsTrigger(page)).toHaveAttribute(
        'aria-expanded',
        'false'
    );
    await detailsTrigger(page).click();
    await expect(detailsTrigger(page)).toHaveAttribute('aria-expanded', 'true');

    await expect(address.getByLabel('Город')).toHaveValue('Napoli');
    await page.getByRole('tab', { name: 'Получатель' }).click();
    await expect(lastName).toHaveValue('Rossini');
    await expect(save).toBeEnabled();

    // Длинная почта: многоточие в поле, целиком — в подсказке.
    await setWidth(page, 390);
    const email = recipient.getByLabel('Почта');
    await expect(email).toHaveValue(buyer.email);
    await expect(email).toHaveAttribute('title', buyer.email);
    const look = await email.evaluate(el => ({
        textOverflow: getComputedStyle(el).textOverflow,
        cut: el.scrollWidth > el.clientWidth,
    }));
    expect(look).toEqual({ textOverflow: 'ellipsis', cut: true });
});

// ── Вторая доводка (решение владельца 4) ────────────────────────────────

/** Пояснение пустого раздела — без причины, одно для нового и стёртого. */
const EMPTY_SECTION =
    'Здесь пусто. Заполните один раз — и форма оформления будет подставлять их сама. Или поставьте галочку «сохранить в профиль» при следующем заказе, и они попадут сюда оттуда.';

test('мои данные, сценарий 10: номер без «+» сразу после сохранения показан «+39 320 123 4567»; пустой и стёртый раздел — одно пояснение', async ({
    page,
}) => {
    await setDetails({});
    await openDetails(page);

    const recipient = detailsSection(page, 'Получатель');
    const phone = recipient.getByLabel('Телефон');
    const save = recipient.getByRole('button', { name: 'Сохранить' });
    await expect(recipient).toContainText(EMPTY_SECTION);

    await recipient.getByLabel('Имя').fill('Anna');
    await recipient.getByLabel('Фамилия').fill('Rossi');

    // Сценарий 9 на экране: недописанный мобильный — дописать, а не
    // «проверить».
    await phone.fill('+39 320 1234');
    await save.click();
    await expect(recipient.getByText('Введите номер полностью')).toBeVisible();

    await phone.fill('3201234567');
    await save.click();
    await expect(
        toast(page).filter({ hasText: 'Данные получателя сохранены' })
    ).toBeVisible();
    // Без перезагрузки — как после неё.
    await expect(phone).toHaveValue('+39 320 123 4567');
    await expect(save).toBeDisabled();

    // Стёрли — то же пояснение, без «ниоткуда не брались».
    for (const label of ['Имя', 'Фамилия', 'Телефон']) {
        await recipient.getByLabel(label).fill('');
    }
    await save.click();
    await expect(
        toast(page).filter({ hasText: 'Данные получателя удалены' })
    ).toBeVisible();
    await expect(recipient).toContainText(EMPTY_SECTION);
    await expect(recipient).not.toContainText('ниоткуда');
});

test('снимки: вторая доводка — ошибки телефона и пустой раздел, три ширины, обе темы', async ({
    page,
}) => {
    test.skip(!shotsEnabled(), 'только при E2E_SHOTS');

    const all = async (name: string) => {
        for (const width of STOREFRONT_WIDTHS) {
            await setWidth(page, width);
            for (const theme of THEMES) {
                await setTheme(page, theme);
                await storefrontShot(page, `polish2-${name}-${width}-${theme}`);
            }
        }
        await setTheme(page, 'light');
        await setWidth(page, 1440);
    };

    await setDetails(ANNA);
    await openDetails(page);
    const recipient = detailsSection(page, 'Получатель');
    const phone = recipient.getByLabel('Телефон');
    const save = recipient.getByRole('button', { name: 'Сохранить' });

    await phone.fill('+39 320 1234');
    await save.click();
    await expect(recipient.getByText('Введите номер полностью')).toBeVisible();
    await all('error-incomplete');

    await phone.fill('+39 320 123 4567 89');
    await save.click();
    await expect(
        recipient.getByText('Проверьте номер', { exact: true })
    ).toBeVisible();
    await all('error-check');

    // Стёртый раздел — пояснение решения 4.
    await openDetails(page);
    for (const label of ['Имя', 'Фамилия', 'Телефон']) {
        await recipient.getByLabel(label).fill('');
    }
    await save.click();
    await expect(
        toast(page).filter({ hasText: 'Данные получателя удалены' })
    ).toBeVisible();
    await expect(recipient).toContainText(EMPTY_SECTION);
    await all('erased');
});

test('снимки: доводка — телефон, ошибки, стирание, три ширины, обе темы', async ({
    page,
}) => {
    test.skip(!shotsEnabled(), 'только при E2E_SHOTS');

    const all = async (name: string) => {
        for (const width of STOREFRONT_WIDTHS) {
            await setWidth(page, width);
            for (const theme of THEMES) {
                await setTheme(page, theme);
                await storefrontShot(page, `polish-${name}-${width}-${theme}`);
            }
        }
        await setTheme(page, 'light');
        await setWidth(page, 1440);
    };

    // Телефон: пустой с подсказкой и сохранённый «+39 320 123 4567».
    await setDetails({});
    await openDetails(page);
    await all('phone-empty');
    await setDetails(ANNA);
    await openDetails(page);
    await all('phone-saved');

    // Два текста ошибки.
    const recipient = detailsSection(page, 'Получатель');
    const phone = recipient.getByLabel('Телефон');
    const save = recipient.getByRole('button', { name: 'Сохранить' });
    await phone.fill('320 12');
    await save.click();
    await expect(recipient.getByText('Введите номер полностью')).toBeVisible();
    await all('error-short');
    await phone.fill('+39 123 456 7890');
    await save.click();
    await expect(
        recipient.getByText('Проверьте номер', { exact: true })
    ).toBeVisible();
    await all('error-check');

    // Стирание: раздел очищен — «Сохранить» живая; тост удаления.
    await openDetails(page);
    for (const label of ['Имя', 'Фамилия', 'Телефон']) {
        await recipient.getByLabel(label).fill('');
    }
    await expect(save).toBeEnabled();
    await all('erase-ready');
    await save.click();
    await expect(
        toast(page).filter({ hasText: 'Данные получателя удалены' })
    ).toBeVisible();
    await storefrontShot(page, 'polish-erase-toast-1440-light', {
        full: false,
    });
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

/*
 * Задача 46 — доведено до борда `b35`, `b36`: сценарии 3, 5 и 6 задания.
 * Остальные сценарии задачи — `board-fit.spec.ts` и спеки панели.
 */
test.describe('задача 46: профиль как на борде', () => {
    for (const width of [1440, 390]) {
        test(`сценарий 5: «Выйти» — вес 900; логотип — разрядка 0,14em — ${width}`, async ({
            page,
        }) => {
            await setWidth(page, width);
            await setShop({ favorites: [], cart: [] });
            await openProfile(page);

            await expect(page.getByRole('button', { name: 'Выйти' })).toHaveCSS(
                'font-weight',
                '900'
            );
            const logo = page.getByText('Jane Art', { exact: true }).first();
            const size = parseFloat(
                await logo.evaluate(el => getComputedStyle(el).fontSize)
            );
            await expect(logo).toHaveCSS(
                'letter-spacing',
                `${Math.round(size * 0.14 * 100) / 100}px`
            );
        });
    }

    test('сценарии 3 и 6: строка вкладки — скругление 14, фото 10; цена и размер — высота строки normal', async ({
        page,
    }) => {
        await setShop({ favorites: ['first'], cart: ['second'] });
        await openProfile(page);

        for (const [name, item] of [
            ['Избранное', 'first'],
            ['Корзина', 'second'],
        ] as const) {
            await tab(page, name).click();
            const panel = page.getByRole('tabpanel');
            const card = row(panel, item).locator('.niche').first();
            await expect(card, `${name}: строка`).toHaveCSS(
                'border-top-left-radius',
                '14px'
            );
            await expect(
                card.locator('a[aria-hidden="true"]'),
                `${name}: фото`
            ).toHaveCSS('border-top-left-radius', '10px');
            await expect(card.getByText(/€/), `${name}: цена`).toHaveCSS(
                'line-height',
                'normal'
            );
            await expect(
                card.getByText(/^Размер/),
                `${name}: размер`
            ).toHaveCSS('line-height', 'normal');
        }
    });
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

test('снимки: мои данные — семь состояний `b38`, три ширины, обе темы', async ({
    page,
}) => {
    test.skip(!shotsEnabled(), 'только при E2E_SHOTS');

    const all = async (name: string) => {
        for (const width of STOREFRONT_WIDTHS) {
            await setWidth(page, width);
            for (const theme of THEMES) {
                await setTheme(page, theme);
                await storefrontShot(page, `details-${name}-${width}-${theme}`);
            }
        }
        await setTheme(page, 'light');
        await setWidth(page, 1440);
    };

    // 1 · покой с данными; 2 · раскрыто, получатель; 3 · адрес, изменён
    // индекс — кнопка ожила.
    await setDetails(ANNA);
    await openProfile(page);
    await all('1-rest');
    await detailsTrigger(page).click();
    await all('2-recipient');
    await page.getByRole('tab', { name: 'Адрес доставки' }).click();
    const address = detailsSection(page, 'Адрес доставки');
    await address.getByLabel('Почтовый индекс').fill('20122');
    await all('3-address');

    // 4 · покой без данных; 5 · раскрыто без данных.
    await setDetails({});
    await openProfile(page);
    await all('4-rest-empty');
    await detailsTrigger(page).click();
    await all('5-open-empty');

    // 6 · ошибка под полем.
    await setDetails(ANNA);
    await openDetails(page);
    const recipient = detailsSection(page, 'Получатель');
    await recipient.getByLabel('Телефон').fill('+39 320 12');
    await recipient.getByRole('button', { name: 'Сохранить' }).click();
    await all('6-error');

    // 7 · сохранение в пути — ответ держим до конца снимков.
    let release!: () => void;
    const held = new Promise<void>(resolve => (release = resolve));
    await page.route('**/ru/profile', async route => {
        if (route.request().method() === 'POST') await held;
        await route.continue();
    });
    await page.getByRole('tab', { name: 'Адрес доставки' }).click();
    await address.getByLabel('Город').fill('Napoli');
    await address.getByLabel('Область или регион').fill('Campania');
    await address.getByLabel('Почтовый индекс').fill('80100');
    await address.getByRole('button', { name: 'Сохранить' }).click();
    await expect(
        address.getByRole('button', { name: 'Сохраняем' })
    ).toBeVisible();
    for (const width of STOREFRONT_WIDTHS) {
        await setWidth(page, width);
        for (const theme of THEMES) {
            await setTheme(page, theme);
            // Ответ ещё не пришёл — сеть не уляжется, ждём только переходы.
            await page.waitForTimeout(600);
            await page.screenshot({
                path: `${process.env.E2E_SHOTS}/details-7-saving-${width}-${theme}.png`,
                fullPage: true,
            });
        }
    }
    await setTheme(page, 'light');
    await setWidth(page, 1440);
    release();
    await expect(
        toast(page).filter({ hasText: 'Адрес доставки сохранён' })
    ).toBeVisible();
    await storefrontShot(page, 'details-8-toast-1440-light', { full: false });
    await page.unroute('**/ru/profile');
});

// Последним: выход гасит сессию этого файла.
test('сценарий 6: «Выйти» — «До встречи!», главная, гостевой значок', async ({
    page,
}) => {
    await setShop({ favorites: [], cart: [] });
    await openProfile(page);
    // Слияние гостевых данных при загрузке — экшен, и переход Next ставит в
    // очередь за ним: «Выйти» до его ответа уводит на главную с задержкой.
    await page.waitForLoadState('networkidle');

    await page.getByRole('button', { name: 'Выйти' }).click();
    await expect(toast(page)).toContainText('До встречи!');
    await expect(page).toHaveURL('/ru');

    // Гость: значок профиля — кнопка, открывающая окно входа, а не ссылка.
    await expect(page.getByRole('link', { name: 'Профиль' })).toHaveCount(0);
    await expect(
        page.getByRole('button', { name: 'Профиль' }).first()
    ).toBeVisible();
});
