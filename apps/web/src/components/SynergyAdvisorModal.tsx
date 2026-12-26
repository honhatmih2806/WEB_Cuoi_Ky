'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { AdvisorRecommendation, Product } from '../types';
import { formatCurrency } from './ProductCard';
import { getAdvisorRecommendation } from '../services/api';

interface SynergyAdvisorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddProductToCart: (product: Product) => void;
}

export const SynergyAdvisorModal: React.FC<SynergyAdvisorModalProps> = ({
  isOpen,
  onClose,
  onAddProductToCart,
}) => {
  const [useCase, setUseCase] = useState<string>('OFFICE_STUDY');
  const [budget, setBudget] = useState<string>('MID');
  const [loading, setLoading] = useState<boolean>(false);
  const [recommendation, setRecommendation] = useState<AdvisorRecommendation | null>(null);

  if (!isOpen) return null;

  const handleGenerate = async () => {
    setLoading(true);
    const res = await getAdvisorRecommendation({
      use_case: useCase,
      budget_range: budget,
      primary_focus: 'BOTH',
    });
    setLoading(false);
    if (res) {
      setRecommendation(res);
    }
  };

  const handleAddBoth = () => {
    if (recommendation?.matched_iphone) onAddProductToCart(recommendation.matched_iphone);
    if (recommendation?.matched_nvidia) onAddProductToCart(recommendation.matched_nvidia);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-brand-dark/60 backdrop-blur-sm overflow-y-auto"
      onMouseDown={onClose}
    >
      <div
        className="relative w-full max-w-3xl bg-white border border-brand-slate/20 rounded-2xl shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-brand-slate/15 flex items-center justify-between bg-brand-dark text-white">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-white uppercase tracking-wide">
              Hệ Thống Tư Vấn Cấu Hình Theo Kho Thực Tế
            </h2>
            <p className="text-[11px] text-brand-light/75">
              Đề xuất sản phẩm còn hàng từ toàn bộ danh mục cửa hàng khớp đúng nhu cầu &amp; tầm ngân sách
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-brand-navy text-brand-light hover:text-white transition"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-5 sm:p-7 overflow-y-auto space-y-6 flex-1">
          {/* Question 1: Use Case */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-brand-dark uppercase tracking-wider block">
              1. Chọn nhu cầu sử dụng chính của bạn:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                {
                  id: 'OFFICE_STUDY',
                  title: 'Học Tập, Lập Trình & Văn Phòng',
                  desc: 'Laptop làm việc bền bỉ kết hợp Màn hình mở rộng đa cửa sổ',
                },
                {
                  id: 'DEEP_LEARNING',
                  title: 'AI / Machine Learning & Dữ Liệu',
                  desc: 'Linh kiện PC hiệu năng cao kết hợp RAM & Bộ nhớ dung lượng lớn',
                },
                {
                  id: 'CREATOR_DESIGN',
                  title: 'Đồ Họa, Dựng Phim & Thiết Kế',
                  desc: 'Laptop cấu hình mạnh kết hợp Màn hình chuẩn màu độ phân giải cao',
                },
                {
                  id: 'GAMING_ESPORTS',
                  title: 'Gaming Hiệu Năng Cao & eSports',
                  desc: 'Linh kiện đồ họa mạnh mẽ kết hợp Màn hình tần số quét cao',
                },
                {
                  id: 'MOBILE_ECOSYSTEM',
                  title: 'Hệ Sinh Thái Di Động & Âm Thanh',
                  desc: 'Điện thoại di động linh hoạt kết hợp Tai nghe / Loa chất lượng cao',
                },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setUseCase(item.id)}
                  className={`p-3 rounded-xl border text-left transition ${
                    useCase === item.id
                      ? 'border-brand-accent bg-brand-accent/10 ring-1 ring-brand-accent'
                      : 'border-brand-slate/20 hover:border-brand-slate bg-white'
                  }`}
                >
                  <div className="text-xs font-bold text-brand-dark">{item.title}</div>
                  <div className="text-[11px] text-brand-slate mt-0.5 leading-snug">{item.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Question 2: Real Budget Ranges */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-brand-dark uppercase tracking-wider block">
              2. Khoảng ngân sách đầu tư thực tế:
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { id: 'LOW', title: 'Dưới 20 Triệu', desc: 'Tiết kiệm, tối ưu giá' },
                { id: 'MID', title: '20 – 40 Triệu', desc: 'Phổ thông, cân bằng' },
                { id: 'HIGH', title: '40 – 80 Triệu', desc: 'Chuyên nghiệp cao cấp' },
                { id: 'FLAGSHIP', title: 'Trên 80 Triệu', desc: 'Flagship đỉnh cao' },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBudget(b.id)}
                  className={`p-3 rounded-xl border text-center transition ${
                    budget === b.id
                      ? 'border-brand-accent bg-brand-accent/10 ring-1 ring-brand-accent'
                      : 'border-brand-slate/20 hover:border-brand-slate bg-white'
                  }`}
                >
                  <div className="text-xs font-bold text-brand-dark">{b.title}</div>
                  <div className="text-[10px] text-brand-slate mt-0.5">{b.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Generate Button */}
          <div>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading}
              className="w-full py-3 bg-brand-accent hover:bg-brand-accentHover text-brand-dark text-xs font-bold rounded-lg shadow-sm transition disabled:opacity-50"
            >
              {loading ? 'Đang lọc sản phẩm từ kho thực tế...' : 'Phân Tích & Đề Xuất Cấu Hình Phù Hợp'}
            </button>
          </div>

          {/* Recommendation Result */}
          {recommendation && (
            <div className="mt-4 p-5 sm:p-6 rounded-xl border border-brand-slate/15 bg-brand-light space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-brand-accent text-brand-dark uppercase tracking-wider">
                    Đề Xuất Khớp Kho &amp; Ngân Sách
                  </span>
                  <h3 className="text-base font-bold text-brand-dark mt-1.5">
                    {recommendation.title}
                  </h3>
                  <p className="text-xs text-brand-slate mt-0.5">{recommendation.subtitle}</p>
                </div>
                {recommendation.matched_iphone && recommendation.matched_nvidia && (
                  <button
                    type="button"
                    onClick={handleAddBoth}
                    className="px-3.5 py-2 bg-brand-dark hover:bg-brand-navy text-white text-[11px] font-semibold rounded-lg transition shrink-0"
                  >
                    Thêm Cả Bộ Vào Giỏ
                  </button>
                )}
              </div>

              {/* Matched Products */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {recommendation.matched_iphone && (
                  <div className="p-4 rounded-xl border border-brand-slate/15 bg-white flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase text-brand-slate">
                        <span>Thiết Bị Chính Đề Xuất</span>
                        <span className="text-brand-dark">{recommendation.matched_iphone.brand_name || 'Chính hãng'}</span>
                      </div>
                      <div className="text-xs font-bold text-brand-dark leading-snug line-clamp-2">
                        {recommendation.matched_iphone.title}
                      </div>
                      <div className="text-[11px] text-brand-slate">
                        {recommendation.matched_iphone.category_name} · Còn {recommendation.matched_iphone.stock} sản phẩm
                      </div>
                      <div className="text-sm text-brand-dark font-extrabold">
                        {formatCurrency(recommendation.matched_iphone.price)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddProductToCart(recommendation.matched_iphone!)}
                      className="w-full py-2 bg-brand-dark hover:bg-brand-accent hover:text-brand-dark text-white text-[11px] font-semibold rounded-lg transition"
                    >
                      Thêm Vào Giỏ Hàng
                    </button>
                  </div>
                )}

                {recommendation.matched_nvidia && (
                  <div className="p-4 rounded-xl border border-brand-slate/15 bg-white flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase text-brand-slate">
                        <span>Thiết Bị Bổ Trợ Tương Thích</span>
                        <span className="text-brand-dark">{recommendation.matched_nvidia.brand_name || 'Chính hãng'}</span>
                      </div>
                      <div className="text-xs font-bold text-brand-dark leading-snug line-clamp-2">
                        {recommendation.matched_nvidia.title}
                      </div>
                      <div className="text-[11px] text-brand-slate">
                        {recommendation.matched_nvidia.category_name} · Còn {recommendation.matched_nvidia.stock} sản phẩm
                      </div>
                      <div className="text-sm text-brand-dark font-extrabold">
                        {formatCurrency(recommendation.matched_nvidia.price)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddProductToCart(recommendation.matched_nvidia!)}
                      className="w-full py-2 bg-brand-dark hover:bg-brand-accent hover:text-brand-dark text-white text-[11px] font-semibold rounded-lg transition"
                    >
                      Thêm Vào Giỏ Hàng
                    </button>
                  </div>
                )}
              </div>

              {/* Technical Reason */}
              <div className="p-3.5 rounded-lg border border-brand-slate/15 bg-white text-xs space-y-1">
                <span className="font-bold text-brand-dark">Lý Do Đề Xuất:</span>
                <p className="text-brand-slate leading-relaxed">{recommendation.synergy_reason}</p>
              </div>

              {/* Real Summary Table */}
              {recommendation.benchmark_scores && (
                <div className="rounded-lg border border-brand-slate/15 overflow-hidden bg-white text-xs">
                  <div className="p-2.5 bg-brand-dark font-bold text-white text-[11px] uppercase tracking-wider border-b border-brand-navy">
                    Tổng Hợp Ngân Sách &amp; Cấu Hình Thực Tế
                  </div>
                  {Object.entries(recommendation.benchmark_scores).map(([k, v], idx) => (
                    <div
                      key={k}
                      className={`flex justify-between gap-4 p-2.5 ${
                        idx % 2 === 0 ? 'bg-brand-light/60' : 'bg-white'
                      } border-b border-brand-slate/10 last:border-0`}
                    >
                      <span className="font-medium text-brand-slate">{k}:</span>
                      <span className="font-bold text-brand-dark text-right">{String(v)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
