import { describe, expect, it } from 'vitest';

import { addedLabel, stateDateLabel } from './panel-date';

/**
 * Дата добавления в подвале карточки панели (задача 34, решения
 * владельца 3 и 4 доводки): без точки, как на `b40` — «22 дек»; год —
 * только у вещей не этого года, и «этот год» считается по Риму, а не по
 * часам сервера или браузера.
 */
describe('addedLabel', () => {
    const now = new Date('2026-12-22T12:00:00Z');

    it('без точки после месяца', () => {
        expect(addedLabel(new Date('2026-12-22T09:00:00Z'), now, 'ru')).toBe(
            '22 дек'
        );
        expect(addedLabel(new Date('2026-10-08T09:00:00Z'), now, 'ru')).toBe(
            '8 окт'
        );
    });

    it('месяц без сокращения остаётся как есть', () => {
        expect(addedLabel(new Date('2026-05-03T09:00:00Z'), now, 'ru')).toBe(
            '3 мая'
        );
    });

    it('прошлый год — с годом, без «г.»', () => {
        expect(addedLabel(new Date('2025-10-08T09:00:00Z'), now, 'ru')).toBe(
            '8 окт 2025'
        );
    });

    it('новогодняя ночь по Риму — уже этот год, хотя в UTC ещё прошлый', () => {
        // 31 декабря 23:30 UTC — в Риме 1 января 00:30.
        expect(
            addedLabel(
                new Date('2025-12-31T23:30:00Z'),
                new Date('2026-06-01T12:00:00Z'),
                'ru'
            )
        ).toBe('1 янв');
    });

    it('«сейчас» тоже по Риму: в UTC ещё старый год, в Риме уже новый', () => {
        // Сейчас — 31 декабря 23:30 UTC, в Риме уже 1 января 2027.
        expect(
            addedLabel(
                new Date('2026-12-30T12:00:00Z'),
                new Date('2026-12-31T23:30:00Z'),
                'ru'
            )
        ).toBe('30 дек 2026');
    });
});

describe('stateDateLabel', () => {
    it('всегда с годом и без точки: «8 окт 2026»', () => {
        expect(stateDateLabel(new Date('2026-10-08T17:10:00Z'), 'ru')).toBe(
            '8 окт 2026'
        );
    });

    it('со временем — по Риму, 24 часа', () => {
        expect(
            stateDateLabel(new Date('2026-10-08T17:10:00Z'), 'ru', true)
        ).toBe('8 окт 2026, 19:10');
    });
});
