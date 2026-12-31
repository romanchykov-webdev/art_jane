/**
 * Съёмка 360° вещи (задачи 35 и 39, лист `b41`).
 *
 * - **Витрина.** Вращение есть, если папка кадров не пустая и кадров
 *   больше нуля (`hasThreeSixty`). Адрес кадра —
 *   `<папка>/<desktop|tablet|mobile>/<NNN>.webp`, номер с единицы, три
 *   цифры (`framePath`): так её читает `product-3d-view.tsx`.
 * - **Папка.** У вещей сида — одна общая `sequence` (174 кадра); её не
 *   удаляет никто и никогда. Новая съёмка из панели ложится в свою папку
 *   внутри папки вещи, своя у каждой загрузки:
 *   `shop/<id>/360-<хвост>` (`newSpinFolder`). Замена съёмки — новая
 *   папка, а не перезапись: витрина не покажет старые кадры из кэша.
 * - **Кадры.** Число заранее не задаётся — его определяют выбранные
 *   файлы, от 12 до 360 (решение владельца 24 декабря); порядок — **по
 *   числу в имени, а не по строке** (`orderFrames`), иначе `10` встал бы
 *   после `1`.
 */

export const SPIN_MIN_FRAMES = 12;
export const SPIN_MAX_FRAMES = 360;

/** Три набора кадров — под компьютер, планшет и телефон. */
export const SPIN_SETS = ['desktop', 'tablet', 'mobile'] as const;
export type SpinSet = (typeof SPIN_SETS)[number];

/**
 * Ширина набора — по нынешней съёмке сида: 1280 × 720, 1024 × 576,
 * 640 × 360 (сверено 24 декабря). Пропорции сохраняются, меньше не
 * растягиваем.
 */
export const SPIN_WIDTHS: Record<SpinSet, number> = {
    desktop: 1280,
    tablet: 1024,
    mobile: 640,
};

/** Общая съёмка вещей сида: её папку не удаляет ни замена, ни удаление. */
export const SEED_SPIN_FOLDER = 'sequence';

/** Съёмка в форме и на сервере: папка и число кадров. */
export interface SpinValue {
    folder: string;
    frames: number;
}

/**
 * Есть ли у вещи съёмка 360° (задача 35, п. 12). Без неё на странице
 * вещи только две фотографии, без вкладки «360°».
 */
export function hasThreeSixty(folder: string, frames: number): boolean {
    return folder.trim() !== '' && frames > 0;
}

/** Имя кадра: `007.webp`. */
export function frameName(frame: number): string {
    return `${String(frame).padStart(3, '0')}.webp`;
}

export function framePath(folder: string, set: SpinSet, frame: number): string {
    return `${folder}/${set}/${frameName(frame)}`;
}

export function isSpinSet(value: unknown): value is SpinSet {
    return SPIN_SETS.includes(value as SpinSet);
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export function newSpinFolder(id: string, nonce: string): string {
    return `shop/${id}/360-${nonce}`;
}

/** Папка того вида, что выдаёт сервер, и именно этой вещи. */
export function isOwnSpinFolder(id: string, folder: string): boolean {
    if (!new RegExp(`^${UUID}$`).test(id)) return false;
    return new RegExp(`^shop/${id}/360-[a-z0-9]+$`).test(folder);
}

/**
 * Номер кадра — **последнее** число в имени без расширения: в
 * `2026-12-24 shot 7.jpg` впереди дата, а кадр — 7. Нет числа — `null`.
 */
export function frameNumber(name: string): number | null {
    const base = name.replace(/\.[^.]*$/, '');
    const found = base.match(/\d+/g);
    if (!found) return null;
    return Number(found[found.length - 1]);
}

/** Годится ли файл как кадр: картинка, которую браузер умеет открыть. */
export function isFrameFile(file: { type: string }): boolean {
    return /^image\/(jpeg|png|webp|avif)$/.test(file.type);
}

/**
 * Кадр HEIC или HEIF — снимок с iPhone (решение владельца по проверке,
 * 24 декабря). Подготовить его не может ни один браузер: Chrome, Edge и
 * Firefox HEIC не открывают, Safari не сохраняет WebP. По типу или по
 * расширению: Chrome на Windows отдаёт такой файл без типа.
 */
export function isHeicFile(file: { name: string; type: string }): boolean {
    return (
        /^image\/hei[cf](-sequence)?$/.test(file.type) ||
        /\.hei[cf]$/i.test(file.name)
    );
}

export type FrameProblem =
    | { problem: 'notImage' | 'heic'; name: string }
    | { problem: 'tooFew' | 'tooMany'; count: number }
    | { problem: 'noNumber' | 'duplicate'; name: string };

/**
 * Выбор файлов съёмки (сценарии 2 и 3): проверка до сжатия и порядок.
 *
 * - HEIC / HEIF — своя ошибка с именем файла, раньше «не картинки» и
 *   счёта: повтор после сжатия тут не помог бы, нужен другой формат;
 * - не картинка — ошибка с её именем, раньше счёта: так понятнее, что
 *   именно лишнее;
 * - меньше 12 или больше 360 — ошибка;
 * - **имя без числа — ошибка, а не порядок выбора** (решение окна):
 *   порядок в окне выбора браузер не обещает, и вращение тихо
 *   перемешалось бы;
 * - два файла с одним номером — ошибка: порядок между ними неизвестен.
 *
 * Номера не обязаны идти подряд — важен порядок, кадры получают номера
 * `1…N` по нему.
 */
export function orderFrames<T extends { name: string; type: string }>(
    files: readonly T[]
): { ok: true; files: T[] } | ({ ok: false } & FrameProblem) {
    const heic = files.find(isHeicFile);
    if (heic) return { ok: false, problem: 'heic', name: heic.name };
    const stranger = files.find(file => !isFrameFile(file));
    if (stranger)
        return { ok: false, problem: 'notImage', name: stranger.name };
    if (files.length < SPIN_MIN_FRAMES) {
        return { ok: false, problem: 'tooFew', count: files.length };
    }
    if (files.length > SPIN_MAX_FRAMES) {
        return { ok: false, problem: 'tooMany', count: files.length };
    }

    const numbered: { file: T; number: number }[] = [];
    const seen = new Set<number>();
    for (const file of files) {
        const number = frameNumber(file.name);
        if (number === null) {
            return { ok: false, problem: 'noNumber', name: file.name };
        }
        if (seen.has(number)) {
            return { ok: false, problem: 'duplicate', name: file.name };
        }
        seen.add(number);
        numbered.push({ file, number });
    }
    numbered.sort((a, b) => a.number - b.number);
    return { ok: true, files: numbered.map(entry => entry.file) };
}
