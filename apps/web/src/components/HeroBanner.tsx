'use client';

import React from 'react';

interface HeroBannerProps {
  onOpenAdvisor: () => void;
  onExploreCategory: (categorySlug: string) => void;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  onOpenAdvisor,
  onExploreCategory,
}) => {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-white border border-brand-slate/15 p-6 sm:p-12 mb-10 shadow-sm transition-all">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Column: Editorial Headline & Value Propositions */}
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-brand-light border border-brand-slate/15 text-brand-dark text-[11px] font-semibold tracking-wider uppercase rounded">
            <span className="w-1.5 h-1.5 rounded-full bg-brand-accent" />
            Bộ Sưu Tập Thiết Bị Điện Tử Đầu Bảng 2026
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold text-brand-dark tracking-tight leading-[1.15]">
            Đỉnh Cao Công Nghệ.
            <span className="block text-brand-slate font-light mt-1">Chuẩn Mực Tinh Tế.</span>
          </h1>

          <p className="text-sm sm:text-base text-brand-slate leading-relaxed max-w-2xl font-normal">
            Tuyển tập những siêu phẩm phần cứng công nghệ từ các tập đoàn hàng đầu thế giới: Apple, NVIDIA, Sony, Dell, Samsung và Bang & Olufsen. Mọi thiết bị đều được kiểm định chất lượng nghiêm ngặt, phân phối chính hãng và hỗ trợ kỹ thuật chuyên sâu.
          </p>

          {/* 4 Pillars: Pure Typography */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="bg-brand-light border border-brand-slate/15 border-l-2 border-l-brand-accent p-3.5 rounded-lg">
              <span className="text-[10px] font-bold text-brand-slate block tracking-wider">NGUỒN GỐC</span>
              <strong className="text-xs font-bold text-brand-dark block mt-1">100% Chính Hãng</strong>
              <p className="text-[11px] text-brand-slate mt-0.5">CO, CQ & VAT đầy đủ</p>
            </div>
            <div className="bg-brand-light border border-brand-slate/15 border-l-2 border-l-brand-accent p-3.5 rounded-lg">
              <span className="text-[10px] font-bold text-brand-slate block tracking-wider">BẢO HÀNH</span>
              <strong className="text-xs font-bold text-brand-dark block mt-1">1 Đổi 1 Trong 30 Ngày</strong>
              <p className="text-[11px] text-brand-slate mt-0.5">Bảo hành 24 tháng</p>
            </div>
            <div className="bg-brand-light border border-brand-slate/15 border-l-2 border-l-brand-accent p-3.5 rounded-lg">
              <span className="text-[10px] font-bold text-brand-slate block tracking-wider">VẬN CHUYỂN</span>
              <strong className="text-xs font-bold text-brand-dark block mt-1">Giao Hỏa Tốc 2H</strong>
              <p className="text-[11px] text-brand-slate mt-0.5">Đóng gói chuẩn chống sốc</p>
            </div>
            <div className="bg-brand-light border border-brand-slate/15 border-l-2 border-l-brand-accent p-3.5 rounded-lg">
              <span className="text-[10px] font-bold text-brand-slate block tracking-wider">KỸ THUẬT</span>
              <strong className="text-xs font-bold text-brand-dark block mt-1">Chuyên Gia Tư Vấn</strong>
              <p className="text-[11px] text-brand-slate mt-0.5">Tối ưu AI & Đồ họa</p>
            </div>
          </div>

          {/* Action CTAs */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={onOpenAdvisor}
              className="px-6 py-3 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg shadow-sm transition-colors"
            >
              Tư Vấn Cấu Hình Phù Hợp
            </button>
          </div>
        </div>

        {/* Right Column: Clean Editorial Product Showcase */}
        <div className="lg:col-span-5">
          <div className="bg-brand-dark text-white border border-brand-navy rounded-xl p-4 sm:p-5 shadow-md space-y-4">
            <div className="flex items-center justify-between border-b border-brand-navy pb-3 text-xs">
              <span className="font-semibold text-brand-light">SẢN PHẨM TIÊU BIỂU TRONG TUẦN</span>
              <span className="text-[10px] font-bold px-2 py-0.5 bg-brand-accent text-brand-dark rounded">
                FLAGSHIP 2026
              </span>
            </div>

            <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-brand-navy border border-brand-slate/40">
              <img
                src="https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800&auto=format&fit=crop&q=80"
                alt="MacBook Pro & High-End Tech"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <div>
                <p className="text-[11px] text-brand-accent/90 uppercase tracking-wider font-medium">Apple & NVIDIA Ecosystem</p>
                <h4 className="text-sm font-bold text-white mt-0.5">MacBook Pro 16&quot; M4 Max & RTX 5090</h4>
              </div>
              <button
                onClick={() => onExploreCategory('laptops')}
                className="text-xs font-semibold text-brand-accent hover:text-white underline underline-offset-4 transition"
              >
                Xem chi tiết
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
