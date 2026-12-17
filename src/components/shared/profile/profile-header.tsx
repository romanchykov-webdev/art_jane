import { SignOutButton } from '@/components/shared/auth/sign-out-button';
import { UserAvatar } from '@/components/shared/user-avatar';

interface ProfileHeaderProps {
    user: {
        name: string;
        email: string;
        image: string | null;
    };
}

/**
 * Шапка профиля (лист `b35`, `.pf-head`) — единственное стекло на экране:
 * вкладки, строки и пустые состояния ниже — ниши. Аватар, имя заглавными,
 * почта приглушена до третьего уровня текста; справа — «Выйти». На
 * телефоне всё встаёт столбиком по центру, кнопка — во всю ширину.
 */
export function ProfileHeader({ user }: ProfileHeaderProps) {
    return (
        <div className="glass mb-8 flex flex-col items-center gap-5 rounded-[28px] p-6 text-center md:mb-12 md:flex-row md:justify-between md:gap-6 md:rounded-[32px] md:p-8 md:text-left">
            <div className="flex min-w-0 flex-col items-center gap-4 md:flex-row md:gap-6">
                <UserAvatar src={user.image} alt={user.name} />
                <div className="min-w-0">
                    <h1 className="mb-1.25 font-jane text-[22px] tracking-[0.12em] break-words text-t-1 uppercase md:text-[30px]">
                        {user.name}
                    </h1>
                    <p className="text-[15px] break-all text-t-3">
                        {user.email}
                    </p>
                </div>
            </div>
            <SignOutButton className="max-md:w-full" />
        </div>
    );
}
