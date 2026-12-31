import { SPIN_SETS, SPIN_WIDTHS, type SpinSet } from './three-sixty';

/**
 * Сжатие кадра съёмки 360° (задача 39, п. 2): из каждого кадра — три WebP
 * по ширине нынешней съёмки сида (1280, 1024, 640). Пропорции
 * сохраняются, меньше не растягиваем. Поворот по EXIF учитывает
 * `createImageBitmap` (`imageOrientation: 'from-image'`).
 *
 * Работает и в Web Worker (`OffscreenCanvas`), и в основном потоке
 * (`<canvas>`), если воркера нет. Наборы рисуются по очереди, каждый из
 * предыдущего: от 1280 до 640 уменьшать быстрее и чище, чем каждый раз
 * от исходных 4000 пикселей.
 */

/**
 * Качество WebP. Подобрано так, чтобы съёмка весила примерно как сид
 * (`public/sequence`, 174 кадра — 10,5 МБ на три набора): те же кадры,
 * пересжатые этим кодом в Chrome, при 0,8 весят 9,9 МБ, при 0,72 — 8,4.
 * Замер — в отчёте задачи 39.
 */
export const SPIN_QUALITY = 0.8;

/** Браузер не сохраняет WebP (Safari молча отдаёт PNG). */
export const NO_WEBP = 'браузер не сохраняет WebP';

type Surface = OffscreenCanvas | HTMLCanvasElement;

function surface(width: number, height: number): Surface {
    if (typeof OffscreenCanvas !== 'undefined') {
        return new OffscreenCanvas(width, height);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
}

async function toWebp(canvas: Surface): Promise<Blob> {
    const blob =
        'convertToBlob' in canvas
            ? await canvas.convertToBlob({
                  type: 'image/webp',
                  quality: SPIN_QUALITY,
              })
            : await new Promise<Blob | null>(resolve =>
                  canvas.toBlob(resolve, 'image/webp', SPIN_QUALITY)
              );
    if (!blob || blob.type !== 'image/webp') throw new Error(NO_WEBP);
    return blob;
}

export async function compressFrame(
    file: Blob
): Promise<Record<SpinSet, Blob>> {
    const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
    });
    try {
        const sets = {} as Record<SpinSet, Blob>;
        let source: CanvasImageSource = bitmap;
        let sourceWidth = bitmap.width;
        for (const set of SPIN_SETS) {
            const width = Math.max(1, Math.min(bitmap.width, SPIN_WIDTHS[set]));
            const height = Math.max(
                1,
                Math.round((bitmap.height * width) / bitmap.width)
            );
            const canvas = surface(width, height);
            const context = canvas.getContext('2d') as
                | OffscreenCanvasRenderingContext2D
                | CanvasRenderingContext2D
                | null;
            if (!context) throw new Error('canvas 2d недоступен');
            context.imageSmoothingQuality = 'high';
            context.drawImage(source, 0, 0, width, height);
            sets[set] = await toWebp(canvas);
            // Следующий набор — из этого: он уже ближе по размеру.
            if (width < sourceWidth) {
                source = canvas;
                sourceWidth = width;
            }
        }
        return sets;
    } finally {
        bitmap.close();
    }
}
