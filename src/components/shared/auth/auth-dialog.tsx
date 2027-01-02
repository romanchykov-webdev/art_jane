'use client';

import { Loader2, User } from 'lucide-react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Link } from '@/i18n/navigation';
import { signIn, useSession } from '@/lib/auth-client';

import { LoginForm } from './login-form';
import { RegisterForm } from './register-form';

type Mode = 'login' | 'register';

interface AuthDialogProps {
    /** Своя кнопка-триггер (шторка корзины, модалка ошибки оформления). */
    children?: React.ReactNode;
}

/**
 * Окно входа и регистрации — лист `b47` (задача 29).
 *
 * Без `children` — значок в шапке в трёх видах (`b47`, блок 7): гость,
 * сессия ещё читается, вошедший со снимком. С `children` — просто окно на
 * своей кнопке: её показывают только гостю, и подменять её значком
 * профиля незачем.
 */
export function AuthDialog({ children }: AuthDialogProps) {
    if (children) return <AuthDialogWindow trigger={children} />;
    return <HeaderAuth />;
}

function HeaderAuth() {
    const { data: session, isPending } = useSession();
    // Подпись значка для экранных чтецов — во всех трёх видах (задача 28).
    const profileLabel = useTranslations('common.nav')('profile');

    // Крутилка — только при первой загрузке сессии. При возврате на вкладку
    // better-auth спрашивает сессию заново, и у гостя `isPending` снова
    // `true` (`isPending: currentValue.data === null` в его `query.mjs`):
    // подмена крутилкой размонтировала бы открытое окно вместе с
    // набранным. Флаг ставится во время рендера, а не в эффекте — так
    // React советует подстраивать состояние под изменившиеся данные.
    const [hasLoadedSession, setHasLoadedSession] = useState(false);
    if (!isPending && !hasLoadedSession) {
        setHasLoadedSession(true);
    }

    if (isPending && !hasLoadedSession) {
        return (
            <button
                type="button"
                aria-label={profileLabel}
                className="relative text-t-3 opacity-60"
                disabled
            >
                <Loader2 strokeWidth={1.5} className="size-5 animate-spin" />
            </button>
        );
    }

    if (session?.user) {
        return (
            <Link
                href="/profile"
                aria-label={profileLabel}
                className="relative block rounded-full text-acc-text outline-none transition-colors duration-300 hover:text-acc-text/80 focus-visible:shadow-(--focus-ring)"
            >
                {session.user.image ? (
                    <Image
                        src={session.user.image}
                        alt=""
                        width={28}
                        height={28}
                        className="size-7 rounded-full object-cover ring-1 ring-acc/55"
                    />
                ) : (
                    <User strokeWidth={1.5} className="size-5" />
                )}
            </Link>
        );
    }

    return (
        <AuthDialogWindow
            trigger={
                <button
                    type="button"
                    aria-label={profileLabel}
                    className="relative cursor-pointer rounded-full text-t-2 outline-none transition-colors duration-300 hover:text-acc-text focus-visible:shadow-(--focus-ring)"
                >
                    <User strokeWidth={1.5} className="size-5" />
                </button>
            }
        />
    );
}

/**
 * Само окно: одно стекло `ui/dialog` поверх затемнения `--dim`, внутри
 * только ниши — вкладки `ui/tabs` и поля (`b47`, блоки 1–3).
 *
 * Почта и замок после ответа 429 живут здесь, а не в формах: вкладка
 * размонтирует свою форму, а набранный адрес должен пережить переключение
 * (сценарий 6), и отсчёт — тоже. Замков два: лимит better-auth считается
 * по пути, у входа и регистрации он свой.
 */
