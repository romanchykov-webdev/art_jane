import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import messages from '../../messages/ru.json';

import {
    checkCategoryChanges,
    parseCategoryChanges,
    planCategorySlugs,
    type CategoryChanges,
    type CurrentCategory,
} from './panel-categories';

/**
 * «Править категории» (задача 36, п. 8, лист `b40`, «Правка категорий») —
 * логика шторки без экрана и без базы: что считается ошибкой у строки и
 * какие адреса получат переименованные и новые категории. Запись одной
 * транзакцией — `panel-category-service.db.test.ts`.
 */

const CURRENT: CurrentCategory[] = [
    { id: 'longs', name: 'Лонгсливы', slug: 'longsleeves', count: 11 },
    { id: 'tees', name: 'Футболки', slug: 't-shirts', count: 9 },
    { id: 'bags', name: 'Сумки', slug: 'bags', count: 4 },
    { id: 'jackets', name: 'Куртки', slug: 'jackets', count: 0 },
    { id: 'suits', name: 'Костюмы', slug: 'suits', count: 0 },
];

const none: CategoryChanges = { renames: [], deletes: [], creates: [] };
const changes = (over: Partial<CategoryChanges>): CategoryChanges => ({
    ...none,
    ...over,
});

describe('ошибки у строки', () => {
    it('ничего не меняли — ошибок нет', () => {
        expect(checkCategoryChanges(CURRENT, none)).toEqual({});
    });

    it('сценарий 8: пустое имя — у этой строки', () => {
        expect(
            checkCategoryChanges(
                CURRENT,
                changes({ renames: [{ id: 'tees', name: '   ' }] })
            )
        ).toEqual({ tees: 'required' });
        expect(
            checkCategoryChanges(
                CURRENT,
                changes({ creates: [{ key: 'new:1', name: '' }] })
            )
        ).toEqual({ 'new:1': 'required' });
    });

    it('сценарий 8: повтор существующего без учёта регистра — у новой строки', () => {
        expect(
            checkCategoryChanges(
                CURRENT,
                changes({ creates: [{ key: 'new:1', name: ' сумки ' }] })
            )
        ).toEqual({ 'new:1': 'duplicate' });
    });

    it('переименовали в имя соседки — ошибка у переименованной, соседка ни при чём', () => {
        expect(
            checkCategoryChanges(
                CURRENT,
                changes({ renames: [{ id: 'jackets', name: 'ФУТБОЛКИ' }] })
            )
        ).toEqual({ jackets: 'duplicate' });
    });

    it('две новые с одним именем — ошибка у второй', () => {
        expect(
            checkCategoryChanges(
                CURRENT,
                changes({
                    creates: [
                        { key: 'new:1', name: 'Платья' },
                        { key: 'new:2', name: 'платья' },
                    ],
                })
            )
        ).toEqual({ 'new:2': 'duplicate' });
    });

    it('обмен именами — не повтор: в итоге имена разные', () => {
        expect(
            checkCategoryChanges(
                CURRENT,
                changes({
                    renames: [
                        { id: 'jackets', name: 'Костюмы' },
                        { id: 'suits', name: 'Куртки' },
                    ],
                })
            )
        ).toEqual({});
    });

    it('удалённая освобождает имя', () => {
        expect(
            checkCategoryChanges(
                CURRENT,
                changes({
                    deletes: ['jackets'],
                    creates: [{ key: 'new:1', name: 'Куртки' }],
                })
            )
        ).toEqual({});
    });

    it('слишком длинное имя — ошибка', () => {
        expect(
            checkCategoryChanges(
                CURRENT,
                changes({ creates: [{ key: 'new:1', name: 'а'.repeat(41) }] })
            )
        ).toEqual({ 'new:1': 'tooLong' });
    });

    it('тексты ошибок — в словаре', () => {
        const t = createTranslator({
            locale: 'ru',
            messages,
            namespace: 'panel.categories.errors',
        });
        expect(t('required')).toBe('Введите название.');
        expect(t('duplicate')).toBe('Такая категория уже есть.');
        expect(t('tooLong')).toBeTruthy();
    });
});

