'use client';
import {
    type ShopError,
    type ShopState,
    type ShopStore,
    type ShopStoreApi,
    createShopStore,
} from '@/store/use-shop-store';
import { useTranslations } from 'next-intl';
import {
    type ReactNode,
    createContext,
    useContext,
    useEffect,
    useState,
} from 'react';
import { toast } from 'sonner';
import { useStore } from 'zustand';
const ShopStoreContext = createContext<ShopStoreApi | undefined>(undefined);
interface ShopStoreProviderProps {
    children: ReactNode;
    initialState: ShopState;
}
export function ShopStoreProvider({
    children,
    initialState,
}: ShopStoreProviderProps) {
    // Ошибки сервера — красным тостом из словаря. Стор создаётся один раз и
    // запоминает перевод первого рендера: язык живёт в адресе (`/ru/…`), его
    // смена перемонтирует `[locale]/layout.tsx` вместе с этим провайдером.
    const t = useTranslations('common.toast');

    // Ленивый инициализатор: стор создаётся один раз, значение можно читать в рендере.
    const [store] = useState(() =>
        createShopStore(initialState, (error: ShopError) => {
            toast.error(t(error));
        })
    );

    // Ресинкируем стор при каждом изменении initialState (навигация, revalidatePath).
    // initStore идемпотентен — при совпадении id не создаёт лишних ре-рендеров.
    useEffect(() => {
        store.getState().initStore(initialState.cart, initialState.favorites);
    }, [initialState, store]);

    return (
        <ShopStoreContext.Provider value={store}>
            {children}
        </ShopStoreContext.Provider>
    );
}

// Хук-селектор — прямая замена прежнего useShopStore(state => ...)
export function useShopStore<T>(selector: (store: ShopStore) => T): T {
    const storeApi = useContext(ShopStoreContext);
    if (!storeApi) {
        throw new Error('useShopStore must be used within ShopStoreProvider');
    }
    return useStore(storeApi, selector);
}

// Доступ к самому инстансу стора — для getState() вне рендера
// (обработчики событий, эффекты).
export function useShopStoreApi(): ShopStoreApi {
    const storeApi = useContext(ShopStoreContext);
    if (!storeApi) {
        throw new Error(
            'useShopStoreApi must be used within ShopStoreProvider'
        );
    }
    return storeApi;
}
