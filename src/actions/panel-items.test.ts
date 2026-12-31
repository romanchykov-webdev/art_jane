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
const signUploads = vi.fn(async (paths: string[]) =>
    paths.map(path => ({ path, token: `tok:${path}` }))
);
vi.mock('@/lib/item-storage', () => ({
    itemStorage: () => ({
        publicUrl: (path: string) => `https://cdn.test/${path}`,
        pathOf: () => null,
        remove: vi.fn(),
        removeFolder: vi.fn(),
        list: vi.fn(async () => []),
        signUpload,
        signUploads,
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
    requestSpinUpload: () =>
        actions.requestSpinUpload(ID, null, [{ set: 'desktop', frame: 1 }]),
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
        expect(signUploads).not.toHaveBeenCalled();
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

/**
 * Съёмка 360° (задача 39, п. 3, сценарии 6 и 11). Ссылки на загрузку —
 * пачками, только владельцу и только в папку этой вещи; имена файлов
 * выбирает сервер. Клиент называет лишь набор и номер кадра.
 */
describe('задача 39: ссылки на загрузку съёмки', () => {
    const OWN = `shop/${ID}/360-a1b2c3`;
    const frames = (count: number, set = 'desktop') =>
        Array.from({ length: count }, (_, i) => ({ set, frame: i + 1 }));

    it('сценарий 11: без роли — FORBIDDEN, ссылок нет', async () => {
        viewerIsAdmin.mockResolvedValue(false);

        await expect(
            actions.requestSpinUpload(ID, OWN, frames(3))
        ).resolves.toEqual({ ok: false, code: 'FORBIDDEN' });
        expect(signUploads).not.toHaveBeenCalled();
    });

    it('первая пачка: папку заводит сервер — своя, внутри папки вещи', async () => {
        const result = await actions.requestSpinUpload(ID, null, [
            { set: 'desktop', frame: 1 },
            { set: 'mobile', frame: 12 },
        ]);

        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.folder).toMatch(new RegExp(`^shop/${ID}/360-[a-z0-9]+$`));
        expect(result.tickets).toEqual([
            {
                set: 'desktop',
                frame: 1,
                path: `${result.folder}/desktop/001.webp`,
                token: `tok:${result.folder}/desktop/001.webp`,
            },
            {
                set: 'mobile',
                frame: 12,
                path: `${result.folder}/mobile/012.webp`,
                token: `tok:${result.folder}/mobile/012.webp`,
            },
        ]);
        expect(signUploads).toHaveBeenCalledTimes(1);
    });

    it('две первые пачки — две разные папки: каждая загрузка своя', async () => {
        const a = await actions.requestSpinUpload(ID, null, frames(1));
        const b = await actions.requestSpinUpload(ID, null, frames(1));
        expect(a.ok && b.ok && a.folder !== b.folder).toBe(true);
    });

    it('следующие пачки — в ту же папку, одним вызовом на пачку', async () => {
        const result = await actions.requestSpinUpload(ID, OWN, frames(30));

        expect(result).toMatchObject({ ok: true, folder: OWN });
        expect(signUploads).toHaveBeenCalledTimes(1);
        expect(signUploads.mock.calls[0]![0]).toHaveLength(30);
    });

    it.each([
        ['чужая вещь', 'shop/11111111-2222-4333-8444-555555555555/360-a1'],
        ['не того вида', `shop/${ID}/photos`],
        ['общая папка сида', 'sequence'],
        ['выход из папки', `shop/${ID}/360-a1/../../woman`],
    ])('сценарий 6: папка — %s → INVALID, ссылок нет', async (_, folder) => {
        await expect(
            actions.requestSpinUpload(ID, folder, frames(1))
        ).resolves.toEqual({ ok: false, code: 'INVALID' });
        expect(signUploads).not.toHaveBeenCalled();
    });

    it.each([
        [
            'неверный id',
            () => actions.requestSpinUpload('../x', null, frames(1)),
        ],
        ['пустая пачка', () => actions.requestSpinUpload(ID, null, [])],
        [
            'чужой набор',
            () =>
                actions.requestSpinUpload(ID, null, [
                    { set: 'retina', frame: 1 } as never,
                ]),
        ],
        [
            'кадр 0',
            () =>
                actions.requestSpinUpload(ID, null, [
                    { set: 'desktop', frame: 0 },
                ]),
        ],
        [
            'кадр 361',
            () =>
                actions.requestSpinUpload(ID, null, [
                    { set: 'desktop', frame: 361 },
                ]),
        ],
        [
            'кадр не целый',
            () =>
                actions.requestSpinUpload(ID, null, [
                    { set: 'desktop', frame: 1.5 },
                ]),
        ],
        [
            'один файл дважды',
            () =>
                actions.requestSpinUpload(ID, null, [
                    { set: 'desktop', frame: 1 },
                    { set: 'desktop', frame: 1 },
                ]),
        ],
        [
            'пачка больше предела',
            () => actions.requestSpinUpload(ID, null, frames(91, 'tablet')),
        ],
    ])('%s — INVALID, ссылок нет', async (_, call) => {
        await expect(call()).resolves.toEqual({ ok: false, code: 'INVALID' });
        expect(signUploads).not.toHaveBeenCalled();
    });

    it('хранилище не выдало ссылки — INTERNAL', async () => {
        signUploads.mockRejectedValueOnce(new Error('storage down'));
        vi.spyOn(console, 'error').mockImplementationOnce(() => {});

        await expect(
            actions.requestSpinUpload(ID, OWN, frames(2))
        ).resolves.toEqual({ ok: false, code: 'INTERNAL' });
    });

    it('съёмка уходит в сервис из формы: папка и число кадров', async () => {
        await actions.publishItemAction(ID, {
            ...INPUT,
            spin: { folder: OWN, frames: 12 },
        });

        const [, , , data] = service.publishItem.mock.calls[0]! as unknown[];
        expect(data).toMatchObject({ spin: { folder: OWN, frames: 12 } });
    });

    it('без съёмки — spin: null', async () => {
        await actions.saveItemAction(ID, INPUT);

        const [, , , data] = service.updateItem.mock.calls[0]! as unknown[];
        expect(data).toMatchObject({ spin: null });
    });

    it('съёмка не того вида в аргументах — INVALID, запись не идёт', async () => {
        const result = await actions.publishItemAction(ID, {
            ...INPUT,
            spin: { folder: OWN, frames: 'много' },
        });

        expect(result).toMatchObject({ ok: false, code: 'INVALID' });
        expect(service.publishItem).not.toHaveBeenCalled();
    });
});
