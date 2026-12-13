import { TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import React from 'react';

interface TabTriggerItemProps {
    value: string;
    className?: string;
    children: React.ReactNode;
}

export function TabTriggerItem({
    value,
    className,
    children,
}: TabTriggerItemProps) {
    return (
        <TabsTrigger
            value={value}
            className={cn(
                // Фон выбранной вкладки не задаём: его рисует переезжающий
                // выступ из `ui/tabs`, а белая заливка легла бы поверх.
                'rounded-xl h-auto md:h-10',
                'font-jane tracking-widest text-sm md:text-base py-4 md:py-0',
                className
            )}
        >
            {children}
        </TabsTrigger>
    );
}
