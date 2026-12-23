import { ORDER_TIME_ZONE } from './order-number';

/**
 * Время выхода вещи — римское (задача 36, п. 5): поле формы показывает и
 * принимает время Рима при любом поясе браузера, в базу уходит UTC.
 * Значение поля — как у `<input type="datetime-local">`:
 * `ГГГГ-ММ-ДДTЧЧ:ММ` (секунды допустимы), без пояса.
 *
 * Пояс считается через `Intl` с `timeZone`, а не через `Date` браузера:
 * часы браузера могут стоять где угодно.
 */

const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/** На сколько миллисекунд Рим впереди UTC в это мгновение. */
function romeOffset(at: number): number {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: ORDER_TIME_ZONE,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    }).formatToParts(new Date(at));
    const n = (type: Intl.DateTimeFormatPartTypes) =>
        Number(parts.find(p => p.type === type)?.value ?? 0);
    const asUtc = Date.UTC(
        n('year'),
        n('month') - 1,
        n('day'),
        n('hour'),
        n('minute'),
        n('second')
    );
    return asUtc - Math.floor(at / 1000) * 1000;
}

/**
 * Римское время поля → мгновение UTC; не дата — `null`.
 *
 * - Весной (последнее воскресенье марта) 02:00–02:59 не бывает: такое
 *   время сдвигается на час вперёд — 02:30 становится 03:30.
 * - Осенью (последнее воскресенье октября) 02:00–02:59 бывает дважды:
 *   берётся первое, ещё летнее.
 */
export function romeWallToUtc(value: string): Date | null {
    const match = WALL.exec(value);
    if (!match) return null;
    const [year, month, day, hour, minute, second] = match
        .slice(1)
        .map(part => Number(part ?? 0)) as [
        number,
        number,
        number,
        number,
        number,
        number,
    ];
    if (hour > 23 || minute > 59 || second > 59) return null;

    const wall = Date.UTC(year, month - 1, day, hour, minute, second);
    const check = new Date(wall);
    if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== month - 1 ||
        check.getUTCDate() !== day
    ) {
        return null;
    }

    // Пояс за сутки до и после: летнее и зимнее смещение вокруг перехода.
    const offsets = [
        romeOffset(wall - 86_400_000),
        romeOffset(wall + 86_400_000),
    ];
    // Кандидаты, у которых римское время совпадает с полем; из двух
    // (осенний повтор) — более раннее мгновение.
    const fits = offsets
        .map(offset => wall - offset)
        .filter(at => at + romeOffset(at) === wall)
        .sort((a, b) => a - b);
    if (fits.length > 0) return new Date(fits[0]!);

    // Весенний пропуск: такого времени нет — на час вперёд, по зимнему
    // смещению (то есть 02:30 → 03:30 летнего).
    return new Date(wall - Math.min(...offsets));
}

/** Мгновение → значение поля по Риму, до минут: `2026-10-12T10:00`. */
export function utcToRomeWall(date: Date): string {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: ORDER_TIME_ZONE,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    }).formatToParts(date);
    const v = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find(p => p.type === type)?.value ?? '';
    return `${v('year')}-${v('month')}-${v('day')}T${v('hour')}:${v('minute')}`;
}
