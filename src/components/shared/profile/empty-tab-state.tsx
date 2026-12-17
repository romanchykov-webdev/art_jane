import { useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

interface EmptyTabStateProps {
    icon: React.ReactNode;
    text: string;
}

/**
 * Пустая вкладка профиля (лист `b36`, `.pf-empty`): та же ниша, что под
 * вкладками, только кромка пунктиром — место под содержимое есть, самого
 * содержимого нет. Значок в круглой нише, текст под свою вкладку и
 * «В каталог»: уйти с пустой вкладки человеку иначе нечем.
 */
export function EmptyTabState({ icon, text }: EmptyTabStateProps) {
    const t = useTranslations('profile');

    return (
        <div
            role="status"
            className="niche flex flex-col items-center justify-center gap-4.5 rounded-3xl border-dashed px-7 py-16 text-center"
        >
            <span
                aria-hidden="true"
                className="niche inline-flex size-18 flex-none items-center justify-center rounded-pill text-t-3 shadow-none [&_svg]:size-7.5"
            >
                {icon}
            </span>
            <p className="max-w-[30ch] text-[15px] leading-relaxed text-t-2">
                {text}
            </p>
            <Link
                href="/shop"
                className={cn(
                    buttonVariants({ variant: 'outline' }),
                    'px-6 font-jane'
                )}
            >
                {t('toCatalog')}
            </Link>
        </div>
    );
}
