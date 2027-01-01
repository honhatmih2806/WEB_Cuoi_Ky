'use client';

import React, { useEffect, useState } from 'react';

const API_BASE_RAW = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';
const MEDIA_ORIGIN = API_BASE_RAW.replace(/\/api\/v1\/?$/, '');

export function resolveMediaUrl(url?: string | null): string {
  const raw = (url || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/uploads/') || raw.startsWith('/static/')) {
    return `${MEDIA_ORIGIN}${raw}`;
  }
  return raw;
}

export function isVideoMediaUrl(url?: string | null): boolean {
  const clean = (url || '').split('?')[0].split('#')[0].toLowerCase().trim();
  if (!clean) return false;
  if (clean.startsWith('data:video/')) return true;
  return (
    clean.endsWith('.mp4') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.mov') ||
    clean.endsWith('.m4v') ||
    clean.endsWith('.ogg')
  );
}

const FALLBACK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <rect width="400" height="400" rx="24" fill="#F1F5F9"/>
  <rect x="24" y="24" width="352" height="352" rx="18" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2" stroke-dasharray="6 6"/>
  <rect x="148" y="118" width="104" height="84" rx="14" fill="#0F172A"/>
  <rect x="164" y="134" width="72" height="52" rx="8" fill="#1E293B" stroke="#2DD4BF" stroke-width="2"/>
  <circle cx="200" cy="160" r="14" fill="#2DD4BF" fill-opacity="0.22" stroke="#2DD4BF" stroke-width="2"/>
  <circle cx="200" cy="160" r="5" fill="#2DD4BF"/>
  <text x="200" y="242" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="800" fill="#0F172A" letter-spacing="2">PROTECHSTORE</text>
  <text x="200" y="266" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="500" fill="#64748B">Đang cập nhật hình ảnh sản phẩm</text>
</svg>`;

export const PRODUCT_FALLBACK_IMAGE = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(FALLBACK_SVG)}`;

interface ProductImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  alt: string;
}

export const ProductImage: React.FC<ProductImageProps> = ({ src, alt, onError, ...rest }) => {
  const [failed, setFailed] = useState<boolean>(!src || !src.trim());

  useEffect(() => {
    setFailed(!src || !src.trim());
  }, [src]);

  const resolvedSrc = resolveMediaUrl(src);
  const effectiveSrc = failed || !resolvedSrc ? PRODUCT_FALLBACK_IMAGE : resolvedSrc;

  return (
    <img
      {...rest}
      src={effectiveSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={(e) => {
        if (!failed) {
          setFailed(true);
        }
        if (onError) onError(e);
      }}
    />
  );
};
