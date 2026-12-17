import { describe, expect, it } from 'vitest';

import { cartTotal } from './cart-total';

/**
 * Итог корзины (задача 30, сценарий 1): одна функция для шторки и
 * профиля. Цены — в центах, как в базе и в сторе.
 */
describe('cartTotal', () => {
    it('сумма цен вещей в корзине', () => {
        expect(cartTotal([{ price: 15000 }, { price: 12500 }])).toBe(27500);
    });

    it('одна вещь — её цена', () => {
        expect(cartTotal([{ price: 9900 }])).toBe(9900);
    });

    it('пустая корзина — 0', () => {
        expect(cartTotal([])).toBe(0);
    });
});
