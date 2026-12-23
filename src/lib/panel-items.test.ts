import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import messages from '../../messages/ru.json';

import {
    buildPanelView,
    filterCounts,
    itemBucket,
    itemState,
    matchesFilter,
    PANEL_FILTERS,
    panelSummary,
    searchMatch,
    sortPanelItems,
    type PanelCategory,
    type PanelItem,
} from './panel-items';

/**
 * Раздел «Вещи» панели (задача 34, лист `b40`) — логика сетки без экрана:
 * состояния вещи (сценарий 6), фильтр и счётчики пилюль (7), поиск (8),
 * «Показать все» (9) и числа заголовка (3). Что экран показывает то же,
 * что считает логика, — `e2e/panel.spec.ts`.
 */

const NOW = new Date('2026-12-22T12:00:00Z');
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);
const day = (n: number) => new Date(Date.UTC(2026, 11, n, 10));

let seq = 0;
function item(over: Partial<PanelItem> = {}): PanelItem {
    seq += 1;
    return {
        id: `p${seq}`,
        title: `Вещь ${seq}`,
        slug: `item-${seq}`,
        price: 15000,
        status: 'AVAILABLE',
        reservedUntil: null,
        thumbnailFront: '/f.webp',
        thumbnailBack: '/b.webp',
        size: 'M (Unisex)',
        categoryId: 'tees',
        createdAt: day(1),
        favorites: 0,
        carts: 0,
        has360: true,
        ...over,
        // Вышла тогда же, когда заведена, — как все вещи до задачи 36.
        publishedAt: over.publishedAt ?? over.createdAt ?? day(1),
    };
}

const categories: PanelCategory[] = [
    { id: 'longs', name: 'Лонгсливы', slug: 'longsleeves' },
    { id: 'tees', name: 'Футболки', slug: 't-shirts' },
    { id: 'jackets', name: 'Куртки', slug: 'jackets' },
];

describe('сценарий 6: состояние вещи', () => {
    it('в продаже — AVAILABLE', () => {
        expect(itemState(item(), NOW)).toBe('available');
    });

    it('забронирована — RESERVED с бронью в будущем', () => {
        const held = item({ status: 'RESERVED', reservedUntil: minutes(20) });
        expect(itemState(held, NOW)).toBe('reserved');
    });

    it('бронь истекла — RESERVED с бронью в прошлом', () => {
        const stale = item({ status: 'RESERVED', reservedUntil: minutes(-5) });
        expect(itemState(stale, NOW)).toBe('stale');
    });

    it('RESERVED без срока — тоже истёкшая: держать нечем', () => {
        const odd = item({ status: 'RESERVED', reservedUntil: null });
        expect(itemState(odd, NOW)).toBe('stale');
    });

    it('продана — SOLD', () => {
        expect(itemState(item({ status: 'SOLD' }), NOW)).toBe('sold');
    });
});

describe('сценарий 7: фильтр', () => {
    it('«Забронированные» берут и живую бронь, и истёкшую', () => {
        expect(matchesFilter('reserved', 'reserved')).toBe(true);
        expect(matchesFilter('stale', 'reserved')).toBe(true);
        expect(matchesFilter('available', 'reserved')).toBe(false);
    });

    it('«Доступные» — только в продаже', () => {
        expect(matchesFilter('available', 'available')).toBe(true);
        expect(matchesFilter('stale', 'available')).toBe(false);
    });

    it('«Все» берут всё', () => {
        for (const s of ['available', 'reserved', 'stale', 'sold'] as const) {
            expect(matchesFilter(s, 'all')).toBe(true);
        }
    });

    it('счётчики сегментов', () => {
        const items = [
            item(),
            item(),
            item({ status: 'RESERVED', reservedUntil: minutes(10) }),
            item({ status: 'RESERVED', reservedUntil: minutes(-10) }),
            item({ status: 'SOLD' }),
        ];
        expect(filterCounts(items, NOW)).toEqual({
            all: 5,
            scheduled: 0,
            available: 2,
            reserved: 2,
            sold: 1,
        });
    });

    it('«Проданные»: в секциях только проданные, пилюли пересчитаны и на месте', () => {
        const items = [
            item({ categoryId: 'longs', status: 'SOLD' }),
            item({ categoryId: 'longs' }),
            item({ categoryId: 'longs' }),
            item({ categoryId: 'tees' }),
        ];
        const view = buildPanelView({
            categories,
            items,
            filter: 'sold',
            query: '',
            expanded: new Set(),
            now: NOW,
        });

        expect(view.pills.map(p => [p.name, p.count, p.off])).toEqual([
            ['Лонгсливы', 1, false],
            ['Футболки', 0, true],
            ['Куртки', 0, true],
        ]);
        expect(view.sections.map(s => s.category.name)).toEqual(['Лонгсливы']);
        expect(view.sections[0].shown.every(i => i.status === 'SOLD')).toBe(
            true
        );
    });
});

