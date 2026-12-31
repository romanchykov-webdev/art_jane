import { describe, expect, it } from 'vitest';

import { emptyItemForm, type ItemFormValues } from './panel-item-form';
import {
    draftGaps,
    draftToForm,
    parseDraftInput,
    searchDrafts,
    type DraftCard,
} from './panel-drafts';

/**
 * Черновики (задача 37, лист `b42`): что сохраняется черновиком, строка
 * «чего не хватает» на карточке и поиск по названию. Запись и публикация
 * — `panel-draft-service.db.test.ts`, замок экшенов —
 * `src/actions/panel-drafts.test.ts`.
 */

const ID = '0b7f3a52-6a1e-4d8e-9a43-2b9c5f1e7d10';

const form = (over: Partial<ItemFormValues> = {}): ItemFormValues => ({
    ...emptyItemForm(),
    ...over,
});

const card = (over: Partial<DraftCard> = {}): DraftCard => ({
    id: ID,
    title: null,
    description: null,
    price: null,
    size: null,
    categoryName: null,
    thumbnailFront: null,
    thumbnailBack: null,
    createdAt: new Date('2026-12-23T10:00:00Z'),
    ...over,
});

describe('сценарий 1: черновиком сохраняется любая форма', () => {
    it('пустая форма — черновик без единого поля', () => {
        const parsed = parseDraftInput(form());
        expect(parsed).toEqual({
            ok: true,
            data: {
                front: null,
                back: null,
                title: null,
                category: null,
                size: null,
                price: null,
                materials: null,
                description: null,
                links: [],
                spin: null,
            },
        });
    });

    it('только название — сохраняется название, остальное пусто', () => {
        const parsed = parseDraftInput(form({ title: '  Notte  ' }));
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        expect(parsed.data.title).toBe('Notte');
        expect(parsed.data.price).toBeNull();
        expect(parsed.data.category).toBeNull();
    });

    it('пробелы — то же, что пусто', () => {
        const parsed = parseDraftInput(
            form({ title: '   ', description: ' \n ', size: ' ' })
        );
        expect(parsed.ok && parsed.data).toMatchObject({
            title: null,
            description: null,
            size: null,
        });
    });

    it('введённое переносится: цена — в центах, новая категория — именем', () => {
        const parsed = parseDraftInput(
            form({
                front: `shop/${ID}/front-a1.webp`,
                price: '150,50',
                category: { kind: 'new', name: ' Куртки ' },
                size: 'M (Unisex)',
                materials: 'хлопок',
            })
        );
        expect(parsed.ok && parsed.data).toMatchObject({
            front: `shop/${ID}/front-a1.webp`,
            back: null,
            price: 15050,
            category: { kind: 'new', name: 'Куртки' },
            size: 'M (Unisex)',
            materials: 'хлопок',
        });
    });

    it('шаг «Публикация» черновику не нужен: дата не проверяется', () => {
        const parsed = parseDraftInput(
            form({ publish: 'later', releaseAt: '2001-01-01T10:00' })
        );
        expect(parsed.ok).toBe(true);
    });
});

describe('сценарий 6: введённое проверяется и у черновика', () => {
    it.each([
        ['сто', 'format'],
        ['0', 'notPositive'],
        ['-5', 'notPositive'],
        ['1000000', 'tooBig'],
    ] as const)('цена «%s» — ошибка %s', (price, code) => {
        expect(parseDraftInput(form({ price }))).toEqual({
            ok: false,
            errors: { price: code },
        });
    });

    it('слишком длинное название — ошибка у поля', () => {
        expect(parseDraftInput(form({ title: 'x'.repeat(121) }))).toEqual({
            ok: false,
            errors: { title: 'tooLong' },
        });
    });

    it('слишком длинное имя новой категории — ошибка у поля', () => {
        expect(
            parseDraftInput(
                form({ category: { kind: 'new', name: 'к'.repeat(41) } })
            )
        ).toEqual({ ok: false, errors: { category: 'tooLong' } });
    });

    it('мусор вместо формы — отказ', () => {
        expect(parseDraftInput({ title: 5 })).toEqual({
            ok: false,
            errors: {},
        });
        expect(parseDraftInput(null)).toEqual({ ok: false, errors: {} });
    });
});

describe('сценарии 1 и 3: строка «чего не хватает» на карточке', () => {
    it('пустой черновик — все шесть, в порядке листа', () => {
        expect(draftGaps(card())).toEqual([
            'photos',
            'title',
            'price',
            'category',
            'size',
            'description',
        ]);
    });

    it('есть лицо — не хватает спины, как на `b42`', () => {
        expect(
            draftGaps(
                card({
                    title: 'Longsleeve «Notte»',
                    categoryName: 'Лонгсливы',
                    size: 'M (Unisex)',
                    thumbnailFront: 'https://cdn/front.webp',
                })
            )
        ).toEqual(['back', 'price', 'description']);
    });

    it('есть только спина — не хватает лица', () => {
        expect(
            draftGaps(card({ thumbnailBack: 'https://cdn/back.webp' }))[0]
        ).toBe('front');
    });

    it('всё заполнено — пусто', () => {
        expect(
            draftGaps(
                card({
                    title: 'Ombra',
                    description: 'Описание.',
                    price: 12500,
                    size: 'L',
                    categoryName: 'Футболки',
                    thumbnailFront: 'https://cdn/front.webp',
                    thumbnailBack: 'https://cdn/back.webp',
                })
            )
        ).toEqual([]);
    });
});

