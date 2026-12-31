import { describe, expect, it } from 'vitest';

import {
    emptyItemForm,
    missingFields,
    parseItemInput,
    rebaseFormValues,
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
    links: [],
    spin: null,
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
                links: [],
                spin: null,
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

describe('задача 38, сценарий 6: ссылки на публикации при публикации', () => {
    it('верная ссылка — нормальный адрес без хвоста, порядок формы', () => {
        const parsed = parseItemInput({
            ...FULL,
            links: [
                { network: 'INSTAGRAM', url: 'instagram.com/reel/C9x' },
                {
                    network: 'TIKTOK',
                    url: 'vm.tiktok.com/ZNd8Jw2aQ/?_t=ZN-8sXyz&_r=1',
                },
            ],
        });
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        expect(parsed.data.links).toEqual([
            { network: 'INSTAGRAM', url: 'https://instagram.com/reel/C9x' },
            { network: 'TIKTOK', url: 'https://vm.tiktok.com/ZNd8Jw2aQ/' },
        ]);
    });

    it('ссылка на канал — отказ с ошибкой у строки, остальное в порядке', () => {
        expect(
            parseItemInput({
                ...FULL,
                links: [{ network: 'TIKTOK', url: 'tiktok.com/@jane.art24' }],
            })
        ).toEqual({ ok: false, errors: { links: ['channel'] } });
    });

    it('ссылок нет или поля нет — набор пуст', () => {
        const parsed = parseItemInput({ ...FULL, links: undefined });
        expect(parsed.ok && parsed.data.links).toEqual([]);
    });

    it('шаг необязательный: в списке готовности ссылок нет', () => {
        expect(
            missingFields({
                ...FULL,
                links: [{ network: 'TIKTOK', url: 'tiktok.com/@jane' }],
            })
        ).toEqual([]);
    });
});

describe('доводка задачи 38: свежее с сервера поверх формы', () => {
    const URL_BACK =
        'https://x.supabase.co/storage/v1/object/public/jane-art/shop/id/back-a1.webp';
    /** Отправлено «Сохранить». */
    const sent: ItemFormValues = { ...FULL, title: '  Новое имя ' };
    /** Пришло с сервера: адрес вместо пути, название обрезано. */
    const server: ItemFormValues = {
        ...sent,
        back: URL_BACK,
        title: 'Новое имя',
    };

    it('ничего не меняли после «Сохранить» — в форме то, что в базе', () => {
        expect(rebaseFormValues(sent, sent, server)).toEqual(server);
    });

    it('фото, выбранное сразу после тоста, не пропадает', () => {
        const current = { ...sent, back: 'shop/id/back-b2.webp' };
        expect(rebaseFormValues(current, sent, server)).toEqual({
            ...server,
            back: 'shop/id/back-b2.webp',
        });
    });

    it('поле и ссылки, изменённые после «Сохранить», не пропадают', () => {
        const links = [
            { network: 'TIKTOK' as const, url: 'vm.tiktok.com/ZNd8Jw2aQ' },
        ];
        const current = { ...sent, price: '99,50', links };
        expect(rebaseFormValues(current, sent, server)).toEqual({
            ...server,
            price: '99,50',
            links,
        });
    });

    it('новая категория после сохранения приходит заведённой', () => {
        const withNew: ItemFormValues = {
            ...sent,
            category: { kind: 'new', name: 'Худи' },
        };
        const saved: ItemFormValues = {
            ...server,
            category: { kind: 'existing', id: 'cat-9' },
        };
        expect(rebaseFormValues(withNew, withNew, saved).category).toEqual({
            kind: 'existing',
            id: 'cat-9',
        });
    });
});

/**
 * Съёмка 360° (задача 39, п. 1 и 4): шаг необязательный — в список
 * готовности не входит; на сервер форма шлёт «папка + число кадров» или
 * «съёмки нет», и это доходит до сервиса как есть — папку и файлы
 * проверяет он (`panel-spin.db.test.ts`).
 */
describe('задача 39: съёмка 360°', () => {
    const SPIN = { folder: 'shop/id/360-a1', frames: 12 };

    it('новая форма — без съёмки', () => {
        expect(emptyItemForm().spin).toBeNull();
    });

    it('без съёмки вещь готова: шаг необязательный', () => {
        expect(missingFields({ ...FULL, spin: null })).toEqual([]);
    });

    it('съёмка уходит в сервис папкой и числом кадров', () => {
        const parsed = parseItemInput({ ...FULL, spin: SPIN });
        expect(parsed.ok && parsed.data.spin).toEqual(SPIN);
    });

    it('без поля spin (старый клиент) — «съёмки нет»', () => {
        const old: Partial<ItemFormValues> = { ...FULL };
        delete old.spin;
        const parsed = parseItemInput(old);
        expect(parsed.ok && parsed.data.spin).toBeNull();
    });

    it.each([
        ['кадры строкой', { folder: 'shop/id/360-a1', frames: '12' }],
        ['кадры дробью', { folder: 'shop/id/360-a1', frames: 12.5 }],
        ['без папки', { frames: 12 }],
        ['не объект', 'shop/id/360-a1'],
    ])('%s — отказ разбора', (_, spin) => {
        expect(parseItemInput({ ...FULL, spin }).ok).toBe(false);
    });
});
