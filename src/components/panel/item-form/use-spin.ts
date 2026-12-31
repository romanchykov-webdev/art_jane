'use client';

import { useEffect, useRef, useState } from 'react';

import { requestSpinUpload } from '@/actions/panel-items';
import { CompressError, compressFrames } from '@/lib/compress-frames';
import { PHOTO_BUCKET, publicPhotoUrl } from '@/lib/item-photos';
import {
    previewNumbers,
    type SpinNode,
    type SpinPreviews,
} from '@/lib/spin-node';
import {
    spinPieces,
    uploadSpin,
    type SignSpin,
    type SpinPiece,
} from '@/lib/spin-upload';
import { supabase } from '@/lib/supabase';
import {
    framePath,
    orderFrames,
    type FrameProblem,
    type SpinValue,
} from '@/lib/three-sixty';

/** Ошибка узла — под заголовком, до сжатия или во время него. */
export type SpinError = FrameProblem | { problem: 'noWebp' | 'compress' };

/** Узел по съёмке из базы: на месте — с кадрами из хранилища. */
function nodeOf(spin: SpinValue | null, bytes: number | null): SpinNode {
    if (!spin) return { kind: 'off' };
    const numbers = previewNumbers(spin.frames);
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
    return {
        kind: 'placed',
        folder: spin.folder,
        frames: spin.frames,
        bytes,
        previews: {
            numbers,
            urls: numbers.map(n =>
                publicPhotoUrl(framePath(spin.folder, 'mobile', n), base)
            ) as SpinPreviews['urls'],
        },
    };
}

/** Отказ выбора — без признака `ok`. */
function frameProblem(problem: FrameProblem): FrameProblem {
    switch (problem.problem) {
        case 'tooFew':
        case 'tooMany':
            return { problem: problem.problem, count: problem.count };
        default:
            return { problem: problem.problem, name: problem.name };
    }
}

const put = async (path: string, token: string, blob: Blob) => {
    const { error } = await supabase.storage
        .from(PHOTO_BUCKET)
        .uploadToSignedUrl(path, token, blob, { contentType: 'image/webp' });
    if (error) throw error;
};

/**
 * Узел «Вращение 360°» (задача 39, `b41`): состояние, действия и связь с
 * формой. В форму (`onPlaced`) уходит только загруженная целиком съёмка
 * — папка и число кадров; выбранная и недогруженная живёт здесь.
 *
 * `value` — съёмка в значениях формы. Пришла другая (страница
 * перерисовалась после «Сохранить» и принесла иную), а узел спокоен —
 * узел встаёт по ней; посреди работы его не трогаем.
 */
