import { describe, expect, it } from 'vitest';

import {
    failedFrames,
    spinGate,
    spinHoldsPage,
    type SpinNode,
} from './spin-node';

/**
 * Узел съёмки и кнопки формы (задача 39, п. 1; сценарии 5 и 10; решения
 * владельца 24 декабря). Без экрана: какое состояние что запирает и
 * когда уход со страницы спрашивает.
 */

const off: SpinNode = { kind: 'off' };
const selected: SpinNode = { kind: 'selected', files: [] };
const compressing: SpinNode = { kind: 'compressing', done: 3, total: 12 };
const uploading: SpinNode = { kind: 'uploading', done: 10, total: 36 };
const failed: SpinNode = {
    kind: 'failed',
    folder: 'shop/x/360-a1',
    frames: 12,
    failed: [
        { set: 'desktop', frame: 4 },
        { set: 'mobile', frame: 4 },
        { set: 'tablet', frame: 11 },
    ],
    done: 33,
};
const placed: SpinNode = {
    kind: 'placed',
    folder: 'shop/x/360-a1',
    frames: 12,
    bytes: 1_000_000,
    previews: null,
};

describe('spinGate — что запирает узел', () => {
    it('без съёмки и со съёмкой на месте — ничего', () => {
        expect(spinGate(off)).toEqual({ publish: null, save: false });
        expect(spinGate(placed)).toEqual({ publish: null, save: false });
    });

    it('пока идут сжатие или загрузка — заперты обе кнопки (решение 24 декабря)', () => {
        expect(spinGate(compressing)).toEqual({
            publish: 'compressing',
            save: true,
        });
        expect(spinGate(uploading)).toEqual({
            publish: 'uploading',
            save: true,
        });
    });

    it('сценарий 5: часть не дошла — только «Опубликовать», черновик сохраняется', () => {
        expect(spinGate(failed)).toEqual({ publish: 'failed', save: false });
    });

    it('файлы выбраны, но не загружены — тоже только «Опубликовать»', () => {
        expect(spinGate(selected)).toEqual({
            publish: 'selected',
            save: false,
        });
    });
});

describe('failedFrames — номера кадров не дошедших файлов', () => {
    it('по одному разу, по порядку', () => {
        expect(
            failedFrames([
                { set: 'tablet', frame: 118 },
                { set: 'desktop', frame: 41 },
                { set: 'mobile', frame: 41 },
                { set: 'desktop', frame: 160 },
            ])
        ).toEqual([41, 118, 160]);
    });
});

describe('сценарий 10: уход со страницы', () => {
    it('во время сжатия и загрузки — спрашивает', () => {
        expect(spinHoldsPage(compressing)).toBe(true);
        expect(spinHoldsPage(uploading)).toBe(true);
    });

    it('выбранное и недогруженное тоже пропало бы — спрашивает', () => {
        expect(spinHoldsPage(selected)).toBe(true);
        expect(spinHoldsPage(failed)).toBe(true);
    });

    it('без съёмки и со съёмкой на месте — узел не держит', () => {
        expect(spinHoldsPage(off)).toBe(false);
        expect(spinHoldsPage(placed)).toBe(false);
    });
});