describe('секции без фильтра', () => {
    const items = [item({ categoryId: 'longs' }), item({ categoryId: 'tees' })];
    const view = () =>
        buildPanelView({
            categories,
            items,
            filter: 'all',
            query: '',
            expanded: new Set(),
            now: NOW,
        });

    it('пустая категория видна: секция «пусто», пилюля с нулём не гаснет', () => {
        const jackets = view().sections.find(s => s.category.id === 'jackets');
        expect(jackets?.kind).toBe('empty');
        expect(view().pills.find(p => p.id === 'jackets')).toMatchObject({
            count: 0,
            off: false,
        });
    });

    it('порядок секций — порядок категорий', () => {
        expect(view().sections.map(s => s.category.id)).toEqual([
            'longs',
            'tees',
            'jackets',
        ]);
    });
});

describe('порядок вещей: непроданное новее сверху, проданное в конце', () => {
    it('бронь не уходит вниз — она среди непроданных по дате', () => {
        const old = item({ title: 'старая', createdAt: day(1) });
        const sold = item({
            title: 'продана',
            status: 'SOLD',
            createdAt: day(9),
        });
        const held = item({
            title: 'бронь',
            status: 'RESERVED',
            reservedUntil: minutes(5),
            createdAt: day(5),
        });
        const fresh = item({ title: 'новая', createdAt: day(7) });
        expect(
            sortPanelItems([old, sold, held, fresh]).map(i => i.title)
        ).toEqual(['новая', 'бронь', 'старая', 'продана']);
    });
});

describe('сценарий 9: «Показать все (N)»', () => {
    const many = Array.from({ length: 6 }, (_, i) =>
        item({ categoryId: 'tees', createdAt: day(i + 1) })
    );

    it('свёрнутая — четыре вещи, «4 из 6» и кнопка на все шесть', () => {
        const view = buildPanelView({
            categories,
            items: many,
            filter: 'all',
            query: '',
            expanded: new Set(),
            now: NOW,
        });
        const tees = view.sections.find(s => s.category.id === 'tees')!;
        expect(tees.kind).toBe('preview');
        expect(tees.shown).toHaveLength(4);
        expect(tees.total).toBe(6);
        expect(tees.canExpand).toBe(true);
    });

    it('раскрытая — все шесть', () => {
        const view = buildPanelView({
            categories,
            items: many,
            filter: 'all',
            query: '',
            expanded: new Set(['tees']),
            now: NOW,
        });
        const tees = view.sections.find(s => s.category.id === 'tees')!;
        expect(tees.shown).toHaveLength(6);
        expect(tees.kind).toBe('expanded');
    });

    it('четыре и меньше — кнопки нет', () => {
        const view = buildPanelView({
            categories,
            items: many.slice(0, 4),
            filter: 'all',
            query: '',
            expanded: new Set(),
            now: NOW,
        });
        const tees = view.sections.find(s => s.category.id === 'tees')!;
        expect(tees.canExpand).toBe(false);
    });
});

