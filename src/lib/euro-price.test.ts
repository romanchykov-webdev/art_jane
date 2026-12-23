import { describe, expect, it } from 'vitest';

import { parseEuros } from './euro-price';

/**
 * Цена в форме вещи — в евро, база хранит центы (задача 35, п. 4; `b41`,
 * «Решено 19 октября»): ввести 150 и получить вещь за полтора евро — самый
 * опасный подводный камень задачи. Ноль и отрицательное — ошибка.
 */
describe('parseEuros', () => {
    it('сценарий 1: 150 → 15000 центов', () => {
        expect(parseEuros('150')).toEqual({ ok: true, cents: 15000 });
    });

    it('центы через запятую и через точку', () => {
        expect(parseEuros('150,5')).toEqual({ ok: true, cents: 15050 });
        expect(parseEuros('150.05')).toEqual({ ok: true, cents: 15005 });
    });

    it('пробелы, знак евро и пробел между тысячами не мешают', () => {
        expect(parseEuros(' 1 250 € ')).toEqual({ ok: true, cents: 125000 });
    });

    it('без арифметики с плавающей точкой: 19,99 → 1999 ровно', () => {
        expect(parseEuros('19,99')).toEqual({ ok: true, cents: 1999 });
        expect(parseEuros('0,29')).toEqual({ ok: true, cents: 29 });
    });

    it('пусто — своя причина', () => {
        expect(parseEuros('   ')).toEqual({ ok: false, reason: 'empty' });
    });

    it('ноль и отрицательное — ошибка', () => {
        expect(parseEuros('0')).toEqual({ ok: false, reason: 'notPositive' });
        expect(parseEuros('0,00')).toEqual({
            ok: false,
            reason: 'notPositive',
        });
        expect(parseEuros('-150')).toEqual({
            ok: false,
            reason: 'notPositive',
        });
    });

    it('не число и больше двух знаков после запятой — ошибка формата', () => {
        expect(parseEuros('сто')).toEqual({ ok: false, reason: 'format' });
        expect(parseEuros('150,555')).toEqual({ ok: false, reason: 'format' });
        expect(parseEuros('1,5,0')).toEqual({ ok: false, reason: 'format' });
    });

    it('больше миллиона евро — ошибка: в базе целое число центов', () => {
        expect(parseEuros('1000000')).toEqual({ ok: false, reason: 'tooBig' });
        expect(parseEuros('999999,99')).toEqual({
            ok: true,
            cents: 99999999,
        });
    });
});
