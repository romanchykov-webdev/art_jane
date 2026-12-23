/**
 * Цена из поля формы вещи: владелец вводит **евро**, база хранит **центы**
 * (задача 35, п. 4; `b41`, «Решено 19 октября»). Считается строками, без
 * умножения дробного числа: `19,99 * 100` в плавающей точке — 1998,99….
 */
export type EuroParse =
    | { ok: true; cents: number }
    | { ok: false; reason: 'empty' | 'format' | 'notPositive' | 'tooBig' };

/** Потолок — миллион евро без цента: `price` в базе — `Int`. */
const MAX_CENTS = 99_999_999;

export function parseEuros(input: string): EuroParse {
    // Пробелы (и неразрывные) — разделители тысяч; знак евро — украшение.
    const text = input.replace(/[\s\u00a0\u202f€]/g, '');
    if (text === '') return { ok: false, reason: 'empty' };

    const match = /^(-?)(\d+)(?:[.,](\d{1,2}))?$/.exec(text);
    if (!match) return { ok: false, reason: 'format' };

    const [, minus, whole, fraction = ''] = match;
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));

    if (minus || cents === 0) return { ok: false, reason: 'notPositive' };
    if (cents > MAX_CENTS) return { ok: false, reason: 'tooBig' };
    return { ok: true, cents };
}
