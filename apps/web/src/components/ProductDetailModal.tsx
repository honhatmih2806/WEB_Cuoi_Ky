'use client';

import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { Product } from '../types';
import { formatCurrency } from './ProductCard';
import { fetchProductBySlug } from '../services/api';
import { LayerShell } from './LayerShell';

interface ProductDetailModalProps {
  product: Product | null;
  storeId?: string;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product: initialProduct,
  storeId,
  onClose,
  onAddToCart,
}) => {
  const [product, setProduct] = useState<Product | null>(initialProduct);
  const [activeImage, setActiveImage] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<'specs' | 'desc' | 'reviews'>('specs');
  const [isSpecsOpen, setIsSpecsOpen] = useState(false);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    if (!initialProduct) {
      setProduct(null);
      setIsSpecsOpen(false);
      setLoading(false);
      return;
    }
    if (initialProduct) {
      setProduct(initialProduct);
      setActiveImage(initialProduct.thumbnail);
      setQuantity(1);
      setIsSpecsOpen(false);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (url.searchParams.get('product') !== initialProduct.slug) {
          url.searchParams.set('product', initialProduct.slug);
          url.searchParams.delete('layer');
          window.history.pushState({ ...window.history.state, uteProductLayer: true }, '', url);
        } else if (!window.history.state?.uteProductLayer) {
          const catalogUrl = new URL(url);
          catalogUrl.searchParams.delete('product');
          catalogUrl.searchParams.delete('layer');
          window.history.replaceState({ ...window.history.state, uteProductLayer: false }, '', catalogUrl);
          window.history.pushState({ ...window.history.state, uteProductLayer: true }, '', url);
        }
        setIsSpecsOpen(url.searchParams.get('layer') === 'specs');
      }

      if (!initialProduct.specifications || initialProduct.specifications.length === 0) {
        setLoading(true);
        fetchProductBySlug(initialProduct.slug, storeId).then((fullData) => {
          if (cancelled) return;
          if (fullData) {
            setProduct(fullData);
            if (fullData.thumbnail) setActiveImage(fullData.thumbnail);
          }
          setLoading(false);
        });
      }
    }
    return () => { cancelled = true; };
  }, [initialProduct]);

  useEffect(() => {
    if (!initialProduct || typeof window === 'undefined') return;
    const onPopState = () => {
      const url = new URL(window.location.href);
      setIsSpecsOpen(url.searchParams.get('layer') === 'specs');
      if (!url.searchParams.get('product')) {
        setProduct(null);
        onClose();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [initialProduct, onClose]);

  const closeProductLayer = () => {
    if (typeof window !== 'undefined') {
      if (window.history.state?.uteProductLayer) {
        window.history.back();
      } else {
        const url = new URL(window.location.href);
        url.searchParams.delete('product');
        url.searchParams.delete('layer');
        window.history.replaceState(window.history.state, '', url);
        setProduct(null);
        onClose();
      }
      return;
    }
    onClose();
  };

  const openSpecsLayer = () => {
    setIsSpecsOpen(true);
    if (typeof window !== 'undefined' && product) {
      const url = new URL(window.location.href);
      url.searchParams.set('product', product.slug);
      url.searchParams.set('layer', 'specs');
      window.history.pushState({ ...window.history.state, uteProductLayer: true }, '', url);
    }
  };

  const closeSpecsLayer = () => {
    setIsSpecsOpen(false);
    if (typeof window !== 'undefined' && new URL(window.location.href).searchParams.get('layer') === 'specs') {
      window.history.back();
    }
  };

  if (!initialProduct || !product) return null;

  // Group specifications by spec_group
  const groupedSpecs: Record<string, { key: string; value: string }[]> = {};
  if (product.specifications) {
    product.specifications.forEach((spec) => {
      if (!groupedSpecs[spec.spec_group]) {
        groupedSpecs[spec.spec_group] = [];
      }
      groupedSpecs[spec.spec_group].push({
        key: spec.spec_key,
        value: spec.spec_value,
      });
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:p-4" role="dialog" aria-modal="true" aria-label={`Chi tiết ${product.title}`}>
      <div className="relative my-auto flex max-h-[100vh] w-full max-w-6xl flex-col overflow-hidden rounded-none border border-slate-200 bg-white shadow-xl sm:max-h-[94vh] sm:rounded-2xl">
        {/* Header Bar */}
        <div className="p-4 sm:p-5 border-b border-gray-200 flex items-center justify-between bg-gray-50">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-0.5 rounded bg-white border border-gray-300 text-gray-800 text-[10px] font-bold uppercase tracking-wider">
              {product.brand_name || 'CHÍNH HÃNG'}
            </span>
            <span className={`text-[10px] font-semibold uppercase tracking-wide ${product.data_status === 'verified' ? 'text-emerald-700' : 'text-amber-700'}`}>
              {product.data_status === 'verified' ? 'Đã đối chiếu nguồn hãng' : 'Đang rà soát dữ liệu'}
            </span>
          </div>

          <button
            onClick={closeProductLayer}
            className="p-1.5 rounded-lg hover:bg-gray-200 text-gray-500 hover:text-black transition"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-8 overflow-y-auto space-y-8 flex-1">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            {/* Gallery Left Column */}
            <div className="md:col-span-5 space-y-3">
              <div className="aspect-square rounded-xl bg-[#FAFAFA] border border-gray-200 p-6 flex items-center justify-center overflow-hidden">
                <img
                  src={activeImage || product.thumbnail}
                  alt={product.title}
                  className="max-h-full max-w-full object-contain"
                />
              </div>

              {/* Thumbnails */}
              {product.gallery && product.gallery.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {product.gallery.map((img, idx) => (
                    <button
                      key={idx}
                      onClick={() => setActiveImage(img)}
                      className={`w-16 h-16 rounded-lg bg-[#FAFAFA] border p-1 overflow-hidden transition ${
                        activeImage === img ? 'border-gray-950 ring-1 ring-gray-950' : 'border-gray-200 hover:border-gray-400'
                      }`}
                    >
                      <img src={img} alt={`Hình ${idx + 1}`} className="w-full h-full object-contain" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Product Right Column Info */}
            <div className="md:col-span-7 space-y-5">
              <div>
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">
                  {product.category_name || 'Thiết bị điện tử'}
                </span>
                <h1 className="text-xl sm:text-2xl font-bold text-gray-950 leading-snug">
                  {product.title}
                </h1>
                <div className="flex items-center gap-3 mt-2 text-xs text-gray-600">
                  <span>Đánh giá: <strong className="text-gray-900">{product.rating.toFixed(1)}/5.0</strong></span>
                  <span className="text-gray-300">•</span>
                  <span>{product.review_count} đánh giá trong hệ thống</span>
                  <span className="text-gray-300">•</span>
                  <span className="text-gray-600 font-semibold">
                    Tình trạng:{' '}
                    {product.business_status === 'DISCONTINUED'
                      ? 'Ngừng kinh doanh'
                      : product.business_status === 'PAUSED'
                      ? 'Tạm ngưng bán tại chi nhánh'
                      : product.stock > 0
                      ? `Còn hàng (${product.stock})`
                      : 'Hết hàng tại chi nhánh'}
                  </span>
                </div>
              </div>

              {/* Price Box */}
              <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-1">
                <div className="flex items-baseline gap-3">
                  <span className="text-2xl sm:text-3xl font-extrabold text-gray-950 tracking-tight">
                    {formatCurrency(product.price)}
                  </span>
                  {product.original_price > product.price && (
                    <span className="text-sm text-gray-400 line-through">
                      {formatCurrency(product.original_price)}
                    </span>
                  )}
                  {product.discount_percent > 0 && (
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700">
                      Tiết kiệm {product.discount_percent}%
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-gray-500">Giá đã bao gồm thuế VAT và bảo hiểm vận chuyển toàn quốc.</p>
              </div>

              {/* Brief Description */}
              {product.brief_desc && (
                <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
                  {product.brief_desc}
                </p>
              )}

              {/* Trust Badges - Text Only */}
              <div className="grid grid-cols-2 gap-2 text-[11px] text-gray-700 pt-2 border-t border-gray-100">
                <div className="p-2.5 rounded-lg border border-gray-200 bg-white">
                  <strong>Nguồn thông số:</strong> Đối chiếu theo trang hãng hoặc nguồn phân phối được ghi rõ.
                </div>
                <div className="p-2.5 rounded-lg border border-gray-200 bg-white">
                  <strong>Tình trạng:</strong> Tồn kho được cập nhật theo dữ liệu vận hành hiện tại.
                </div>
                <div className="p-2.5 rounded-lg border border-gray-200 bg-white">
                  <strong>Giá bán:</strong> Giá tham khảo trên hệ thống, cần xác nhận khi đặt hàng.
                </div>
                <div className="p-2.5 rounded-lg border border-gray-200 bg-white">
                  <strong>Tư vấn:</strong> Có thể hỏi đội ngũ bán hàng về tính tương thích trước khi mua.
                </div>
              </div>

              {/* Add to Cart Actions */}
              <div className="pt-2 flex items-center gap-3">
                <div className="flex items-center border border-gray-300 rounded-lg bg-white">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="px-3 py-2 text-sm text-gray-600 hover:text-black font-semibold"
                  >
                    -
                  </button>
                  <span className="px-3 py-2 text-xs font-bold text-gray-900 min-w-8 text-center">
                    {quantity}
                  </span>
                  <button
                    onClick={() => setQuantity(Math.min(product.stock, quantity + 1))}
                    className="px-3 py-2 text-sm text-gray-600 hover:text-black font-semibold"
                  >
                    +
                  </button>
                </div>

                <button
                  onClick={() => {
                    onAddToCart(product, quantity);
                    closeProductLayer();
                  }}
                  disabled={product.stock <= 0 || product.business_status === 'DISCONTINUED' || product.business_status === 'PAUSED'}
                  className="flex-1 py-3 px-6 bg-gray-950 hover:bg-black text-white text-xs font-semibold rounded-lg transition disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
                >
                  {product.business_status === 'DISCONTINUED'
                    ? 'Ngừng kinh doanh'
                    : product.business_status === 'PAUSED'
                    ? 'Tạm ngưng bán'
                    : product.stock <= 0
                    ? 'Hết hàng tại chi nhánh'
                    : `Thêm vào giỏ hàng • ${formatCurrency(product.price * quantity)}`}
                </button>
              </div>
            </div>
          </div>

          {/* Detailed Tabs: Specs / Description / Reviews */}
          <div className="border-t border-gray-200 pt-6">
            <div className="flex gap-4 border-b border-gray-200 pb-2 text-xs font-semibold">
              <button
                onClick={openSpecsLayer}
                className={`pb-2 border-b-2 transition ${
                  activeTab === 'specs' ? 'border-gray-950 text-gray-950 font-bold' : 'border-transparent text-gray-500 hover:text-gray-900'
                }`}
              >
                Mở toàn bộ thông số
              </button>
              <button
                onClick={() => setActiveTab('desc')}
                className={`pb-2 border-b-2 transition ${
                  activeTab === 'desc' ? 'border-gray-950 text-gray-950 font-bold' : 'border-transparent text-gray-500 hover:text-gray-900'
                }`}
              >
                Mô tả sản phẩm
              </button>
              <button
                onClick={() => setActiveTab('reviews')}
                className={`pb-2 border-b-2 transition ${
                  activeTab === 'reviews' ? 'border-gray-950 text-gray-950 font-bold' : 'border-transparent text-gray-500 hover:text-gray-900'
                }`}
              >
                Đánh giá từ khách hàng ({product.reviews?.length || product.review_count || 0})
              </button>
            </div>

            <div className="pt-4">
              {(product.official_source || product.marketplace_source) && (
                <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-xs text-blue-950">
                  <p className="font-bold">Nguồn dữ liệu sản phẩm</p>
                  <p className="mt-1 text-blue-900/80">Thông số cần được kiểm tra theo phiên bản/khu vực trước khi thanh toán.</p>
                  <a href={(product.official_source || product.marketplace_source)!.url} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold underline underline-offset-2">
                    Mở {(product.official_source || product.marketplace_source)!.label}
                  </a>
                  {product.marketplace_source?.note && <p className="mt-2 text-blue-900/80">{product.marketplace_source.note}</p>}
                </div>
              )}
              {activeTab === 'specs' && (
                <div className="space-y-5">
                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
                    <div>
                      <p className="text-sm font-semibold text-slate-950">Thông số quan trọng</p>
                      <p className="mt-1 text-xs text-slate-500">Thông tin quyết định nhanh; phần đầy đủ mở ở layer riêng.</p>
                    </div>
                    <button onClick={openSpecsLayer} className="shrink-0 rounded-lg bg-slate-950 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800">Xem đầy đủ thông số</button>
                  </div>
                  {Object.keys(groupedSpecs).length > 0 ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {Object.values(groupedSpecs).flat().slice(0, 6).map((s, idx) => (
                        <div key={idx} className="rounded-xl border border-slate-200 bg-white p-4">
                          <p className="text-[11px] font-medium text-slate-500">{s.key}</p>
                          <p className="mt-1 text-sm font-semibold leading-snug text-slate-950">{s.value}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-500">Thông số kỹ thuật đang được cập nhật từ nhà sản xuất.</p>
                  )}
                </div>
              )}

              {activeTab === 'desc' && (
                <div className="text-xs sm:text-sm text-gray-700 leading-relaxed space-y-5 max-w-3xl">
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-gray-950 uppercase tracking-wider">
                      Tổng quan &amp; Trải nghiệm sử dụng
                    </h4>
                    <p>{product.full_desc || product.brief_desc}</p>
                  </div>

                  {product.specifications && product.specifications.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-gray-950 uppercase tracking-wider">
                        Điểm nổi bật về cấu hình
                      </h4>
                      <ul className="list-disc pl-5 space-y-1.5 text-xs text-gray-700">
                        {product.specifications.map((s, idx) => (
                          <li key={idx}>
                            <strong className="text-gray-900">{s.spec_key}:</strong> {s.spec_value}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-1.5 text-xs">
                    <h4 className="font-bold text-gray-950 uppercase tracking-wider text-[11px]">
                      Quyền lợi &amp; Bộ sản phẩm tiêu chuẩn
                    </h4>
                    <p className="text-gray-600">
                      • Sản phẩm mới 100% nguyên seal từ nhà sản xuất, đầy đủ phụ kiện tiêu chuẩn trong hộp và hóa đơn VAT.
                    </p>
                    <p className="text-gray-600">
                      • Bảo hành chính hãng 12 – 24 tháng, hỗ trợ 1 đổi 1 trong 30 ngày đầu nếu có lỗi kỹ thuật.
                    </p>
                  </div>
                </div>
              )}

              {activeTab === 'reviews' && (
                <div className="space-y-4">
                  {product.reviews && product.reviews.length > 0 ? (
                    product.reviews.map((rev) => (
                      <div key={rev.id} className="p-4 rounded-xl border border-gray-200 bg-gray-50/50 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-gray-900">{rev.author_name}</span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                            Đã xác thực mua hàng chính hãng
                          </span>
                        </div>
                        <div className="text-gray-900 font-semibold">Đánh giá: {rev.rating}/5 sao</div>
                        <p className="text-gray-600 leading-relaxed">{rev.comment}</p>
                      </div>
                    ))
                  ) : (
                    <div className="p-4 rounded-xl border border-gray-200 text-xs text-gray-500 text-center">
                      Chưa có đánh giá nào. Hãy là người đầu tiên trải nghiệm và chia sẻ cảm nhận!
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {isSpecsOpen && (
        <LayerShell
          title="Thông số kỹ thuật"
          breadcrumb={`Trang chủ › ${product.category_name || 'Sản phẩm'} › ${product.title} › Thông số`}
          onClose={closeSpecsLayer}
        >
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-5 py-6 sm:px-8 lg:grid-cols-[220px_1fr] lg:py-10">
            <aside className="hidden lg:block">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Trong trang này</p>
              <nav className="sticky top-6 space-y-1">
                {Object.keys(groupedSpecs).map((groupName) => (
                  <a key={groupName} href={`#spec-${groupName}`} className="block rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 hover:text-slate-950">{groupName}</a>
                ))}
              </nav>
            </aside>
            <div className="max-w-3xl space-y-8">
              <div className="border-b border-slate-200 pb-6">
                <p className="text-xs font-medium text-slate-500">Cấu hình đang xem</p>
                <h3 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">{product.title}</h3>
                <p className="mt-3 text-sm leading-6 text-slate-600">Thông số được trình bày theo nhóm để dễ đối chiếu. Hãy kiểm tra phiên bản khu vực và nguồn dữ liệu trước khi đặt hàng.</p>
              </div>
              {Object.entries(groupedSpecs).map(([groupName, specs]) => (
                <section key={groupName} id={`spec-${groupName}`} className="scroll-mt-24">
                  <h4 className="mb-3 text-base font-semibold text-slate-950">{groupName}</h4>
                  <div className="divide-y divide-slate-200 border-y border-slate-200">
                    {specs.map((spec, index) => (
                      <div key={index} className="grid grid-cols-1 gap-1 py-4 sm:grid-cols-[190px_1fr] sm:gap-6">
                        <div className="text-sm text-slate-500">{spec.key}</div>
                        <div className="text-sm font-medium leading-6 text-slate-950">{spec.value}</div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </LayerShell>
      )}
    </div>
  );
};
