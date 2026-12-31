import { describe, expect, it } from 'vitest';

import {
    frameNumber,
    framePath,
    hasThreeSixty,
    isOwnSpinFolder,
    newSpinFolder,
    orderFrames,
    SPIN_MAX_FRAMES,
    SPIN_MIN_FRAMES,
} from './three-sixty';

/**
 * Страница вещи без съёмки (задача 35, п. 12, сценарий 1). Раньше
 * `hasThreeSixty={true}` был зашит: у новой вещи вкладка 360° сломалась
 * бы. Считается по папке кадров: пусто — только две фотографии.
 */
describe('hasThreeSixty', () => {
    it('папка и кадры есть — вкладка 360° есть', () => {
        expect(hasThreeSixty('sequence', 174)).toBe(true);
    });

    it('новая вещь: папка пустая, кадров 0 — вкладки нет', () => {
        expect(hasThreeSixty('', 0)).toBe(false);
    });

    it('папка из пробелов — тоже нет', () => {
        expect(hasThreeSixty('   ', 174)).toBe(false);
    });

    it('папка есть, а кадров ноль — нет: показывать нечего', () => {
        expect(hasThreeSixty('sequence', 0)).toBe(false);
    });

    it('своя папка новой вещи — тоже вращение (задача 39, п. 7)', () => {
        expect(
            hasThreeSixty(
                'shop/0b7f3a52-6a1e-4d8e-9a43-2b9c5f1e7d10/360-a1',
                12
            )
        ).toBe(true);
    });
});

/** Кадр, как его отдаёт `<input type="file">`: имя и тип. */
const file = (name: string, type = 'image/jpeg') => ({ name, type });
const frames = (count: number) =>
    Array.from({ length: count }, (_, i) => file(`${i + 1}.jpg`));

/**
 * Сценарий 2 (задача 39): кадры сортируются **по числу в имени, а не по
 * строке** — иначе `10` встал бы сразу после `1` и вращение дёрнулось бы
 * в середине (`b41`).
 */
describe('frameNumber — номер кадра из имени', () => {
    it.each([
        ['frame_2.jpg', 2],
        ['frame_10.jpg', 10],
        ['IMG_0012.JPG', 12],
        ['001.webp', 1],
        ['12.png', 12],
    ])('%s → %i', (name, number) => {
        expect(frameNumber(name)).toBe(number);
    });

    it('чисел несколько — берётся последнее: дата впереди не номер', () => {
        expect(frameNumber('2026-12-24 shot 7.jpg')).toBe(7);
    });

    it('цифры только в расширении не считаются: «photo.mp4» — без номера', () => {
        expect(frameNumber('photo.mp4')).toBeNull();
    });

    it('без числа — null', () => {
        expect(frameNumber('front.jpg')).toBeNull();
    });
});

