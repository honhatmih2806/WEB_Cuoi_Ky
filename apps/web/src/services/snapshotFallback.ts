import rawDataset from '../../../../data/products_dataset.json';
import { Category, Product } from '../types';

const dataset = rawDataset as any;
const brandNames: Record<string, string> = Object.fromEntries((dataset.brands || []).map((brand: any) => [brand.slug, brand.name]));
const categoryNames: Record<string, string> = Object.fromEntries((dataset.categories || []).map((category: any) => [category.slug, category.name]));

export const SNAPSHOT_PRODUCTS: Product[] = (dataset.products || []).map((item: any) => ({
  id: item.slug,
  title: item.title,
  slug: item.slug,
  sku: item.sku,
  price: item.price,
  original_price: item.original_price,
  discount_percent: item.discount_percent,
  thumbnail: item.thumbnail,
  gallery: item.gallery,
  brief_desc: item.brief_desc,
  full_desc: item.full_desc,
  stock: item.stock,
  rating: item.rating,
  review_count: item.review_count,
  is_featured: item.is_featured,
  is_bundle: false,
  badge: item.badge,
  availability: item.availability,
  marketplace_source: { label: item.seller_name || 'Shopee listing', url: item.source_url, note: item.source_note },
  brand_name: brandNames[item.brand_slug],
  category_name: categoryNames[item.category_slug],
  key_specs: Object.fromEntries((item.specs || []).slice(0, 3).map((spec: any) => [spec.spec_key, spec.spec_value])),
  specifications: (item.specs || []).map((spec: any, index: number) => ({ ...spec, id: `${item.slug}-${index}`, order_index: index })),
}));

export const SNAPSHOT_CATEGORIES: Category[] = (dataset.categories || []).map((category: any) => ({
  id: category.slug,
  name: category.name,
  slug: category.slug,
  description: category.description,
  icon: category.slug,
  product_count: SNAPSHOT_PRODUCTS.filter((product) => product.category_name === category.name).length,
}));
