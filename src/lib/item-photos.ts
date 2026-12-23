/**
 * Фотографии вещи в хранилище Supabase (задача 35, п. 3).
 *
 * - Папка вещи — `shop/<id вещи>/`. Id заводится при открытии формы новой
 *   вещи и становится id записи, поэтому папка не переезжает (`b42`).
 * - Имя файла — сторона и случайный хвост: `back-k3x9q2.webp`. Новый файл
 *   при замене получает новое имя, и витрина не покажет старый снимок из
 *   кэша по тому же адресу.
 * - Удалять можно **только своё**: файл из папки этой вещи. Сидовые вещи
 *   делят общие снимки (`shop/woman/…`) — их не трогаем никогда.
 */

export const PHOTO_BUCKET = 'jane-art';
export const PHOTO_SIDES = ['front', 'back'] as const;
export type PhotoSide = (typeof PHOTO_SIDES)[number];

/**
 * Сжатие в браузере — по нынешним снимкам витрины: `woman_front.webp` и
 * остальные — 1125 × 1351, WebP, 180–380 КБ (сверено 23 декабря). Больше
 * этого вписанный кадр не уменьшается; качество 0,85 даёт тот же вес.
 */
export const PHOTO_MAX_WIDTH = 1125;
export const PHOTO_MAX_HEIGHT = 1351;
export const PHOTO_QUALITY = 0.85;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export function isItemId(id: unknown): id is string {
    return typeof id === 'string' && new RegExp(`^${UUID}$`).test(id);
}

export function isPhotoSide(side: unknown): side is PhotoSide {
    return PHOTO_SIDES.includes(side as PhotoSide);
}

export function itemFolder(id: string): string {
    return `shop/${id}`;
}

export function newPhotoPath(
    id: string,
    side: PhotoSide,
    nonce: string
): string {
    return `${itemFolder(id)}/${side}-${nonce}.webp`;
}

/** Путь из папки этой вещи, с именем, которое выдаёт `newPhotoPath`. */
export function isOwnPhotoPath(id: string, path: string): boolean {
    if (!isItemId(id)) return false;
    return new RegExp(`^shop/${id}/(front|back)-[a-z0-9]+\\.webp$`).test(path);
}

function publicPrefix(base: string): string {
    return `${base.replace(/\/+$/, '')}/storage/v1/object/public/${PHOTO_BUCKET}/`;
}

/** Публичный адрес файла — в том же виде, что у снимков сида. */
export function publicPhotoUrl(path: string, base: string): string {
    return publicPrefix(base) + path;
}

/** Путь в бакете по публичному адресу; чужой адрес — `null`. */
export function storagePathOf(url: string, base: string): string | null {
    const prefix = publicPrefix(base);
    return url.startsWith(prefix) ? url.slice(prefix.length) : null;
}

/**
 * Путь в хранилище, если адрес — фото из папки этой вещи; иначе `null`:
 * такой файл удалять нельзя (сценарий 5).
 */
export function ownPhotoPathOf(
    id: string,
    url: string,
    base: string
): string | null {
    const path = storagePathOf(url, base);
    return path !== null && isOwnPhotoPath(id, path) ? path : null;
}