function AuthDialogWindow({ trigger }: { trigger: React.ReactNode }) {
    const t = useTranslations('auth');
    const [isOpen, setIsOpen] = useState(false);
    const [mode, setMode] = useState<Mode>('login');
    const [email, setEmail] = useState('');
    const [locks, setLocks] = useState<Record<Mode, number>>({
        login: 0,
        register: 0,
    });
    const [isGoogleLoading, setIsGoogleLoading] = useState(false);

    // Отсчёт замка — по секунде, пока хоть один заперт.
    useEffect(() => {
        if (!locks.login && !locks.register) return;
        const timer = setTimeout(() => {
            setLocks(current => ({
                login: Math.max(0, current.login - 1),
                register: Math.max(0, current.register - 1),
            }));
        }, 1000);
        return () => clearTimeout(timer);
    }, [locks]);

    const lockFor = (target: Mode) => (seconds: number) =>
        setLocks(current => ({ ...current, [target]: seconds }));

    const handleOpenChange = (open: boolean) => {
        if (!open) setMode('login');
        setIsOpen(open);
    };

    const handleSuccess = () => handleOpenChange(false);

    const showGoogleFailure = () =>
        toast.error(t('errors.google.title'), {
            id: 'auth',
            description: t('errors.google.text'),
        });

    // При успехе better-auth уводит страницу к Google, крутилка остаётся до
    // ухода. Ошибка приходит объектом, а не исключением: прежний тост
    // показывал «[object Object]».
    const handleGoogleLogin = async () => {
        setIsGoogleLoading(true);
        try {
            const { error } = await signIn.social({
                provider: 'google',
                callbackURL: window.location.href,
            });
            if (!error) return;
        } catch {
            // Обрыв сети — тот же ответ человеку.
        }
        showGoogleFailure();
        setIsGoogleLoading(false);
    };

    const tabClass =
        'max-sm:h-[42px] max-sm:text-[12.5px] max-sm:tracking-[0.04em]';

    return (
        <Dialog open={isOpen} onOpenChange={handleOpenChange}>
            <DialogTrigger asChild>{trigger}</DialogTrigger>
            <DialogContent>
                {/* Поле сверху — строка «закрыть» на борде (`.au-top`):
                    заголовок не встаёт под крестик ни при какой длине. */}
                <DialogHeader className="gap-4 space-y-0 pt-11 text-center sm:text-center">
                    <DialogTitle className="font-jane text-[27px] font-black uppercase leading-[1.1] tracking-[0.1em] max-sm:text-[23px]">
                        {t('title')}
                    </DialogTitle>
                    <DialogDescription className="mx-auto max-w-[34ch]">
                        {t(`subtitle.${mode}`)}
                    </DialogDescription>
                </DialogHeader>

                <Tabs
                    value={mode}
                    onValueChange={value => setMode(value as Mode)}
                    className="grid gap-4"
                >
                    <TabsList>
                        <TabsTrigger value="login" className={tabClass}>
                            {t('tabs.login')}
                        </TabsTrigger>
                        <TabsTrigger value="register" className={tabClass}>
                            {t('tabs.register')}
                        </TabsTrigger>
                    </TabsList>
                    <TabsContent value="login" className="mt-0">
                        <LoginForm
                            email={email}
                            onEmailChange={setEmail}
                            lockSeconds={locks.login}
                            onLock={lockFor('login')}
                            onSuccess={handleSuccess}
                        />
                    </TabsContent>
                    <TabsContent value="register" className="mt-0">
                        <RegisterForm
                            email={email}
                            onEmailChange={setEmail}
                            lockSeconds={locks.register}
                            onLock={lockFor('register')}
                            onSuccess={handleSuccess}
                        />
                    </TabsContent>
                </Tabs>

                <p
                    aria-hidden="true"
                    className="flex items-center gap-3 text-[11.5px] uppercase tracking-[0.1em] text-t-3 before:h-px before:flex-1 before:bg-well-line after:h-px after:flex-1 after:bg-well-line"
                >
                    {t('or')}
                </p>

                {/* Одна кнопка на обе вкладки: для Google вход и регистрация
                    не различаются, запись заводится сама. */}
                <Button
                    variant="outline"
                    type="button"
                    className="w-full gap-2.5"
                    onClick={handleGoogleLogin}
                    disabled={isGoogleLoading}
                >
                    {isGoogleLoading ? (
                        <Loader2 className="animate-spin" aria-hidden="true" />
                    ) : (
                        <GoogleMark />
                    )}
                    {t('google')}
                </Button>
            </DialogContent>
        </Dialog>
    );
}

function GoogleMark() {
    return (
        <svg className="size-5" viewBox="0 0 24 24" aria-hidden="true">
            <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
            />
            <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
            />
            <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                fill="#FBBC05"
            />
            <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
            />
        </svg>
    );
}
