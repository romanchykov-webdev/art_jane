import type { Prisma } from '@/generated/prisma';

/**
 * Одно правило «вещь вышла» (задача 36, п. 2): `publishedAt <= now`.
 * Вещь с датой выхода в будущем для покупателя не существует — её
 * страница «Страницы нет», в списках витрины, корзине, избранном и
 * профиле её не видно, оформить её нельзя. Записи в корзинах и избранном
 * не удаляются и возвращаются с выходом вещи.
 *
 * Через это правило идут **все** пути покупателя
 * (`src/lib/storefront-queries.ts` и запросы, что его зовут). История
 * заказов не фильтруется: купленное остаётся купленным. Панель видит всё.
 *
 * `now` приходит снаружи: один запрос — одно мгновение, и тесты задают его
 * сами.
 */
export function releasedWhere(now: Date) {
    return { publishedAt: { lte: now } } satisfies Prisma.ProductWhereInput;
}

export function isReleased(item: { publishedAt: Date }, now: Date): boolean {
    return item.publishedAt.getTime() <= now.getTime();
}
