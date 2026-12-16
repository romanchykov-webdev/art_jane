import { cn } from '@/lib/utils';
import { ButtonGoHome } from './button-go-home';
import { Logo } from './logo';

interface LogoGoHomeProps {
    classNameWrapper?: string;
    classNameButtonGoHome?: string;
    classNameLogo?: string;
    sizeIconButtonGoHome?: 'sm' | 'md' | 'lg';
    sizeLogo?: 'sm' | 'md' | 'lg';
    /** Значки справа (задача 28): логотип тогда стоит по центру страницы. */
    actions?: React.ReactNode;
}

export function LogoGoHome({
    classNameWrapper,
    sizeLogo = 'lg',
    sizeIconButtonGoHome = 'lg',
    classNameButtonGoHome,
    classNameLogo,
    actions,
}: LogoGoHomeProps) {
    if (actions) {
        return (
            <div
                className={cn(
                    'grid grid-cols-[1fr_auto_1fr] items-center',
                    classNameWrapper
                )}
            >
                <ButtonGoHome
                    className={cn('justify-self-start', classNameButtonGoHome)}
                    size={sizeIconButtonGoHome}
                />
                <Logo className={classNameLogo} size={sizeLogo} />
                <div className="justify-self-end">{actions}</div>
            </div>
        );
    }

    return (
        <div
            className={cn('flex item-center justify-between', classNameWrapper)}
        >
            <ButtonGoHome
                className={classNameButtonGoHome}
                size={sizeIconButtonGoHome}
            />
            <Logo className={classNameLogo} size={sizeLogo} />
        </div>
    );
}
