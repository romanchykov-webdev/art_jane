import { describe, expect, it } from 'vitest';

import {
    isOwnPhotoPath,
    itemFolder,
    newPhotoPath,
    ownPhotoPathOf,
    publicPhotoUrl,
} from './item-photos';

/**
 * Фотографии вещи в хранилище (задача 35, п. 3): папка вещи —
 * `shop/<id вещи>/`, заводится при открытии формы и не переезжает.
 * Старый файл при замене удаляется **только внутри папки этой вещи** —
 * сидовые вещи делят общие фото (`shop/woman/…`), их не трогать.
 */
const BASE = 'https://nnmvfkxukiifiucgjdra.supabase.co';
const ID = '0b7f3a52-6a1e-4d8e-9a43-2b9c5f1e7d10';
const OTHER = '9e1c2d3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f';
const SEED = `${BASE}/storage/v1/object/public/jane-art/shop/woman/woman_back.webp`;

describe('пути фотографий вещи', () => {
    it('папка вещи — shop/<id>', () => {
        expect(itemFolder(ID)).toBe(`shop/${ID}`);
    });

    it('новый файл — в папке вещи, своё имя на каждую загрузку', () => {
        expect(newPhotoPath(ID, 'back', 'k3x9q2')).toBe(
            `shop/${ID}/back-k3x9q2.webp`
        );
    });

    it('свой путь узнаётся, чужой и сидовый — нет', () => {
        expect(isOwnPhotoPath(ID, `shop/${ID}/front-a1.webp`)).toBe(true);
        expect(isOwnPhotoPath(ID, `shop/${OTHER}/front-a1.webp`)).toBe(false);
        expect(isOwnPhotoPath(ID, 'shop/woman/woman_front.webp')).toBe(false);
        // Обход папки и чужие имена не проходят.
        expect(isOwnPhotoPath(ID, `shop/${ID}/../woman/x.webp`)).toBe(false);
        expect(isOwnPhotoPath(ID, `shop/${ID}/side-a1.webp`)).toBe(false);
        expect(isOwnPhotoPath(ID, `shop/${ID}/front-a1.png`)).toBe(false);
    });

    it('публичный адрес — как у снимков сида', () => {
        expect(publicPhotoUrl(`shop/${ID}/front-a1.webp`, BASE)).toBe(
            `${BASE}/storage/v1/object/public/jane-art/shop/${ID}/front-a1.webp`
        );
    });
});

describe('сценарий 5: что удаляется при замене', () => {
    it('старое фото из папки вещи — удаляется', () => {
        const url = publicPhotoUrl(`shop/${ID}/back-old1.webp`, BASE);
        expect(ownPhotoPathOf(ID, url, BASE)).toBe(`shop/${ID}/back-old1.webp`);
    });

    it('общее сидовое фото — не трогается', () => {
        expect(ownPhotoPathOf(ID, SEED, BASE)).toBeNull();
    });

    it('фото из папки другой вещи — не трогается', () => {
        const url = publicPhotoUrl(`shop/${OTHER}/back-a1.webp`, BASE);
        expect(ownPhotoPathOf(ID, url, BASE)).toBeNull();
    });

    it('адрес чужого хоста — не трогается', () => {
        expect(
            ownPhotoPathOf(
                ID,
                `https://example.test/storage/v1/object/public/jane-art/shop/${ID}/back-a1.webp`,
                BASE
            )
        ).toBeNull();
    });
});
