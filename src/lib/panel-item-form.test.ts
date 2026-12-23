import { describe, expect, it } from 'vitest';

import {
    emptyItemForm,
    missingFields,
    parseItemInput,
    releaseProblem,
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
    publish: 'now',
    releaseAt: '',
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
                publishedAt: null,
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

/**
 * Шаг «Публикация» (задача 36, п. 5, лист `b41`): «Опубликовать сразу»
 * или «Отложить до даты» с датой и временем по Риму. Дата — в будущем;
 * прошедшая — строка под полем и отказ сервера. Пункта «Оставить
 * черновиком» в этой задаче нет (задача 37).
 */
describe('задача 36: публикация', () => {
    // 23 декабря 2026, 13:00 по Риму.
    const NOW = new Date('2026-12-23T12:00:00Z');

    it('новая форма — «Опубликовать сразу», поле даты пустое', () => {
        expect(emptyItemForm()).toMatchObject({
            publish: 'now',
            releaseAt: '',
        });
    });

    it('«сразу» — дата выхода не задана: сервис решает сам', () => {
        const result = parseItemInput(FULL, NOW);
        expect(result.ok && result.data.publishedAt).toBeNull();
    });

    it('«отложить» на завтра 10:00 по Риму — в данных UTC', () => {
        const result = parseItemInput(
            { ...FULL, publish: 'later', releaseAt: '2026-12-24T10:00' },
            NOW
        );
        expect(result.ok && result.data.publishedAt?.toISOString()).toBe(
            '2026-12-24T09:00:00.000Z'
        );
    });

    it('сценарий 4: прошедшая дата — ошибка у поля', () => {
        const result = parseItemInput(
            { ...FULL, publish: 'later', releaseAt: '2026-12-23T12:59' },
            NOW
        );
        expect(result).toEqual({ ok: false, errors: { releaseAt: 'past' } });
    });

    it('«отложить» на эту самую минуту — тоже прошлое', () => {
        const result = parseItemInput(
            { ...FULL, publish: 'later', releaseAt: '2026-12-23T13:00' },
            NOW
        );
        expect(result).toEqual({ ok: false, errors: { releaseAt: 'past' } });
    });

    it('«отложить» без даты или с кривой датой — заполнить поле', () => {
        for (const releaseAt of ['', '  ', 'завтра', '2026-02-30T10:00']) {
            const result = parseItemInput(
                { ...FULL, publish: 'later', releaseAt },
                NOW
            );
            expect(result).toEqual({
                ok: false,
                errors: { releaseAt: 'required' },
            });
        }
    });

    it('при «сразу» поле даты не проверяется', () => {
        const result = parseItemInput(
            { ...FULL, publish: 'now', releaseAt: '2020-01-01T10:00' },
            NOW
        );
        expect(result.ok).toBe(true);
    });

    it('подделанный выбор публикации — ошибка, а не падение', () => {
        expect(parseItemInput({ ...FULL, publish: 'draft' }, NOW).ok).toBe(
            false
        );
    });

    it('форма знает о проблеме с датой до отправки — кнопка заперта', () => {
        expect(releaseProblem(FULL, NOW)).toBeNull();
        expect(
            releaseProblem({ ...FULL, publish: 'later', releaseAt: '' }, NOW)
        ).toBe('required');
        expect(
            releaseProblem(
                { ...FULL, publish: 'later', releaseAt: '2026-12-01T10:00' },
                NOW
            )
        ).toBe('past');
        expect(
            releaseProblem(
                { ...FULL, publish: 'later', releaseAt: '2026-12-24T10:00' },
                NOW
            )
        ).toBeNull();
    });

    it('список готовности о дате не знает: на b41 такой строки нет', () => {
        expect(
            missingFields({ ...FULL, publish: 'later', releaseAt: '' })
        ).toEqual([]);
    });
});
