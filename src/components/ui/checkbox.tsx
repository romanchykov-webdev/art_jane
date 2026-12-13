'use client';

import { Checkbox as CheckboxPrimitive } from '@base-ui/react/checkbox';

import { cn } from '@/lib/utils';

/**
 * Галочка листа b0 (`.ds-check`). Коробка 22 × 22: в покое — ниша, как поле
 * ввода, отмеченная — выступ, как активная вкладка. Птичка нарисована
 * всегда и прозрачна, пока галочка не стоит: так коробка не меняет размер.
 *
 * Состояния приходят от Base UI атрибутами `data-checked` и
 * `data-disabled`, стили на них — в `globals.css`. Для строки-выбора
 * (подпись с пояснением, подкрашивается целиком) галочку кладут в
 * `<label className="ds-opt">`.
 *
 * `shape="round"` — выбор одного из нескольких: форма говорит «одно».
 */
function Checkbox({
    className,
    shape = 'square',
    ...props
}: Omit<CheckboxPrimitive.Root.Props, 'className'> & {
    className?: string;
    shape?: 'square' | 'round';
}) {
    return (
        <CheckboxPrimitive.Root
            data-slot="checkbox"
            className={cn(
                'ds-check',
                shape === 'round' && 'ds-check--rad',
                className
            )}
            {...props}
        >
            <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
            >
                <path d="m5 12.5 5 5L19 7" />
            </svg>
        </CheckboxPrimitive.Root>
    );
}

export { Checkbox };
