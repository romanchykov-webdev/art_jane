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
    const withYear = year(date) !== year(now);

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