describe('сценарий 8: поиск', () => {
    it('по части названия, без учёта регистра: отрезок для подсветки', () => {
        expect(searchMatch('Bag «Notte Bianca» 1', 'bag-1', 'notte')).toEqual({
            found: true,
            range: [5, 10],
        });
    });

    it('по адресу вещи — найдена, но в названии подсвечивать нечего', () => {
        expect(
            searchMatch('Сумка ночная', 'bag-notte-bianca', 'bianca')
        ).toEqual({ found: true, range: null });
    });

    it('пробелы по краям не считаются', () => {
        expect(searchMatch('Bag Notte', 'b', '  notte ').found).toBe(true);
    });

    it('найденная категория раскрыта целиком, остальные скрыты, пилюли гаснут', () => {
        const items = [
            ...Array.from({ length: 6 }, (_, i) =>
                item({ categoryId: 'tees', title: `Notte ${i}` })
            ),
            item({ categoryId: 'longs', title: 'Il Mio Mondo' }),
        ];
        const view = buildPanelView({
            categories,
            items,
            filter: 'all',
            query: 'notte',
            expanded: new Set(),
            now: NOW,
        });
        expect(view.sections.map(s => s.category.id)).toEqual(['tees']);
        expect(view.sections[0].kind).toBe('search');
        expect(view.sections[0].shown).toHaveLength(6);
        expect(view.sections[0].canExpand).toBe(false);
        expect(view.pills.map(p => [p.id, p.count, p.off])).toEqual([
            ['longs', 0, true],
            ['tees', 6, false],
            ['jackets', 0, true],
        ]);
        expect(view.nothingFound).toBe(false);
    });

    it('ничего не нашлось — пустое состояние', () => {
        const view = buildPanelView({
            categories,
            items: [item()],
            filter: 'all',
            query: 'пальто',
            expanded: new Set(),
            now: NOW,
        });
        expect(view.sections).toEqual([]);
        expect(view.nothingFound).toBe(true);
    });

    it('поиск и фильтр вместе', () => {
        const items = [
            item({ categoryId: 'tees', title: 'Notte A', status: 'SOLD' }),
            item({ categoryId: 'tees', title: 'Notte B' }),
        ];
        const view = buildPanelView({
            categories,
            items,
            filter: 'sold',
            query: 'notte',
            expanded: new Set(),
            now: NOW,
        });
        expect(view.sections[0].shown.map(i => i.title)).toEqual(['Notte A']);
    });
});

describe('сценарий 3: числа заголовка', () => {
    const items = [
        item({ categoryId: 'longs' }),
        item({ categoryId: 'longs' }),
        item({
            categoryId: 'tees',
            status: 'RESERVED',
            reservedUntil: minutes(9),
        }),
        item({
            categoryId: 'tees',
            status: 'RESERVED',
            reservedUntil: minutes(-9),
        }),
        item({ categoryId: 'tees', status: 'SOLD' }),
    ];

    it('считает вещи, категории (пустые тоже), продажу, бронь и продажи', () => {
        expect(panelSummary(categories, items, NOW)).toEqual({
            items: 5,
            categories: 3,
            available: 2,
            reserved: 2,
            sold: 1,
            scheduled: 0,
        });
    });

    it('словарь: числа цифрами, слова склоняются', () => {
        const t = createTranslator({
            locale: 'ru',
            messages,
            namespace: 'panel.items',
        });
        const text = (s: ReturnType<typeof panelSummary>) =>
            [
                t('summaryTotal', { items: s.items, categories: s.categories }),
                t.markup('summaryState', {
                    available: s.available,
                    reserved: s.reserved,
                    sold: s.sold,
                    scheduled: s.scheduled,
                    b: chunks => chunks,
                }),
            ].join(' ');

        expect(
            text({
                items: 26,
                categories: 6,
                available: 18,
                reserved: 2,
                sold: 5,
                scheduled: 0,
            })
        ).toBe(
            '26 работ в 6 категориях. 18 в продаже, 2 забронированы, 5 проданы.'
        );
        expect(
            text({
                items: 1,
                categories: 1,
                available: 0,
                reserved: 1,
                sold: 1,
                scheduled: 0,
            })
        ).toBe(
            '1 работа в 1 категории. 0 в продаже, 1 забронирована, 1 продана.'
        );
        expect(
            text({
                items: 22,
                categories: 21,
                available: 21,
                reserved: 0,
                sold: 0,
                scheduled: 0,
            })
        ).toBe(
            '22 работы в 21 категории. 21 в продаже, 0 забронированы, 0 проданы.'
        );
    });
});

/**
 * Дата выхода (задача 36, п. 7, лист `b40`): «Запланированные» — второй
 * сегмент, состояние исключающее: отложенная вещь не считается ни в
 * «Доступных», ни в «Забронированных», ни в «Проданных» (на `b40`
 * 1 + 18 + 2 + 5 = 26). На карточке доступность и публикация независимы:
 * бейдж статуса слева, плашка даты справа.
 */
