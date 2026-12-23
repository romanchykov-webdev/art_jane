import { describe, expect, it } from 'vitest';

import { hasThreeSixty } from './three-sixty';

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
});