describe('orderFrames — порядок и проверка выбора (сценарии 2 и 3)', () => {
    it('frame_2, frame_10, frame_1 → 1, 2, 10', () => {
        const picked = [
            file('frame_2.jpg'),
            file('frame_10.jpg'),
            file('frame_1.jpg'),
            ...Array.from({ length: 9 }, (_, i) => file(`frame_${i + 11}.jpg`)),
        ];
        const result = orderFrames(picked);

        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.files.slice(0, 3).map(f => f.name)).toEqual([
            'frame_1.jpg',
            'frame_2.jpg',
            'frame_10.jpg',
        ]);
    });

    it('номера не обязаны идти подряд: важен порядок, а не счёт', () => {
        const picked = Array.from({ length: 12 }, (_, i) =>
            file(`DSC_${(12 - i) * 5}.jpg`)
        );
        const result = orderFrames(picked);

        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.files[0]!.name).toBe('DSC_5.jpg');
        expect(result.files[11]!.name).toBe('DSC_60.jpg');
    });

    it(`ровно ${SPIN_MIN_FRAMES} и ровно ${SPIN_MAX_FRAMES} — годятся`, () => {
        expect(orderFrames(frames(SPIN_MIN_FRAMES)).ok).toBe(true);
        expect(orderFrames(frames(SPIN_MAX_FRAMES)).ok).toBe(true);
    });

    it('11 файлов — «мало», до сжатия', () => {
        expect(orderFrames(frames(11))).toEqual({
            ok: false,
            problem: 'tooFew',
            count: 11,
        });
    });

    it('361 файл — «много»', () => {
        expect(orderFrames(frames(361))).toEqual({
            ok: false,
            problem: 'tooMany',
            count: 361,
        });
    });

    it('не картинка среди выбранных — ошибка с её именем', () => {
        const picked = [...frames(12), file('notes.pdf', 'application/pdf')];
        expect(orderFrames(picked)).toEqual({
            ok: false,
            problem: 'notImage',
            name: 'notes.pdf',
        });
    });

    it('не картинка проверяется раньше счёта: 11 файлов и PDF — про PDF', () => {
        const picked = [...frames(10), file('a.pdf', 'application/pdf')];
        expect(orderFrames(picked)).toMatchObject({ problem: 'notImage' });
    });

    /**
     * Решение владельца по проверке (24 декабря): HEIC и HEIF не
     * подготовит ни один браузер — Chrome, Edge и Firefox их не открывают,
     * Safari не сохраняет WebP. Раньше форма их брала, а после сжатия
     * писала «Попробуйте ещё раз» — повтор не помогал. Теперь — свой отказ
     * с именем файла, до сжатия.
     */
    it.each([
        ['IMG_0007.HEIC', 'image/heic'],
        ['IMG_0007.heif', 'image/heif'],
        ['IMG_0007.heic', 'image/heic-sequence'],
        ['IMG_0007.HEIF', 'image/heif-sequence'],
    ])('%s (%s) — отказ «HEIC» с именем файла', (name, type) => {
        const picked = [...frames(12), file(name, type)];
        expect(orderFrames(picked)).toEqual({
            ok: false,
            problem: 'heic',
            name,
        });
    });

    it('HEIC без типа (так его отдаёт Chrome на Windows) узнаётся по расширению — не «не картинка»', () => {
        const picked = [...frames(12), file('IMG_0007.HEIC', '')];
        expect(orderFrames(picked)).toEqual({
            ok: false,
            problem: 'heic',
            name: 'IMG_0007.HEIC',
        });
    });

    it('HEIC проверяется раньше счёта: 11 файлов и HEIC — про HEIC', () => {
        const picked = [...frames(10), file('IMG_1.heic', 'image/heic')];
        expect(orderFrames(picked)).toMatchObject({ problem: 'heic' });
    });

    it('«heic» в середине имени — не HEIC: решает расширение', () => {
        const picked = Array.from({ length: 12 }, (_, i) =>
            file(`heic-test_${i + 1}.jpg`)
        );
        expect(orderFrames(picked).ok).toBe(true);
    });

    /**
     * Решение окна (сценарий 2): имя без числа — ошибка, а не порядок
     * выбора. Порядок выбора в окне файлов браузер не обещает: на macOS
     * и Windows он разный, и вращение тихо перемешалось бы.
     */
    it('имя без числа — ошибка с этим именем', () => {
        const picked = [...frames(12), file('cover.jpg')];
        expect(orderFrames(picked)).toEqual({
            ok: false,
            problem: 'noNumber',
            name: 'cover.jpg',
        });
    });

    it('два кадра с одним номером — ошибка: порядок между ними неизвестен', () => {
        const picked = [...frames(12), file('frame_007.jpg')];
        expect(orderFrames(picked)).toEqual({
            ok: false,
            problem: 'duplicate',
            name: 'frame_007.jpg',
        });
    });
});

const ID = '0b7f3a52-6a1e-4d8e-9a43-2b9c5f1e7d10';

describe('папка съёмки — своя у каждой загрузки (п. 3)', () => {
    it('внутри папки вещи: shop/<id>/360-<хвост>', () => {
        expect(newSpinFolder(ID, 'a1b2c3')).toBe(`shop/${ID}/360-a1b2c3`);
    });

    it('адрес кадра — набор и три цифры с единицы', () => {
        expect(framePath(`shop/${ID}/360-a1`, 'tablet', 7)).toBe(
            `shop/${ID}/360-a1/tablet/007.webp`
        );
        expect(framePath('sequence', 'desktop', 174)).toBe(
            'sequence/desktop/174.webp'
        );
    });

    it('своя папка — только этой вещи и только того вида, что выдаёт сервер', () => {
        expect(isOwnSpinFolder(ID, `shop/${ID}/360-a1b2c3`)).toBe(true);

        const other = '11111111-2222-4333-8444-555555555555';
        expect(isOwnSpinFolder(ID, `shop/${other}/360-a1b2c3`)).toBe(false);
        expect(isOwnSpinFolder(ID, `shop/${ID}`)).toBe(false);
        expect(isOwnSpinFolder(ID, `shop/${ID}/front-a1`)).toBe(false);
        expect(isOwnSpinFolder(ID, `shop/${ID}/360-a1/../../x`)).toBe(false);
        expect(isOwnSpinFolder(ID, `shop/${ID}/360-`)).toBe(false);
        expect(isOwnSpinFolder(ID, 'sequence')).toBe(false);
        expect(isOwnSpinFolder('not-an-id', 'shop/not-an-id/360-a1')).toBe(
            false
        );
    });
});
