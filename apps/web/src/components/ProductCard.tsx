'use client';

import React from 'react';
import { Product } from '../types';

interface ProductCardProps {
  product: Product;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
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
}) => {
  return (
    <div className="group relative flex flex-col justify-between rounded-xl bg-white border border-brand-slate/15 hover:border-brand-accent transition-all duration-200 hover:shadow-md overflow-hidden">
      {/* Top Image Container */}
      <div className="relative aspect-square w-full bg-brand-light p-6 flex items-center justify-center overflow-hidden border-b border-brand-slate/10">
        {/* Badges (Text Only) */}
        <div className="absolute top-3 left-3 z-10 flex flex-col gap-1 items-start">
          {product.badge && (
            <span className="px-2 py-0.5 bg-brand-dark text-white text-[9px] font-bold uppercase tracking-wider rounded">
              {product.badge}
            </span>
          )}
          {product.discount_percent > 0 && (
            <span className="px-2 py-0.5 bg-brand-accent text-brand-dark text-[9px] font-bold rounded">
              -{product.discount_percent}%
            </span>
          )}
        </div>

        {/* Quick View Overlay on Hover */}
        <button
          onClick={() => onSelectProduct(product)}
          className="absolute inset-0 bg-brand-dark/15 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center z-10"
        >
          <span className="px-3.5 py-1.5 rounded-md bg-white border border-brand-dark/20 text-xs font-semibold text-brand-dark shadow-sm transform translate-y-1 group-hover:translate-y-0 transition">
            Xem chi tiết
          </span>
        </button>

        <img
          src={product.thumbnail}
          alt={product.title}
          className="h-full w-full object-contain group-hover:scale-105 transition-transform duration-300"
          loading="lazy"
        />
      </div>

      {/* Product Content Details */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-3 bg-white">
        <div>
          {/* Brand & Stock Status */}
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-semibold uppercase tracking-wider text-brand-slate">
              {product.brand_name || 'CHÍNH HÃNG'}
            </span>
            <span className="text-brand-slate font-medium">
              Đánh giá: <strong className="text-brand-dark">{product.rating.toFixed(1)}</strong> ({product.review_count})
            </span>
          </div>

          {/* Title */}
          <h3
            onClick={() => onSelectProduct(product)}
            className="text-sm font-semibold text-brand-dark group-hover:text-brand-slate transition-colors cursor-pointer line-clamp-2 leading-snug"
          >
            {product.title}
          </h3>

          {/* Key Specs Highlights */}
          {product.key_specs && Object.keys(product.key_specs).length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1">
              {Object.entries(product.key_specs).slice(0, 3).map(([key, val]) => (
                <span
                  key={key}
                  className="px-2 py-0.5 rounded bg-brand-light text-brand-slate text-[10px] font-medium"
                >
                  {val}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Pricing & Cart Action */}
        <div className="pt-3 border-t border-brand-slate/10 space-y-2.5">
          <div className="flex items-baseline justify-between">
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
              {product.stock > 0 ? (
                <span className="text-[11px] font-medium text-brand-slate">
                  Còn hàng ({product.stock})
                </span>
              ) : (
                <span className="text-[11px] font-medium text-rose-600">Tạm hết hàng</span>
              )}
            </div>
          </div>

          {/* Action Button */}
          <button
            onClick={() => onAddToCart(product)}
            disabled={product.stock <= 0}
            className={`w-full py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors ${
              product.stock > 0
                ? 'bg-brand-dark hover:bg-brand-accent hover:text-brand-dark text-white'
                : 'bg-brand-light text-brand-slate/50 cursor-not-allowed'
            }`}
          >
            {product.stock > 0 ? 'Thêm vào giỏ hàng' : 'Hết hàng'}
          </button>
        </div>
      </div>
    </div>
  );
};
