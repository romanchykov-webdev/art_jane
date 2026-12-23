import { ORDER_TIME_ZONE } from './order-number';

/**
 * Дата добавления вещи в подвале карточки панели (лист `b40`): «22 дек»,
 * у вещей прошлых лет — «8 окт 2025». Пояс — Рим, как у номера заказа:
 * сервер живёт в UTC, браузер — где угодно, а владелец — в Италии; по Риму
 * же решается, «этот ли год» (решение владельца 3 доводки задачи 34).
 *
 * Части берёт `Intl` по языку, а не самописные названия месяцев; убирается
 * только точка сокращения и «г.» после года — на листе их нет (решение
 * владельца 4 доводки).
 */
export function addedLabel(date: Date, now: Date, locale: string): string {
    const year = (d: Date) =>
        new Intl.DateTimeFormat('en', {
            year: 'numeric',
            timeZone: ORDER_TIME_ZONE,
        }).format(d);
    return shortDate(date, locale, year(date) !== year(now));
}

/**
 * Дата в карточке «Состояние» формы вещи (`b41`): всегда с годом —
 * «8 окт 2026»; с `withTime` — «8 окт 2026, 19:10». Пояс — Рим.
 */
export function stateDateLabel(
    date: Date,
    locale: string,
    withTime = false
): string {
    const day = shortDate(date, locale, true);
    if (!withTime) return day;
    const time = new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: ORDER_TIME_ZONE,
    }).format(date);
    return `${day}, ${time}`;
}

/**
 * Дата выхода отложенной вещи (задача 36, листы `b40`, `b41`): день и
 * время по Риму — «12 окт» и «10:00». Из них словарь собирает плашку
 * карточки «12 окт, 10:00», статус «Выйдет 12 окт, 10:00» и подпись
 * «Откроется 12 окт в 10:00». Год — только если выход не в нынешнем году
 * (по Риму), как у даты добавления.
 */
export function releaseParts(
    date: Date,
    now: Date,
    locale: string
): { day: string; time: string } {
    const year = (d: Date) =>
        new Intl.DateTimeFormat('en', {
            year: 'numeric',
            timeZone: ORDER_TIME_ZONE,
        }).format(d);
    const time = new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: ORDER_TIME_ZONE,
    }).format(date);
    return { day: shortDate(date, locale, year(date) !== year(now)), time };
}

function shortDate(date: Date, locale: string, withYear: boolean): string {
    const parts = new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        ...(withYear && { year: 'numeric' }),
        timeZone: ORDER_TIME_ZONE,
    }).formatToParts(date);

    const pick = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find(p => p.type === type)?.value ?? '';

    return [pick('day'), pick('month').replace(/\.$/, ''), pick('year')]
        .filter(Boolean)
        .join(' ');
}
