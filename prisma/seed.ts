import { PrismaPg } from '@prisma/adapter-pg';
import 'dotenv/config';
import { PrismaClient, ProductStatus } from '../src/generated/prisma';
import { CATEGORIES, PHOTOS, PRODUCTS, type SeedProduct } from './seed-data';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

// Longsleeve «Il Mio Mondo» → longsleeve-il-mio-mondo
function toSlug(title: string): string {
    return title
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

// Проверка до очистки: опечатка в данных не должна оставить базу пустой.
function assertUniqueNames(products: SeedProduct[]): void {
    const names = new Set<string>();
    for (const { title } of products) {
        const name = title.match(/«(.+)»/)?.[1];
        if (!name) throw new Error(`Нет имени в ёлочках: ${title}`);
        if (names.has(name)) throw new Error(`Имя повторяется: ${name}`);
        names.add(name);
    }
}

async function main() {
    assertUniqueNames(Object.values(PRODUCTS).flat());

    // Строка заказа держит вещь без каскада, поэтому заказы — до вещей.
    // Пользователей, сессии и учётные записи не трогаем.
    console.log('Cleaning up catalog... 🗑️');
    await prisma.cartItem.deleteMany();
    await prisma.favorite.deleteMany();
    await prisma.order.deleteMany();
    await prisma.product.deleteMany();
    await prisma.category.deleteMany();

    console.log('Seeding categories and products... 🎨');
    // Витрина сортирует по дате создания, от новых. Даты идут шагом в минуту
    // по кругу категорий: внутри категории порядок как в списке, а в общем
    // каталоге категории перемешаны.
    const now = Date.now();
    const minute = 60 * 1000;
    let productCount = 0;

    for (const [categoryIndex, category] of CATEGORIES.entries()) {
        const { id: categoryId } = await prisma.category.create({
            data: category,
        });

        const { count } = await prisma.product.createMany({
            data: PRODUCTS[category.slug].map(
                ({ photos, ...product }, position) => ({
                    ...product,
                    slug: toSlug(product.title),
                    status: ProductStatus.AVAILABLE,
                    thumbnailFront: PHOTOS[photos].front,
                    thumbnailBack: PHOTOS[photos].back,
                    gallery: [PHOTOS[photos].front, PHOTOS[photos].back],
                    sequenceFolder: 'sequence',
                    sequenceFrameCount: 174,
                    categoryId,
                    createdAt: new Date(
                        now -
                            (position * CATEGORIES.length + categoryIndex) *
                                minute
                    ),
                })
            ),
        });
        productCount += count;
    }

    console.log(
        `Seeded ${CATEGORIES.length} categories, ${productCount} products 🚀`
    );

    console.log('Seeding site settings...');
    await prisma.siteSettings.upsert({
        where: { id: 'global' },
        update: {},
        create: {
            id: 'global',
            heroSequenceFolder: 'sequence',
            heroSequenceFrameCount: 174,
        },
    });
    console.log('Site settings seeded.');
}

main()
    .catch(e => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
