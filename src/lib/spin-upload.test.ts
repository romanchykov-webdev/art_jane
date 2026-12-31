import { describe, expect, it, vi } from 'vitest';

import {
    spinPieces,
    uploadSpin,
    type SignSpin,
    type SpinPiece,
} from './spin-upload';
import { SPIN_SETS, type SpinSet } from './three-sixty';

/**
 * Загрузка съёмки из браузера (задача 39, п. 3, сценарий 4) — без
 * браузера и без хранилища: подпись ссылок и отправка файла приходят
 * снаружи. Настоящие файлы — `e2e/panel-spin.spec.ts`.
 */

const FOLDER = 'shop/0b7f3a52-6a1e-4d8e-9a43-2b9c5f1e7d10/360-a1b2c3';

const blob = () => new Blob(['x'], { type: 'image/webp' });

/** N кадров × три набора — то, что выходит из сжатия. */
function pieces(frames: number): SpinPiece[] {
    return spinPieces(
        Array.from({ length: frames }, () =>
            Object.fromEntries(SPIN_SETS.map(set => [set, blob()]))
        ) as Record<SpinSet, Blob>[]
    );
}

/** Сервер-заглушка: имена выбирает он, папка — одна на загрузку. */
function fakeSign() {
    const calls: { folder: string | null; count: number }[] = [];
    const sign: SignSpin = async (folder, files) => {
        calls.push({ folder, count: files.length });
        const issued = folder ?? FOLDER;
        return {
            ok: true,
            folder: issued,
            tickets: files.map(f => ({
                ...f,
                path: `${issued}/${f.set}/${String(f.frame).padStart(3, '0')}.webp`,
                token: `tok-${f.set}-${f.frame}`,
            })),
        };
    };
    return { sign, calls };
}

describe('spinPieces — три файла из каждого кадра', () => {
    it('12 кадров → 36 файлов, номера с единицы', () => {
        const list = pieces(12);
        expect(list).toHaveLength(36);
        expect(list.filter(p => p.frame === 1).map(p => p.set)).toEqual([
            ...SPIN_SETS,
        ]);
        expect(Math.max(...list.map(p => p.frame))).toBe(12);
    });
});

describe('uploadSpin', () => {
    it('сценарий 1: всё дошло — папку назвал сервер, прогресс до 3N', async () => {
        const { sign } = fakeSign();
        const put = vi.fn(async () => {});
        const progress: number[] = [];

        const result = await uploadSpin({
            folder: null,
            pieces: pieces(12),
            sign,
            put,
            onProgress: done => progress.push(done),
        });

        expect(result).toEqual({ folder: FOLDER, failed: [] });
        expect(put).toHaveBeenCalledTimes(36);
        expect(put).toHaveBeenCalledWith(
            `${FOLDER}/mobile/012.webp`,
            'tok-mobile-12',
            expect.any(Blob)
        );
        expect(progress.at(-1)).toBe(36);
    });

    it('сценарий 4: три файла не дошли — помечены, остальные дошли; повтор грузит только их', async () => {
        const { sign, calls } = fakeSign();
        const broken = new Set([
            `${FOLDER}/desktop/004.webp`,
            `${FOLDER}/tablet/009.webp`,
            `${FOLDER}/mobile/011.webp`,
        ]);
        const sent: string[] = [];
        const put = vi.fn(async (path: string) => {
            if (broken.has(path)) throw new Error('storage 500');
            sent.push(path);
        });

        const first = await uploadSpin({
            folder: null,
            pieces: pieces(12),
            sign,
            put,
        });

        expect(first.folder).toBe(FOLDER);
        expect(first.failed.map(p => `${p.set}/${p.frame}`).sort()).toEqual([
            'desktop/4',
            'mobile/11',
            'tablet/9',
        ]);
        expect(sent).toHaveLength(33);

        // Хранилище ожило — повтор только для не дошедших.
        broken.clear();
        put.mockClear();
        calls.length = 0;

        const retry = await uploadSpin({
            folder: first.folder,
            pieces: first.failed,
            sign,
            put,
        });

        expect(retry).toEqual({ folder: FOLDER, failed: [] });
        expect(put).toHaveBeenCalledTimes(3);
        expect(calls).toEqual([{ folder: FOLDER, count: 3 }]);
    });

    it('ссылки — пачками, а не по запросу на файл; папка у всех пачек одна', async () => {
        const { sign, calls } = fakeSign();

        await uploadSpin({
            folder: null,
            pieces: pieces(12),
            sign,
            put: async () => {},
            batch: 10,
        });

        expect(calls.map(c => c.count)).toEqual([10, 10, 10, 6]);
        expect(calls[0]!.folder).toBeNull();
        expect(calls.slice(1).every(c => c.folder === FOLDER)).toBe(true);
    });

    it('файлы идут параллельно, но не больше предела', async () => {
        const { sign } = fakeSign();
        let inFlight = 0;
        let peak = 0;
        const put = async () => {
            inFlight++;
            peak = Math.max(peak, inFlight);
            await new Promise(resolve => setTimeout(resolve, 2));
            inFlight--;
        };

        await uploadSpin({
            folder: null,
            pieces: pieces(12),
            sign,
            put,
            concurrency: 4,
        });

        expect(peak).toBe(4);
    });

    it('сервер не выдал первую пачку — папки нет, не дошло всё, дальше не идём', async () => {
        const sign = vi.fn<SignSpin>(async () => ({ ok: false }));
        const put = vi.fn(async () => {});

        const result = await uploadSpin({
            folder: null,
            pieces: pieces(12),
            sign,
            put,
            batch: 10,
        });

        expect(result.folder).toBeNull();
        expect(result.failed).toHaveLength(36);
        // Вторая пачка без папки завела бы вторую папку — её не просим.
        expect(sign).toHaveBeenCalledTimes(1);
        expect(put).not.toHaveBeenCalled();
    });

    it('сервер не выдал одну из пачек — не дошла только она', async () => {
        const { sign: ok } = fakeSign();
        let call = 0;
        const sign: SignSpin = async (folder, files) =>
            ++call === 2 ? { ok: false } : ok(folder, files);

        const result = await uploadSpin({
            folder: null,
            pieces: pieces(12),
            sign,
            put: async () => {},
            batch: 10,
        });

        expect(result.folder).toBe(FOLDER);
        expect(result.failed).toHaveLength(10);
    });

    it('подпись бросила исключение — то же, что отказ', async () => {
        const sign: SignSpin = async () => {
            throw new Error('network');
        };

        const result = await uploadSpin({
            folder: FOLDER,
            pieces: pieces(12),
            sign,
            put: async () => {},
        });

        expect(result).toMatchObject({ folder: FOLDER });
        expect(result.failed).toHaveLength(36);
    });
});
