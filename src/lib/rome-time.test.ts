import { describe, expect, it } from 'vitest';

import { romeWallToUtc, utcToRomeWall } from './rome-time';

/**
 * Время выхода вещи — римское (задача 36, п. 5, сценарий 5): поле формы
 * показывает и принимает время Рима при любом поясе браузера, в базу
 * уходит UTC. Значение поля — как у `<input type="datetime-local">`:
 * `ГГГГ-ММ-ДДTЧЧ:ММ`, без пояса.
 *
 * Переходы на летнее и зимнее время 2026 года: 29 марта в 02:00 часы
 * идут на час вперёд (02:00–02:59 не бывает), 25 октября в 03:00 — на час
 * назад (02:00–02:59 бывает дважды).
 */
describe('romeWallToUtc', () => {
    it('сценарий 5: октябрь — летнее время, UTC+2', () => {
        expect(romeWallToUtc('2026-10-12T10:00')?.toISOString()).toBe(
            '2026-10-12T08:00:00.000Z'
        );
    });

    it('сценарий 5: январь — зимнее время, UTC+1', () => {
        expect(romeWallToUtc('2027-01-12T10:00')?.toISOString()).toBe(
            '2027-01-12T09:00:00.000Z'
        );
    });

    it('весна: до перехода +1, после — +2', () => {
        expect(romeWallToUtc('2026-03-29T01:30')?.toISOString()).toBe(
            '2026-03-29T00:30:00.000Z'
        );
        expect(romeWallToUtc('2026-03-29T03:30')?.toISOString()).toBe(
            '2026-03-29T01:30:00.000Z'
        );
    });

    it('весна: несуществующее 02:30 сдвигается на час вперёд — 03:30', () => {
        expect(romeWallToUtc('2026-03-29T02:30')?.toISOString()).toBe(
            '2026-03-29T01:30:00.000Z'
        );
    });

    it('осень: двойное 02:30 — первое, ещё летнее', () => {
        expect(romeWallToUtc('2026-10-25T02:30')?.toISOString()).toBe(
            '2026-10-25T00:30:00.000Z'
        );
        expect(romeWallToUtc('2026-10-25T03:30')?.toISOString()).toBe(
            '2026-10-25T02:30:00.000Z'
        );
    });

    it('полночь и конец года', () => {
        expect(romeWallToUtc('2027-01-01T00:00')?.toISOString()).toBe(
            '2026-12-31T23:00:00.000Z'
        );
    });

    it('секунды в значении поля допустимы', () => {
        expect(romeWallToUtc('2026-10-12T10:00:00')?.toISOString()).toBe(
            '2026-10-12T08:00:00.000Z'
        );
    });

    it.each([
        '',
        'завтра',
        '2026-10-12',
        '2026-13-01T10:00',
        '2026-02-30T10:00',
        '2026-10-12T24:00',
        '2026-10-12T10:60',
        '2026-10-12 10:00',
    ])('не дата — null: %j', value => {
        expect(romeWallToUtc(value)).toBeNull();
    });
});

describe('utcToRomeWall', () => {
    it('сценарий 5: обратно в значение поля', () => {
        expect(utcToRomeWall(new Date('2026-10-12T08:00:00Z'))).toBe(
            '2026-10-12T10:00'
        );
        expect(utcToRomeWall(new Date('2027-01-12T09:00:00Z'))).toBe(
            '2027-01-12T10:00'
        );
    });

    it('новогодняя ночь: в UTC ещё 31-е, в Риме уже 1 января', () => {
        expect(utcToRomeWall(new Date('2026-12-31T23:30:00Z'))).toBe(
            '2027-01-01T00:30'
        );
    });

    it('туда и обратно — то же мгновение (с точностью до минуты)', () => {
        for (const iso of [
            '2026-03-29T00:30:00Z',
            '2026-03-29T01:30:00Z',
            '2026-07-01T15:45:00Z',
            '2026-10-25T00:30:00Z',
            '2026-10-25T02:30:00Z',
        ]) {
            const date = new Date(iso);
            expect(romeWallToUtc(utcToRomeWall(date))?.toISOString()).toBe(
                date.toISOString()
            );
        }
    });
});
