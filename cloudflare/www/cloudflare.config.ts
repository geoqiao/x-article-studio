import { defineConfig } from 'cf/config';

export default defineConfig({
  accountId: '4c7b6a86dbcbd91469298d396009cccf',
  worker: {
    name: 'md2xarticle-www',
    compatibilityDate: '2026-09-15',
    entrypoint: 'www-redirect.ts',
    workersDev: false,
    previewUrls: false,
    domains: ['www.md2xarticle.com'],
  },
});
