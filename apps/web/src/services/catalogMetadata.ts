import { Product } from '../types';

export type CatalogSource = {
  label: string;
  url: string;
  kind: 'manufacturer' | 'authorized-distributor' | 'internal';
};

const sourceBySlug: Record<string, CatalogSource> = {
  'macbook-pro-16-m4-max-48gb-1tb-space-black': { label: 'Apple — MacBook Pro technical specifications', url: 'https://www.apple.com/macbook-pro/specs/', kind: 'manufacturer' },
  'macbook-air-15-m3-16gb-512gb-midnight': { label: 'Apple — MacBook Air technical specifications', url: 'https://www.apple.com/macbook-air/specs/', kind: 'manufacturer' },
  'iphone-16-pro-max-1tb-desert-titanium': { label: 'Apple — iPhone 16 Pro technical specifications', url: 'https://www.apple.com/iphone-16-pro/specs/', kind: 'manufacturer' },
  'nvidia-geforce-rtx-5090-founders-edition-32gb': { label: 'NVIDIA — GeForce RTX 5090 specifications', url: 'https://www.nvidia.com/en-us/geforce/graphics-cards/50-series/rtx-5090/', kind: 'manufacturer' },
  'nvidia-jetson-agx-orin-developer-kit-64gb': { label: 'NVIDIA — Jetson AGX Orin specifications', url: 'https://www.nvidia.com/en-us/autonomous-machines/embedded-systems/jetson-orin/', kind: 'manufacturer' },
  'dell-ultrasharp-32-6k-u3224kb': { label: 'Dell — UltraSharp U3224KB product page', url: 'https://www.dell.com/en-us/shop/dell-ultrasharp-32-4k-video-conferencing-monitor-u3224kb/apd/210-bfsv/monitors-monitor-accessories', kind: 'manufacturer' },
};

export function withCatalogMetadata(product: Product): Product {
  return {
    ...product,
    official_source: sourceBySlug[product.slug],
    data_status: sourceBySlug[product.slug] ? 'verified' : 'needs_review',
  };
}

export function withCatalogMetadataList(products: Product[]): Product[] {
  return products.map(withCatalogMetadata);
}
