import {
    PHOTO_MAX_HEIGHT,
    PHOTO_MAX_WIDTH,
    PHOTO_QUALITY,
} from './item-photos';
import { isHeicFile } from './three-sixty';

/**
 * Сжатие фотографии вещи в браузере (задача 35, п. 3): вписать в
 * 1125 × 1351 — размер нынешних фото витрины — и сохранить в WebP.
 * Меньше не растягиваем. Поворот по EXIF учитывает `createImageBitmap`
 * (`imageOrientation: 'from-image'`): снимок с телефона не ляжет боком.
 *
 * Только для браузера: нужны `createImageBitmap` и `<canvas>`.
 */
export async function compressPhoto(file: File): Promise<Blob> {
    const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
    });
    try {
        const scale = Math.min(
            1,
            PHOTO_MAX_WIDTH / bitmap.width,
            PHOTO_MAX_HEIGHT / bitmap.height
        );
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('canvas 2d недоступен');
        context.imageSmoothingQuality = 'high';
        context.drawImage(bitmap, 0, 0, width, height);

        const blob = await new Promise<Blob | null>(resolve =>
            canvas.toBlob(resolve, 'image/webp', PHOTO_QUALITY)
        );
        // Safari старше 14 не умеет WebP в `toBlob` и молча отдаёт PNG.
        if (!blob || blob.type !== 'image/webp') {
            throw new Error('браузер не сохраняет WebP');
        }
        return blob;
    } finally {
        bitmap.close();
    }
}

/** Годится ли файл: картинка, которую браузер умеет открыть. */
export function isPhotoFile(file: { type: string }): boolean {
    return /^image\/(jpeg|png|webp|avif)$/.test(file.type);
}

/**
 * Что не так с фото до сжатия — или `null`, если годится.
 *
 * HEIC и HEIF — свой отказ, раньше «не фотографии» (решение владельца по
 * доводке задачи 39, 24 декабря): такое фото не подготовит ни один
 * браузер — Chrome, Edge и Firefox его не открывают, Safari не сохраняет
 * WebP. Раньше оно доходило до сжатия, и форма писала общее «Попробуйте
 * ещё раз» — повтор не помогал. Узнаётся, как у кадров съёмки, по типу
 * или по расширению (`isHeicFile`).
 */
export function photoProblem(file: {
    name: string;
    type: string;
}): 'heic' | 'notImage' | null {
    if (isHeicFile(file)) return 'heic';
    if (!isPhotoFile(file)) return 'notImage';
    return null;
}
