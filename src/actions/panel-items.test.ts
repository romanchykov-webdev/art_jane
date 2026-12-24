import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Экшены формы вещи (задача 35, сценарий 8, п. 1 и 11).
 *
 * - Замок в **каждом** экшене: без роли — отказ, даже если экшен вызвали
 *   напрямую, минуя страницу. Ничего не пишется, ссылка на загрузку не
 *   выдаётся.
 * - Аргументы приходят от клиента: id вещи и поля проверяются.
 * - После каждого сохранения витрина обновляется: главная, каталог,
 *   страница вещи и «Вещи» панели.
 */

const viewerIsAdmin = vi.fn<() => Promise<boolean>>();
const revalidatePath = vi.fn();

vi.mock('@/lib/admin', () => ({ viewerIsAdmin }));
vi.mock('next/cache', () => ({ revalidatePath }));

const service = {
    publishItem: vi.fn(async () => ({ ok: true, slug: 'notte' })),
    updateItem: vi.fn(async () => ({ ok: true, slug: 'notte' })),
    setItemSold: vi.fn(async () => ({ ok: true, slug: 'notte' })),
    deleteItem: vi.fn(async () => ({ ok: true, slug: 'notte' })),
};
vi.mock('@/lib/panel-item-service', () => service);

const signUpload = vi.fn(async (path: string) => ({ path, token: 'tok' }));
vi.mock('@/lib/item-storage', () => ({
    itemStorage: () => ({
        publicUrl: (path: string) => `https://cdn.test/${path}`,
        pathOf: () => null,
        remove: vi.fn(),
        removeFolder: vi.fn(),
        signUpload,
    }),
}));
vi.mock('@/lib/stripe', () => ({
    stripe: { checkout: { sessions: { expire: vi.fn(), retrieve: vi.fn() } } },
}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

const actions = await import('./panel-items');
const { utcToRomeWall } = await import('@/lib/rome-time');

const ID = '0b7f3a52-6a1e-4d8e-9a43-2b9c5f1e7d10';
const INPUT = {
    front: `shop/${ID}/front-a1.webp`,
    back: `shop/${ID}/back-a1.webp`,
    title: 'Longsleeve «Notte»',
    category: { kind: 'existing', id: 'cat-1' },
    size: 'M (Unisex)',
    price: '150',
    materials: '',
    description: 'Описание.',
};

/** Все экшены формы — каждый должен быть под замком. */
const calls: Record<string, () => Promise<unknown>> = {
    requestPhotoUpload: () => actions.requestPhotoUpload(ID, 'front'),
    publishItemAction: () => actions.publishItemAction(ID, INPUT),
    saveItemAction: () => actions.saveItemAction(ID, INPUT),
    setItemSoldAction: () => actions.setItemSoldAction(ID, true),
    deleteItemAction: () => actions.deleteItemAction(ID),
};

beforeEach(() => {
    vi.clearAllMocks();
    viewerIsAdmin.mockResolvedValue(true);
});

describe('сценарий 8: без роли — отказ', () => {
    it.each(Object.keys(calls))('%s отвечает FORBIDDEN', async name => {
        viewerIsAdmin.mockResolvedValue(false);

        await expect(calls[name]!()).resolves.toEqual({
            ok: false,
            code: 'FORBIDDEN',
        });

        for (const fn of Object.values(service)) {
            expect(fn).not.toHaveBeenCalled();
        }
        expect(signUpload).not.toHaveBeenCalled();
        expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('у экшенов нет обхода замка: ни один не забыт', () => {
        const exported = Object.entries(actions)
            .filter(([, value]) => typeof value === 'function')
            .map(([name]) => name)
            .sort();
        expect(exported).toEqual(Object.keys(calls).sort());
    });
});

describe('владельцу', () => {
    it('ссылка на загрузку — в папку вещи, имя выбирает сервер', async () => {
        const result = await actions.requestPhotoUpload(ID, 'back');

        expect(result).toMatchObject({ ok: true, token: 'tok' });
        const [path] = signUpload.mock.calls[0]!;
        expect(path).toMatch(new RegExp(`^shop/${ID}/back-[a-z0-9]+\\.webp$`));
    });

    it('неверный id или сторона — INVALID, ссылки нет', async () => {
        await expect(
            actions.requestPhotoUpload('../woman', 'front')
        ).resolves.toEqual({ ok: false, code: 'INVALID' });
        await expect(
            actions.requestPhotoUpload(ID, 'side' as 'front')
        ).resolves.toEqual({ ok: false, code: 'INVALID' });
        expect(signUpload).not.toHaveBeenCalled();
    });

    it('публикация: проверка полей, запись, витрина обновлена', async () => {
        const result = await actions.publishItemAction(ID, INPUT);

        expect(result).toEqual({ ok: true, slug: 'notte' });
        expect(service.publishItem).toHaveBeenCalledTimes(1);
        const [, , id, data] = service.publishItem.mock.calls[0]! as unknown[];
        expect(id).toBe(ID);
        expect(data).toMatchObject({
            price: 15000,
            title: 'Longsleeve «Notte»',
        });

        expect(revalidatePath).toHaveBeenCalledWith('/[locale]', 'page');
        expect(revalidatePath).toHaveBeenCalledWith('/[locale]/shop', 'page');
        expect(revalidatePath).toHaveBeenCalledWith(
            '/[locale]/product/[slug]',
            'page'
        );
        expect(revalidatePath).toHaveBeenCalledWith('/[locale]/panel', 'page');
    });

    it('незаполненное — INVALID с ошибками по полям, запись не идёт', async () => {
        const result = await actions.publishItemAction(ID, {
            ...INPUT,
            price: '0',
        });

        expect(result).toEqual({
            ok: false,
            code: 'INVALID',
            errors: { price: 'notPositive' },
        });
        expect(service.publishItem).not.toHaveBeenCalled();
        expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('отказ сервиса передаётся как есть, витрину не трогаем', async () => {
        service.deleteItem.mockResolvedValueOnce({
            ok: false,
            code: 'IN_ORDER',
        } as never);

        await expect(actions.deleteItemAction(ID)).resolves.toEqual({
            ok: false,
            code: 'IN_ORDER',
        });
        expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('«Продана» — признак проверяется', async () => {
        await expect(
            actions.setItemSoldAction(ID, 'yes' as unknown as boolean)
        ).resolves.toEqual({ ok: false, code: 'INVALID' });
        expect(service.setItemSold).not.toHaveBeenCalled();
    });
});

/**
 * Дата выхода (задача 36, п. 5, сценарии 4 и 9) идёт теми же экшенами,
 * «Опубликовать» и «Сохранить»: замок тот же, дата проверяется на
 * сервере, отказ «идёт оплата» передаётся форме как есть.
 */
describe('задача 36: дата выхода', () => {
    const inDays = (days: number) =>
        utcToRomeWall(new Date(Date.now() + days * 86_400_000));
    const LATER = { ...INPUT, publish: 'later', releaseAt: inDays(2) };

    it('сценарий 9: без роли «отложить» не проходит ни новой, ни правкой', async () => {
        viewerIsAdmin.mockResolvedValue(false);

        await expect(actions.publishItemAction(ID, LATER)).resolves.toEqual({
            ok: false,
            code: 'FORBIDDEN',
        });
        await expect(actions.saveItemAction(ID, LATER)).resolves.toEqual({
            ok: false,
            code: 'FORBIDDEN',
        });
        expect(service.publishItem).not.toHaveBeenCalled();
        expect(service.updateItem).not.toHaveBeenCalled();
    });

    it('владелец: дата уходит в сервис мгновением UTC', async () => {
        await actions.saveItemAction(ID, LATER);

        const [, , , data] = service.updateItem.mock.calls[0]! as unknown[];
        const publishedAt = (data as { publishedAt: Date | null }).publishedAt;
        expect(publishedAt).toBeInstanceOf(Date);
        expect(utcToRomeWall(publishedAt!)).toBe(LATER.releaseAt);
    });

    it('сценарий 4: прошедшая дата — INVALID у поля, запись не идёт', async () => {
        const result = await actions.publishItemAction(ID, {
            ...INPUT,
            publish: 'later',
            releaseAt: inDays(-1),
        });

        expect(result).toEqual({
            ok: false,
            code: 'INVALID',
            errors: { releaseAt: 'past' },
        });
        expect(service.publishItem).not.toHaveBeenCalled();
    });

    it('сценарий 4: «идёт оплата» — отказ сервиса со временем передаётся как есть', async () => {
        const until = '2026-12-23T13:38:00.000Z';
        service.updateItem.mockResolvedValueOnce({
            ok: false,
            code: 'PAYING',
            until,
        } as never);

        await expect(actions.saveItemAction(ID, LATER)).resolves.toEqual({
            ok: false,
            code: 'PAYING',
            until,
        });
        expect(revalidatePath).not.toHaveBeenCalled();
    });
});

/**
 * Ссылки на публикации (задача 38, сценарии 6 и 10) идут теми же
 * экшенами, «Опубликовать» и «Сохранить»: на прямой вызов сервер
 * проверяет набор той же функцией, что форма, и отказывает с ошибкой у
 * строки — запись не идёт.
 */
describe('задача 38: ссылки на публикации', () => {
    const TIKTOK = { network: 'TIKTOK', url: 'vm.tiktok.com/ZNd8Jw2aQ' };
    const refused = (links: unknown[]) =>
        [
            [
                'publishItemAction',
                () => actions.publishItemAction(ID, { ...INPUT, links }),
            ],
            [
                'saveItemAction',
                () => actions.saveItemAction(ID, { ...INPUT, links }),
            ],
        ] as const;

    it.each([
        [
            'ссылка на канал',
            [{ network: 'TIKTOK', url: 'tiktok.com/@jane' }],
            ['channel'],
        ],
        [
            'ссылка не той сети',
            [{ network: 'INSTAGRAM', url: 'youtu.be/aB3' }],
            ['network'],
        ],
        ['две строки одной сети', [TIKTOK, TIKTOK], [null, 'duplicate']],
        [
            'неизвестная сеть',
            [{ network: 'VK', url: 'vk.com/video1' }],
            ['unknown'],
        ],
    ])(
        'сценарий 6: %s — INVALID у строки, ничего не записано',
        async (_, links, errors) => {
            for (const [, call] of refused(links)) {
                await expect(call()).resolves.toEqual({
                    ok: false,
                    code: 'INVALID',
                    errors: { links: errors },
                });
            }
            expect(service.publishItem).not.toHaveBeenCalled();
            expect(service.updateItem).not.toHaveBeenCalled();
            expect(revalidatePath).not.toHaveBeenCalled();
        }
    );

    it('сценарий 6: пять строк — INVALID, ничего не записано', async () => {
        const five = [
            TIKTOK,
            { network: 'INSTAGRAM', url: 'instagram.com/p/a' },
            { network: 'FACEBOOK', url: 'fb.watch/a' },
            { network: 'YOUTUBE', url: 'youtu.be/a' },
            { network: 'YOUTUBE', url: 'youtu.be/b' },
        ];
        for (const [, call] of refused(five)) {
            await expect(call()).resolves.toMatchObject({
                ok: false,
                code: 'INVALID',
            });
        }
        expect(service.publishItem).not.toHaveBeenCalled();
        expect(service.updateItem).not.toHaveBeenCalled();
    });

    it('сценарий 6: хвост в ссылке — в сервис уходит без хвоста', async () => {
        await actions.publishItemAction(ID, {
            ...INPUT,
            links: [
                {
                    network: 'TIKTOK',
                    url: 'https://vm.tiktok.com/ZNd8Jw2aQ/?_t=ZN-8sX&_r=1',
                },
            ],
        });

        const [, , , data] = service.publishItem.mock.calls[0]! as unknown[];
        expect(data).toMatchObject({
            links: [
                { network: 'TIKTOK', url: 'https://vm.tiktok.com/ZNd8Jw2aQ/' },
            ],
        });
    });

    it('сценарий 10: без роли — отказ и со ссылками, ничего не записано', async () => {
        viewerIsAdmin.mockResolvedValue(false);

        for (const [, call] of refused([TIKTOK])) {
            await expect(call()).resolves.toEqual({
                ok: false,
                code: 'FORBIDDEN',
            });
        }
        expect(service.publishItem).not.toHaveBeenCalled();
        expect(service.updateItem).not.toHaveBeenCalled();
    });
});
