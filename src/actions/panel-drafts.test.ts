import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Экшены черновиков (задача 37, сценарии 6 и 10).
 *
 * - Замок в **каждом** экшене: без роли — отказ, даже если экшен вызвали
 *   напрямую (сценарий 10). Ничего не пишется.
 * - Введённое проверяется и у черновика: неверная цена — ошибка у поля,
 *   запись не идёт (сценарий 6).
 * - Неполный черновик не публикуется: сервер на прямой вызов отказывает
 *   той же проверкой, что у формы новой вещи (сценарий 6).
 * - После записи обновляется вся панель (счётчик «Черновики N» в шапке),
 *   после публикации — ещё и витрина.
 */

const viewerIsAdmin = vi.fn<() => Promise<boolean>>();
const revalidatePath = vi.fn();

vi.mock('@/lib/admin', () => ({ viewerIsAdmin }));
vi.mock('next/cache', () => ({ revalidatePath }));

const service = {
    saveDraft: vi.fn(async () => ({ ok: true })),
    publishDraft: vi.fn(async () => ({ ok: true, slug: 'notte' })),
    deleteDraft: vi.fn(async () => ({ ok: true })),
};
vi.mock('@/lib/panel-draft-service', () => service);
vi.mock('@/lib/item-storage', () => ({
    itemStorage: () => ({
        publicUrl: (path: string) => `https://cdn.test/${path}`,
        pathOf: () => null,
        remove: vi.fn(),
        removeFolder: vi.fn(),
        signUpload: vi.fn(),
    }),
}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

const actions = await import('./panel-drafts');

const ID = '0b7f3a52-6a1e-4d8e-9a43-2b9c5f1e7d10';
const EMPTY = {
    front: null,
    back: null,
    title: '',
    category: null,
    size: '',
    price: '',
    materials: '',
    description: '',
    publish: 'now',
    releaseAt: '',
};
const FULL = {
    ...EMPTY,
    front: `shop/${ID}/front-a1.webp`,
    back: `shop/${ID}/back-a1.webp`,
    title: 'Longsleeve «Notte»',
    category: { kind: 'existing', id: 'cat-1' },
    size: 'M (Unisex)',
    price: '150',
    description: 'Описание.',
};

/** Все экшены черновиков — каждый должен быть под замком. */
const calls: Record<string, () => Promise<unknown>> = {
    'saveDraftAction (новая)': () =>
        actions.saveDraftAction(ID, { ...EMPTY, title: 'Notte' }, 'new'),
    'saveDraftAction (черновик)': () =>
        actions.saveDraftAction(ID, { ...EMPTY, title: 'Notte' }, 'draft'),
    publishDraftAction: () => actions.publishDraftAction(ID, FULL),
    deleteDraftAction: () => actions.deleteDraftAction(ID),
};

beforeEach(() => {
    vi.clearAllMocks();
    viewerIsAdmin.mockResolvedValue(true);
});

describe('сценарий 10: без роли — отказ', () => {
    it.each(Object.keys(calls))('%s отвечает FORBIDDEN', async name => {
        viewerIsAdmin.mockResolvedValue(false);

        await expect(calls[name]!()).resolves.toEqual({
            ok: false,
            code: 'FORBIDDEN',
        });

        expect(service.saveDraft).not.toHaveBeenCalled();
        expect(service.publishDraft).not.toHaveBeenCalled();
        expect(service.deleteDraft).not.toHaveBeenCalled();
        expect(revalidatePath).not.toHaveBeenCalled();
    });
});

describe('аргументы от клиента проверяются', () => {
    it('кривой id — INVALID, запись не идёт', async () => {
        await expect(
            actions.saveDraftAction('../чужое', EMPTY, 'new')
        ).resolves.toEqual({ ok: false, code: 'INVALID' });
        await expect(
            actions.publishDraftAction('../чужое', FULL)
        ).resolves.toEqual({ ok: false, code: 'INVALID' });
        await expect(actions.deleteDraftAction('../чужое')).resolves.toEqual({
            ok: false,
            code: 'INVALID',
        });
        expect(service.saveDraft).not.toHaveBeenCalled();
        expect(service.publishDraft).not.toHaveBeenCalled();
        expect(service.deleteDraft).not.toHaveBeenCalled();
    });

    it('неизвестный вид сохранения — INVALID', async () => {
        await expect(
            actions.saveDraftAction(ID, EMPTY, 'item' as 'new')
        ).resolves.toEqual({ ok: false, code: 'INVALID' });
        expect(service.saveDraft).not.toHaveBeenCalled();
    });
});

describe('сценарий 6: черновиком — в любом виде, но введённое верно', () => {
    it('пустая форма сохраняется черновиком', async () => {
        await expect(
            actions.saveDraftAction(ID, EMPTY, 'new')
        ).resolves.toEqual({ ok: true });
        expect(service.saveDraft).toHaveBeenCalledWith(
            expect.anything(),
            expect.anything(),
            ID,
            expect.objectContaining({ title: null, price: null }),
            'new'
        );
    });

    it('неверная цена — ошибка у поля, запись не идёт', async () => {
        await expect(
            actions.saveDraftAction(ID, { ...EMPTY, price: 'сто' }, 'draft')
        ).resolves.toEqual({
            ok: false,
            code: 'INVALID',
            errors: { price: 'format' },
        });
        expect(service.saveDraft).not.toHaveBeenCalled();
    });

    it('неполный черновик не публикуется — та же проверка, что у формы', async () => {
        const result = await actions.publishDraftAction(ID, {
            ...FULL,
            back: null,
        });
        expect(result).toEqual({
            ok: false,
            code: 'INVALID',
            errors: { back: 'required' },
        });
        expect(service.publishDraft).not.toHaveBeenCalled();
    });

    it('публикация с прошедшей датой — отказ у поля', async () => {
        const result = await actions.publishDraftAction(ID, {
            ...FULL,
            publish: 'later',
            releaseAt: '2001-01-01T10:00',
        });
        expect(result).toEqual({
            ok: false,
            code: 'INVALID',
            errors: { releaseAt: 'past' },
        });
        expect(service.publishDraft).not.toHaveBeenCalled();
    });
});

describe('после записи панель и витрина видят правку', () => {
    it('сохранение черновика обновляет всю панель — шапку со счётчиком', async () => {
        await actions.saveDraftAction(ID, EMPTY, 'new');
        expect(revalidatePath).toHaveBeenCalledWith(
            '/[locale]/panel',
            'layout'
        );
    });

    it('публикация обновляет и витрину', async () => {
        await actions.publishDraftAction(ID, FULL);
        expect(revalidatePath).toHaveBeenCalledWith(
            '/[locale]/panel',
            'layout'
        );
        expect(revalidatePath).toHaveBeenCalledWith('/[locale]', 'page');
        expect(revalidatePath).toHaveBeenCalledWith('/[locale]/shop', 'page');
    });

    it('удаление обновляет панель', async () => {
        await actions.deleteDraftAction(ID);
        expect(revalidatePath).toHaveBeenCalledWith(
            '/[locale]/panel',
            'layout'
        );
    });

    it('отказ сервиса — без обновления', async () => {
        service.deleteDraft.mockResolvedValueOnce({
            ok: false,
            code: 'GONE',
        } as never);
        await expect(actions.deleteDraftAction(ID)).resolves.toEqual({
            ok: false,
            code: 'GONE',
        });
        expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('сбой сервиса — INTERNAL, без подробностей наружу', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        service.publishDraft.mockRejectedValueOnce(new Error('db down'));
        await expect(actions.publishDraftAction(ID, FULL)).resolves.toEqual({
            ok: false,
            code: 'INTERNAL',
        });
        spy.mockRestore();
    });
});
