import { supabase } from './supabase';

/**
 * Папка кадров в бакете — любой путь: общая съёмка сида `sequence` или
 * своя папка съёмки вещи `shop/<id>/360-<хвост>` из панели (задача 39).
 * Внутри — `<desktop|tablet|mobile>/<NNN>.webp`.
 */
export type StorageFolder = string;
export type DeviceBreakpoint = 'desktop' | 'tablet' | 'mobile';

if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    console.error('❌ [Supabase] Ошибка: NEXT_PUBLIC_SUPABASE_URL не задан.');
}

// FIX: Инициализируем бакет один раз при старте модуля
const storageBucket = supabase.storage.from('jane-art');

export const getStoragePublicUrl = (
    folder: StorageFolder,
    breakpoint: DeviceBreakpoint,
    fileName: string
): string => {
    const path = `${folder}/${breakpoint}/${fileName}`;
    const { data } = storageBucket.getPublicUrl(path);
    return data.publicUrl;
};
