import { SPIN_SETS, type SpinSet } from './three-sixty';

/**
 * Загрузка съёмки 360° из браузера (задача 39, п. 3) — вторая фаза узла.
 *
 * - **Ссылки — пачками.** На сотни файлов не по запросу на файл: экшен
 *   выдаёт одноразовые ссылки на пачку (`SPIN_BATCH`), имена выбирает
 *   сервер. Первая пачка заводит папку, остальные идут в неё же.
 * - **Файлы — параллельно, с пределом** (`concurrency`). Не дошедший файл
 *   помечается, остальные идут дальше; повтор — `uploadSpin` с одними не
 *   дошедшими.
 * - Подпись и отправка приходят снаружи: в форме — экшен и Supabase, в
 *   тесте — заглушки.
 */

/** Сколько файлов в одной пачке ссылок; сервер больше не выдаёт. */
export const SPIN_BATCH = 90;
const CONCURRENCY = 6;

export interface SpinFileKey {
    set: SpinSet;
    frame: number;
}

export interface SpinPiece extends SpinFileKey {
    blob: Blob;
}

export interface SpinTicket extends SpinFileKey {
    path: string;
    token: string;
}

/** Ссылки на пачку: `folder` — `null` у первой, дальше — выданная. */
export type SignSpin = (
    folder: string | null,
    files: SpinFileKey[]
) => Promise<
    { ok: true; folder: string; tickets: SpinTicket[] } | { ok: false }
>;

/** Отправка одного файла; не дошёл — исключение. */
export type PutSpin = (
    path: string,
    token: string,
    blob: Blob
) => Promise<void>;

/** Кадры по порядку (номер — индекс + 1) → файлы трёх наборов. */
export function spinPieces(
    frames: readonly Record<SpinSet, Blob>[]
): SpinPiece[] {
    return frames.flatMap((sets, index) =>
        SPIN_SETS.map(set => ({ set, frame: index + 1, blob: sets[set] }))
    );
}

export async function uploadSpin({
    folder: given,
    pieces,
    sign,
    put,
    batch = SPIN_BATCH,
    concurrency = CONCURRENCY,
    onProgress,
}: {
    folder: string | null;
    pieces: readonly SpinPiece[];
    sign: SignSpin;
    put: PutSpin;
    batch?: number;
    concurrency?: number;
    /** Сколько файлов дошло за этот вызов. */
    onProgress?: (done: number) => void;
}): Promise<{ folder: string | null; failed: SpinPiece[] }> {
    let folder = given;
    const failed: SpinPiece[] = [];
    const queue: { piece: SpinPiece; ticket: SpinTicket }[] = [];
    let signing = true;
    let wake: (() => void) | null = null;
    const notify = () => {
        wake?.();
        wake = null;
    };
    let done = 0;

    // Ссылки на следующую пачку просим, пока идут файлы предыдущей.
    const signer = (async () => {
        for (let start = 0; start < pieces.length; start += batch) {
            const chunk = pieces.slice(start, start + batch);
            let answer: Awaited<ReturnType<SignSpin>>;
            try {
                answer = await sign(
                    folder,
                    chunk.map(({ set, frame }) => ({ set, frame }))
                );
            } catch {
                answer = { ok: false };
            }
            if (!answer.ok) {
                failed.push(...chunk);
                // Без папки следующая пачка завела бы вторую — не просим.
                if (folder === null) {
                    failed.push(...pieces.slice(start + batch));
                    break;
                }
                continue;
            }
            folder = answer.folder;
            const byKey = new Map(
                answer.tickets.map(t => [`${t.set}/${t.frame}`, t])
            );
            for (const piece of chunk) {
                const ticket = byKey.get(`${piece.set}/${piece.frame}`);
                if (ticket) queue.push({ piece, ticket });
                else failed.push(piece);
            }
            notify();
        }
        signing = false;
        notify();
    })();

    const worker = async () => {
        for (;;) {
            const next = queue.shift();
            if (!next) {
                if (!signing) return;
                await new Promise<void>(resolve => {
                    const previous = wake;
                    wake = () => {
                        previous?.();
                        resolve();
                    };
                });
                continue;
            }
            try {
                await put(next.ticket.path, next.ticket.token, next.piece.blob);
                done += 1;
                onProgress?.(done);
            } catch {
                failed.push(next.piece);
            }
        }
    };

    await Promise.all([
        signer,
        ...Array.from({ length: Math.max(1, concurrency) }, worker),
    ]);
    return { folder, failed };
}
