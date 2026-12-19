import { describe, expect, it } from 'vitest';

import { formatOrderNumber, orderDay } from './order-number';

/**
 * Вид номера заказа (задача 31, сценарий 1): `JA-ГГММДД-NNN` — дата
 * создания по Риму и порядковый за этот день с нулями до трёх знаков.
 * Выдачу порядкового проверяет `order-number.db.test.ts` (сценарий 2).
 */
describe('formatOrderNumber', () => {
    it('собирается как JA-260929-041', () => {
        expect(formatOrderNumber(new Date('2026-09-29T10:15:00Z'), 41)).toBe(
            'JA-260929-041'
        );
    });

    it('порядковый — с нулями до трёх знаков', () => {
        const day = new Date('2026-09-29T10:15:00Z');
        expect(formatOrderNumber(day, 1)).toBe('JA-260929-001');
        expect(formatOrderNumber(day, 999)).toBe('JA-260929-999');
    });

    it('тысячный за день — четыре цифры, без сбоя', () => {
        expect(formatOrderNumber(new Date('2026-09-29T10:15:00Z'), 1000)).toBe(
            'JA-260929-1000'
        );
    });

    it('дата — по Риму: 00:30 по Риму (22:30 UTC накануне) — уже новый день', () => {
        // 29 сентября — летнее время, Рим = UTC+2.
        expect(formatOrderNumber(new Date('2026-09-28T22:30:00Z'), 1)).toBe(
            'JA-260929-001'
        );
        // Минутой раньше полуночи по Риму — ещё 28-е.
        expect(formatOrderNumber(new Date('2026-09-28T21:59:00Z'), 1)).toBe(
            'JA-260928-001'
        );
    });

    it('зимой Рим = UTC+1: 23:30 UTC — уже следующий день', () => {
        expect(formatOrderNumber(new Date('2026-12-31T23:30:00Z'), 7)).toBe(
            'JA-270101-007'
        );
    });
});

describe('orderDay', () => {
    it('день по Риму в виде ГГГГ-ММ-ДД — ключ счётчика', () => {
        expect(orderDay(new Date('2026-09-28T22:30:00Z'))).toBe('2026-09-29');
        expect(orderDay(new Date('2026-09-28T21:59:00Z'))).toBe('2026-09-28');
    });
});
