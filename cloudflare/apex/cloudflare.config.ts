import { defineConfig } from 'cf/config';

export default defineConfig({
  accountId: '4c7b6a86dbcbd91469298d396009cccf',
  worker: {
    name: 'md2xarticle',
    compatibilityDate: '2026-09-15',
    workersDev: false,
    previewUrls: false,
    assets: {
      notFoundHandling: '404-page',
    },
    domains: ['md2xarticle.com'],
  },
});
