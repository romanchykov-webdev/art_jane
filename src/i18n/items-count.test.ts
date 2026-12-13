import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import messages from '../../messages/ru.json';

/**
 * Счётчик вещей в шапках шторок и в подписях кнопок на телефоне (задача 27,
 * сценарий 1): склонение — правилами множественного числа `next-intl`
 * (ICU `plural`), а не вручную. Что счётчик равен числу строк шторки —
 * `e2e/sheets.spec.ts`.
 */
describe('счётчик вещей', () => {
    const t = createTranslator({
        locale: 'ru',
        messages,
        namespace: 'common',
    });

    it.each([
        [1, '1 вещь'],
        [2, '2 вещи'],
        [5, '5 вещей'],
        [11, '11 вещей'],
        [21, '21 вещь'],
        [22, '22 вещи'],
    ])('%i → «%s»', (count, expected) => {
        expect(t('items', { count })).toBe(expected);
    });
});