describe('сценарий 2: поиск по названию', () => {
    const drafts = [
        card({ id: 'a', title: null }),
        card({ id: 'b', title: 'Longsleeve «Notte»' }),
        card({ id: 'c', title: 'Bag «Sentiero»' }),
    ];

    it('пустой запрос — все, без подсветки', () => {
        expect(searchDrafts(drafts, '  ').map(hit => hit.draft.id)).toEqual([
            'a',
            'b',
            'c',
        ]);
    });

    it('по названию, без учёта регистра — с подсветкой совпадения', () => {
        expect(searchDrafts(drafts, 'notte')).toEqual([
            { draft: drafts[1], range: [12, 17] },
        ]);
    });

    it('черновик без названия поиском не находится', () => {
        expect(searchDrafts(drafts, 'без')).toEqual([]);
        expect(
            searchDrafts(drafts, 'a').map(hit => hit.draft.id)
        ).not.toContain('a');
    });
});

describe('черновик в форме', () => {
    it('пустой черновик — пустая форма', () => {
        expect(
            draftToForm({ ...card(), categoryId: null, materials: null })
        ).toEqual(emptyItemForm());
    });

    it('поля — строками, цена в евро, категория — из нынешних или новая', () => {
        const base = {
            ...card({
                title: 'Notte',
                price: 15050,
                size: 'M',
                thumbnailFront: 'https://cdn/front.webp',
            }),
            materials: 'хлопок',
        };
        expect(draftToForm({ ...base, categoryId: 'cat-1' })).toMatchObject({
            front: 'https://cdn/front.webp',
            back: null,
            title: 'Notte',
            price: '150,50',
            size: 'M',
            materials: 'хлопок',
            category: { kind: 'existing', id: 'cat-1' },
            publish: 'now',
        });
        expect(
            draftToForm({ ...base, categoryId: null, categoryName: 'Куртки' })
                .category
        ).toEqual({ kind: 'new', name: 'Куртки' });
        expect(
            draftToForm({ ...base, price: 15000, categoryId: null }).price
        ).toBe('150');
    });
});

describe('задача 38: ссылки на публикации в черновике', () => {
    it('неверная ссылка сохраняется черновиком, как её ввели (сценарий 3)', () => {
        const parsed = parseDraftInput(
            form({
                links: [
                    { network: 'TIKTOK', url: 'tiktok.com/@jane.art24' },
                    { network: 'INSTAGRAM', url: '' },
                ],
            })
        );
        expect(parsed.ok && parsed.data.links).toEqual([
            { network: 'TIKTOK', url: 'tiktok.com/@jane.art24' },
            { network: 'INSTAGRAM', url: '' },
        ]);
    });

    it('больше четырёх строк — черновик не сохраняется', () => {
        const row = (network: string) => ({ network, url: '' });
        expect(
            parseDraftInput({
                ...form(),
                links: [
                    row('TIKTOK'),
                    row('INSTAGRAM'),
                    row('FACEBOOK'),
                    row('YOUTUBE'),
                    row('TIKTOK'),
                ],
            }).ok
        ).toBe(false);
    });

    it('открытый снова черновик — те же строки в том же порядке', () => {
        const links = [
            { network: 'YOUTUBE', url: 'youtu.be/aB3' },
            { network: 'TIKTOK', url: 'tiktok.com/@jane.art24' },
        ];
        expect(
            draftToForm({
                ...card(),
                categoryId: null,
                materials: null,
                socialLinks: links,
            }).links
        ).toEqual(links);
    });

    it('испорченное поле — строк нет, форма открывается', () => {
        expect(
            draftToForm({
                ...card(),
                categoryId: null,
                materials: null,
                socialLinks: { not: 'a list' },
            }).links
        ).toEqual([]);
    });
});

/**
 * Съёмка в черновике (задача 39, п. 6): черновик хранит только
 * загруженную целиком съёмку — форма присылает её папкой и числом кадров
 * или `null`; в форму черновик возвращает её тем же видом.
 */
describe('задача 39: съёмка в черновике', () => {
    const SPIN = { folder: `shop/${ID}/360-a1`, frames: 12 };

    it('загруженная съёмка уходит в черновик', () => {
        const parsed = parseDraftInput(form({ spin: SPIN }));
        expect(parsed.ok && parsed.data.spin).toEqual(SPIN);
    });

    it('без съёмки — null', () => {
        const parsed = parseDraftInput(form());
        expect(parsed.ok && parsed.data.spin).toBeNull();
    });

    it('съёмка не того вида — отказ разбора', () => {
        expect(
            parseDraftInput(form({ spin: { folder: 1, frames: 12 } as never }))
                .ok
        ).toBe(false);
    });

    it('черновик со съёмкой — в форме папка и число кадров', () => {
        expect(
            draftToForm({
                ...card(),
                categoryId: null,
                materials: null,
                sequenceFolder: SPIN.folder,
                sequenceFrameCount: 12,
            }).spin
        ).toEqual(SPIN);
    });

    it('пустая папка черновика — съёмки нет', () => {
        expect(
            draftToForm({
                ...card(),
                categoryId: null,
                materials: null,
                sequenceFolder: '',
                sequenceFrameCount: 0,
            }).spin
        ).toBeNull();
    });
});