describe('задача 36: запланированные', () => {
    const later = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

    it('сегменты: «Все», «Запланированные», дальше как было', () => {
        expect(PANEL_FILTERS).toEqual([
            'all',
            'scheduled',
            'available',
            'reserved',
            'sold',
        ]);
    });

    it('дата выхода в будущем — «запланирована», в прошлом или сейчас — по статусу', () => {
        expect(itemBucket(item({ publishedAt: later(1) }), NOW)).toBe(
            'scheduled'
        );
        expect(itemBucket(item({ publishedAt: NOW }), NOW)).toBe('available');
        expect(itemBucket(item({ publishedAt: later(-1) }), NOW)).toBe(
            'available'
        );
    });

    it('исключающее: отложенная проданная — в «Запланированных», а не в «Проданных»', () => {
        const scheduledSold = item({ status: 'SOLD', publishedAt: later(5) });
        const bucket = itemBucket(scheduledSold, NOW);
        expect(bucket).toBe('scheduled');
        expect(matchesFilter(bucket, 'scheduled')).toBe(true);
        expect(matchesFilter(bucket, 'sold')).toBe(false);
        expect(matchesFilter(bucket, 'available')).toBe(false);
        expect(matchesFilter(bucket, 'all')).toBe(true);
        // Бейдж карточки — по статусу, независимо от даты.
        expect(itemState(scheduledSold, NOW)).toBe('sold');
    });

    it('счётчики как на b40: 1 + 18 + 2 + 5 = 26', () => {
        const items = [
            item({ publishedAt: later(20) }),
            ...Array.from({ length: 18 }, () => item()),
            item({ status: 'RESERVED', reservedUntil: minutes(9) }),
            item({ status: 'RESERVED', reservedUntil: minutes(-9) }),
            ...Array.from({ length: 5 }, () => item({ status: 'SOLD' })),
        ];
        expect(filterCounts(items, NOW)).toEqual({
            all: 26,
            scheduled: 1,
            available: 18,
            reserved: 2,
            sold: 5,
        });
        expect(panelSummary(categories, items, NOW)).toMatchObject({
            items: 26,
            scheduled: 1,
            available: 18,
        });
    });

    it('фильтр «Запланированные» — в секциях только отложенные', () => {
        const waiting = item({ title: 'ждёт', publishedAt: later(3) });
        const view = buildPanelView({
            categories,
            items: [item({ title: 'вышла' }), waiting],
            filter: 'scheduled',
            query: '',
            expanded: new Set(),
            now: NOW,
        });
        expect(
            view.sections.flatMap(section => section.shown.map(i => i.title))
        ).toEqual(['ждёт']);
    });

    it('порядок — по дате выхода, а не заведения: перенесённая встаёт сверху', () => {
        const oldButMoved = item({
            title: 'заведена давно, выходит завтра',
            createdAt: day(1),
            publishedAt: later(24),
        });
        const fresh = item({ title: 'новая', createdAt: day(9) });
        const sold = item({ title: 'продана', status: 'SOLD' });
        expect(
            sortPanelItems([fresh, sold, oldButMoved]).map(i => i.title)
        ).toEqual(['заведена давно, выходит завтра', 'новая', 'продана']);
    });

    it('заголовок: «1 ждёт своего часа» — только когда такие есть', () => {
        const t = createTranslator({
            locale: 'ru',
            messages,
            namespace: 'panel.items',
        });
        const state = (scheduled: number) =>
            t.markup('summaryState', {
                available: 18,
                reserved: 2,
                sold: 5,
                scheduled,
                b: chunks => chunks,
            });
        expect(state(1)).toBe(
            '18 в продаже, 2 забронированы, 5 проданы, 1 ждёт своего часа.'
        );
        expect(state(2)).toBe(
            '18 в продаже, 2 забронированы, 5 проданы, 2 ждут своего часа.'
        );
        expect(state(5)).toBe(
            '18 в продаже, 2 забронированы, 5 проданы, 5 ждут своего часа.'
        );
        expect(state(0)).toBe('18 в продаже, 2 забронированы, 5 проданы.');
    });

    it('плашка карточки: «12 окт, 10:00»', () => {
        const t = createTranslator({
            locale: 'ru',
            messages,
            namespace: 'panel.items.card',
        });
        expect(t('release', { day: '12 окт', time: '10:00' })).toBe(
            '12 окт, 10:00'
        );
    });
});
