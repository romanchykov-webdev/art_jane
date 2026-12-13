import { describe, expect, it } from 'vitest';

import { getProductPageActions } from './product-page-actions';

/**
 * Что стоит на странице вещи под характеристиками — задача 26, сценарии
 * 1–4. Страничная часть тех же сценариев — `e2e/product-page.spec.ts`.
 */

describe('getProductPageActions — кнопки страницы вещи', () => {
    it('сценарий 1: в продаже — «В корзину» и сердце', () => {
        expect(getProductPageActions('AVAILABLE', true)).toEqual({
            kind: 'buy',
        });
        expect(getProductPageActions('AVAILABLE', false)).toEqual({
            kind: 'buy',
        });
    });

    it('сценарий 2: продана — плашка вместо кнопки, переход к похожим', () => {
        expect(getProductPageActions('SOLD', true)).toEqual({
            kind: 'gone',
            tone: 'sold',
            similar: true,
        });
    });

    it('сценарий 3: продана, похожих нет — кнопки не ведут в пустоту', () => {
        expect(getProductPageActions('SOLD', false)).toEqual({
            kind: 'gone',
            tone: 'sold',
            similar: false,
        });
    });

    it('сценарий 4: забронирована — плашка о брони, без перехода к похожим', () => {
        // На `b30` у брони перехода к похожим нет: бронь может спасть.
        expect(getProductPageActions('RESERVED', true)).toEqual({
            kind: 'gone',
            tone: 'hold',
            similar: false,
        });
    });
});
