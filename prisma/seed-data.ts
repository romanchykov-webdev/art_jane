// Данные сида: категории и вещи каталога. Общий код — в seed.ts.
// Решения — задача 20 в docs/ROADMAP.md.

export const CATEGORIES = [
    { slug: 't-shirts', name: 'Футболки' },
    { slug: 'longsleeves', name: 'Лонгсливы' },
    { slug: 'bags', name: 'Сумки' },
    { slug: 'pants', name: 'Брюки' },
    { slug: 'jackets', name: 'Куртки' },
    { slug: 'suits', name: 'Костюмы' },
] as const;

export type CategorySlug = (typeof CATEGORIES)[number]['slug'];

const STORAGE =
    'https://nnmvfkxukiifiucgjdra.supabase.co/storage/v1/object/public/jane-art/shop';

// Три комплекта съёмки из хранилища: лицо и спина.
export const PHOTOS = {
    woman: {
        front: `${STORAGE}/woman/woman_front.webp`,
        back: `${STORAGE}/woman/woman_back.webp`,
    },
    cat: {
        front: `${STORAGE}/cat/cat_front.webp`,
        back: `${STORAGE}/cat/cat_back.webp`,
    },
    nave: {
        front: `${STORAGE}/bags/nave/borsa_front.png`,
        back: `${STORAGE}/bags/nave/borsa_back.png`,
    },
} as const;

export interface SeedProduct {
    // Тип по-английски, имя по-итальянски в ёлочках; адрес строится из него.
    title: string;
    description: string;
    // В центах.
    price: number;
    size: string;
    materials: string;
    photos: keyof typeof PHOTOS;
}

const ONE_SIZE = 'Один размер';
const BAG_MATERIALS = 'Хлопковый канвас, Акрил по текстилю';