export function useSpin({
    itemId,
    value,
    bytes,
    onPlaced,
}: {
    itemId: string;
    value: SpinValue | null;
    bytes: number | null;
    onPlaced: (spin: SpinValue | null) => void;
}) {
    const [node, setNode] = useState<SpinNode>(() => nodeOf(value, bytes));
    const [error, setError] = useState<SpinError | null>(null);
    /** Не дошедшие файлы с их содержимым — для «Повторить». */
    const pending = useRef<SpinPiece[]>([]);
    /** Вес и превью новой съёмки — пока она догружается. */
    const fresh = useRef<{ bytes: number; previews: SpinPreviews } | null>(
        null
    );
    const blobs = useRef<string[]>([]);
    const abort = useRef<AbortController | null>(null);

    const [seen, setSeen] = useState(value);
    if (seen !== value) {
        setSeen(value);
        const calm = node.kind === 'off' || node.kind === 'placed';
        const shown = node.kind === 'placed' ? node.folder : null;
        if (calm && (value?.folder ?? null) !== shown) {
            setNode(nodeOf(value, null));
        }
    }

    // Превью `blob:` живут, пока открыта форма; уход — сжатие останавливается.
    useEffect(() => {
        const list = blobs.current;
        return () => {
            abort.current?.abort();
            list.forEach(url => URL.revokeObjectURL(url));
        };
    }, []);

    const sign: SignSpin = async (folder, files) => {
        const answer = await requestSpinUpload(itemId, folder, files);
        return answer.ok ? answer : { ok: false };
    };

    /** Выбор файлов: проверка до сжатия, порядок — по числу в имени. */
    const choose = (list: readonly File[]) => {
        if (list.length === 0) return;
        const ordered = orderFrames(list);
        if (!ordered.ok) {
            setError(frameProblem(ordered));
            return;
        }
        setError(null);
        setNode({ kind: 'selected', files: ordered.files });
    };

    /** Итог загрузки: всё дошло — на месте, иначе — «часть не дошла». */
    const settle = (
        folder: string | null,
        frames: number,
        failed: SpinPiece[]
    ) => {
        if (failed.length === 0 && folder !== null && fresh.current) {
            pending.current = [];
            setNode({
                kind: 'placed',
                folder,
                frames,
                bytes: fresh.current.bytes,
                previews: fresh.current.previews,
            });
            onPlaced({ folder, frames });
            return;
        }
        pending.current = failed;
        setNode({
            kind: 'failed',
            folder,
            frames,
            failed: failed.map(({ set, frame }) => ({ set, frame })),
            done: frames * 3 - failed.length,
        });
    };

    /** «Загрузить съёмку»: фаза 1 — сжатие, фаза 2 — загрузка. */
    const upload = async () => {
        if (node.kind !== 'selected') return;
        const files = node.files;
        const total = files.length;
        setError(null);
        setNode({ kind: 'compressing', done: 0, total });
        const controller = new AbortController();
        abort.current = controller;

        let frames: Awaited<ReturnType<typeof compressFrames>>;
        try {
            frames = await compressFrames(
                files,
                done => setNode({ kind: 'compressing', done, total }),
                controller.signal
            );
        } catch (failure) {
            if (controller.signal.aborted) return;
            console.error('[PANEL_SPIN] сжатие', failure);
            setError({
                problem:
                    failure instanceof CompressError &&
                    failure.reason === 'webp'
                        ? 'noWebp'
                        : 'compress',
            });
            setNode({ kind: 'selected', files });
            return;
        }

        const numbers = previewNumbers(total);
        const urls = numbers.map(n => {
            const url = URL.createObjectURL(frames[n - 1]!.mobile);
            blobs.current.push(url);
            return url;
        }) as SpinPreviews['urls'];
        fresh.current = {
            bytes: frames.reduce(
                (sum, sets) =>
                    sum +
                    sets.desktop.size +
                    sets.tablet.size +
                    sets.mobile.size,
                0
            ),
            previews: { urls, numbers },
        };

        const pieces = spinPieces(frames);
        setNode({ kind: 'uploading', done: 0, total: pieces.length });
        const result = await uploadSpin({
            folder: null,
            pieces,
            sign,
            put,
            onProgress: done =>
                setNode({ kind: 'uploading', done, total: pieces.length }),
        });
        settle(result.folder, total, result.failed);
    };

    /** «Повторить m кадров»: грузятся только не дошедшие файлы. */
    const retry = async () => {
        if (node.kind !== 'failed') return;
        const { folder, frames, done: before } = node;
        const total = frames * 3;
        setNode({ kind: 'uploading', done: before, total });
        const result = await uploadSpin({
            folder,
            pieces: pending.current,
            sign,
            put,
            onProgress: done =>
                setNode({ kind: 'uploading', done: before + done, total }),
        });
        settle(result.folder, frames, result.failed);
    };

    /** «Убрать съёмку» и снятая галочка: на странице вещи — две фотографии. */
    const remove = () => {
        pending.current = [];
        fresh.current = null;
        setError(null);
        setNode({ kind: 'off' });
        onPlaced(null);
    };

    return { node, error, choose, upload, retry, remove };
}
