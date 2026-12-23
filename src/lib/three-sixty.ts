/**
 * Есть ли у вещи съёмка 360° (задача 35, п. 12). У новой вещи до задачи
 * 38 папка кадров — пустая строка и кадров 0: на странице вещи тогда
 * только две фотографии, без вкладки «360°».
 */
export function hasThreeSixty(folder: string, frames: number): boolean {
    return folder.trim() !== '' && frames > 0;
}