// Порядок внутри категории — порядок на витрине: первая вещь — самая новая.
export const PRODUCTS: Record<CategorySlug, SeedProduct[]> = {
    longsleeves: [
        {
            title: 'Longsleeve «Il Mio Mondo»',
            description:
                "Уникальный лонгслив белого цвета с ручной росписью черно-белым акрилом. На лицевой стороне — портрет девушки в стиле гранж. Текст 'IL MIO MONDO NON È PER TUTTI'. На спине — 'SONO LIBERA DAI VOSTRI SGUARDI'.",
            price: 15000,
            size: 'M (Unisex)',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Longsleeve «Mia»',
            description:
                'Белый лонгслив с ручной росписью: на груди — профиль девушки тонкой чёрной линией. На спине — подпись «Mia» от руки.',
            price: 18500,
            size: 'S',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Oversize Longsleeve «Notte»',
            description:
                'Чёрный лонгслив свободного кроя. Спереди — ночной город белым акрилом, на спине — луна над крышами.',
            price: 21000,
            size: 'L (Oversize)',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Longsleeve «Notte Bianca»',
            description:
                'Молочный лонгслив с графикой чёрным акрилом: спящая девушка в окружении звёзд. На спине — «NOTTE BIANCA» крупными буквами.',
            price: 19000,
            size: 'M (Unisex)',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Longsleeve «Luna»',
            description:
                'Белый лонгслив по фигуре. На груди — лунные фазы, расписанные вручную, на рукаве — тонкая надпись «LUNA».',
            price: 16500,
            size: 'XS',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Longsleeve «Nebbia»',
            description:
                'Серый лонгслив с размытой росписью в технике сухой кисти: лицо, проступающее сквозь туман. На спине — короткая строка по-итальянски.',
            price: 17500,
            size: 'M',
            materials: 'Хлопок, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Longsleeve «Stella»',
            description:
                'Свободный белый лонгслив с россыпью звёзд по плечам. На спине — девушка, смотрящая вверх, чёрным акрилом.',
            price: 14000,
            size: 'XL (Oversize)',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Longsleeve «Ombra»',
            description:
                'Чёрный лонгслив с белым силуэтом и его тенью во всю спину. Спереди — маленькая подпись у сердца.',
            price: 22500,
            size: 'L (Unisex)',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'woman',
        },
    ],
    't-shirts': [
        {
            title: 'Distressed T-Shirt «Guardian Cat»',
            description:
                "Кастомная серая футболка с эффектом состаривания. Портрет пушистого кота. На спине: 'Try petting it... if you survive, give it a like'.",
            price: 12500,
            size: 'L (Oversize)',
            materials: 'Варёный хлопок, Текстильные маркеры',
            photos: 'cat',
        },
        {
            title: 'T-Shirt «Gatto»',
            description:
                'Белая футболка с котом, нарисованным одной линией. На спине — «GATTO» и отпечаток лапы.',
            price: 11000,
            size: 'M (Unisex)',
            materials: '100% Хлопок, Текстильные маркеры',
            photos: 'cat',
        },
        {
            title: 'Oversize T-Shirt «Sole»',
            description:
                'Футболка свободного кроя с солнцем во всю грудь, расписанным вручную. На спине — короткая надпись «SOLE».',
            price: 13500,
            size: 'XL (Oversize)',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'cat',
        },
        {
            title: 'T-Shirt «Volpe»',
            description:
                'Серая футболка с портретом лисы чёрным акрилом. На спине — хвост, уходящий за плечо.',
            price: 9500,
            size: 'S',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'cat',
        },
        {
            title: 'Distressed T-Shirt «Ruggine»',
            description:
                'Состаренная футболка цвета ржавчины, с потёртостями и ручной графикой. На спине — надпись по-итальянски.',
            price: 14500,
            size: 'L (Oversize)',
            materials: 'Варёный хлопок, Текстильные маркеры',
            photos: 'cat',
        },
        {
            title: 'T-Shirt «Corvo»',
            description:
                'Белая футболка с вороном на ветке, расписанным чёрным акрилом. На спине — перо.',
            price: 10500,
            size: 'M',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'cat',
        },
        {
            title: 'T-Shirt «Polvere»',
            description:
                'Пыльно-серая футболка по фигуре с тонкой графикой на груди. На спине — дата и подпись художницы.',
            price: 9000,
            size: 'XS',
            materials: '100% Хлопок, Текстильные маркеры',
            photos: 'cat',
        },
        {
            title: 'Oversize T-Shirt «Gabbiano»',
            description:
                'Свободная белая футболка с чайкой над волной. На спине — «GABBIANO» синим акрилом.',
            price: 12000,
            size: 'L (Oversize)',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'cat',
        },
    ],
    bags: [
        {
            title: 'Tote Bag «Nave»',
            description:
                'Сумка-тоут с кораблём под парусом, расписанным вручную. На обороте — компас.',
            price: 9500,
            size: ONE_SIZE,
            materials: BAG_MATERIALS,
            photos: 'nave',
        },
        {
            title: 'Tote Bag «Mare»',
            description:
                'Светлая сумка-тоут с морем у горизонта синим акрилом. На обороте — «MARE» от руки.',
            price: 10500,
            size: ONE_SIZE,
            materials: BAG_MATERIALS,
            photos: 'nave',
        },
        {
            title: 'Shopper Bag «Onda»',
            description:
                'Вместительный шопер с большой волной во всю лицевую сторону. На обороте — пена и брызги.',
            price: 11500,
            size: ONE_SIZE,
            materials: BAG_MATERIALS,
            photos: 'nave',
        },
        {
            title: 'Shoulder Bag «Vela»',
            description:
                'Сумка на плечо с парусом и чайками. Ремень расписан тонкой волной.',
            price: 13000,
            size: ONE_SIZE,
            materials: BAG_MATERIALS,
            photos: 'nave',
        },
        {
            title: 'Tote Bag «Porto»',
            description:
                'Сумка-тоут с портовыми домиками чёрной линией. На обороте — маяк.',
            price: 9000,
            size: ONE_SIZE,
            materials: BAG_MATERIALS,
            photos: 'nave',
        },
        {
            title: 'Shopper Bag «Isola»',
            description:
                'Шопер с островом и пальмой, расписанными вручную. На обороте — «ISOLA» и координаты.',
            price: 12500,
            size: ONE_SIZE,
            materials: BAG_MATERIALS,
            photos: 'nave',
        },
        {
            title: 'Tote Bag «Conchiglia»',
            description:
                'Сумка-тоут с ракушками, рассыпанными по лицевой стороне. На обороте — одна большая ракушка.',
            price: 10000,
            size: ONE_SIZE,
            materials: BAG_MATERIALS,
            photos: 'nave',
        },
        {
            title: 'Shoulder Bag «Ancora»',
            description:
                'Сумка на плечо с якорем и канатом чёрным акрилом. На обороте — надпись по-итальянски.',
            price: 14000,
            size: ONE_SIZE,
            materials: BAG_MATERIALS,
            photos: 'nave',
        },
    ],
    pants: [
        {
            title: 'Wide Pants «Sentiero»',
            description:
                'Широкие брюки с тропинкой, расписанной вручную по одной штанине от бедра до щиколотки.',
            price: 19500,
            size: 'M (Unisex)',
            materials: '100% Хлопок, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Cargo Pants «Terra»',
            description:
                'Карго землистого цвета с ручной графикой на карманах. Сзади — подпись художницы.',
            price: 21500,
            size: 'L (Oversize)',
            materials: 'Хлопковый твил, Текстильные маркеры',
            photos: 'cat',
        },
        {
            title: 'Painted Jeans «Fiume»',
            description:
                'Джинсы с рекой, текущей по штанине, синим и белым акрилом.',
            price: 24000,
            size: 'S',
            materials: 'Деним, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Wide Pants «Sabbia»',
            description:
                'Песочные широкие брюки с тонкими волнами чёрной линией внизу штанин.',
            price: 18000,
            size: 'XS',
            materials: 'Хлопок, Лён, Акрил по текстилю',
            photos: 'cat',
        },
        {
            title: 'Cargo Pants «Bosco»',
            description:
                'Свободные карго с лесом, расписанным по боковым карманам.',
            price: 22500,
            size: 'XL (Oversize)',
            materials: 'Хлопковый твил, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Painted Jeans «Pioggia»',
            description:
                'Джинсы с каплями дождя белым акрилом — гуще к низу штанин.',
            price: 23000,
            size: 'M',
            materials: 'Деним, Акрил по текстилю',
            photos: 'cat',
        },
    ],
    jackets: [
        {
            title: 'Denim Jacket «Vento»',
            description:
                'Джинсовая куртка с ветром и летящими листьями во всю спину. Спереди — подпись на кармане.',
            price: 28500,
            size: 'M (Unisex)',
            materials: 'Деним, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Denim Jacket «Tempesta»',
            description:
                'Тёмная джинсовая куртка свободного кроя с бурей над морем на спине, белым и серым акрилом.',
            price: 32000,
            size: 'L (Oversize)',
            materials: 'Деним, Акрил по текстилю',
            photos: 'cat',
        },
        {
            title: 'Bomber Jacket «Lupo»',
            description:
                'Чёрный бомбер с волком, воющим на луну, во всю спину. На рукаве — «LUPO».',
            price: 29500,
            size: 'XL (Oversize)',
            materials: 'Нейлон, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Work Jacket «Ulivo»',
            description:
                'Рабочая куртка оливкового цвета с ветвью оливы на спине, расписанной вручную.',
            price: 26000,
            size: 'S',
            materials: 'Хлопковый твил, Акрил по текстилю',
            photos: 'cat',
        },
        {
            title: 'Denim Jacket «Alba»',
            description:
                'Светлая джинсовая куртка с рассветом над холмами на спине, в мягких тёплых тонах.',
            price: 27000,
            size: 'M',
            materials: 'Деним, Акрил по текстилю',
            photos: 'woman',
        },
    ],
    suits: [
        {
            title: 'Painted Suit «Fiore»',
            description:
                'Костюм из жакета и брюк с цветами, расписанными вручную по лацканам и штанинам.',
            price: 30500,
            size: 'S',
            materials: 'Хлопок, Акрил по текстилю',
            photos: 'cat',
        },
        {
            title: 'Linen Suit «Brezza»',
            description:
                'Льняной костюм из рубашки и брюк с лёгкой графикой ветра по спине и штанине.',
            price: 27500,
            size: 'M (Unisex)',
            materials: '100% Лён, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Tracksuit «Tramonto»',
            description:
                'Спортивный костюм с закатом над морем на спине худи и полосой заката по штанинам.',
            price: 25000,
            size: 'L (Oversize)',
            materials: 'Хлопковый футер, Акрил по текстилю',
            photos: 'cat',
        },
        {
            title: 'Denim Suit «Cielo»',
            description:
                'Джинсовый костюм из куртки и брюк с облаками белым акрилом.',
            price: 31500,
            size: 'M',
            materials: 'Деним, Акрил по текстилю',
            photos: 'woman',
        },
        {
            title: 'Painted Suit «Aurora»',
            description:
                'Костюм из жакета и брюк с северным сиянием во всю спину, расписанным вручную.',
            price: 29000,
            size: 'XS',
            materials: 'Хлопок, Акрил по текстилю',
            photos: 'cat',
        },
    ],
};
