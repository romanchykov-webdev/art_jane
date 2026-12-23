import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Оформление заказа и невышедшая вещь (задача 36, п. 2, сценарий 3).
 * Вещь с датой выхода в будущем для покупателя не существует: её запись
 * в корзине цела, но в заказ она не идёт.
 *
 * - Прислали её id напрямую — отказ `PRODUCT_UNAVAILABLE`, как у
 *   недоступной вещи; ни брони, ни сессии Stripe.
 * - Покупатель её не видит и не присылает — корзина сервера сверяется
 *   без неё, и «Состав корзины изменился» не выпадает по кругу.
 *
 * Правило «вышла» на настоящей базе — `src/lib/storefront-queries.db.test.ts`.
 */

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next-intl/server', () => ({ getLocale: async () => 'ru' }));
vi.mock('@/i18n/navigation', () => ({ getPathname: () => '/ru/checkout' }));
vi.mock('@/lib/auth', () => ({
    auth: {
        api: { getSession: vi.fn(async () => ({ user: { id: 'buyer-1' } })) },
    },
}));
vi.mock('@/lib/checkout-lock', () => ({
    acquireCheckoutLock: vi.fn(async () => true),
    releaseCheckoutLock: vi.fn(async () => undefined),
}));
const stripeCreate = vi.fn();
vi.mock('@/lib/stripe', () => ({
    stripe: { checkout: { sessions: { create: stripeCreate } } },
}));

const OLD = 'old';
const SOON = 'soon';

/** В базе обе записи корзины; невышедшая — `SOON`. */
const db = {
    product: {
        findMany: vi.fn(
            async ({ where }: { where: { id: { in: string[] } } }) =>
                where.id.in.filter(id => id === SOON).map(id => ({ id }))
        ),
    },
    cartItem: {
        findMany: vi.fn(async ({ where }: { where: { product?: unknown } }) =>
            (where.product ? [OLD] : [OLD, SOON]).map(productId => ({
                productId,
            }))
        ),
    },
    order: {
        // Дальше сверки корзины тест не идёт: здесь начинается уборка
        // старых заказов, и знак «дошли» — этот вызов.
        findMany: vi.fn(async () => {
            throw new Error('дошли до уборки заказов');
        }),
    },
    $transaction: vi.fn(),
};
vi.mock('@/lib/prisma', () => ({ prisma: db }));

const { createCheckoutSession } = await import('./checkout');

const customer = {
    firstName: 'Anna',
    lastName: 'Rossi',
    email: 'anna@example.test',
    phone: '+39 312 345 6789',
    country: 'Italia',
    city: 'Roma',
    postalCode: '00100',
    street: 'Via Roma 1',
};

beforeEach(() => {
    vi.clearAllMocks();
});

describe('createCheckoutSession — задача 36', () => {
    it('сценарий 3: id невышедшей вещи — отказ, как у недоступной; брони и Stripe нет', async () => {
        const result = await createCheckoutSession(
            customer,
            [OLD, SOON],
            24000
        );

        expect(result).toMatchObject({
            ok: false,
            code: 'PRODUCT_UNAVAILABLE',
        });
        expect(db.$transaction).not.toHaveBeenCalled();
        expect(stripeCreate).not.toHaveBeenCalled();
    });

    it('невышедшую покупатель не видит — корзина сервера сверяется без неё', async () => {
        const result = await createCheckoutSession(customer, [OLD], 12000);

        expect(result).not.toMatchObject({ code: 'CART_CHANGED' });
        expect(db.cartItem.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    userId: 'buyer-1',
                    product: { publishedAt: { lte: expect.any(Date) } },
                },
            })
        );
        expect(db.order.findMany).toHaveBeenCalled();
    });
});
