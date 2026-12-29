'use client';

import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { Product } from '../types';
import { formatCurrency } from './ProductCard';
import { API_ORIGIN, fetchProductBySlug } from '../services/api';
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

    return () => {
      cancelled = true;
    };
  }, [initialProduct, storeId]);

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

  const isLocked =
    product.stock <= 0 ||
    product.business_status === 'DISCONTINUED' ||
    product.business_status === 'PAUSED';

  return (
    <div
      onMouseDown={closeProductLayer}
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-dark/60 p-0 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Chi tiết ${product.title}`}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="relative my-auto flex max-h-[100vh] w-full max-w-6xl flex-col overflow-hidden rounded-none border border-brand-slate/20 bg-white shadow-2xl sm:max-h-[94vh] sm:rounded-2xl"
      >
        {/* Header Bar (SKU hidden from customer view per TEAM_TASKS.md) */}
        <div className="p-4 sm:p-5 border-b border-brand-slate/15 flex items-center justify-between bg-brand-dark text-white">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-2.5 py-0.5 rounded bg-brand-accent text-brand-dark text-[10px] font-bold uppercase tracking-wider">
              {product.brand_name || 'CHÍNH HÃNG'}
            </span>
            <span
              className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded ${
                product.data_status === 'verified'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                  : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
              }`}
            >
              {product.data_status === 'verified' ? 'Đã đối chiếu nguồn hãng' : 'Đang rà soát dữ liệu'}
            </span>
            {product.business_status === 'DISCONTINUED' && (
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-rose-600 text-white">
                Ngừng kinh doanh
              </span>
            )}
            {product.business_status === 'PAUSED' && (
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-500 text-white">
                Tạm ngưng bán
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={closeProductLayer}
            className="p-1.5 rounded-lg hover:bg-brand-navy text-brand-light hover:text-white transition"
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
              <div className="aspect-square rounded-xl bg-brand-light border border-brand-slate/15 p-6 flex items-center justify-center overflow-hidden">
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
                      type="button"
                      onClick={() => setActiveImage(img)}
                      className={`w-16 h-16 rounded-lg bg-brand-light border p-1 overflow-hidden transition shrink-0 ${
                        activeImage === img
                          ? 'border-brand-accent ring-1 ring-brand-accent'
                          : 'border-brand-slate/20 hover:border-brand-slate'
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
                <span className="text-xs font-semibold text-brand-slate uppercase tracking-wider block mb-1">
                  {product.category_name || 'Thiết bị điện tử'}
                </span>
                <h1 className="text-xl sm:text-2xl font-bold text-brand-dark leading-snug">
                  {product.title}
                </h1>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-2 text-xs text-brand-slate">
                  <span>
                    Đánh giá: <strong className="text-brand-dark">{product.rating.toFixed(1)}/5.0</strong>
                  </span>
                  <span className="text-brand-slate/40">•</span>
                  <span>{product.review_count} đánh giá trong hệ thống</span>
                  <span className="text-brand-slate/40">•</span>
                  <span
                    className={`font-semibold ${
                      product.business_status === 'DISCONTINUED'
                        ? 'text-rose-700'
                        : product.business_status === 'PAUSED'
                        ? 'text-amber-700'
                        : product.stock > 0
                        ? 'text-emerald-700'
                        : 'text-rose-600'
                    }`}
                  >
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
              <div className="p-4 rounded-xl bg-brand-light border border-brand-slate/15 space-y-1">
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="text-2xl sm:text-3xl font-extrabold text-brand-dark tracking-tight">
                    {formatCurrency(product.price)}
                  </span>
                  {product.original_price > product.price && (
                    <span className="text-sm text-brand-slate/60 line-through">
                      {formatCurrency(product.original_price)}
                    </span>
                  )}
                  {product.discount_percent > 0 && (
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-brand-accent text-brand-dark">
                      Tiết kiệm {product.discount_percent}%
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-brand-slate">
                  Giá đã bao gồm thuế VAT và bảo hiểm vận chuyển toàn quốc.
                </p>
              </div>

              {/* Brief Description */}
              {product.brief_desc && (
                <p className="text-xs sm:text-sm text-brand-slate leading-relaxed">
                  {product.brief_desc}
                </p>
              )}

              {/* Trust Badges */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-brand-slate pt-2 border-t border-brand-slate/10">
                <div className="p-2.5 rounded-lg border border-brand-slate/15 bg-brand-light/60">
                  <strong className="text-brand-dark">Nguồn thông số:</strong> Đối chiếu theo trang hãng hoặc nguồn phân phối được ghi rõ.
                </div>
                <div className="p-2.5 rounded-lg border border-brand-slate/15 bg-brand-light/60">
                  <strong className="text-brand-dark">Tình trạng:</strong> Tồn kho được đồng bộ trực tiếp theo chi nhánh đang chọn.
                </div>
                <div className="p-2.5 rounded-lg border border-brand-slate/15 bg-brand-light/60">
                  <strong className="text-brand-dark">Đổi mới 30 ngày:</strong> Hỗ trợ 1 đổi 1 tận nơi nếu phát sinh lỗi từ nhà sản xuất.
                </div>
                <div className="p-2.5 rounded-lg border border-brand-slate/15 bg-brand-light/60">
                  <strong className="text-brand-dark">Thanh toán linh hoạt:</strong> Hỗ trợ COD đồng kiểm hoặc chuyển khoản nhanh VietQR.
                </div>
              </div>

              {/* Add to Cart Actions */}
              <div className="pt-2 flex items-center gap-3">
                <div className="flex items-center border border-brand-slate/30 rounded-lg bg-white">
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="px-3 py-2 text-sm text-brand-slate hover:text-brand-dark font-semibold disabled:opacity-40"
                  >
                    -
                  </button>
                  <span className="px-3 py-2 text-xs font-bold text-brand-dark min-w-8 text-center">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => setQuantity(Math.min(Math.max(1, product.stock), quantity + 1))}
                    className="px-3 py-2 text-sm text-brand-slate hover:text-brand-dark font-semibold disabled:opacity-40"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onAddToCart(product, quantity);
                    closeProductLayer();
                  }}
                  disabled={isLocked}
                  className={`flex-1 py-3 px-5 text-xs font-bold rounded-lg transition shadow-sm ${
                    isLocked
                      ? 'bg-brand-light text-brand-slate/60 border border-brand-slate/20 cursor-not-allowed'
                      : 'bg-brand-accent hover:bg-brand-accentHover text-brand-dark'
                  }`}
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
          <div className="border-t border-brand-slate/15 pt-6">
            <div className="flex gap-5 border-b border-brand-slate/15 pb-2 text-xs font-semibold overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveTab('specs')}
                className={`pb-2 border-b-2 transition whitespace-nowrap ${
                  activeTab === 'specs'
                    ? 'border-brand-accent text-brand-dark font-bold'
                    : 'border-transparent text-brand-slate hover:text-brand-dark'
                }`}
              >
                Thông số kỹ thuật
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('desc')}
                className={`pb-2 border-b-2 transition whitespace-nowrap ${
                  activeTab === 'desc'
                    ? 'border-brand-accent text-brand-dark font-bold'
                    : 'border-transparent text-brand-slate hover:text-brand-dark'
                }`}
              >
                Mô tả sản phẩm
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('reviews')}
                className={`pb-2 border-b-2 transition whitespace-nowrap ${
                  activeTab === 'reviews'
                    ? 'border-brand-accent text-brand-dark font-bold'
                    : 'border-transparent text-brand-slate hover:text-brand-dark'
                }`}
              >
                Đánh giá khách hàng ({product.reviews?.length || product.review_count || 0})
              </button>
            </div>

            <div className="pt-4">
              {(product.official_source || product.marketplace_source) && (
                <div className="mb-5 rounded-xl border border-brand-accent/40 bg-brand-light p-4 text-xs text-brand-dark">
                  <p className="font-bold">Nguồn dữ liệu tham chiếu</p>
                  <p className="mt-1 text-brand-slate">
                    Thông số được đối chiếu theo phiên bản cấu hình từ nguồn tham khảo công khai bên dưới.
                  </p>
                  <a
                    href={(product.official_source || product.marketplace_source)!.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block font-bold text-brand-navy hover:text-brand-accent underline underline-offset-2"
                  >
                    Mở {(product.official_source || product.marketplace_source)!.label} →
                  </a>
                  {product.marketplace_source?.note && (
                    <p className="mt-2 text-brand-slate">{product.marketplace_source.note}</p>
                  )}
                </div>
              )}

              {loading && (
                <p className="mb-4 text-xs text-brand-slate animate-pulse">
                  Đang tải bảng thông số chi tiết từ máy chủ...
                </p>
              )}

              {activeTab === 'specs' && (
                <div className="space-y-5">
                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-brand-slate/15 bg-brand-light p-4 sm:flex-row sm:items-center">
                    <div>
                      <p className="text-sm font-bold text-brand-dark">Thông số kỹ thuật trọng tâm</p>
                      <p className="mt-1 text-xs text-brand-slate">
                         Tóm tắt các chỉ số quyết định nhanh; bấm mở bảng đầy đủ theo nhóm ở bên phải.
                      </p>
                    </div>
                    {Object.keys(groupedSpecs).length > 0 && (
                      <button
                        type="button"
                        onClick={openSpecsLayer}
                        className="shrink-0 rounded-lg bg-brand-dark px-4 py-2.5 text-xs font-semibold text-white hover:bg-brand-navy"
                      >
                        Mở bảng thông số đầy đủ
                      </button>
                    )}
                  </div>
                  {Object.keys(groupedSpecs).length > 0 ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {Object.values(groupedSpecs).flat().slice(0, 6).map((s, idx) => (
                        <div key={idx} className="rounded-xl border border-brand-slate/15 bg-white p-4">
                          <p className="text-[11px] font-medium text-brand-slate">{s.key}</p>
                          <p className="mt-1 text-sm font-semibold leading-snug text-brand-dark">{s.value}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-brand-slate">
                      Thông số kỹ thuật chi tiết đang được cập nhật từ nhà sản xuất.
                    </p>
                  )}
                </div>
              )}

              {activeTab === 'desc' && (
                <div className="text-xs sm:text-sm text-brand-slate leading-relaxed space-y-5 max-w-3xl">
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                      Tổng quan &amp; Trải nghiệm sử dụng
                    </h4>
                    <p>{product.full_desc || product.brief_desc || 'Thông tin mô tả chi tiết đang được cập nhật.'}</p>
                  </div>

                  {product.specifications && product.specifications.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-brand-dark uppercase tracking-wider">
                        Điểm nổi bật về cấu hình
                      </h4>
                      <ul className="list-disc pl-5 space-y-1.5 text-xs text-brand-slate">
                        {product.specifications.map((s, idx) => (
                          <li key={idx}>
                            <strong className="text-brand-dark">{s.spec_key}:</strong> {s.spec_value}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="p-4 rounded-xl bg-brand-light border border-brand-slate/15 space-y-1.5 text-xs">
                    <h4 className="font-bold text-brand-dark uppercase tracking-wider text-[11px]">
                      Quyền lợi &amp; Bộ sản phẩm tiêu chuẩn
                    </h4>
                    <p className="text-brand-slate">
                      • Sản phẩm mới 100% nguyên seal từ nhà sản xuất, đầy đủ phụ kiện tiêu chuẩn trong hộp và hóa đơn VAT.
                    </p>
                    <p className="text-brand-slate">
                      • Bảo hành chính hãng 12 – 24 tháng, hỗ trợ 1 đổi 1 trong 30 ngày đầu nếu có lỗi kỹ thuật.
                    </p>
                  </div>
                </div>
              )}

              {activeTab === 'reviews' && (
                <div className="space-y-4">
                  {product.reviews && product.reviews.length > 0 ? (
                    product.reviews.map((rev) => (
                      <div key={rev.id} className="p-4 rounded-xl border border-brand-slate/15 bg-brand-light/60 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-brand-dark">{rev.author_name}</span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-brand-accent/20 text-brand-dark border border-brand-accent/40">
                            Đã xác thực mua hàng chính hãng
                          </span>
                        </div>
                        <div className="text-brand-dark font-semibold">Đánh giá: {rev.rating}/5 sao</div>
                        <p className="text-brand-slate leading-relaxed">{rev.comment}</p>
                        {rev.media_urls && rev.media_urls.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-2">
                            {rev.media_urls.map((url, idx) => {
                              const fullUrl = url.startsWith('http') ? url : `${API_ORIGIN}${url}`;
                              const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(url);
                              return isVideo ? (
                                <video
                                  key={idx}
                                  src={fullUrl}
                                  controls
                                  className="w-36 h-24 rounded-lg border border-brand-slate/20 object-cover bg-black"
                                />
                              ) : (
                                <a key={idx} href={fullUrl} target="_blank" rel="noreferrer">
                                  <img
                                    src={fullUrl}
                                    alt={`Ảnh đánh giá ${idx + 1}`}
                                    className="w-20 h-20 rounded-lg border border-brand-slate/20 object-cover hover:opacity-90"
                                  />
                                </a>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="p-4 rounded-xl border border-brand-slate/15 text-xs text-brand-slate text-center">
                      Chưa có đánh giá nào cho sản phẩm này.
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
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-brand-slate">Nhóm thông số</p>
              <nav className="sticky top-6 space-y-1">
                {Object.keys(groupedSpecs).map((groupName) => (
                  <a
                    key={groupName}
                    href={`#spec-${groupName}`}
                    className="block rounded-lg px-3 py-2 text-sm text-brand-slate hover:bg-brand-light hover:text-brand-dark"
                  >
                    {groupName}
                  </a>
                ))}
              </nav>
            </aside>
            <div className="max-w-3xl space-y-8">
              <div className="border-b border-brand-slate/15 pb-6">
                <p className="text-xs font-medium text-brand-slate">Cấu hình đang xem</p>
                <h3 className="mt-2 text-2xl font-bold tracking-tight text-brand-dark">{product.title}</h3>
                <p className="mt-3 text-sm leading-6 text-brand-slate">
                  Thông số được phân nhóm rõ ràng để tiện đối chiếu trước khi đặt hàng.
                </p>
              </div>
              {Object.entries(groupedSpecs).map(([groupName, specs]) => (
                <section key={groupName} id={`spec-${groupName}`} className="scroll-mt-24">
                  <h4 className="mb-3 text-base font-bold text-brand-dark">{groupName}</h4>
                  <div className="divide-y divide-brand-slate/15 border-y border-brand-slate/15">
                    {specs.map((spec, index) => (
                      <div key={index} className="grid grid-cols-1 gap-1 py-3.5 sm:grid-cols-[200px_1fr] sm:gap-6">
                        <div className="text-sm text-brand-slate">{spec.key}</div>
                        <div className="text-sm font-semibold leading-6 text-brand-dark">{spec.value}</div>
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
