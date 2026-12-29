import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  experimental: {
    // Photos and PDFs are uploaded through server actions, which Next.js caps at
    // 1 MB by default. The app itself accepts files up to 14 MB (MAX_UPLOAD_BYTES).
    serverActions: { bodySizeLimit: "15mb" },
    proxyClientMaxBodySize: "15mb",
  },
};

export default withNextIntl(nextConfig);
