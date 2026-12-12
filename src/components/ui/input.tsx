import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * Поле ввода — ниша, не стекло (`.ds-input` листа b0): заливка темнее
 * подложки и внутренняя тень. Фокус — янтарная кромка с кольцом, ошибка —
 * `aria-invalid` (его ставит `FormControl`), недоступное — полупрозрачное.
 * Шрифт 16: меньше — и Safari на iPhone увеличивает страницу при фокусе.
 */
const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
    ({ className, type, ...props }, ref) => {
        return (
            <input
                type={type}
                data-slot="input"
                className={cn(
                    'ds-input file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-t-1',
                    className
                )}
                ref={ref}
                {...props}
            />
        );
    }
);
Input.displayName = 'Input';

export { Input };
