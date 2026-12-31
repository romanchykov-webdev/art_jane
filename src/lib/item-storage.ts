import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { PHOTO_BUCKET, publicPhotoUrl, storagePathOf } from './item-photos';
import type { ItemStorage } from './panel-item-service';
import { collectFiles } from './storage-tree';

/**
 * Хранилище фотографий вещи на сервисном ключе (задача 35, п. 3). Только
 * для экшенов панели: ключ — `SUPABASE_SERVICE_ROLE_KEY`, в браузер не
 * попадает. Браузер грузит файл сам, по одноразовой подписанной ссылке:
 * тело запроса к функции Vercel ограничено 4,5 МБ, и файл через сервер
 * не идёт.
 *
 * Клиент заводится при первом вызове, а не при импорте: без ключа сайт
 * работает, отказывает только загрузка в панели.
 */

export interface PanelItemStorage extends ItemStorage {
    /** Подписанная ссылка на загрузку одного файла по этому пути. */
    signUpload(path: string): Promise<{ path: string; token: string }>;
    /**
     * Ссылки на пачку файлов съёмки 360° (задача 39, п. 3), в том же
     * порядке. Перезапись разрешена: повтор не дошедшего файла мог лечь
     * в хранилище, хотя браузер ответа не дождался.
     */
    signUploads(paths: string[]): Promise<{ path: string; token: string }[]>;
}

/** Сколько ссылок подписываем одновременно: хранилище не любит залпов. */
const SIGN_CONCURRENCY = 10;
/** Supabase удаляет списком до тысячи путей за раз. */
const REMOVE_CHUNK = 1000;

let client: SupabaseClient | null = null;

function admin(): SupabaseClient {
    if (client) return client;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
        throw new Error(
            'Нет NEXT_PUBLIC_SUPABASE_URL или SUPABASE_SERVICE_ROLE_KEY — загрузка в хранилище недоступна'
        );
    }
    client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    return client;
}

export function itemStorage(): PanelItemStorage {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
    const bucket = () => admin().storage.from(PHOTO_BUCKET);

    return {
        publicUrl: path => publicPhotoUrl(path, base),
        pathOf: url => storagePathOf(url, base),

        async signUpload(path) {
            const { data, error } = await bucket().createSignedUploadUrl(path);
            if (error) throw error;
            return { path: data.path, token: data.token };
        },

        async signUploads(paths) {
            const tickets: { path: string; token: string }[] = new Array(
                paths.length
            );
            let next = 0;
            const worker = async () => {
                while (next < paths.length) {
                    const index = next++;
                    const { data, error } =
                        await bucket().createSignedUploadUrl(paths[index]!, {
                            upsert: true,
                        });
                    if (error) throw error;
                    tickets[index] = { path: data.path, token: data.token };
                }
            };
            await Promise.all(
                Array.from(
                    { length: Math.min(SIGN_CONCURRENCY, paths.length) },
                    worker
                )
            );
            return tickets;
        },

        async remove(paths) {
            const { error } = await bucket().remove(paths);
            if (error) throw error;
        },

        async list(folder) {
            const { data, error } = await bucket().list(folder, {
                limit: 1000,
            });
            if (error) throw error;
            return data
                .filter(entry => entry.id !== null)
                .map(entry => ({
                    name: entry.name,
                    size: Number(entry.metadata?.size ?? 0),
                }));
        },

        /**
         * Вся папка — со вложенными (задача 39, п. 5): съёмка лежит в
         * `shop/<id>/360-…/<набор>/`, и удаление вещи или черновика
         * уносит и её.
         */
        async removeFolder(folder) {
            const paths = await collectFiles(async (path, offset, limit) => {
                const { data, error } = await bucket().list(path, {
                    limit,
                    offset,
                });
                if (error) throw error;
                return data.map(entry => ({ name: entry.name, id: entry.id }));
            }, folder);
            for (let i = 0; i < paths.length; i += REMOVE_CHUNK) {
                const removed = await bucket().remove(
                    paths.slice(i, i + REMOVE_CHUNK)
                );
                if (removed.error) throw removed.error;
            }
        },
    };
}
