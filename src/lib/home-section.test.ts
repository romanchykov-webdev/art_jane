import { describe, expect, it } from 'vitest';

import { SECTION_PREVIEW, sectionControls } from './home-section';

/**
 * Кнопки секции главной — задача 25, сценарий 5. Число — все вещи
 * категории, как в коде и на `b33` (решение владельца 13 декабря).
 */

describe('sectionControls — кнопки под секцией главной', () => {
    it('в секции сначала видно четыре вещи', () => {
        expect(SECTION_PREVIEW).toBe(4);
    });

    it('сценарий 5: 12 вещей — «Показать все (8)»', () => {
        expect(
            sectionControls({
                total: 12,
                loaded: 4,
                expanded: false,
                hasMore: true,
            })
        ).toEqual({ toggle: { kind: 'showAll', count: 8 }, loadMore: null });
    });

    it('сценарий 5: ровно 4 — кнопки нет', () => {
        expect(
            sectionControls({
                total: 4,
                loaded: 4,
                expanded: false,
                hasMore: false,
            })
        ).toEqual({ toggle: null, loadMore: null });
    });

    it('сценарий 5: меньше 4 — кнопки нет', () => {
        expect(
            sectionControls({
                total: 3,
                loaded: 3,
                expanded: false,
                hasMore: false,
            })
        ).toEqual({ toggle: null, loadMore: null });
    });

    it('раскрыта, догружено не всё — «Свернуть» и «Загрузить ещё (N)»', () => {
        expect(
            sectionControls({
                total: 12,
                loaded: 8,
                expanded: true,
                hasMore: true,
            })
        ).toEqual({
            toggle: { kind: 'collapse' },
            loadMore: { count: 4 },
        });
    });

    it('раскрыта, загружено всё — только «Свернуть»', () => {
        expect(
            sectionControls({
                total: 12,
                loaded: 12,
                expanded: true,
                hasMore: false,
            })
        ).toEqual({ toggle: { kind: 'collapse' }, loadMore: null });
    });

    it('владелец убрал вещь посреди просмотра — число не уходит в минус', () => {
        expect(
            sectionControls({
                total: 7,
                loaded: 8,
                expanded: true,
                hasMore: true,
            })
        ).toEqual({ toggle: { kind: 'collapse' }, loadMore: { count: 0 } });
    });
});
