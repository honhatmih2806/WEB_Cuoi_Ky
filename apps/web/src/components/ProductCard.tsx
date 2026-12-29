'use client';

import React from 'react';
import { Product } from '../types';
import { ProductImage } from './ProductImage';

interface ProductCardProps {
  product: Product;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  isLiked?: boolean;
  onToggleWishlist?: (product: Product) => void;
}

export const formatCurrency = (amount: number): string => {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
};

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onSelectProduct,
  onAddToCart,
  isLiked = false,
  onToggleWishlist,
}) => {
  const isAvailableToBuy =
    product.stock > 0 &&
    product.business_status !== 'DISCONTINUED' &&
    product.business_status !== 'PAUSED';

  return (
    <div className="group relative flex flex-col justify-between rounded-xl bg-white border border-brand-slate/15 hover:border-brand-accent transition-all duration-200 hover:shadow-md overflow-hidden">
      {/* Top Image Container */}
      <div className="relative aspect-square w-full bg-brand-light p-6 flex items-center justify-center overflow-hidden border-b border-brand-slate/10">
        {/* Badges (Text Only) */}
        <div className="absolute top-3 left-3 z-10 flex flex-col gap-1 items-start">
          {product.business_status === 'DISCONTINUED' ? (
            <span className="px-2 py-0.5 bg-rose-600 text-white text-[9px] font-bold uppercase tracking-wider rounded">
              NGỪNG KINH DOANH
            </span>
          ) : product.business_status === 'PAUSED' ? (
            <span className="px-2 py-0.5 bg-amber-500 text-white text-[9px] font-bold uppercase tracking-wider rounded">
              TẠM NGƯNG BÁN
            </span>
          ) : (
            product.badge && (
              <span className="px-2 py-0.5 bg-brand-dark text-white text-[9px] font-bold uppercase tracking-wider rounded">
                {product.badge}
              </span>
            )
          )}
          {product.discount_percent > 0 &&
            !(product.badge && product.badge.toUpperCase().includes('GIẢM')) && (
            <span className="px-2 py-0.5 bg-brand-accent text-brand-dark text-[9px] font-bold rounded">
              -{product.discount_percent}%
            </span>
          )}
        </div>

        {/* Wishlist Heart Button */}
        {onToggleWishlist && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleWishlist(product);
            }}
            title={isLiked ? 'Bỏ yêu thích' : 'Thêm vào yêu thích'}
            className={`absolute top-3 right-3 z-20 w-8 h-8 rounded-full flex items-center justify-center border shadow-sm transition ${
              isLiked
                ? 'bg-rose-500 text-white border-rose-500'
                : 'bg-white/90 text-brand-slate border-brand-slate/20 hover:text-rose-500 hover:border-rose-300'
            }`}
          >
            <span className="text-sm leading-none">{isLiked ? '♥' : '♡'}</span>
          </button>
        )}

        {/* Quick View Overlay on Hover */}
        <button
          onClick={() => onSelectProduct(product)}
          className="absolute inset-0 bg-brand-dark/10 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center z-10"
        >
          <span className="px-3.5 py-1.5 rounded-md bg-white border border-brand-slate/25 text-xs font-semibold text-brand-dark shadow-sm transform translate-y-1 group-hover:translate-y-0 transition">
            Xem chi tiết
          </span>
        </button>

        <ProductImage
          src={product.thumbnail}
          alt={product.title}
          className={`h-full w-full object-contain group-hover:scale-105 transition-transform duration-300 ${
            product.business_status === 'DISCONTINUED' ? 'opacity-60 grayscale-[35%]' : ''
          }`}
          loading="lazy"
        />
      </div>

      {/* Product Content Details */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-3 bg-white">
        <div>
          {/* Brand & Data Verification Status */}
          <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
            <span className="font-semibold uppercase tracking-wider text-brand-slate truncate">
              {product.brand_name || 'CHÍNH HÃNG'}
            </span>
            <span
              className={`font-medium shrink-0 ${
                product.data_status === 'verified' ? 'text-emerald-700' : 'text-brand-slate/75'
              }`}
            >
              {product.data_status === 'verified' ? 'Đã đối chiếu hãng' : 'Đang rà soát nguồn'}
            </span>
          </div>

          {/* Title */}
          <h3
            onClick={() => onSelectProduct(product)}
            className="text-sm font-semibold text-brand-dark group-hover:text-brand-navy transition-colors cursor-pointer line-clamp-2 leading-snug"
          >
            {product.title}
          </h3>

          {/* Per-store Gold Star Rating Indicator */}
          {product.review_count > 0 && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-0.5 text-amber-500 font-bold">
                <span>★</span>
                <span className="text-brand-dark">{product.rating.toFixed(1)}</span>
              </span>
              <span className="text-brand-slate">({product.review_count} đánh giá)</span>
            </div>
          )}

          {/* Key Specs Highlights */}
          {product.key_specs && Object.keys(product.key_specs).length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1">
              {Object.entries(product.key_specs).slice(0, 3).map(([key, val]) => (
                <span
                  key={key}
                  title={`${key}: ${val}`}
                  className="max-w-full truncate px-2 py-0.5 rounded bg-brand-light text-brand-slate text-[10px] font-medium border border-brand-slate/10"
                >
                  {val}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Pricing & Cart Action */}
        <div className="pt-3 border-t border-brand-slate/10 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className="text-base sm:text-lg font-bold text-brand-dark tracking-tight">
                {formatCurrency(product.price)}
              </div>
              {product.original_price > product.price && (
                <div className="text-xs text-brand-slate/60 line-through">
                  {formatCurrency(product.original_price)}
                </div>
              )}
            </div>

            <div className="text-right">
              {(product.sold_count ?? 0) > 0 && (
                <div className="text-[10px] text-brand-slate font-medium">
                  Đã bán {product.sold_count}
                </div>
              )}
              {product.business_status === 'DISCONTINUED' ? (
                <span className="text-[11px] font-bold text-rose-700">Ngừng kinh doanh</span>
              ) : product.business_status === 'PAUSED' ? (
                <span className="text-[11px] font-bold text-amber-700">Tạm ngưng bán</span>
              ) : product.stock > 0 ? (
                <span className="text-[11px] font-semibold text-emerald-700">
                  Còn hàng ({product.stock})
                </span>
              ) : product.availability === 'sold_out' ? (
                <span className="text-[11px] font-medium text-rose-600">Đã bán hết</span>
              ) : product.availability === 'preorder' ? (
                <span className="text-[11px] font-medium text-amber-700">Hàng đặt trước</span>
              ) : (
                <span className="text-[11px] font-medium text-brand-slate">Hết hàng tại cơ sở</span>
              )}
            </div>
          </div>

          {/* Action Button */}
          <button
            onClick={() => onAddToCart(product)}
            disabled={!isAvailableToBuy}
            className={`w-full py-2.5 px-3 rounded-lg text-xs font-bold transition-colors ${
              isAvailableToBuy
                ? 'bg-brand-dark hover:bg-brand-accent hover:text-brand-dark text-white'
                : 'bg-brand-light text-brand-slate/60 border border-brand-slate/15 cursor-not-allowed'
            }`}
          >
            {product.business_status === 'DISCONTINUED'
              ? 'Ngừng kinh doanh'
              : product.business_status === 'PAUSED'
              ? 'Tạm ngưng bán'
              : product.stock > 0
              ? 'Thêm vào giỏ hàng'
              : product.availability === 'preorder'
              ? 'Liên hệ đặt trước'
              : 'Hết hàng'}
          </button>
        </div>
      </div>
    </div>
  );
};
