/**
 * Обход папки хранилища со вложенными (задача 39, п. 5). Supabase
 * отдаёт содержимое папки одним уровнем: вложенная папка приходит
 * строкой с `id: null`. Удалить «папку» — значит собрать все файлы
 * под ней и удалить их списком.
 */

export interface ListEntry {
    name: string;
    /** `null` — папка. */
    id: string | null;
}

/** Одна страница содержимого папки. */
export type ListPage = (
    folder: string,
    offset: number,
    limit: number
) => Promise<ListEntry[]>;

/** Пути всех файлов под папкой, со вложенными. */
export async function collectFiles(
    list: ListPage,
    folder: string,
    pageSize = 1000
): Promise<string[]> {
    const files: string[] = [];
    const folders: string[] = [];
    for (let offset = 0; ; offset += pageSize) {
        const page = await list(folder, offset, pageSize);
        for (const entry of page) {
            const path = `${folder}/${entry.name}`;
            if (entry.id === null) folders.push(path);
            else files.push(path);
        }
        if (page.length < pageSize) break;
    }
    for (const inner of folders) {
        files.push(...(await collectFiles(list, inner, pageSize)));
    }
    return files;
}
