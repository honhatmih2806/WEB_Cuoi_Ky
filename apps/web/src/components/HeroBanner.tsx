'use client';

import React from 'react';
import { ArrowRight, Cpu, Database, Headphones, Laptop, Monitor, Search, ShieldCheck, Sparkles } from 'lucide-react';

interface HeroBannerProps {
  onOpenAdvisor: () => void;
  onExploreCategory: (categorySlug: string) => void;
}

const QUICK_CATEGORIES = [
  { slug: 'laptops', label: 'Laptop', icon: Laptop },
  { slug: 'components', label: 'Linh kiện & AI', icon: Cpu },
  { slug: 'monitors', label: 'Màn hình', icon: Monitor },
  { slug: 'audio', label: 'Âm thanh Hi-Fi', icon: Headphones },
];

export const HeroBanner: React.FC<HeroBannerProps> = ({
  onOpenAdvisor,
  onExploreCategory,
}) => {
  return (
    <section className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-[#070D1F] via-[#0B132B] to-[#132245] border border-brand-slate/30 text-white shadow-2xl shadow-brand-dark/25 mb-10">
      {/* Subtle Architectural Grid Overlay */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.5) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      {/* Ambient Studio Glows */}
      <div className="pointer-events-none absolute -right-24 -top-32 h-96 w-96 rounded-full bg-brand-accent/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-36 left-1/4 h-80 w-80 rounded-full bg-sky-500/15 blur-3xl" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-accent/60 to-transparent" />

      <div className="relative grid grid-cols-1 gap-8 px-6 py-8 sm:px-10 sm:py-11 lg:grid-cols-[1.12fr_0.88fr] lg:items-center lg:gap-12 lg:px-14 lg:py-12">
        {/* Left Editorial Content */}
        <div>
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-brand-accent/40 bg-brand-accent/10 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-brand-accent shadow-sm">
            <Sparkles className="h-3.5 w-3.5" />
            Catalog Công Nghệ Chính Hãng 2026
          </div>

          <h1 className="max-w-2xl text-3xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.25rem]">
            Chọn đúng thiết bị,
            <span className="mt-1.5 block bg-gradient-to-r from-[#5BC0BE] via-[#7CE2DF] to-white bg-clip-text text-transparent">
              hiểu rõ trước khi mua.
            </span>
          </h1>

          <p className="mt-5 max-w-xl text-sm leading-7 text-brand-light/85 sm:text-base">
            Duyệt laptop, linh kiện AI, RAM, màn hình và thiết bị công nghệ theo giá, nhu cầu và thông số thực tế. Tồn kho được đồng bộ trực tiếp theo từng chi nhánh.
          </p>

          {/* Primary & Secondary CTAs */}
          <div className="mt-7 flex flex-wrap gap-3">
            <button
              onClick={() => onExploreCategory('all')}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-accent px-6 py-3 text-sm font-extrabold text-brand-dark shadow-lg shadow-brand-accent/25 transition hover:bg-brand-accentHover hover:-translate-y-0.5"
            >
              Xem toàn bộ sản phẩm
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={onOpenAdvisor}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-6 py-3 text-sm font-bold text-white backdrop-blur-sm transition hover:bg-white/[0.12] hover:border-brand-accent/60"
            >
              Tư vấn cấu hình theo ngân sách
            </button>
          </div>

          {/* Quick Category Shortcuts */}
          <div className="mt-8 pt-6 border-t border-white/10">
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-light/60 mb-3">
              Khám phá nhanh danh mục nổi bật
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_CATEGORIES.map(({ slug, label, icon: Icon }) => (
                <button
                  key={slug}
                  type="button"
                  onClick={() => onExploreCategory(slug)}
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-xs font-semibold text-brand-light/90 transition hover:border-brand-accent/70 hover:bg-brand-accent/15 hover:text-white"
                >
                  <Icon className="h-3.5 w-3.5 text-brand-accent" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Flagship Studio Showcase */}
        <div className="relative rounded-2xl border border-white/15 bg-white/[0.04] p-3.5 backdrop-blur-md shadow-2xl shadow-black/40">
          <div className="flex items-center justify-between px-1.5 pb-2.5 text-xs">
            <span className="font-bold text-brand-light/90 uppercase tracking-[0.14em]">
              Bộ Sưu Tập Flagship 2026
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-brand-accent text-brand-dark font-extrabold text-xs tracking-wider">
              CHÍNH HÃNG
            </span>
          </div>

          <div className="group relative overflow-hidden rounded-xl bg-[#070D1F] border border-white/10">
            <img
              src="/images/hero-flagship.jpg"
              alt="Thiết bị công nghệ cao cấp UteTechStore"
              className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#070D1F]/80 via-[#070D1F]/25 to-transparent" />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3.5">
            <div className="rounded-xl bg-[#070D1F]/70 border border-white/10 p-3.5">
              <Database className="mb-1.5 h-4 w-4 text-brand-accent" />
              <p className="text-sm font-bold text-white">Thông số minh bạch</p>
              <p className="mt-1 text-xs leading-5 text-brand-light/75">
                Giá, cấu hình và nguồn hãng tách biệt rõ ràng.
              </p>
            </div>
            <div className="rounded-xl bg-[#070D1F]/70 border border-white/10 p-3.5">
              <ShieldCheck className="mb-1.5 h-4 w-4 text-brand-accent" />
              <p className="text-sm font-bold text-white">Đặt hàng an toàn</p>
              <p className="mt-1 text-xs leading-5 text-brand-light/75">
                Khóa kho theo chi nhánh, hỗ trợ VietQR &amp; COD.
              </p>
            </div>
          </div>

          <div className="pt-3.5 flex justify-end">
            <button
              onClick={() => onExploreCategory('laptops')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-brand-accent px-5 py-2.5 text-sm font-black text-brand-dark shadow-lg shadow-brand-accent/20 transition hover:bg-brand-accentHover"
            >
              <Search className="h-4 w-4" />
              Khám phá laptop
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
