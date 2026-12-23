import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «В корзину» и «в избранное» с невышедшей вещью (задача 36, п. 2,
 * сценарий 3): вещь с датой выхода в будущем для покупателя не
 * существует — прямой вызов экшена отказывает, запись не появляется и
 * старая не исчезает (она вернётся с выходом вещи). Явное «убрать» —
 * можно. Правило «вышла» проверено на базе в
 * `src/lib/storefront-queries.db.test.ts`.
 */

vi.mock('next/headers', () => ({
    headers: async () => new Headers(),
    cookies: async () => ({ get: () => undefined, set: vi.fn() }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth', () => ({
    auth: {
        api: {
            getSession: vi.fn(async () => ({ user: { id: 'buyer-1' } })),
        },
    },
}));

const isProductReleased = vi.fn(async () => false);
vi.mock('@/lib/storefront-queries', () => ({
    isProductReleased,
    loadShopLists: vi.fn(),
}));

type Row = { id: string } | null;
const table = () => ({
    findUnique: vi.fn<(args: unknown) => Promise<Row>>(async () => null),
    create: vi.fn(async () => ({})),
    deleteMany: vi.fn(async () => ({ count: 1 })),
});
const db = { favorite: table(), cartItem: table() };
vi.mock('@/lib/prisma', () => ({ prisma: db }));

const { toggleCartAction, toggleFavoriteAction } = await import(
    './shop-actions'
);

const ID = 'soon';

beforeEach(() => {
    vi.clearAllMocks();
    isProductReleased.mockResolvedValue(false);
    db.favorite.findUnique.mockResolvedValue(null);
    db.cartItem.findUnique.mockResolvedValue(null);
});

describe.each([
    ['toggleCartAction', toggleCartAction, db.cartItem],
    ['toggleFavoriteAction', toggleFavoriteAction, db.favorite],
] as const)('%s', (_, action, rows) => {
    it('сценарий 3: невышедшую не добавить — отказ, записи нет', async () => {
        await expect(action(ID)).resolves.toEqual({
            success: false,
            error: 'NOT_AVAILABLE',
        });
        await expect(action(ID, 'add')).resolves.toMatchObject({
            success: false,
        });
        expect(rows.create).not.toHaveBeenCalled();
    });

    it('старая запись невышедшей не снимается нажатием на устаревшей странице', async () => {
        rows.findUnique.mockResolvedValue({ id: 'row-1' });

        await expect(action(ID)).resolves.toMatchObject({ success: false });
        expect(rows.deleteMany).not.toHaveBeenCalled();
    });

    it('явное «убрать» — можно', async () => {
        rows.findUnique.mockResolvedValue({ id: 'row-1' });

        await expect(action(ID, 'remove')).resolves.toEqual({
            success: true,
            action: 'removed',
        });
        expect(rows.deleteMany).toHaveBeenCalledTimes(1);
    });

    it('вышедшая — добавляется как раньше', async () => {
        isProductReleased.mockResolvedValue(true);

        await expect(action(ID)).resolves.toEqual({
            success: true,
            action: 'added',
        });
        expect(rows.create).toHaveBeenCalledTimes(1);
    });
});
