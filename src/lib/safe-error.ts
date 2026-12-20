/**
 * Ошибка для лога — без личных данных покупателя. Перенесено из
 * `src/actions/checkout.ts` (задача 32), чтобы им пользовался каждый, кто
 * пишет в базу имя, телефон или адрес: оформление и «Мои данные».
 *
 * `PrismaClientValidationError` перечисляет в сообщении аргументы вызова —
 * а это и есть имя, телефон и адрес, — поэтому её сообщение вычёркивается.
 * От остальных ошибок остаются имя, сообщение и код.
 */
export function getSafeErrorData(error: unknown) {
    if (error instanceof Error) {
        // Безопасное расширение типа
        const e = error as Error & { code?: string | number };
        if (e.name === 'PrismaClientValidationError') {
            return { name: e.name, message: '[CENSORED_PII]', code: e.code };
        }
        return { name: e.name, message: e.message, code: e.code };
    }
    if (typeof error === 'object' && error !== null) {
        // Строгая типизация объекта
        const e = error as Record<string, unknown>;
        return {
            name: typeof e.name === 'string' ? e.name : 'Unknown',
            message: typeof e.message === 'string' ? e.message : 'Unknown',
            code: e.code,
        };
    }
    return { name: 'UnknownError', message: String(error) };
}
