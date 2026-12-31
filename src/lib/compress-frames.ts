import { compressFrame, NO_WEBP } from './compress-frame';
import type { SpinWorkerReply } from './spin-worker';
import type { SpinSet } from './three-sixty';

/**
 * Фаза 1 узла съёмки (задача 39, п. 2): все кадры — в три WebP каждый.
 * Где можно — в Web Worker'ах (несколько, по числу ядер, но не больше
 * трёх), чтобы форма не замирала; где нельзя (нет `OffscreenCanvas`) — в
 * основном потоке по одному кадру, с передышкой между ними.
 *
 * Только для браузера.
 */

export class CompressError extends Error {
    constructor(readonly reason: 'webp' | 'failed') {
        super(reason);
    }
}

function canUseWorkers(): boolean {
    return (
        typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
    );
}

export async function compressFrames(
    files: readonly File[],
    onProgress: (done: number) => void,
    signal?: AbortSignal
): Promise<Record<SpinSet, Blob>[]> {
    return canUseWorkers()
        ? inWorkers(files, onProgress, signal)
        : inPage(files, onProgress, signal);
}

async function inPage(
    files: readonly File[],
    onProgress: (done: number) => void,
    signal?: AbortSignal
) {
    const out: Record<SpinSet, Blob>[] = [];
    for (const file of files) {
        if (signal?.aborted) throw new CompressError('failed');
        try {
            out.push(await compressFrame(file));
        } catch (error) {
            throw new CompressError(
                error instanceof Error && error.message === NO_WEBP
                    ? 'webp'
                    : 'failed'
            );
        }
        onProgress(out.length);
        // Отдать поток отрисовке: полоса и поля формы живут.
        await new Promise(resolve => setTimeout(resolve, 0));
    }
    return out;
}

function inWorkers(
    files: readonly File[],
    onProgress: (done: number) => void,
    signal?: AbortSignal
): Promise<Record<SpinSet, Blob>[]> {
    const size = Math.max(
        1,
        Math.min(3, (navigator.hardwareConcurrency || 2) - 1, files.length)
    );
    const out: Record<SpinSet, Blob>[] = new Array(files.length);
    const workers: Worker[] = [];
    let next = 0;
    let done = 0;

    return new Promise((resolve, reject) => {
        let settled = false;
        const stop = (error?: CompressError) => {
            if (settled) return;
            settled = true;
            workers.forEach(worker => worker.terminate());
            if (error) reject(error);
            else resolve(out);
        };
        signal?.addEventListener('abort', () =>
            stop(new CompressError('failed'))
        );

        const feed = (worker: Worker) => {
            if (next >= files.length) return;
            const id = next++;
            worker.postMessage({ id, file: files[id] });
        };

        for (let i = 0; i < size; i++) {
            const worker = new Worker(
                new URL('./spin-worker.ts', import.meta.url),
                {
                    type: 'module',
                }
            );
            worker.onmessage = (event: MessageEvent<SpinWorkerReply>) => {
                const reply = event.data;
                if (!reply.ok) return stop(new CompressError(reply.reason));
                out[reply.id] = reply.sets;
                done += 1;
                onProgress(done);
                if (done === files.length) stop();
                else feed(worker);
            };
            worker.onerror = () => stop(new CompressError('failed'));
            workers.push(worker);
            feed(worker);
        }
    });
}
