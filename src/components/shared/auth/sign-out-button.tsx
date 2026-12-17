'use client';

import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
import { useRouter } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { useShopStoreApi } from '@/components/shop-store-provider';
export function SignOutButton() {
    const router = useRouter();
    const t = useTranslations('auth.toast');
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

    // Цвета — из варианта `destructive`: красный `--danger` на бледной
    // заливке, читается на любой карточке. Прежний `text-white/60` на
    // светлой карточке профиля был почти не виден. Надпись переводится в К5.
    return (
        <Button variant="destructive" onClick={handleSignOut} className="px-6">
            SIGN OUT
        </Button>
    );
}
