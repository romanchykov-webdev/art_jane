import { describe, expect, it } from 'vitest';

import { OrderStatus } from '@/generated/prisma';

import { orderStatusView, STRIPE_SESSION_MINUTES } from './order-status';

/**
 * Что показывает карточка заказа (задача 31, сценарии 4 и 6, лист `b37`).
 *
 * Рубеж — конец сессии Stripe, 32 минуты от создания заказа (решение
 * владельца 19 декабря): по нему отменённый заказ делится на «Отменён» и
 * «Бронь истекла», и до него же идёт таймер ожидающего оплаты. Просроченный
 * по времени, но ещё не отменённый заказ — тоже «Бронь истекла» (решение
 * владельца 19 декабря): бронь уже не его, базу догонит вебхук или cron.
 */
const created = new Date('2026-09-29T10:00:00Z');
const minutes = (n: number) => new Date(created.getTime() + n * 60_000);

function order(
    status: OrderStatus,
    updatedAt: Date = created
): { status: OrderStatus; createdAt: Date; updatedAt: Date } {
    return { status, createdAt: created, updatedAt };
}

describe('orderStatusView', () => {
    it('сессия Stripe — 32 минуты', () => {
        expect(STRIPE_SESSION_MINUTES).toBe(32);
    });

    describe('сценарий 4: отменённый — «Отменён» или «Бронь истекла»', () => {
        it('прожил 32 минуты и больше — «Бронь истекла»', () => {
            expect(
                orderStatusView(order('CANCELLED', minutes(32)), minutes(60))
            ).toEqual({ kind: 'expired' });
            expect(
                orderStatusView(order('CANCELLED', minutes(40)), minutes(60))
            ).toEqual({ kind: 'expired' });
        });

        it('меньше 32 минут — «Отменён»', () => {
            expect(
                orderStatusView(order('CANCELLED', minutes(31.99)), minutes(60))
            ).toEqual({ kind: 'cancelled' });
            expect(
                orderStatusView(order('CANCELLED', minutes(2)), minutes(60))
            ).toEqual({ kind: 'cancelled' });
        });
    });

    describe('сценарий 6: ожидающий оплаты', () => {
        it('показывает оставшиеся минуты до конца сессии', () => {
            expect(orderStatusView(order('PENDING'), minutes(14))).toEqual({
                kind: 'awaiting',
                minutesLeft: 18,
            });
        });

        it('неполная минута считается целой: последняя — «1»', () => {
            expect(orderStatusView(order('PENDING'), minutes(14.5))).toEqual({
                kind: 'awaiting',
                minutesLeft: 18,
            });
            expect(orderStatusView(order('PENDING'), minutes(31.9))).toEqual({
                kind: 'awaiting',
                minutesLeft: 1,
            });
        });

        it('срок прошёл, а статус не сменился — «Бронь истекла», без минут', () => {
            expect(orderStatusView(order('PENDING'), minutes(32))).toEqual({
                kind: 'expired',
            });
            expect(orderStatusView(order('PENDING'), minutes(50))).toEqual({
                kind: 'expired',
            });
        });
    });

    it('оплаченный — «Готовим к отправке», отправленный — «Отправлен»', () => {
        expect(orderStatusView(order('PAID'), minutes(60))).toEqual({
            kind: 'preparing',
        });
        expect(orderStatusView(order('SHIPPED'), minutes(60))).toEqual({
            kind: 'shipped',
        });
    });
});
