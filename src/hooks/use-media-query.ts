import { useCallback, useSyncExternalStore } from 'react';

/**
 * Совпадает ли медиазапрос — с подпиской на смену (поворот, окно шире).
 * На сервере — `false`: то, что зависит от ширины, рисуется после
 * открытия, не при первой отрисовке.
 */
export function useMediaQuery(query: string): boolean {
    const subscribe = useCallback(
        (onChange: () => void) => {
            const list = window.matchMedia(query);
            list.addEventListener('change', onChange);
            return () => list.removeEventListener('change', onChange);
        },
        [query]
    );
    return useSyncExternalStore(
        subscribe,
        () => window.matchMedia(query).matches,
        () => false
    );
}
