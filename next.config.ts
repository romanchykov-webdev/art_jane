import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

// Подключает настройку языков из src/i18n/request.ts
const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
    // reactCompiler: true,
    reactCompiler: process.env.NODE_ENV === 'production',
    experimental: {
        // 404 в дизайне сайта для адресов без языка — src/app/global-not-found.tsx.
        // Корневой layout теперь в [locale], и обычный app/not-found.tsx
        // таким адресам не достаётся.
        globalNotFound: true,
    },
    images: {
        remotePatterns: [
            {
                protocol: 'https',
                hostname: 'nnmvfkxukiifiucgjdra.supabase.co',
                port: '',
                pathname: '/storage/v1/object/public/**',
            },
            {
                protocol: 'https',
                hostname: 'lh3.googleusercontent.com',
            },
        ],
    },
};

export default withNextIntl(nextConfig);
