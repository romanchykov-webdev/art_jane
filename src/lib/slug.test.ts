import { describe, expect, it } from 'vitest';

import { toSlug, withSuffix } from './slug';

/**
 * Адрес вещи и категории на витрине (задача 35, п. 6 и п. 4): строится из
 * названия сам, в латинице. Совпадение с занятым — суффиксом `-2`, `-3`
 * (`b41`, «Адрес строится без участия владельца — один раз»).
 */
describe('toSlug', () => {
    it('латинское название с ёлочками — как у сида', () => {
        expect(toSlug('Longsleeve «Il Mio Mondo»')).toBe(
            'longsleeve-il-mio-mondo'
        );
    });

    it('буквы с ударениями теряют знак, а не букву', () => {
        expect(toSlug('T-shirt «Città è Notte»')).toBe('t-shirt-citta-e-notte');
    });

    it('кириллица переводится в латиницу', () => {
        expect(toSlug('Платья и юбки')).toBe('platya-i-yubki');
        expect(toSlug('Щётка «Ёж»')).toBe('shchetka-ezh');
    });

    it('лишние знаки по краям и подряд схлопываются', () => {
        expect(toSlug('  --Сумка!!  №5 -- ')).toBe('sumka-5');
    });

    it('из одних знаков адреса не выходит — пусто', () => {
        expect(toSlug('«»  !!')).toBe('');
    });
});

describe('withSuffix', () => {
    it('свободный адрес остаётся как есть', () => {
        expect(withSuffix('notte', ['mia'])).toBe('notte');
    });

    it('занятый — с суффиксом -2', () => {
        expect(withSuffix('notte', ['notte'])).toBe('notte-2');
    });

    it('занят и -2 — берётся следующий свободный', () => {
        expect(withSuffix('notte', ['notte', 'notte-2', 'notte-4'])).toBe(
            'notte-3'
        );
    });

    it('чужой адрес с похожим началом не мешает', () => {
        expect(withSuffix('notte', ['notte-bianca'])).toBe('notte');
    });
});
