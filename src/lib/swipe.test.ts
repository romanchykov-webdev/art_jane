import { describe, expect, it } from 'vitest';

import { SWIPE_MIN_PX, isSideSwipe } from './swipe';

/**
 * Свайп по фото карточки на сенсорном экране — задача 25, сценарий 6.
 * Сторон две, поэтому и влево, и вправо — смена лица на спину и обратно.
 * Страничная часть сценария — `e2e/storefront.spec.ts`.
 */

describe('isSideSwipe — жест меняет сторону', () => {
    it('сценарий 6: свайп влево меняет сторону', () => {
        expect(isSideSwipe(-60, 4)).toBe(true);
    });

    it('сценарий 6: свайп вправо меняет сторону', () => {
        expect(isSideSwipe(60, -4)).toBe(true);
    });

    it('короткое движение пальца — не свайп (это нажатие)', () => {
        expect(isSideSwipe(SWIPE_MIN_PX - 1, 0)).toBe(false);
    });

    it('с порога — уже свайп', () => {
        expect(isSideSwipe(SWIPE_MIN_PX, 0)).toBe(true);
    });

    it('прокрутка страницы вниз с лёгким уводом вбок — не свайп', () => {
        expect(isSideSwipe(45, 120)).toBe(false);
    });

    it('диагональ ближе к вертикали — не свайп', () => {
        expect(isSideSwipe(60, 50)).toBe(false);
    });
});
