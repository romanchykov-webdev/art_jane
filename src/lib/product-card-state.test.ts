import { createFormatter } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { getCardState, holdTime } from './product-card-state';

/**
 * Что показывает карточка вместо кнопки «В корзину» — задача 25,
 * сценарии 2–4. Страничная часть тех же сценариев — `e2e/storefront.spec.ts`.
 */

const NOW = new Date('2026-12-13T15:00:00Z');
const IN_40_MIN = new Date('2026-12-13T15:40:00Z');
const MINUTE_AGO = new Date('2026-12-13T14:59:00Z');

describe('getCardState — состояние карточки', () => {
    it('в продаже — можно купить', () => {
        expect(getCardState('AVAILABLE', null, NOW)).toEqual({
            kind: 'available',
        });
    });

    it('сценарий 2: продана — купить нельзя', () => {
        expect(getCardState('SOLD', null, NOW)).toEqual({ kind: 'sold' });
    });

    it('сценарий 3: бронь, срок не вышел — со временем окончания', () => {
        expect(getCardState('RESERVED', IN_40_MIN, NOW)).toEqual({
            kind: 'reserved',
            until: IN_40_MIN,
        });
    });

    it('сценарий 4: бронь, срок вышел, а уборка не прошла — без времени', () => {
        expect(getCardState('RESERVED', MINUTE_AGO, NOW)).toEqual({
            kind: 'reserved',
            until: null,
        });
    });

    it('сценарий 4: срок ровно сейчас — уже прошедший', () => {
        expect(getCardState('RESERVED', NOW, NOW)).toEqual({
            kind: 'reserved',
            until: null,
        });
    });

    it('сценарий 3: до загрузки в браузере (`now` нет) — без времени', () => {
        // Сервер живёт в UTC: время брони он не показывает вовсе.
        expect(getCardState('RESERVED', IN_40_MIN, null)).toEqual({
            kind: 'reserved',
            until: null,
        });
    });

    it('бронь без даты окончания — без времени', () => {
        expect(getCardState('RESERVED', null, NOW)).toEqual({
            kind: 'reserved',
            until: null,
        });
    });
});

describe('holdTime — время брони по часам покупателя', () => {
    const format = createFormatter({ locale: 'ru' });
    const until = new Date('2026-12-13T15:40:00Z');

    it('сценарий 3: в Москве и в Милане — каждому своё время', () => {
        expect(holdTime(format, until, 'Europe/Moscow')).toBe('18:40');
        expect(holdTime(format, until, 'Europe/Rome')).toBe('16:40');
    });

    it('часы двузначные, без секунд', () => {
        const early = new Date('2026-12-13T06:05:00Z');
        expect(holdTime(format, early, 'Europe/Rome')).toBe('07:05');
    });
});
