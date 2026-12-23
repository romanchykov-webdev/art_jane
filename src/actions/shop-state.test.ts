import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Чтение корзины и избранного гостя (задача 27, сценарий 6).
 *
 * `getShopState` зовётся из `[locale]/layout.tsx` во время отрисовки, а
 * там Next запрещает писать куки: `cookies().set` бросает «Cookies can
 * only be modified in a Server Action or Route Handler». При первом
 * заходе сразу на `/ru/…` куки гостя в запросе ещё нет — её ставит
 * `src/proxy.ts` только на ответ, — и чтение пыталось её создать: в логе
 * сервера `[GET_SHOP_STATE_ERROR]`. Чтение не должно писать куку вовсе:
 * нет куки — нет ни корзины, ни избранного.
 */

const RENDER_COOKIE_ERROR =
    'Cookies can only be modified in a Server Action or Route Handler.';

const jar = new Map<string, string>();
const setCookie = vi.fn(() => {
    throw new Error(RENDER_COOKIE_ERROR);
});

vi.mock('next/headers', () => ({
    headers: async () => new Headers(),
    cookies: async () => ({
        get: (name: string) =>
            jar.has(name) ? { name, value: jar.get(name) } : undefined,
        set: setCookie,
        delete: vi.fn(),
    }),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

vi.mock('@/lib/auth', () => ({
    auth: { api: { getSession: vi.fn(async () => null) } },
}));

// Тип с аргументом — чтобы `toHaveBeenCalledWith` знал, как зовут вызов.
type FindMany = (args: unknown) => Promise<unknown[]>;
const cartFindMany = vi.fn<FindMany>(async () => []);
const favoriteFindMany = vi.fn<FindMany>(async () => []);

vi.mock('@/lib/prisma', () => ({
    prisma: {
        cartItem: { findMany: cartFindMany },
        favorite: { findMany: favoriteFindMany },
    },
}));

const { getShopState } = await import('./shop-actions');

describe('getShopState гостя', () => {
    beforeEach(() => {
        jar.clear();
        vi.clearAllMocks();
    });

    it('первый заход без куки — пусто, куку не пишет, ошибки в логе нет', async () => {
        const logError = vi
            .spyOn(console, 'error')
            .mockImplementation(() => {});

        const state = await getShopState();

        expect(state).toEqual({ cart: [], favorites: [] });
        expect(setCookie).not.toHaveBeenCalled();
        expect(logError).not.toHaveBeenCalled();
        logError.mockRestore();
    });

    it('кука есть — корзина и избранное читаются по ней', async () => {
        jar.set('jane_guest_id', 'guest-1');

        await getShopState();

        expect(setCookie).not.toHaveBeenCalled();
        // Задача 36: невышедшие вещи в списках не показываются.
        const where = {
            guestId: 'guest-1',
            product: { publishedAt: { lte: expect.any(Date) } },
        };
        expect(cartFindMany).toHaveBeenCalledWith(
            expect.objectContaining({ where })
        );
        expect(favoriteFindMany).toHaveBeenCalledWith(
            expect.objectContaining({ where })
        );
    });
});
