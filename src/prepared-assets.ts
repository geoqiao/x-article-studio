import type { PreparedArticle, PreparedAsset } from './types';

export function disposeAssets(assets: PreparedAsset[]): void { for (const asset of assets) URL.revokeObjectURL(asset.url); }

export function disposeArticle(article: PreparedArticle): void { disposeAssets(article.cover ? [...article.assets, article.cover] : article.assets); }
