/**
 * Кнопки под секцией главной (задача 25, сценарий 5, лист `b33`).
 *
 * `total` — все вещи категории, включая проданные и забронированные: так
 * считает код и так нарисовано на `b33` (решение владельца 13 декабря).
 */

/** Сколько вещей секция показывает до «Показать все». */
export const SECTION_PREVIEW = 4;

interface SectionInput {
    /** Всего вещей в категории. */
    total: number;
    /** Сколько уже загружено на страницу. */
    loaded: number;
    expanded: boolean;
    /** Сервер может отдать ещё. */
    hasMore: boolean;
}

export interface SectionControls {
    toggle: { kind: 'showAll'; count: number } | { kind: 'collapse' } | null;
    loadMore: { count: number } | null;
}

export function sectionControls({
    total,
    loaded,
    expanded,
    hasMore,
}: SectionInput): SectionControls {
    if (total <= SECTION_PREVIEW) return { toggle: null, loadMore: null };

    if (!expanded) {
        return {
            toggle: { kind: 'showAll', count: total - SECTION_PREVIEW },
            loadMore: null,
        };
    }

    return {
        toggle: { kind: 'collapse' },
        // Владелец мог убрать вещь посреди просмотра — не уходим в минус.
        loadMore: hasMore ? { count: Math.max(0, total - loaded) } : null,
    };
}
