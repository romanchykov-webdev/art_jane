import type { CheckoutSessions } from './panel-item-service';
import { stripe } from './stripe';

/**
 * Закрытие страницы оплаты Stripe для «Продана» (задача 35, решение
 * владельца 23 декабря). Закрытая сессия оплатить уже нельзя; Stripe
 * пришлёт `checkout.session.expired`, и вебхук ничего не изменит: заказ к
 * тому времени уже отменён, а вещь не в брони.
 *
 * Закрыть не вышло — смотрим, почему. Сессия завершена: покупатель
 * успел заплатить (или ушёл в отложенный платёж) — это `'paid'`, отметку
 * ставить нельзя. Сессия уже истекла — то, чего и добивались.
 */
export const stripeCheckoutSessions: CheckoutSessions = {
    async expire(sessionId) {
        try {
            await stripe.checkout.sessions.expire(sessionId);
            return 'expired';
        } catch (error) {
            const session = await stripe.checkout.sessions.retrieve(sessionId);
            if (session.status === 'complete') return 'paid';
            if (session.status === 'expired') return 'expired';
            throw error;
        }
    },
};
