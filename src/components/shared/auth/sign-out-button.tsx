'use client';

import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { useShopStoreApi } from '@/components/shop-store-provider';

/**
 * «Выйти» в шапке профиля (лист `b35`, `.pf-out`). Красная — решение
 * владельца: системный `destructive` (бледная заливка `--danger-soft`,
 * кромка `--danger-line`, текст `--danger`), без своего `rose-500`.
 * Выход — тост «До встречи!», главная и гостевой значок в шапке
 * (задача 30, сценарий 6).
 */
export function SignOutButton({ className }: { className?: string }) {
    const router = useRouter();
    const t = useTranslations('auth.toast');
    const tProfile = useTranslations('profile');
    const storeApi = useShopStoreApi();
    const handleSignOut = async () => {
        await authClient.signOut({
            fetchOptions: {
                onSuccess: () => {
                    storeApi.getState().resetStore();
                    toast.success(t('signedOut'));
                    router.push('/');
                    router.refresh();
                },
            },
        });
    };

    return (
        <Button
            variant="destructive"
            onClick={handleSignOut}
            className={cn(
                'border border-danger-line px-6 font-jane text-[13px] font-black tracking-[0.08em] uppercase',
                className
            )}
        >
            {tProfile('signOut')}
        </Button>
    );
}
