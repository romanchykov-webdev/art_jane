import type { createFormatter } from 'next-intl';

import type { ProductStatus } from '@/generated/prisma';

/**
 * Что карточка вещи показывает на месте кнопки «В корзину» (задача 25,
 * сценарии 2–4, лист `b31`).
 *
 * `reserved.until` — время, которое можно показать покупателю: только
 * будущее и только в браузере. На сервере (`now === null`) времени нет:
 * он живёт в UTC и подставил бы чужой час. Истёкшая бронь, которую
 * уборка по расписанию ещё не сняла, — тоже без времени: прошедшее время
 * показывать нельзя, а положить вещь в корзину сервер всё равно не даст.
 */
export type CardState =
    | { kind: 'available' }
    | { kind: 'sold' }
    | { kind: 'reserved'; until: Date | null };

export function getCardState(
    status: ProductStatus,
    reservedUntil: Date | null,
    now: Date | null
): CardState {
    switch (status) {
        case 'AVAILABLE':
            return { kind: 'available' };
        case 'SOLD':
            return { kind: 'sold' };
        case 'RESERVED': {
            const live =
                now !== null &&
                reservedUntil !== null &&
                reservedUntil.getTime() > now.getTime();
            return { kind: 'reserved', until: live ? reservedUntil : null };
        }
    }
}

type Formatter = ReturnType<typeof createFormatter>;

/**
 * Часы и минуты окончания брони в поясе покупателя. Пояс передаётся явно:
 * `next-intl` в клиентских компонентах наследует пояс сервера (UTC).
 */
export function holdTime(
    format: Formatter,
    until: Date,
    timeZone: string
): string {
    return format.dateTime(until, {
        hour: '2-digit',
        minute: '2-digit',
        timeZone,
    });
}
