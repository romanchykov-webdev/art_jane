'use client';

import { useTranslations } from 'next-intl';
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ComponentProps,
    type MouseEvent,
    type ReactNode,
} from 'react';

import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Link, useRouter } from '@/i18n/navigation';

/**
 * «Уйти без сохранения?» (задача 37, решение владельца 2, п. 8). Пока в
 * форме вещи или черновика есть несохранённое:
 *
 * - закрытие и перезагрузка вкладки — вопрос браузера (`beforeunload`;
 *   свой текст браузеры там не показывают);
 * - переход по ссылкам панели (`PanelLink`) — наше окно с текстом.
 *
 * Флаг — в `ref`, а не в состоянии: ссылкам шапки не нужно
 * перерисовываться от каждой буквы в форме. Кнопка «Назад» браузера в
 * приложении на Next отменяться не умеет — её окно не ловит.
 */

interface Guard {
    /** Есть несохранённое — спрашивать. */
    isDirty: () => boolean;
    setDirty: (dirty: boolean) => void;
    /** Переход, который ждёт ответа. */
    ask: (href: string) => void;
}

const GuardContext = createContext<Guard | null>(null);

export function LeaveGuardProvider({ children }: { children: ReactNode }) {
    const t = useTranslations('panel.leave');
    const router = useRouter();
    const dirty = useRef(false);
    const [target, setTarget] = useState<string | null>(null);

    useEffect(() => {
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            if (!dirty.current) return;
            event.preventDefault();
            // Старые Safari и Chrome спрашивают только при `returnValue`.
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, []);

    const guard = useMemo<Guard>(
        () => ({
            isDirty: () => dirty.current,
            setDirty: value => {
                dirty.current = value;
            },
            ask: href => setTarget(href),
        }),
        []
    );

    const leave = () => {
        const href = target;
        dirty.current = false;
        setTarget(null);
        if (href) router.push(href);
    };

    return (
        <GuardContext.Provider value={guard}>
            {children}
            <Dialog
                open={target !== null}
                onOpenChange={open => !open && setTarget(null)}
            >
                <DialogContent data-testid="leave-dialog">
                    <DialogHeader>
                        <DialogTitle>{t('title')}</DialogTitle>
                        <DialogDescription>{t('text')}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-3 max-sm:gap-2.5">
                        <Button
                            variant="outline"
                            onClick={() => setTarget(null)}
                        >
                            {t('stay')}
                        </Button>
                        <Button variant="danger" onClick={leave}>
                            {t('leave')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </GuardContext.Provider>
    );
}

/**
 * Форма сообщает, есть ли в ней несохранённое. Ушла со страницы — флаг
 * снимается сам. Возвращает `release`: снять флаг сразу, до перерисовки,
 * — перед переходом после удачного сохранения.
 */
export function useLeaveGuard(dirty: boolean): () => void {
    const guard = useContext(GuardContext);

    useEffect(() => {
        guard?.setDirty(dirty);
    }, [guard, dirty]);

    useEffect(() => {
        if (!guard) return;
        return () => guard.setDirty(false);
    }, [guard]);

    return useCallback(() => guard?.setDirty(false), [guard]);
}

/**
 * Ссылка панели: при несохранённом в форме переход ждёт ответа на
 * «Уйти без сохранения?». Открытие в новой вкладке (Ctrl, Cmd, Shift,
 * средняя кнопка) не спрашивает — форма остаётся на месте.
 */
export function PanelLink({
    href,
    onClick,
    ...props
}: ComponentProps<typeof Link> & { href: string }) {
    const guard = useContext(GuardContext);

    const click = (event: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(event);
        if (event.defaultPrevented || !guard?.isDirty()) return;
        if (
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
        ) {
            return;
        }
        event.preventDefault();
        guard.ask(href);
    };

    return <Link href={href} onClick={click} {...props} />;
}
