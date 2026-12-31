import { describe, expect, it } from 'vitest';

import { collectFiles, type ListEntry } from './storage-tree';

/**
 * Удаление папки вещи со вложенными (задача 39, п. 5, сценарий 8):
 * `removeFolder` раньше удалял только файлы верхнего уровня, и съёмка
 * `shop/<id>/360-…/<набор>/NNN.webp` осталась бы в хранилище после
 * удаления вещи. Обход — без хранилища: `list` приходит снаружи.
 */

/** Дерево хранилища-заглушки: папка — `id: null`, как отдаёт Supabase. */
function fakeList(tree: Record<string, string[]>) {
    const calls: { folder: string; offset: number }[] = [];
    const list = async (
        folder: string,
        offset: number,
        limit: number
    ): Promise<ListEntry[]> => {
        calls.push({ folder, offset });
        const names = tree[folder] ?? [];
        return names
            .slice(offset, offset + limit)
            .map(name =>
                name.endsWith('/')
                    ? { name: name.slice(0, -1), id: null }
                    : { name, id: `id-${name}` }
            );
    };
    return { list, calls };
}

describe('collectFiles', () => {
    it('файлы папки вещи и всей её съёмки — со вложенными', async () => {
        const { list } = fakeList({
            'shop/x': ['front-a1.webp', 'back-a1.webp', '360-k1/'],
            'shop/x/360-k1': ['desktop/', 'tablet/', 'mobile/'],
            'shop/x/360-k1/desktop': ['001.webp', '002.webp'],
            'shop/x/360-k1/tablet': ['001.webp', '002.webp'],
            'shop/x/360-k1/mobile': ['001.webp', '002.webp'],
        });

        expect((await collectFiles(list, 'shop/x')).sort()).toEqual(
            [
                'shop/x/front-a1.webp',
                'shop/x/back-a1.webp',
                'shop/x/360-k1/desktop/001.webp',
                'shop/x/360-k1/desktop/002.webp',
                'shop/x/360-k1/tablet/001.webp',
                'shop/x/360-k1/tablet/002.webp',
                'shop/x/360-k1/mobile/001.webp',
                'shop/x/360-k1/mobile/002.webp',
            ].sort()
        );
    });

    it('пустая папка — пусто', async () => {
        const { list } = fakeList({});
        expect(await collectFiles(list, 'shop/x')).toEqual([]);
    });

    it('файлов больше страницы — читает дальше, ничего не теряет', async () => {
        const many = Array.from(
            { length: 250 },
            (_, i) => `${String(i + 1).padStart(3, '0')}.webp`
        );
        const { list, calls } = fakeList({ 'shop/x/360-k1/desktop': many });

        const files = await collectFiles(list, 'shop/x/360-k1/desktop', 100);

        expect(files).toHaveLength(250);
        expect(calls.map(c => c.offset)).toEqual([0, 100, 200]);
    });
});
