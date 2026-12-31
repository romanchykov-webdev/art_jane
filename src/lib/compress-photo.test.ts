import { describe, expect, it } from 'vitest';

import { photoProblem } from './compress-photo';

/** Фото, как его отдаёт `<input type="file">`: имя и тип. */
const file = (name: string, type: string) => ({ name, type });

/**
 * Фото лица и спины до сжатия (задача 35, п. 3; доводка задачи 39 по
 * решению владельца 24 декабря). HEIC и HEIF не открывает ни Chrome, ни
 * Edge, ни Firefox, а Safari не сохраняет WebP: раньше форма брала такое
 * фото, а после сжатия писала общее «Не удалось загрузить фото.
 * Попробуйте ещё раз» — повтор не помогал. Теперь — отказ до сжатия.
 */
describe('photoProblem — годится ли фото до сжатия', () => {
    it.each([
        ['front.jpg', 'image/jpeg'],
        ['front.png', 'image/png'],
        ['front.webp', 'image/webp'],
        ['front.avif', 'image/avif'],
    ])('%s (%s) — годится', (name, type) => {
        expect(photoProblem(file(name, type))).toBeNull();
    });

    it.each([
        ['IMG_0007.HEIC', 'image/heic'],
        ['IMG_0007.heif', 'image/heif'],
        ['IMG_0007.heic', 'image/heic-sequence'],
        ['IMG_0007.HEIF', 'image/heif-sequence'],
    ])('%s (%s) — «HEIC», а не сжатие', (name, type) => {
        expect(photoProblem(file(name, type))).toBe('heic');
    });

    it('HEIC без типа (так его отдаёт Chrome на Windows) узнаётся по расширению — не «не фотография»', () => {
        expect(photoProblem(file('IMG_0007.HEIC', ''))).toBe('heic');
    });

    it('не картинка — «не фотография»', () => {
        expect(photoProblem(file('notes.pdf', 'application/pdf'))).toBe(
            'notImage'
        );
    });

    it('«heic» в середине имени — не HEIC: решает расширение', () => {
        expect(photoProblem(file('heic-test.jpg', 'image/jpeg'))).toBeNull();
    });
});
