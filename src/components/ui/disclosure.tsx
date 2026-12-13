'use client';

import { Collapsible as CollapsiblePrimitive } from '@base-ui/react/collapsible';
import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * Раскрывающийся блок листа b0 (`.ds-disc`): строка, которая открывает и
 * закрывает содержимое под собой. Нарочно тихая — волосяная кромка сверху,
 * неконтрастная подпись, маленький уголок; при раскрытии уголок
 * переворачивается, и это вся анимация.
 *
 * ```tsx
 * <Disclosure>
 *     <DisclosureTrigger label="Мои данные" />
 *     <DisclosurePanel>…</DisclosurePanel>
 * </Disclosure>
 * ```
 *
 * `call` — когда внутри пусто и блок должен звать: подпись и уголок
 * акцентные, под подписью — пояснение `sub`.
 */
const Disclosure = CollapsiblePrimitive.Root;

type DisclosureTriggerProps = Omit<
    CollapsiblePrimitive.Trigger.Props,
    'className' | 'children'
> & {
    className?: string;
    label: React.ReactNode;
    sub?: React.ReactNode;
    call?: boolean;
};

function DisclosureTrigger({
    className,
    label,
    sub,
    call = false,
    ...props
}: DisclosureTriggerProps) {
    return (
        <CollapsiblePrimitive.Trigger
            data-slot="disclosure-trigger"
            className={cn('ds-disc', call && 'ds-disc--call', className)}
            {...props}
        >
            <span className="ds-disc-l">
                <span className="ds-disc-k">{label}</span>
                {sub ? <span className="ds-disc-s">{sub}</span> : null}
            </span>
            <span className="ds-disc-chev" aria-hidden="true">
                <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <path d="m6 9 6 6 6-6" />
                </svg>
            </span>
        </CollapsiblePrimitive.Trigger>
    );
}

function DisclosurePanel({
    className,
    ...props
}: Omit<CollapsiblePrimitive.Panel.Props, 'className'> & {
    className?: string;
}) {
    return (
        <CollapsiblePrimitive.Panel
            data-slot="disclosure-panel"
            className={className}
            {...props}
        />
    );
}

export { Disclosure, DisclosurePanel, DisclosureTrigger };
