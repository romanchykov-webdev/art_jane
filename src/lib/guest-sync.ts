/** Почему слияние гостевой корзины не удалось (`syncGuestDataToUser`). */
export type SyncFailure = 'UNAUTHORIZED' | 'FAILED';

/**
 * Тост после неудачного слияния — ключ `common.toast` или `null`.
 * `UNAUTHORIZED` — человек вышел, пока слияние было в пути: сессии на
 * сервере уже нет, сливать некуда, и выход не должен заканчиваться
 * тостом о сбое (доводка задачи 34). Настоящий сбой — предупреждение
 * (`b28`): вещи на месте, слияние повторится при следующей загрузке.
 */
export function syncFailureNotice(
    failure: SyncFailure
): 'cartSyncFailed' | null {
    return failure === 'UNAUTHORIZED' ? null : 'cartSyncFailed';
}
