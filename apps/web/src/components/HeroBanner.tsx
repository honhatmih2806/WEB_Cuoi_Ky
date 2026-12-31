'use client';

import React from 'react';
import { ArrowRight, Database, Search, ShieldCheck, Sparkles } from 'lucide-react';

interface HeroBannerProps {
  onOpenAdvisor: () => void;
  onExploreCategory: (categorySlug: string) => void;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  onOpenAdvisor,
  onExploreCategory,
}) => {
  return (
    <section className="relative isolate overflow-hidden rounded-3xl bg-brand-dark border border-brand-navy text-white shadow-xl shadow-brand-dark/10 mb-10">
      <div className="absolute -right-24 -top-32 h-80 w-80 rounded-full bg-brand-accent/20 blur-3xl" />
      <div className="absolute -bottom-40 left-1/3 h-80 w-80 rounded-full bg-brand-slate/30 blur-3xl" />

      <div className="relative grid grid-cols-1 gap-10 px-6 py-8 sm:px-10 sm:py-12 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:px-14 lg:py-14">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-brand-accent/30 bg-brand-navy/80 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-accent">
            <Sparkles className="h-3.5 w-3.5" />
            Catalog Minh Bạch Nguồn Tham Chiếu
          </div>

          <h1 className="max-w-2xl text-3xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
            Chọn đúng thiết bị,
            <span className="block text-brand-accent mt-1">hiểu rõ trước khi mua.</span>
          </h1>

          <p className="mt-5 max-w-xl text-sm leading-7 text-brand-light/80 sm:text-base">
            Duyệt laptop, linh kiện AI, RAM, màn hình và thiết bị công nghệ theo giá, nhu cầu và thông số thực tế. Tồn kho được đồng bộ trực tiếp theo từng chi nhánh.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <button
              onClick={() => onExploreCategory('all')}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-accent px-5 py-3 text-sm font-bold text-brand-dark shadow-sm transition hover:bg-brand-accentHover"
            >
              Xem toàn bộ sản phẩm
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={onOpenAdvisor}
              className="inline-flex items-center gap-2 rounded-xl border border-brand-light/20 bg-brand-navy/60 px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-navy hover:border-brand-accent/50"
            >
              Tư vấn cấu hình theo ngân sách
            </button>
          </div>

          <div className="mt-10 grid max-w-xl grid-cols-3 gap-3 border-t border-brand-slate/40 pt-5">
            <div>
              <p className="text-2xl font-black text-white">7+</p>
              <p className="mt-1 text-xs text-brand-light/75">nguồn tham chiếu giá</p>
            </div>
            <div>
              <p className="text-2xl font-black text-brand-accent">3 cơ sở</p>
              <p className="mt-1 text-xs text-brand-light/75">tồn kho theo chi nhánh</p>
            </div>
            <div>
              <p className="text-2xl font-black text-white">100%</p>
              <p className="mt-1 text-xs text-brand-light/75">không cần nhớ mã SKU</p>
            </div>
          </div>
        </div>

        <div className="relative rounded-2xl border border-brand-slate/30 bg-brand-navy/70 p-3.5 backdrop-blur-sm">
          <div className="flex items-center justify-between px-1 pb-2.5 text-xs">
            <span className="font-semibold text-brand-light/90 uppercase tracking-wider">Thiết Bị Tiêu Biểu 2026</span>
            <span className="px-2 py-0.5 rounded bg-brand-accent text-brand-dark font-bold text-[11px]">
              FLAGSHIP
            </span>
          </div>
          <div className="overflow-hidden rounded-xl bg-brand-dark border border-brand-slate/30">
            <img
              src="https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=1000&auto=format&fit=crop&q=85"
              alt="Thiết bị công nghệ cao cấp"
              className="aspect-[4/3] w-full object-cover opacity-95"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 p-1 pt-4">
            <div className="rounded-xl bg-brand-dark/70 border border-brand-slate/25 p-3.5">
              <Database className="mb-2 h-4 w-4 text-brand-accent" />
              <p className="text-sm font-bold text-white">Thông số có cấu trúc</p>
              <p className="mt-1 text-xs leading-5 text-brand-light/75">Giá, thông số và nguồn tách biệt rõ ràng.</p>
            </div>
            <div className="rounded-xl bg-brand-dark/70 border border-brand-slate/25 p-3.5">
              <ShieldCheck className="mb-2 h-4 w-4 text-brand-accent" />
              <p className="text-sm font-bold text-white">Đặt hàng an toàn</p>
              <p className="mt-1 text-xs leading-5 text-brand-light/75">Khóa kho theo chi nhánh, hỗ trợ VietQR &amp; COD.</p>
            </div>
          </div>

          <div className="pt-3 px-1 flex justify-end">
            <button
              onClick={() => onExploreCategory('laptops')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-brand-accent px-5 py-2.5 text-xs sm:text-sm font-black text-brand-dark shadow-md shadow-brand-dark/30 transition hover:bg-brand-accentHover"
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
