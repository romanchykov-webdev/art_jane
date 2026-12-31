import type { SpinFileKey } from './spin-upload';

/**
 * Узел «Вращение 360°» формы вещи (задача 39, лист `b41`) — состояния и
 * то, что они запирают. Без экрана: экран — `spin-step.tsx`.
 *
 * Состояния `b41`, кроме «Прервано» (задача 40): выключено, файлы
 * выбраны, фаза 1 — сжатие, фаза 2 — загрузка, часть не дошла, на месте.
 */

/** Первый, средний и последний кадр — проверить порядок (`b41`). */
export interface SpinPreviews {
    urls: [string, string, string];
    numbers: [number, number, number];
}

export type SpinNode =
    | { kind: 'off' }
    | { kind: 'selected'; files: readonly File[] }
    /** Фаза 1: кадров сжато `done` из `total`. */
    | { kind: 'compressing'; done: number; total: number }
    /** Фаза 2: файлов дошло `done` из `total` (3 × N). */
    | { kind: 'uploading'; done: number; total: number }
    | {
          kind: 'failed';
          /** `null` — сервер не завёл папку: не дошло ничего. */
          folder: string | null;
          frames: number;
          failed: readonly SpinFileKey[];
          /** Сколько файлов дошло из 3 × N. */
          done: number;
      }
    | {
          kind: 'placed';
          folder: string;
          frames: number;
          /** Вес трёх наборов; `null` — не знаем (хранилище не ответило). */
          bytes: number | null;
          previews: SpinPreviews | null;
      };

export type SpinLock = 'selected' | 'compressing' | 'uploading' | 'failed';

/**
 * Что запирает узел. Начатая и не догруженная съёмка запирает только
 * «Опубликовать» (`b41`); пока идут сжатие или загрузка, заперты обе
 * кнопки, как при загрузке фото (решение владельца 24 декабря: иначе
 * «Сохранить черновиком» в новой вещи перешла бы на адрес черновика и
 * оборвала загрузку).
 */
export function spinGate(node: SpinNode): {
    publish: SpinLock | null;
    save: boolean;
} {
    switch (node.kind) {
        case 'compressing':
        case 'uploading':
            return { publish: node.kind, save: true };
        case 'selected':
        case 'failed':
            return { publish: node.kind, save: false };
        default:
            return { publish: null, save: false };
    }
}

/**
 * Уход со страницы спрашивает «Уйти без сохранения?» (сценарий 10):
 * загрузка идёт из браузера и умирает с вкладкой; выбранное и
 * недогруженное тоже пропало бы.
 */
export function spinHoldsPage(node: SpinNode): boolean {
    return spinGate(node).publish !== null;
}

/** Номера кадров не дошедших файлов — по разу, по порядку. */
export function failedFrames(keys: readonly SpinFileKey[]): number[] {
    return [...new Set(keys.map(key => key.frame))].sort((a, b) => a - b);
}

/** Номера первого, среднего и последнего кадра. */
export function previewNumbers(frames: number): [number, number, number] {
    return [1, Math.max(1, Math.ceil(frames / 2)), frames];
}
