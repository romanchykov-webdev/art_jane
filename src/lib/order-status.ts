import type { OrderStatus } from '@/generated/prisma';

/**
 * Сколько живёт сессия Stripe Checkout (`expires_at` в `checkout.ts`).
 * Бронь в базе — 40 минут (`Order.expiresAt`), но на 32-й минуте Stripe
 * присылает `checkout.session.expired`, и вебхук отменяет заказ. Поэтому
 * настоящий срок брони для покупателя — 32 минуты.
 */
export const STRIPE_SESSION_MINUTES = 32;

const SESSION_MS = STRIPE_SESSION_MINUTES * 60 * 1000;

export type OrderStatusView =
    | { kind: 'awaiting'; minutesLeft: number }
    | { kind: 'preparing' }
    | { kind: 'shipped' }
    | { kind: 'cancelled' }
    | { kind: 'expired' };

/**
 * Что показывает карточка заказа в профиле (лист `b37`).
 *
 * - **Ожидает оплаты** — с минутами до конца сессии Stripe (решение
 *   владельца 19 декабря: не до `expiresAt`, который на 8 минут дальше).
 *   Неполная минута считается целой: последняя — «1», не «0».
 * - **Бронь истекла** — отменённый заказ, проживший 32 минуты и больше
 *   (`updatedAt − createdAt`: дожил до конца сессии, значит не успели
 *   оплатить; решение 8 октября, без нового поля). И ожидающий оплаты, чей
 *   срок уже вышел, а статус ещё не сменился — вебхук не дошёл, cron не
 *   запускался (решение владельца 19 декабря): бронь уже не его.
 * - **Отменён** — отменённый раньше: ушёл со страницы оплаты или откат.
 *
 * Правило «32 минуты» верно, пока в Stripe только карты (`['card']`): с
 * отложенными способами `async_payment_failed` может прийти через сутки, и
 * такую отмену оно назовёт истёкшей бронью (оговорка на `b37`).
 */
export function orderStatusView(
    order: { status: OrderStatus; createdAt: Date; updatedAt: Date },
    now: Date
): OrderStatusView {
    const created = order.createdAt.getTime();

    switch (order.status) {
        case 'PENDING': {
            const left = created + SESSION_MS - now.getTime();
            if (left <= 0) return { kind: 'expired' };
            return { kind: 'awaiting', minutesLeft: Math.ceil(left / 60_000) };
        }
        case 'PAID':
            return { kind: 'preparing' };
        case 'SHIPPED':
            return { kind: 'shipped' };
        case 'CANCELLED':
            return order.updatedAt.getTime() - created >= SESSION_MS
                ? { kind: 'expired' }
                : { kind: 'cancelled' };
    }
}
