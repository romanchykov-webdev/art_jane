import type { Prisma } from '@/generated/prisma';

/**
 * Номер заказа (задача 10, задача 31): `JA-ГГММДД-NNN` — дата создания по
 * Риму и порядковый за этот день, `JA-260929-041`. Тысячный заказ за день —
 * просто четыре цифры, `JA-260929-1000`.
 *
 * Дата — по Риму, а не по UTC: магазин итальянский, и заказ, сделанный в
 * 00:30 по Риму, принадлежит новому дню, хотя по UTC это ещё вечер накануне.
 *
 * Порядковый выдаёт счётчик по дням (`OrderNumberCounter`) — одним
 * атомарным `INSERT … ON CONFLICT … RETURNING` в транзакции, создающей
 * заказ (`checkout.ts`). Уже существовавшим заказам номера выдала миграция
 * `…_add_order_number` — тем же видом, но своим SQL: она история и не
 * меняется вместе с этим файлом.
 */

export const ORDER_TIME_ZONE = 'Europe/Rome';

const dayFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone: ORDER_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

/** День заказа по Риму, `ГГГГ-ММ-ДД` — ключ строки счётчика. */
export function orderDay(createdAt: Date): string {
    const part = (type: Intl.DateTimeFormatPartTypes) =>
        dayFormat.formatToParts(createdAt).find(p => p.type === type)!.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Номер из даты создания и порядкового за день. */
export function formatOrderNumber(createdAt: Date, sequence: number): string {
    const [year, month, day] = orderDay(createdAt).split('-');
    return `JA-${year.slice(2)}${month}${day}-${String(sequence).padStart(3, '0')}`;
}

/**
 * Выдаёт следующий номер дня. Вызывать внутри транзакции, создающей заказ:
 * строка счётчика остаётся заблокированной до её конца, поэтому второй
 * одновременный заказ ждёт и получает следующий номер, а откат транзакции
 * откатывает и номер — дыр не остаётся. Первый заказ дня вставляет строку,
 * второй одновременный упирается в её ключ и идёт веткой `DO UPDATE`.
 */
export async function nextOrderNumber(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    createdAt: Date
): Promise<string> {
    const [{ last }] = await tx.$queryRaw<{ last: number }[]>`
        INSERT INTO "OrderNumberCounter" ("day", "last")
        VALUES (${orderDay(createdAt)}::date, 1)
        ON CONFLICT ("day")
        DO UPDATE SET "last" = "OrderNumberCounter"."last" + 1
        RETURNING "last"
    `;
    return formatOrderNumber(createdAt, last);
}
