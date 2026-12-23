'use client';

import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';

import { deleteDraftAction } from '@/actions/panel-drafts';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useRouter } from '@/i18n/navigation';

/**
 * Колонка черновика (решение владельца 23 декабря): справа, как у правки
 * вещи, но в ней только опасная зона «Удалить черновик» — «Состояния» и
 * «Продажи вне сайта» у черновика нет. Ниже 1024 — под формой.
 *
 * Удаление (`b42`): поштучно, с подтверждением; черновик удаляется
 * всегда — его не держит ни чек, ни чужая корзина.
 */
export function DraftAside({
    itemId,
    title,
}: {
    itemId: string;
    title: string;
}) {
    const t = useTranslations('panel.form.draftDanger');
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [pending, startTransition] = useTransition();

    const remove = () =>
        startTransition(async () => {
            const result = await deleteDraftAction(itemId);
            setOpen(false);
            if (result.ok) {
                toast.success(t('deleted'));
                router.replace('/panel/drafts');
                return;
            }
            toast.error(
                result.code === 'GONE'
                    ? t('gone')
                    : result.code === 'FORBIDDEN'
                      ? t('forbidden')
                      : t('failed')
            );
            if (result.code === 'GONE') router.replace('/panel/drafts');
        });

    return (
        <aside className="glass flex flex-col gap-5 rounded-2xl p-6 max-md:p-5">
            <section
                aria-labelledby="draft-danger-title"
                className="rounded-lg border border-dashed border-danger-line bg-danger-soft px-4.5 py-4"
            >
                <h3
                    id="draft-danger-title"
                    className="text-[13px] font-semibold text-danger"
                >
                    {t('title')}
                </h3>
                <p className="mt-1.5 text-[12.5px] leading-[1.55] text-t-2">
                    {t('text')}
                </p>
                <Dialog
                    open={open}
                    onOpenChange={next => !pending && setOpen(next)}
                >
                    <Button
                        variant="danger"
                        onClick={() => setOpen(true)}
                        className="mt-3.5"
                        data-testid="delete-draft"
                    >
                        {t('button')}
                    </Button>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>{t('confirmTitle')}</DialogTitle>
                            <DialogDescription>
                                {t('confirmText', { title })}
                            </DialogDescription>
                        </DialogHeader>
                        <DialogFooter className="gap-3 max-sm:gap-2.5">
                            <Button
                                variant="outline"
                                disabled={pending}
                                onClick={() => setOpen(false)}
                            >
                                {t('cancel')}
                            </Button>
                            <Button
                                variant="danger"
                                disabled={pending}
                                onClick={remove}
                                data-testid="delete-draft-confirm"
                            >
                                {pending && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                {t('confirm')}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </section>
        </aside>
    );
}
