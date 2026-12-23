import { describe, expect, it } from 'vitest';

import {
    emptyItemForm,
    missingFields,
    parseItemInput,
    type ItemFormValues,
} from './panel-item-form';

/**
 * Форма вещи (задача 35, п. 4–7, лист `b41`): что обязательно, список
 * готовности и проверка на сервере. Пока чего-то не хватает,
 * «Опубликовать» заперта и названо, чего именно (сценарий 2).
 */
const FULL: ItemFormValues = {
    front: 'shop/id/front-a1.webp',
    back: 'shop/id/back-a1.webp',
    title: 'Longsleeve «Il Mio Mondo»',
    category: { kind: 'existing', id: 'cat-1' },
    size: 'M (Unisex)',
    price: '150',
    materials: '',
    description: 'Ручная роспись акрилом.',
};

describe('сценарий 2: список готовности', () => {
    it('пустая форма — не хватает всего, в порядке листа', () => {
        expect(missingFields(emptyItemForm())).toEqual([
            'front',
            'price',
            'back',
            'description',
            'title',
            'categorySize',
        ]);
    });

    it('заполнено всё обязательное — ничего не хватает', () => {
        expect(missingFields(FULL)).toEqual([]);
    });

    it('нет только спины — названа именно она', () => {
        expect(missingFields({ ...FULL, back: null })).toEqual(['back']);
    });

    it('материалы необязательны', () => {
        expect(missingFields({ ...FULL, materials: '' })).toEqual([]);
    });

    it('пробелы — не заполнено', () => {
        expect(
            missingFields({ ...FULL, title: '   ', description: ' \n ' })
        ).toEqual(['description', 'title']);
    });

    it('категория и размер — одна строка: нет любого — не хватает', () => {
        expect(missingFields({ ...FULL, size: '' })).toEqual(['categorySize']);
        expect(missingFields({ ...FULL, category: null })).toEqual([
            'categorySize',
        ]);
    });

    it('новая категория из списка считается выбранной', () => {
        expect(
            missingFields({
                ...FULL,
                category: { kind: 'new', name: 'Платья' },
            })
        ).toEqual([]);
    });

    it('цена ноль или не число — цены нет', () => {
        expect(missingFields({ ...FULL, price: '0' })).toEqual(['price']);
        expect(missingFields({ ...FULL, price: 'сто' })).toEqual(['price']);
    });
});

describe('проверка на сервере', () => {
    it('сценарий 1: цена уходит в центах, лишние пробелы срезаны', () => {
        const result = parseItemInput({
            ...FULL,
            title: '  Longsleeve «Il Mio Mondo» ',
            materials: '  100% Хлопок ',
        });
        expect(result).toEqual({
            ok: true,
            data: {
                front: 'shop/id/front-a1.webp',
                back: 'shop/id/back-a1.webp',
                title: 'Longsleeve «Il Mio Mondo»',
                category: { kind: 'existing', id: 'cat-1' },
                size: 'M (Unisex)',
                price: 15000,
                materials: '100% Хлопок',
                description: 'Ручная роспись акрилом.',
            },
        });
    });

    it('пустые материалы — null', () => {
        const result = parseItemInput(FULL);
        expect(result.ok && result.data.materials).toBeNull();
    });

    it('новая категория — имя без пробелов по краям', () => {
        const result = parseItemInput({
            ...FULL,
            category: { kind: 'new', name: '  Платья ' },
        });
        expect(result.ok && result.data.category).toEqual({
            kind: 'new',
            name: 'Платья',
        });
    });

    it('чего не хватает — ошибки по полям, ничего не пишется', () => {
        const result = parseItemInput({
            ...FULL,
            back: null,
            price: '-5',
            title: '',
        });
        expect(result).toEqual({
            ok: false,
            errors: {
                back: 'required',
                price: 'notPositive',
                title: 'required',
            },
        });
    });

    it('подделанный запрос: не тот тип — ошибка, а не падение', () => {
        expect(parseItemInput(null).ok).toBe(false);
        expect(parseItemInput({ ...FULL, category: { kind: 'x' } }).ok).toBe(
            false
        );
        expect(parseItemInput({ ...FULL, title: 42 }).ok).toBe(false);
    });

    it('слишком длинное название — ошибка', () => {
        const result = parseItemInput({ ...FULL, title: 'а'.repeat(121) });
        expect(result).toEqual({ ok: false, errors: { title: 'tooLong' } });
    });
});
