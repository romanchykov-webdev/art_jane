/**
 * Фотографии «О художнице» (лист `b49`, задача 33).
 *
 * На борде — кадры из роликов TikTok (576 × 1024, с водяным знаком): на
 * живую страницу они не идут (решение владельца 20 декабря). Пока
 * исходников от Jane нет, на их месте — ниша пропорций листа с подписью,
 * какой кадр нужен (`about.photos` в словаре — она же станет `alt`).
 *
 * Исходники от Jane — в чек-листе запуска (К12): положить в хранилище
 * Supabase рядом с фото вещей и вписать адреса сюда — больше ничего
 * менять не нужно. Знакомство до тех пор показывает фото Guardian Cat из
 * базы.
 */
export type AboutPhotoKey =
    | 'hero'
    | 'step1'
    | 'step2'
    | 'step3'
    | 'step4'
    | 'step5'
    | 'box'
    | 'set'
    | 'pug'
    | 'pugBag'
    | 'inscription';

export const ABOUT_PHOTOS: Record<AboutPhotoKey, string | null> = {
    hero: null,
    step1: null,
    step2: null,
    step3: null,
    step4: null,
    step5: null,
    box: null,
    set: null,
    pug: null,
    pugBag: null,
    inscription: null,
};
