'use client';

import React from 'react';
import { Product } from '../types';
import { ProductImage } from './ProductImage';

interface ProductCardProps {
  product: Product;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onPreOrder?: (product: Product) => void;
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
  onPreOrder,
  isLiked = false,
  onToggleWishlist,
}) => {
  const effectiveChainStock =
    product.chain_stock !== undefined ? product.chain_stock : product.stock;

  const isAvailableToBuy =
    effectiveChainStock > 0 &&
    product.business_status !== 'DISCONTINUED' &&
    product.business_status !== 'PAUSED';

  const canPreOrder =
    effectiveChainStock <= 0 &&
    product.business_status !== 'DISCONTINUED' &&
    product.business_status !== 'PAUSED' &&
    Boolean(onPreOrder);

  return (
    <div className="group relative flex flex-col justify-between rounded-2xl bg-white border border-brand-slate/20 shadow-sm hover:border-brand-accent hover:shadow-xl hover:shadow-brand-dark/10 hover:-translate-y-1 transition-all duration-200 overflow-hidden">
      {/* Top Image Container */}
      <div className="relative aspect-square w-full bg-gradient-to-b from-[#F8FAFC] to-[#EEF3F8] p-6 flex items-center justify-center overflow-hidden border-b border-brand-slate/15">
        {/* Badges */}
        <div className="absolute top-3 left-3 z-10 flex flex-col gap-1.5 items-start">
          {product.business_status === 'DISCONTINUED' ? (
            <span className="px-2.5 py-0.5 bg-rose-600 text-white text-xs font-bold uppercase tracking-wider rounded-md shadow-sm">
              NGỪNG KINH DOANH
            </span>
          ) : product.business_status === 'PAUSED' ? (
            <span className="px-2.5 py-0.5 bg-amber-500 text-white text-xs font-bold uppercase tracking-wider rounded-md shadow-sm">
              TẠM NGƯNG BÁN
            </span>
          ) : (
            product.badge && (
              <span className="px-2.5 py-0.5 bg-brand-dark text-brand-accent text-xs font-bold uppercase tracking-wider rounded-md shadow-sm">
                {product.badge}
              </span>
            )
          )}
          {product.discount_percent > 0 &&
            !(product.badge && product.badge.toUpperCase().includes('GIẢM')) && (
            <span className="px-2.5 py-0.5 bg-rose-600 text-white text-xs font-extrabold rounded-md shadow-sm">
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
          <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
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
            className="text-[15px] font-semibold text-brand-dark group-hover:text-brand-navy transition-colors cursor-pointer line-clamp-2 leading-snug"
          >
            {product.title}
          </h3>

          {/* Per-store Gold Star Rating Indicator */}
          {product.review_count > 0 && (
            <div className="mt-1.5 flex items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-0.5 text-amber-500 font-bold">
                <span>★</span>
                <span className="text-brand-dark">{product.rating.toFixed(1)}</span>
              </span>
              <span className="text-brand-slate">({product.review_count} đánh giá)</span>
            </div>
          )}

          {/* Key Specs Highlights */}
          {product.key_specs && Object.keys(product.key_specs).length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {Object.entries(product.key_specs).slice(0, 3).map(([key, val]) => (
                <span
                  key={key}
                  title={`${key}: ${val}`}
                  className="max-w-full truncate px-2 py-0.5 rounded bg-brand-light text-brand-slate text-xs font-medium border border-brand-slate/10"
                >
                  {val}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Pricing & Cart Action */}
        <div className="pt-3 border-t border-brand-slate/15 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className="text-xl font-extrabold text-rose-600 tracking-tight">
                {formatCurrency(product.price)}
              </div>
              {product.original_price > product.price && (
                <div className="text-xs text-brand-slate/70 line-through">
                  {formatCurrency(product.original_price)}
                </div>
              )}
            </div>

            <div className="text-right">
              {(product.sold_count ?? 0) > 0 && (
                <div className="text-xs text-brand-slate font-medium">
                  Đã bán {product.sold_count}
                </div>
              )}
              {product.business_status === 'DISCONTINUED' ? (
                <span className="text-xs font-bold text-rose-700">Ngừng kinh doanh</span>
              ) : product.business_status === 'PAUSED' ? (
                <span className="text-xs font-bold text-amber-700">Tạm ngưng bán</span>
              ) : product.stock > 0 ? (
                <span className="text-xs font-semibold text-emerald-700">
                  Còn hàng ({product.stock})
                </span>
              ) : effectiveChainStock > 0 ? (
                <span
                  className="text-xs font-semibold text-teal-700"
                  title="Chi nhánh đang lọc tạm hết, nhưng hệ thống vẫn còn hàng tại các chi nhánh khác"
                >
                  Còn tại CN khác ({effectiveChainStock})
                </span>
              ) : product.availability === 'preorder' ? (
                <span className="text-xs font-medium text-amber-700">Hàng đặt trước</span>
              ) : (
                <span className="text-xs font-bold text-rose-600">Hết hàng toàn chuỗi</span>
              )}
            </div>
          </div>

          {/* Action Button */}
          <button
            onClick={() => {
              if (isAvailableToBuy) {
                onAddToCart(product);
              } else if (canPreOrder && onPreOrder) {
                onPreOrder(product);
              }
            }}
            disabled={!isAvailableToBuy && !canPreOrder}
            className={`w-full py-2.5 px-3 rounded-xl text-sm font-bold transition-all shadow-sm ${
              isAvailableToBuy
                ? 'bg-gradient-to-r from-brand-dark to-brand-navy hover:from-brand-accent hover:to-teal-400 hover:text-brand-dark text-white'
                : canPreOrder
                ? 'bg-amber-500 hover:bg-amber-600 text-brand-dark font-extrabold border border-amber-600/30'
                : 'bg-brand-light text-brand-slate/60 border border-brand-slate/15 cursor-not-allowed shadow-none'
            }`}
          >
            {product.business_status === 'DISCONTINUED'
              ? 'Ngừng kinh doanh'
              : product.business_status === 'PAUSED'
              ? 'Tạm ngưng bán'
              : effectiveChainStock > 0
              ? 'Thêm vào giỏ hàng'
              : canPreOrder
              ? 'Đặt trước (Hết hàng)'
              : product.availability === 'preorder'
              ? 'Liên hệ đặt trước'
              : 'Hết hàng'}
          </button>
        </div>
      </div>
    </div>
  );
};
