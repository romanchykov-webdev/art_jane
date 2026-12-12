import { describe, expect, it, vi } from 'vitest';

// `notFound` из Next бросает особую ошибку; здесь достаточно знать, что
// рендер обрывается именно им, а не перенаправлением.
vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND');
    },
}));

const { requireLocale } = await import('./locale');

describe('requireLocale — язык из адреса', () => {
    it('знакомый язык возвращает как есть', () => {
        expect(requireLocale('ru')).toBe('ru');
    });

    it('незнакомый язык обрывает рендер через notFound', () => {
        expect(() => requireLocale('xx')).toThrow('NEXT_NOT_FOUND');
    });

    it('подставленный адрес вместо языка — тоже 404, а не перенаправление', () => {
        expect(() => requireLocale('//evil.com')).toThrow('NEXT_NOT_FOUND');
        expect(() => requireLocale('%2F%2Fevil.com')).toThrow('NEXT_NOT_FOUND');
    });
});
