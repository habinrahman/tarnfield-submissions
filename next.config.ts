import type { NextConfig } from 'next'
export default {
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'exceljs', 'unpdf'],
  experimental: { serverActions: { bodySizeLimit: '4.4mb' } },
} satisfies NextConfig
