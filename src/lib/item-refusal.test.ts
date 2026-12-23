import { describe, expect, it } from 'vitest';

import ru from '../../messages/ru.json';
import { refusalKey, type FormRefusal } from './item-refusal';

/**
 * Каждый отказ экшенов формы вещи доходит до владельца (доводка задачи
 * 35, п. 2): у каждого кода — свой текст в словаре, а не молчание и не
 * общий «не удалось» там, где причина известна.
 */
const CODES: FormRefusal[] = [
    'FORBIDDEN',
    'INVALID',
    'INTERNAL',
    'EXISTS',
    'BAD_PHOTO',
    'NO_CATEGORY',
    'NOT_FOUND',
    'PAYING',
    // Черновика уже нет — опубликован или удалён в другой вкладке (задача 37).
    'GONE',
];

function text(key: string): unknown {
    return key
        .split('.')
        .reduce<unknown>(
            (node, part) => (node as Record<string, unknown>)?.[part],
            ru.panel.form
        );
}

describe('refusalKey', () => {
    it.each(CODES)('%s — свой текст в словаре', code => {
        const key = refusalKey(code);
        expect(typeof text(key)).toBe('string');
        expect(text(key)).not.toBe('');
    });

    it('у известных причин — разные тексты, общий — только у INTERNAL', () => {
        const keys = CODES.map(refusalKey);
        expect(new Set(keys).size).toBe(CODES.length);
    });

    it('незнакомый код — общий текст, а не пусто', () => {
        expect(refusalKey('SOMETHING_NEW' as FormRefusal)).toBe(
            refusalKey('INTERNAL')
        );
    });
});