describe('адреса категорий', () => {
    it('сценарий 6: переименованная получает адрес из нового имени', () => {
        expect(
            planCategorySlugs(
                CURRENT,
                changes({ renames: [{ id: 'tees', name: 'Майки' }] })
            )
        ).toEqual({
            renames: [{ id: 'tees', name: 'Майки', slug: 'mayki' }],
            creates: [],
        });
    });

    it('имя не изменилось — адрес не трогаем', () => {
        expect(
            planCategorySlugs(
                CURRENT,
                changes({ renames: [{ id: 'tees', name: 'Футболки' }] })
            )
        ).toEqual({ renames: [], creates: [] });
    });

    it('совпадение с чужим адресом — суффиксом', () => {
        const current = [
            ...CURRENT,
            { id: 'mayki', name: 'Майки старые', slug: 'mayki', count: 1 },
        ];
        expect(
            planCategorySlugs(
                current,
                changes({ renames: [{ id: 'tees', name: 'Майки' }] })
            ).renames
        ).toEqual([{ id: 'tees', name: 'Майки', slug: 'mayki-2' }]);
    });

    it('свой прежний адрес не мешает: «Сумки» → «Сумки!» снова sumki', () => {
        const current = [
            { id: 'bags', name: 'Сумки', slug: 'sumki', count: 4 },
        ];
        expect(
            planCategorySlugs(
                current,
                changes({ renames: [{ id: 'bags', name: 'Сумки!' }] })
            ).renames
        ).toEqual([{ id: 'bags', name: 'Сумки!', slug: 'sumki' }]);
    });

    it('удалённая освобождает адрес', () => {
        const current = [
            { id: 'old', name: 'Платья', slug: 'platya', count: 0 },
        ];
        expect(
            planCategorySlugs(
                current,
                changes({
                    deletes: ['old'],
                    creates: [{ key: 'new:1', name: 'Платья новые' }],
                })
            ).creates
        ).toEqual([
            { key: 'new:1', name: 'Платья новые', slug: 'platya-novye' },
        ]);
    });

    it('новые между собой — тоже суффиксом', () => {
        expect(
            planCategorySlugs(
                CURRENT,
                changes({
                    creates: [
                        { key: 'new:1', name: 'Платья' },
                        { key: 'new:2', name: 'Платья!' },
                    ],
                })
            ).creates
        ).toEqual([
            { key: 'new:1', name: 'Платья', slug: 'platya' },
            { key: 'new:2', name: 'Платья!', slug: 'platya-2' },
        ]);
    });

    it('имя без букв и цифр — запасной адрес', () => {
        expect(
            planCategorySlugs(
                CURRENT,
                changes({ creates: [{ key: 'new:1', name: '★★' }] })
            ).creates
        ).toEqual([{ key: 'new:1', name: '★★', slug: 'category' }]);
    });
});

describe('разбор запроса', () => {
    it('имена — без пробелов по краям', () => {
        expect(
            parseCategoryChanges({
                renames: [{ id: 'tees', name: '  Майки ' }],
                deletes: ['jackets'],
                creates: [{ key: 'new:1', name: ' Платья' }],
            })
        ).toEqual({
            ok: true,
            data: {
                renames: [{ id: 'tees', name: 'Майки' }],
                deletes: ['jackets'],
                creates: [{ key: 'new:1', name: 'Платья' }],
            },
        });
    });

    it('подделанный запрос — отказ, а не падение', () => {
        expect(parseCategoryChanges(null).ok).toBe(false);
        expect(parseCategoryChanges({ renames: 'x' }).ok).toBe(false);
        expect(
            parseCategoryChanges({
                renames: [],
                deletes: [42],
                creates: [],
            }).ok
        ).toBe(false);
    });

    it('одна категория и удалена, и переименована — отказ', () => {
        expect(
            parseCategoryChanges({
                renames: [{ id: 'tees', name: 'Майки' }],
                deletes: ['tees'],
                creates: [],
            }).ok
        ).toBe(false);
    });
});
