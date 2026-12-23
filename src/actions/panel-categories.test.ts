import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Экшен «Править категории» (задача 36, п. 8, сценарий 9): замок
 * `requireAdmin` и в нём — без роли отказ, даже если экшен вызвали
 * напрямую. Аргументы проверяются здесь; после записи витрина видит
 * новые имена и адреса сразу.
 */

const viewerIsAdmin = vi.fn<() => Promise<boolean>>();
const revalidatePath = vi.fn();

vi.mock('@/lib/admin', () => ({ viewerIsAdmin }));
vi.mock('next/cache', () => ({ revalidatePath }));

const saveCategories = vi.fn(async () => ({ ok: true }) as const);
vi.mock('@/lib/panel-category-service', () => ({ saveCategories }));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

const actions = await import('./panel-categories');

const INPUT = {
    renames: [{ id: 'tees', name: 'Майки' }],
    deletes: ['jackets'],
    creates: [{ key: 'new:1', name: 'Платья' }],
};

beforeEach(() => {
    vi.clearAllMocks();
    viewerIsAdmin.mockResolvedValue(true);
});

describe('сценарий 9: без роли — отказ', () => {
    it('saveCategoriesAction отвечает FORBIDDEN и ничего не пишет', async () => {
        viewerIsAdmin.mockResolvedValue(false);

        await expect(actions.saveCategoriesAction(INPUT)).resolves.toEqual({
            ok: false,
            code: 'FORBIDDEN',
        });
        expect(saveCategories).not.toHaveBeenCalled();
        expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('у экшенов нет обхода замка: ни один не забыт', () => {
        const exported = Object.entries(actions)
            .filter(([, value]) => typeof value === 'function')
            .map(([name]) => name);
        expect(exported).toEqual(['saveCategoriesAction']);
    });
});

describe('владельцу', () => {
    it('запись и обновление витрины', async () => {
        await expect(actions.saveCategoriesAction(INPUT)).resolves.toEqual({
            ok: true,
        });
        expect(saveCategories).toHaveBeenCalledWith({}, INPUT);
        expect(revalidatePath).toHaveBeenCalledWith('/[locale]', 'page');
        expect(revalidatePath).toHaveBeenCalledWith('/[locale]/shop', 'page');
        expect(revalidatePath).toHaveBeenCalledWith('/[locale]/panel', 'page');
    });

    it('подделанный запрос — INVALID, запись не идёт', async () => {
        await expect(
            actions.saveCategoriesAction({ renames: 'x' })
        ).resolves.toEqual({ ok: false, code: 'INVALID' });
        expect(saveCategories).not.toHaveBeenCalled();
    });

    it('отказ сервиса передаётся как есть, витрину не трогаем', async () => {
        saveCategories.mockResolvedValueOnce({
            ok: false,
            code: 'NOT_EMPTY',
            names: ['Куртки'],
        } as never);

        await expect(actions.saveCategoriesAction(INPUT)).resolves.toEqual({
            ok: false,
            code: 'NOT_EMPTY',
            names: ['Куртки'],
        });
        expect(revalidatePath).not.toHaveBeenCalled();
    });
});
