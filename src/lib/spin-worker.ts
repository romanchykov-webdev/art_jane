/**
 * Web Worker сжатия съёмки 360° (задача 39, п. 2): кадры сжимаются вне
 * основного потока, и форма не замирает, пока идёт фаза 1. Один кадр на
 * сообщение; ответ — три WebP или причина отказа.
 */
import { compressFrame, NO_WEBP } from './compress-frame';

export type SpinWorkerRequest = { id: number; file: Blob };
export type SpinWorkerReply =
    | { id: number; ok: true; sets: Awaited<ReturnType<typeof compressFrame>> }
    | { id: number; ok: false; reason: 'webp' | 'failed' };

self.onmessage = async (event: MessageEvent<SpinWorkerRequest>) => {
    const { id, file } = event.data;
    let reply: SpinWorkerReply;
    try {
        reply = { id, ok: true, sets: await compressFrame(file) };
    } catch (error) {
        reply = {
            id,
            ok: false,
            reason:
                error instanceof Error && error.message === NO_WEBP
                    ? 'webp'
                    : 'failed',
        };
    }
    self.postMessage(reply);
};
