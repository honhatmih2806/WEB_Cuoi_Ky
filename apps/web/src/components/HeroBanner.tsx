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
    <section className="relative isolate overflow-hidden rounded-[2rem] bg-[#111827] text-white shadow-2xl shadow-slate-200 mb-10">
      <div className="absolute -right-24 -top-32 h-80 w-80 rounded-full bg-cyan-400/20 blur-3xl" />
      <div className="absolute -bottom-40 left-1/3 h-80 w-80 rounded-full bg-indigo-500/20 blur-3xl" />

      <div className="relative grid grid-cols-1 gap-10 px-6 py-8 sm:px-10 sm:py-12 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:px-14 lg:py-16">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-100">
            <Sparkles className="h-3.5 w-3.5" />
            Catalog có nguồn tham khảo
          </div>

          <h1 className="max-w-2xl text-4xl font-black leading-[1.05] tracking-[-0.04em] sm:text-6xl">
            Chọn đúng thiết bị,
            <span className="block text-cyan-300">hiểu rõ trước khi mua.</span>
          </h1>

          <p className="mt-6 max-w-xl text-sm leading-7 text-slate-300 sm:text-base">
            Duyệt laptop, linh kiện, màn hình và thiết bị công nghệ theo giá, nhu cầu và thông số thực tế. Mỗi sản phẩm đều được trình bày rõ nguồn dữ liệu và tình trạng hàng.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <button
              onClick={() => onExploreCategory('all')}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-xs font-bold text-slate-950 transition hover:bg-cyan-50"
            >
              Xem toàn bộ sản phẩm
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={onOpenAdvisor}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-5 py-3 text-xs font-bold text-white transition hover:bg-white/10"
            >
              Tư vấn theo nhu cầu
            </button>
          </div>

          <div className="mt-10 grid max-w-xl grid-cols-3 gap-3 border-t border-white/10 pt-5">
            <div>
              <p className="text-xl font-black text-white">7+</p>
              <p className="mt-1 text-[11px] text-slate-400">nguồn bán hàng</p>
            </div>
            <div>
              <p className="text-xl font-black text-white">24/7</p>
              <p className="mt-1 text-[11px] text-slate-400">catalog được cập nhật</p>
            </div>
            <div>
              <p className="text-xl font-black text-white">100%</p>
              <p className="mt-1 text-[11px] text-slate-400">không cần biết SKU</p>
            </div>
          </div>
        </div>

        <div className="relative rounded-3xl border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
          <div className="overflow-hidden rounded-2xl bg-slate-950">
            <img
              src="https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=1000&auto=format&fit=crop&q=85"
              alt="Thiết bị công nghệ cao cấp"
              className="aspect-[4/3] w-full object-cover opacity-90"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 p-2 pt-4">
            <div className="rounded-2xl bg-white/10 p-4">
              <Database className="mb-3 h-5 w-5 text-cyan-300" />
              <p className="text-xs font-bold text-white">Dữ liệu rõ ràng</p>
              <p className="mt-1 text-[11px] leading-5 text-slate-400">Giá, thông số và nguồn được tách riêng.</p>
            </div>
            <div className="rounded-2xl bg-white/10 p-4">
              <ShieldCheck className="mb-3 h-5 w-5 text-emerald-300" />
              <p className="text-xs font-bold text-white">Mua có căn cứ</p>
              <p className="mt-1 text-[11px] leading-5 text-slate-400">Dễ so sánh trước khi quyết định.</p>
            </div>
          </div>

          <button
            onClick={() => onExploreCategory('laptops')}
            className="absolute -bottom-4 right-5 inline-flex items-center gap-2 rounded-full bg-cyan-300 px-4 py-2.5 text-[11px] font-black text-slate-950 shadow-lg shadow-cyan-950/30 transition hover:bg-cyan-200"
          >
            <Search className="h-3.5 w-3.5" />
            Khám phá laptop
          </button>
        </div>
      </div>
    </section>
  );
};
