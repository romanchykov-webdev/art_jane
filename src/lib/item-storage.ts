import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { PHOTO_BUCKET, publicPhotoUrl, storagePathOf } from './item-photos';
import type { ItemStorage } from './panel-item-service';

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
}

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

        async remove(paths) {
            const { error } = await bucket().remove(paths);
            if (error) throw error;
        },

        async removeFolder(folder) {
            const { data, error } = await bucket().list(folder, {
                limit: 1000,
            });
            if (error) throw error;
            const paths = data.map(file => `${folder}/${file.name}`);
            if (paths.length === 0) return;
            const removed = await bucket().remove(paths);
            if (removed.error) throw removed.error;
        },
    };
}
