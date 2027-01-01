'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Cpu, Layers, MessageSquare, Play, Search, ShieldCheck, Star, Store as StoreIcon, X } from 'lucide-react';
import { Product, Review, StoreInfo, StoreRatingSummary } from '../types';
import { formatCurrency } from './ProductCard';
import { isVideoMediaUrl, ProductImage, resolveMediaUrl } from './ProductImage';
import { API_ORIGIN, AuthUser, fetchProductBySlug } from '../services/api';
import { LayerShell } from './LayerShell';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

const STAR_LABELS: Record<number, string> = {
  1: '1 sao — Rất không hài lòng',
  2: '2 sao — Chưa hài lòng',
  3: '3 sao — Bình thường',
  4: '4 sao — Hài lòng',
  5: '5 sao — Rất hài lòng',
};

interface ProductDetailModalProps {
  product: Product | null;
  storeId?: string;
  stores?: StoreInfo[];
  authUser?: AuthUser | null;
  onOpenAuth?: () => void;
  onReviewSubmitted?: () => void;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number) => void;
  onPreOrder?: (product: Product) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product: initialProduct,
  storeId,
  stores = [],
  authUser = null,
  onOpenAuth,
  onReviewSubmitted,
  onClose,
  onAddToCart,
  onPreOrder,
}) => {
  const [product, setProduct] = useState<Product | null>(initialProduct);
  const [activeImage, setActiveImage] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<'specs' | 'desc' | 'reviews'>('specs');
  const [isSpecsOpen, setIsSpecsOpen] = useState(false);
  const [specSearch, setSpecSearch] = useState<string>('');
  const [activeSpecGroup, setActiveSpecGroup] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  // Per-store Reviews & Q&A state
  const [reviewStoreId, setReviewStoreId] = useState<string>(storeId || '');
  const [reviewItems, setReviewItems] = useState<Review[]>([]);
  const [storeRatings, setStoreRatings] = useState<StoreRatingSummary[]>([]);
  const [reviewSummary, setReviewSummary] = useState<{
    avg_rating: number;
    rating_count: number;
    qa_count: number;
    total_count: number;
    distribution: Record<string, number>;
  }>({ avg_rating: 0, rating_count: 0, qa_count: 0, total_count: 0, distribution: { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 } });
  const [purchasedStoreIds, setPurchasedStoreIds] = useState<string[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState<boolean>(false);
  const [reviewFilter, setReviewFilter] = useState<'ALL' | 'REVIEW' | 'QA'>('ALL');
  const [isStoreDropdownOpen, setIsStoreDropdownOpen] = useState<boolean>(false);
  const userPickedStoreRef = useRef<boolean>(false);

  // Review / Q&A Composer state
  const [composerMode, setComposerMode] = useState<'REVIEW' | 'QA'>('REVIEW');
  const [selectedStars, setSelectedStars] = useState<number>(5);
  const [hoverStars, setHoverStars] = useState<number>(0);
  const [commentText, setCommentText] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);
  const [reviewError, setReviewError] = useState<string>('');
  const [reviewNotice, setReviewNotice] = useState<string>('');

  // Reset manual store pick when opening a different product
  useEffect(() => {
    userPickedStoreRef.current = false;
    setIsStoreDropdownOpen(false);
    if (storeId) {
      setReviewStoreId(storeId);
    } else if (stores.length > 0) {
      setReviewStoreId(stores[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProduct?.id, storeId]);

  const loadProductReviews = useCallback(
    async (prodId: string, targetStoreId: string) => {
      setReviewsLoading(true);
      try {
        const url = new URL(`${API_BASE}/reviews/product/${prodId}`);
        if (targetStoreId) url.searchParams.set('store_id', targetStoreId);
        const headers: Record<string, string> = {};
        if (authUser?.access_token) {
          headers.Authorization = `Bearer ${authUser.access_token}`;
        }
        const res = await fetch(url.toString(), { headers, cache: 'no-store' });
        const json = await res.json();
        if (res.ok && json.success && json.data) {
          const purchasedIds: string[] = json.data.purchased_store_ids || [];
          const ratingsList: StoreRatingSummary[] = json.data.store_ratings || [];
          setReviewItems(json.data.items || []);
          setStoreRatings(ratingsList);
          setReviewSummary(
            json.data.summary || {
              avg_rating: 0,
              rating_count: 0,
              qa_count: 0,
              total_count: 0,
              distribution: { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 },
            }
          );
          setPurchasedStoreIds(purchasedIds);

          // If the user has purchased this product at a store and hasn't manually switched stores,
          // default directly to that purchased store so they immediately land on its star-rating view!
          if (!userPickedStoreRef.current && purchasedIds.length > 0) {
            const preferredPurchasedStoreId = purchasedIds[0];
            if (targetStoreId !== preferredPurchasedStoreId) {
              setReviewStoreId(preferredPurchasedStoreId);
              return;
            }
          } else if (!targetStoreId && ratingsList.length > 0) {
            setReviewStoreId(ratingsList[0].store_id);
          }
        }
      } catch {
        // non-blocking
      } finally {
        setReviewsLoading(false);
      }
    },
    [authUser?.access_token]
  );

  useEffect(() => {
    if (product?.id) {
      loadProductReviews(product.id, reviewStoreId);
    }
  }, [product?.id, reviewStoreId, loadProductReviews]);

  const canRateSelectedStore = Boolean(reviewStoreId && purchasedStoreIds.includes(reviewStoreId));

  useEffect(() => {
    setComposerMode(canRateSelectedStore ? 'REVIEW' : 'QA');
    setReviewError('');
  }, [canRateSelectedStore, reviewStoreId]);

  const handleSubmitReviewOrQA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    if (!authUser?.access_token) {
      if (onOpenAuth) onOpenAuth();
      return;
    }
    if (!reviewStoreId) {
      setReviewError('Vui lòng chọn cửa hàng trước khi gửi đánh giá hoặc hỏi đáp.');
      return;
    }
    const trimmed = commentText.trim();
    if (trimmed.length < 3) {
      setReviewError('Nội dung bình luận tối thiểu 3 ký tự.');
      return;
    }

    setSubmittingReview(true);
    setReviewError('');
    setReviewNotice('');
    try {
      const sendingStars = canRateSelectedStore && composerMode === 'REVIEW';
      const res = await fetch(`${API_BASE}/reviews/product/${product.id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authUser.access_token}`,
        },
        body: JSON.stringify({
          store_id: reviewStoreId,
          rating: sendingStars ? selectedStars : null,
          comment: trimmed,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể gửi đánh giá / bình luận');
      }
      setCommentText('');
      setReviewNotice(
        sendingStars
          ? `Đã gửi đánh giá ${selectedStars} sao vàng & bình luận cho chi nhánh!`
          : 'Đã gửi câu hỏi đáp! Quản lý chi nhánh hoặc Admin sẽ sớm phản hồi.'
      );
      await loadProductReviews(product.id, reviewStoreId);
      if (onReviewSubmitted) onReviewSubmitted();
    } catch (err: any) {
      setReviewError(err.message || 'Gửi không thành công');
    } finally {
      setSubmittingReview(false);
    }
  };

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
          const firstMedia = (fullData.gallery && fullData.gallery[0]) || fullData.thumbnail;
          if (firstMedia) setActiveImage(firstMedia);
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

  const effectiveChainStock =
    product.chain_stock !== undefined ? product.chain_stock : product.stock;

  const isLocked =
    effectiveChainStock <= 0 ||
    product.business_status === 'DISCONTINUED' ||
    product.business_status === 'PAUSED';

  const canPreOrder =
    effectiveChainStock <= 0 &&
    product.business_status !== 'DISCONTINUED' &&
    product.business_status !== 'PAUSED' &&
    Boolean(onPreOrder);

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
            <span className="px-2.5 py-0.5 rounded bg-brand-accent text-brand-dark text-xs font-bold uppercase tracking-wider">
              {product.brand_name || 'CHÍNH HÃNG'}
            </span>
            <span
              className={`text-xs font-semibold uppercase tracking-wide px-2 py-0.5 rounded ${
                product.data_status === 'verified'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                  : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
              }`}
            >
              {product.data_status === 'verified' ? 'Đã đối chiếu nguồn hãng' : 'Đang rà soát dữ liệu'}
            </span>
            {product.business_status === 'DISCONTINUED' && (
              <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-rose-600 text-white">
                Ngừng kinh doanh
              </span>
            )}
            {product.business_status === 'PAUSED' && (
              <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-amber-500 text-white">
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
            {/* Gallery Left Column (Slide 1: Video if present, Swipe / Arrows -> Layer 2+: Static Images & Uploaded Videos) */}
            {(() => {
              const rawGallery = Array.isArray(product.gallery) ? product.gallery : [];
              const mediaItems: string[] = [];
              const seen = new Set<string>();
              const pushMedia = (u?: string | null) => {
                const clean = (u || '').trim();
                if (clean && !seen.has(clean)) {
                  seen.add(clean);
                  mediaItems.push(clean);
                }
              };
              // Preserve gallery order first so Slide 1 video (e.g. /videos/vd_review_laptop.mp4 or uploaded video) stays Slide 1
              rawGallery.forEach((u) => pushMedia(u));
              pushMedia(product.thumbnail);

              const curIdx = Math.max(0, mediaItems.indexOf(activeImage));
              const currentMedia = mediaItems[curIdx] || product.thumbnail;
              const currentIsVideo = isVideoMediaUrl(currentMedia);
              const videoCount = mediaItems.filter((u) => isVideoMediaUrl(u)).length;
              const goPrev = () => setActiveImage(mediaItems[curIdx <= 0 ? mediaItems.length - 1 : curIdx - 1]);
              const goNext = () => setActiveImage(mediaItems[curIdx >= mediaItems.length - 1 ? 0 : curIdx + 1]);

              return (
                <div className="md:col-span-5 space-y-3">
                  <div className="relative aspect-square rounded-xl bg-brand-light border border-brand-slate/15 p-3 sm:p-4 flex items-center justify-center overflow-hidden select-none">
                    <div className="absolute top-3 left-3 z-10 px-2.5 py-1 rounded-full bg-brand-dark/80 text-white text-[10px] font-bold flex items-center gap-1.5 backdrop-blur-sm">
                      {currentIsVideo && <Play className="w-3 h-3 text-brand-accent fill-brand-accent" />}
                      <span>
                        {curIdx + 1} / {mediaItems.length} · {currentIsVideo ? 'Video sản phẩm' : 'Ảnh sản phẩm'}
                      </span>
                    </div>

                    {currentIsVideo ? (
                      <video
                        key={currentMedia}
                        src={resolveMediaUrl(currentMedia)}
                        poster={resolveMediaUrl(product.thumbnail)}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full h-full rounded-lg bg-black object-contain"
                      />
                    ) : (
                      <ProductImage
                        src={currentMedia}
                        alt={product.title}
                        className="max-h-full max-w-full object-contain"
                      />
                    )}

                    {mediaItems.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={goPrev}
                          aria-label="Trang trước"
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-brand-slate/25 text-brand-dark shadow flex items-center justify-center transition"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={goNext}
                          aria-label="Trang tiếp theo"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-brand-slate/25 text-brand-dark shadow flex items-center justify-center transition"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    {videoCount > 0 && !currentIsVideo && (
                      <button
                        type="button"
                        onClick={() => {
                          const firstVid = mediaItems.find((u) => isVideoMediaUrl(u));
                          if (firstVid) setActiveImage(firstVid);
                        }}
                        className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-brand-dark/90 hover:bg-brand-dark text-white text-[11px] font-bold shadow-md transition"
                      >
                        <Play className="w-3.5 h-3.5 text-brand-accent fill-brand-accent" />
                        Xem Video ({videoCount})
                      </button>
                    )}
                  </div>

                  {/* Thumbnails (Images & Videos) */}
                  {(mediaItems.length > 1 || videoCount > 0) && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {mediaItems.map((mediaUrl, idx) => {
                        const isVid = isVideoMediaUrl(mediaUrl);
                        const isSelected = curIdx === idx;
                        return (
                          <button
                            key={`${mediaUrl}-${idx}`}
                            type="button"
                            onClick={() => setActiveImage(mediaUrl)}
                            title={isVid ? `Video ${idx + 1}` : `Hình ${idx + 1}`}
                            className={`relative w-16 h-16 rounded-lg border overflow-hidden transition shrink-0 ${
                              isVid ? 'bg-brand-dark' : 'bg-brand-light p-1'
                            } ${
                              isSelected
                                ? 'border-brand-accent ring-2 ring-brand-accent/60'
                                : 'border-brand-slate/20 hover:border-brand-slate'
                            }`}
                          >
                            {isVid ? (
                              <div className="w-full h-full relative flex items-center justify-center">
                                <ProductImage
                                  src={product.thumbnail}
                                  alt="Video sản phẩm"
                                  className="w-full h-full object-contain opacity-65"
                                />
                                <span className="absolute inset-0 flex flex-col items-center justify-center bg-brand-dark/45 text-white">
                                  <Play className="w-4 h-4 fill-white" />
                                  <span className="text-[8px] font-extrabold tracking-wider mt-0.5">VIDEO</span>
                                </span>
                              </div>
                            ) : (
                              <ProductImage src={mediaUrl} alt={`Hình ${idx + 1}`} className="w-full h-full object-contain" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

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
                  {(() => {
                    // When viewing chain-wide (no storeId filter), show chain-wide star rating matching ProductCard
                    const headerCount = !storeId
                      ? Number(product.review_count || 0)
                      : reviewSummary.rating_count;
                    const headerAvg = !storeId
                      ? Number(product.rating || 0)
                      : reviewSummary.avg_rating;
                    return (
                      <span className="inline-flex items-center gap-1">
                        <Star className={`w-3.5 h-3.5 ${headerCount > 0 ? 'fill-amber-400 text-amber-400' : 'text-brand-slate/40'}`} />
                        {headerCount > 0 ? (
                          <>
                            <strong className="text-brand-dark">{headerAvg.toFixed(1)}/5.0</strong>
                            <span>
                              ({headerCount} đánh giá sao{!storeId ? ' toàn chuỗi' : ''})
                            </span>
                          </>
                        ) : (
                          <span>Chưa có đánh giá sao</span>
                        )}
                      </span>
                    );
                  })()}
                  <span className="text-brand-slate/40">•</span>
                  <span>{reviewSummary.qa_count} hỏi đáp</span>
                  <span className="text-brand-slate/40">•</span>
                  <span
                    className={`font-semibold ${
                      product.business_status === 'DISCONTINUED'
                        ? 'text-rose-700'
                        : product.business_status === 'PAUSED'
                        ? 'text-amber-700'
                        : product.stock > 0
                        ? 'text-emerald-700'
                        : effectiveChainStock > 0
                        ? 'text-sky-700'
                        : 'text-rose-600'
                    }`}
                  >
                    Tình trạng:{' '}
                    {product.business_status === 'DISCONTINUED'
                      ? 'Ngừng kinh doanh'
                      : product.business_status === 'PAUSED'
                      ? 'Tạm ngưng bán'
                      : product.stock > 0
                      ? `Còn hàng (${product.stock})`
                      : effectiveChainStock > 0
                      ? `Còn tại CN khác (${effectiveChainStock})`
                      : 'Hết hàng toàn chuỗi'}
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
                <p className="text-xs text-brand-slate">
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-brand-slate pt-2 border-t border-brand-slate/10">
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
                    onClick={() =>
                      setQuantity(
                        Math.min(
                          Math.max(1, product.stock > 0 ? product.stock : effectiveChainStock),
                          quantity + 1
                        )
                      )
                    }
                    className="px-3 py-2 text-sm text-brand-slate hover:text-brand-dark font-semibold disabled:opacity-40"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!isLocked) {
                      onAddToCart(product, quantity);
                      closeProductLayer();
                    } else if (canPreOrder && onPreOrder) {
                      closeProductLayer();
                      onPreOrder(product);
                    }
                  }}
                  disabled={isLocked && !canPreOrder}
                  className={`flex-1 py-3 px-5 text-xs font-bold rounded-lg transition shadow-sm ${
                    !isLocked
                      ? 'bg-brand-accent hover:bg-brand-accentHover text-brand-dark'
                      : canPreOrder
                      ? 'bg-amber-500 hover:bg-amber-600 text-brand-dark font-extrabold border border-amber-600/30'
                      : 'bg-brand-light text-brand-slate/60 border border-brand-slate/20 cursor-not-allowed'
                  }`}
                >
                  {product.business_status === 'DISCONTINUED'
                    ? 'Ngừng kinh doanh'
                    : product.business_status === 'PAUSED'
                    ? 'Tạm ngưng bán'
                    : effectiveChainStock <= 0
                    ? canPreOrder
                      ? 'Đặt trước sản phẩm (Hết hàng toàn chuỗi)'
                      : 'Hết hàng'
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
                Đánh giá &amp; Hỏi đáp ({reviewSummary.total_count})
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
                          <p className="text-xs font-medium text-brand-slate">{s.key}</p>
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
                    <p className="whitespace-pre-line">{product.full_desc || product.brief_desc || 'Thông tin mô tả chi tiết đang được cập nhật.'}</p>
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
                    <h4 className="font-bold text-brand-dark uppercase tracking-wider text-xs">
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

              {activeTab === 'reviews' && (() => {
                const selectedStoreMeta = storeRatings.find((s) => s.store_id === reviewStoreId) || storeRatings[0];
                const sortedStoreRatings = [...storeRatings].sort((a, b) => {
                  const aBought = purchasedStoreIds.includes(a.store_id) ? 1 : 0;
                  const bBought = purchasedStoreIds.includes(b.store_id) ? 1 : 0;
                  if (aBought !== bBought) return bBought - aBought;
                  if (a.rating_count !== b.rating_count) return b.rating_count - a.rating_count;
                  return a.store_name.localeCompare(b.store_name);
                });
                const visibleItems = reviewItems.filter((item) => {
                  if (reviewFilter === 'REVIEW') return item.rating !== null && item.rating !== undefined;
                  if (reviewFilter === 'QA') return item.rating === null || item.rating === undefined;
                  return true;
                });

                return (
                  <div className="space-y-6">
                    {/* Compact Per-store Rating Dropdown */}
                    {storeRatings.length > 0 && (
                      <div className="rounded-xl border border-brand-slate/15 bg-brand-light/70 p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-brand-dark inline-flex items-center gap-1.5">
                            <StoreIcon className="w-3.5 h-3.5 text-brand-accent" />
                            Đánh giá &amp; Hỏi đáp theo cửa hàng
                          </span>
                          <span className="text-xs text-brand-slate">
                            {purchasedStoreIds.length > 0
                              ? 'Đã tự động chọn chi nhánh bạn đã mua · Có thể đổi sang chi nhánh khác'
                              : `${storeRatings.length} chi nhánh · Mỗi chi nhánh có điểm sao riêng`}
                          </span>
                        </div>

                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setIsStoreDropdownOpen((prev) => !prev)}
                            aria-expanded={isStoreDropdownOpen}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-brand-slate/25 bg-white hover:border-brand-accent text-xs flex items-center justify-between gap-3 shadow-sm transition"
                          >
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="font-bold text-brand-dark truncate">
                                {selectedStoreMeta ? selectedStoreMeta.store_name : 'Chọn cửa hàng'}
                              </span>
                              {selectedStoreMeta?.store_code && (
                                <span className="font-mono text-xs text-brand-slate">
                                  ({selectedStoreMeta.store_code})
                                </span>
                              )}
                              {selectedStoreMeta && (
                                <span
                                  className={`inline-flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-md ${
                                    selectedStoreMeta.rating_count > 0
                                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                      : 'bg-gray-100 text-brand-slate'
                                  }`}
                                >
                                  {selectedStoreMeta.rating_count > 0 ? (
                                    <>
                                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                      {selectedStoreMeta.avg_rating.toFixed(1)} ({selectedStoreMeta.rating_count})
                                    </>
                                  ) : (
                                    'Chưa có sao'
                                  )}
                                </span>
                              )}
                              {selectedStoreMeta && purchasedStoreIds.includes(selectedStoreMeta.store_id) && (
                                <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  <ShieldCheck className="w-3 h-3" />
                                  Đã mua tại đây
                                </span>
                              )}
                            </div>
                            <ChevronDown
                              className={`w-4 h-4 text-brand-slate shrink-0 transition-transform ${
                                isStoreDropdownOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          {isStoreDropdownOpen && (
                            <div className="absolute left-0 right-0 mt-1.5 z-30 bg-white border border-brand-slate/20 rounded-xl shadow-xl max-h-64 overflow-y-auto divide-y divide-brand-slate/10">
                              {sortedStoreRatings.map((st) => {
                                const active = st.store_id === reviewStoreId;
                                const boughtHere = purchasedStoreIds.includes(st.store_id);
                                return (
                                  <button
                                    key={st.store_id}
                                    type="button"
                                    onClick={() => {
                                      userPickedStoreRef.current = true;
                                      setReviewStoreId(st.store_id);
                                      setIsStoreDropdownOpen(false);
                                      setReviewNotice('');
                                      setReviewError('');
                                    }}
                                    className={`w-full px-3.5 py-2.5 text-left text-xs flex items-center justify-between gap-2 transition ${
                                      active ? 'bg-brand-light font-semibold' : 'hover:bg-brand-light/50'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                                      <span className="font-bold text-brand-dark">{st.store_name}</span>
                                      <span className="font-mono text-xs text-brand-slate">({st.store_code})</span>
                                      {boughtHere && (
                                        <span className="inline-flex items-center gap-1 text-xs font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                          <ShieldCheck className="w-3 h-3" />
                                          Đã mua
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span
                                        className={`inline-flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded ${
                                          st.rating_count > 0
                                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                            : 'bg-gray-100 text-brand-slate'
                                        }`}
                                      >
                                        {st.rating_count > 0 ? (
                                          <>
                                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                            {st.avg_rating.toFixed(1)} ({st.rating_count})
                                          </>
                                        ) : (
                                          'Chưa có sao'
                                        )}
                                      </span>
                                      {st.qa_count > 0 && (
                                        <span className="text-xs text-brand-slate">
                                          {st.qa_count} hỏi đáp
                                        </span>
                                      )}
                                      {active && <Check className="w-4 h-4 text-brand-accent" />}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Gold Star Summary + Composer Grid */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                      {/* Left: Branch Rating Summary */}
                      <div className="lg:col-span-5 rounded-xl border border-brand-slate/15 bg-white p-5 space-y-4">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-brand-slate">
                              Điểm sao tại chi nhánh
                            </p>
                            <p className="text-xs font-bold text-brand-dark mt-0.5">
                              {selectedStoreMeta ? `${selectedStoreMeta.store_name} (${selectedStoreMeta.store_code})` : 'Toàn hệ thống'}
                            </p>
                          </div>
                          <div className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <span className="text-3xl font-extrabold text-brand-dark">
                                {reviewSummary.rating_count > 0 ? reviewSummary.avg_rating.toFixed(1) : '0.0'}
                              </span>
                              <span className="text-xs text-brand-slate font-semibold">/5</span>
                            </div>
                            <div className="flex items-center justify-end gap-0.5 mt-0.5">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <Star
                                  key={n}
                                  className={`w-3.5 h-3.5 ${
                                    reviewSummary.rating_count > 0 && n <= Math.round(reviewSummary.avg_rating)
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-gray-200 fill-gray-200'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* 5-star to 1-star Distribution */}
                        <div className="space-y-1.5 pt-2 border-t border-brand-slate/10">
                          {[5, 4, 3, 2, 1].map((starNum) => {
                            const count = reviewSummary.distribution?.[String(starNum)] || 0;
                            const pct =
                              reviewSummary.rating_count > 0
                                ? Math.round((count / reviewSummary.rating_count) * 100)
                                : 0;
                            return (
                              <div key={starNum} className="flex items-center gap-2 text-xs">
                                <span className="w-10 font-semibold text-brand-dark inline-flex items-center gap-0.5">
                                  {starNum} <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                </span>
                                <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-amber-400 rounded-full transition-all"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="w-12 text-right text-brand-slate font-medium">
                                  {count} ({pct}%)
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-between text-xs text-brand-slate pt-2 border-t border-brand-slate/10">
                          <span>Đánh giá sao đã mua: <strong className="text-brand-dark">{reviewSummary.rating_count}</strong></span>
                          <span>Bình luận hỏi đáp: <strong className="text-brand-dark">{reviewSummary.qa_count}</strong></span>
                        </div>
                      </div>

                      {/* Right: Interactive Review / Q&A Composer */}
                      <div className="lg:col-span-7 rounded-xl border border-brand-slate/15 bg-brand-light/40 p-5 space-y-3.5">
                        {!authUser ? (
                          <div className="h-full flex flex-col items-center justify-center text-center py-6 space-y-3">
                            <MessageSquare className="w-8 h-8 text-brand-slate/60" />
                            <div>
                              <p className="text-xs font-bold text-brand-dark">
                                Đăng nhập để đánh giá sao hoặc gửi câu hỏi đáp
                              </p>
                              <p className="text-xs text-brand-slate mt-1 max-w-md">
                                Khách đã nhận hàng thành công tại chi nhánh được đánh giá sao vàng (1–5★) kèm bình luận. Khách chưa mua hoặc đang chờ giao hàng có thể đặt câu hỏi để Quản lý chi nhánh hoặc Admin tư vấn.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenAuth && onOpenAuth()}
                              className="px-4 py-2 rounded-lg bg-brand-dark hover:bg-brand-navy text-white text-xs font-bold transition"
                            >
                              Đăng nhập ngay
                            </button>
                          </div>
                        ) : (
                          <form onSubmit={handleSubmitReviewOrQA} className="space-y-3.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-brand-dark">
                                {canRateSelectedStore
                                  ? `Đánh giá sản phẩm đã mua tại ${selectedStoreMeta?.store_name || 'chi nhánh'}`
                                  : `Đặt câu hỏi tư vấn tại ${selectedStoreMeta?.store_name || 'chi nhánh'}`}
                              </span>
                              {canRateSelectedStore && (
                                <div className="inline-flex rounded-lg border border-brand-slate/20 bg-white p-0.5 text-xs">
                                  <button
                                    type="button"
                                    onClick={() => setComposerMode('REVIEW')}
                                    className={`px-2.5 py-1 rounded-md font-semibold transition ${
                                      composerMode === 'REVIEW'
                                        ? 'bg-brand-dark text-white'
                                        : 'text-brand-slate hover:text-brand-dark'
                                    }`}
                                  >
                                    ★ Đánh giá sao
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setComposerMode('QA')}
                                    className={`px-2.5 py-1 rounded-md font-semibold transition ${
                                      composerMode === 'QA'
                                        ? 'bg-brand-dark text-white'
                                        : 'text-brand-slate hover:text-brand-dark'
                                    }`}
                                  >
                                    Hỏi đáp
                                  </button>
                                </div>
                              )}
                            </div>

                            {canRateSelectedStore && composerMode === 'REVIEW' ? (
                              <div className="p-3 rounded-xl bg-white border border-amber-200 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-brand-dark">
                                    Chọn mức đánh giá sao vàng (1–5 sao):
                                  </span>
                                  <span className="text-xs font-bold text-amber-600">
                                    {STAR_LABELS[hoverStars || selectedStars]}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {[1, 2, 3, 4, 5].map((starNum) => {
                                    const lit = starNum <= (hoverStars || selectedStars);
                                    return (
                                      <button
                                        key={starNum}
                                        type="button"
                                        aria-label={`Chọn ${starNum} sao`}
                                        onMouseEnter={() => setHoverStars(starNum)}
                                        onMouseLeave={() => setHoverStars(0)}
                                        onClick={() => setSelectedStars(starNum)}
                                        className="p-1 rounded hover:scale-110 transition-transform"
                                      >
                                        <Star
                                          className={`w-7 h-7 transition-colors ${
                                            lit
                                              ? 'fill-amber-400 text-amber-400 drop-shadow-sm'
                                              : 'text-gray-300 fill-gray-100'
                                          }`}
                                        />
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : (
                              <div className="p-3 rounded-xl bg-sky-50/80 border border-sky-200/80 text-xs text-sky-900 leading-relaxed">
                                {canRateSelectedStore ? (
                                  <span>
                                    Bạn đang gửi ở chế độ <strong>Hỏi đáp (không chấm sao)</strong>. Quản lý chi nhánh hoặc Admin sẽ trực tiếp trả lời bình luận của bạn.
                                  </span>
                                ) : (
                                  <span>
                                    <strong>Chế độ Hỏi đáp:</strong> Chỉ khách hàng <strong>đã mua và nhận hàng thành công tại {selectedStoreMeta?.store_name || 'chi nhánh này'}</strong> mới có thể đánh giá sao vàng (1–5★). Bạn vẫn có thể bình luận đặt câu hỏi bên dưới để Quản lý chi nhánh hoặc Admin tư vấn!
                                  </span>
                                )}
                              </div>
                            )}

                            <div>
                              <textarea
                                rows={3}
                                required
                                minLength={3}
                                maxLength={1000}
                                value={commentText}
                                onChange={(e) => {
                                  setCommentText(e.target.value);
                                  setReviewError('');
                                }}
                                placeholder={
                                  canRateSelectedStore && composerMode === 'REVIEW'
                                    ? 'Chia sẻ trải nghiệm thực tế của bạn về sản phẩm và dịch vụ tại chi nhánh này...'
                                    : 'Nhập câu hỏi của bạn về cấu hình, bảo hành, tồn kho hoặc phụ kiện đi kèm...'
                                }
                                className="w-full px-3.5 py-2.5 rounded-xl border border-brand-slate/25 bg-white text-xs text-brand-dark focus:outline-none focus:border-brand-accent"
                              />
                            </div>

                            {reviewError && (
                              <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                                {reviewError}
                              </p>
                            )}
                            {reviewNotice && (
                              <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                                {reviewNotice}
                              </p>
                            )}

                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs text-brand-slate">
                                Gửi dưới tên: <strong className="text-brand-dark">{authUser.full_name}</strong>
                              </span>
                              <button
                                type="submit"
                                disabled={submittingReview}
                                className="px-4 py-2 rounded-lg bg-brand-dark hover:bg-brand-navy text-white text-xs font-bold transition disabled:opacity-50"
                              >
                                {submittingReview
                                  ? 'Đang gửi...'
                                  : canRateSelectedStore && composerMode === 'REVIEW'
                                  ? `Gửi đánh giá ${selectedStars}★ & bình luận`
                                  : 'Gửi câu hỏi đáp'}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    </div>

                    {/* Filter Pills + List */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs">
                          {[
                            { id: 'ALL' as const, label: `Tất cả (${reviewSummary.total_count})` },
                            { id: 'REVIEW' as const, label: `Đánh giá sao (${reviewSummary.rating_count})` },
                            { id: 'QA' as const, label: `Hỏi đáp (${reviewSummary.qa_count})` },
                          ].map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setReviewFilter(f.id)}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                                reviewFilter === f.id
                                  ? 'bg-brand-dark text-white border-brand-dark'
                                  : 'bg-white text-brand-slate border-brand-slate/20 hover:border-brand-accent hover:text-brand-dark'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                        {reviewsLoading && (
                          <span className="text-xs text-brand-slate animate-pulse">Đang đồng bộ...</span>
                        )}
                      </div>

                      {visibleItems.length > 0 ? (
                        <div className="space-y-3">
                          {visibleItems.map((rev) => {
                            const isStarReview = rev.rating !== null && rev.rating !== undefined;
                            return (
                              <div
                                key={rev.id}
                                className="p-4 rounded-xl border border-brand-slate/15 bg-white space-y-2.5 text-xs shadow-sm"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-bold text-brand-dark">{rev.author_name}</span>
                                    {isStarReview ? (
                                      <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        <ShieldCheck className="w-3 h-3" />
                                        Đã mua tại {rev.store_name || 'chi nhánh'}
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                                        <MessageSquare className="w-3 h-3" />
                                        Hỏi đáp · {rev.store_name || 'Chi nhánh'}
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-xs text-brand-slate">{rev.created_at}</span>
                                </div>

                                {/* Gold Stars for Verified Purchase Review (ALWAYS preserved even if comment was moderated) */}
                                {isStarReview && (
                                  <div className="flex items-center gap-1">
                                    {[1, 2, 3, 4, 5].map((n) => (
                                      <Star
                                        key={n}
                                        className={`w-4 h-4 ${
                                          n <= (rev.rating || 0)
                                            ? 'fill-amber-400 text-amber-400'
                                            : 'text-gray-200 fill-gray-200'
                                        }`}
                                      />
                                    ))}
                                    <span className="ml-1 text-xs font-bold text-amber-700">
                                      {rev.rating}/5 sao
                                    </span>
                                  </div>
                                )}

                                {/* Comment Body or Deleted Notice */}
                                {rev.is_comment_deleted ? (
                                  <p className="text-xs italic text-brand-slate/75 bg-brand-light/70 border border-dashed border-brand-slate/25 rounded-lg px-3 py-2">
                                    Nội dung bình luận đã được quản trị viên gỡ bỏ (số sao đánh giá của khách hàng vẫn được giữ nguyên).
                                  </p>
                                ) : (
                                  <>
                                    <p className="text-brand-dark/90 leading-relaxed whitespace-pre-line">
                                      {rev.comment}
                                    </p>
                                    {rev.media_urls && rev.media_urls.length > 0 && (
                                      <div className="flex flex-wrap gap-2 pt-1.5">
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
                                  </>
                                )}

                                {/* Official Reply from Manager or Admin */}
                                {rev.reply_content && (
                                  <div className="ml-4 pl-3.5 border-l-2 border-brand-accent bg-brand-light/80 rounded-r-xl p-3 space-y-1">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-brand-dark text-white">
                                          {rev.replied_by_role === 'ADMIN'
                                            ? 'Phản hồi từ Admin'
                                            : 'Phản hồi từ Quản lý chi nhánh'}
                                        </span>
                                        {rev.replied_by_name && (
                                          <span className="text-xs font-semibold text-brand-dark">
                                            {rev.replied_by_name}
                                          </span>
                                        )}
                                      </div>
                                      {rev.replied_at && (
                                        <span className="text-xs text-brand-slate">{rev.replied_at}</span>
                                      )}
                                    </div>
                                    <p className="text-xs text-brand-dark leading-relaxed whitespace-pre-line">
                                      {rev.reply_content}
                                    </p>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-6 rounded-xl border border-brand-slate/15 bg-brand-light/30 text-xs text-brand-slate text-center">
                          Chưa có {reviewFilter === 'REVIEW' ? 'đánh giá sao' : reviewFilter === 'QA' ? 'câu hỏi đáp' : 'đánh giá hoặc hỏi đáp'} nào tại{' '}
                          <strong className="text-brand-dark">{selectedStoreMeta?.store_name || 'chi nhánh này'}</strong>.
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </div>

      {isSpecsOpen && (
        <LayerShell
          title="Thông số kỹ thuật chi tiết"
          breadcrumb={`Trang chủ › ${product.category_name || 'Sản phẩm'} › ${product.title} › Thông số`}
          onClose={() => {
            setSpecSearch('');
            closeSpecsLayer();
          }}
        >
          {(() => {
            const allEntries = Object.entries(groupedSpecs);
            const totalSpecsCount = allEntries.reduce((sum, [, list]) => sum + list.length, 0);
            const keyword = specSearch.trim().toLowerCase();
            const filteredEntries = keyword
              ? allEntries
                  .map(([groupName, specs]) => [
                    groupName,
                    specs.filter(
                      (s) =>
                        s.key.toLowerCase().includes(keyword) ||
                        s.value.toLowerCase().includes(keyword) ||
                        groupName.toLowerCase().includes(keyword),
                    ),
                  ] as [string, { key: string; value: string }[]])
                  .filter(([, specs]) => specs.length > 0)
              : allEntries;

            const currentActiveGroup =
              activeSpecGroup && filteredEntries.some(([g]) => g === activeSpecGroup)
                ? activeSpecGroup
                : filteredEntries[0]?.[0] || '';

            const scrollToSpecGroup = (groupName: string) => {
              setActiveSpecGroup(groupName);
              const el = document.getElementById(`spec-${groupName}`);
              if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            };

            return (
              <div className="min-h-full bg-[#F2F1F3]">
                <div className="mx-auto max-w-6xl space-y-6 px-5 py-6 sm:px-8 lg:py-8">
                  {/* Product Summary & Quick Search Header Card */}
                  <div className="rounded-2xl border border-brand-slate/15 bg-white p-5 shadow-sm sm:p-6">
                    <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                      <div className="flex items-start gap-4">
                        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-brand-slate/15 bg-[#F8FAFC] p-1.5 sm:h-20 sm:w-20">
                          <ProductImage
                            src={
                              (activeImage && !isVideoMediaUrl(activeImage)
                                ? activeImage
                                : (product.gallery || []).find((g) => g && !isVideoMediaUrl(g)) || product.thumbnail) || ''
                            }
                            alt={product.title}
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {product.brand_name && (
                              <span className="rounded-md bg-brand-dark px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-white">
                                {product.brand_name}
                              </span>
                            )}
                            {product.category_name && (
                              <span className="rounded-md border border-brand-accent/40 bg-brand-accent/10 px-2.5 py-0.5 text-xs font-semibold text-brand-navy">
                                {product.category_name}
                              </span>
                            )}
                            <span className="rounded-md bg-brand-light px-2.5 py-0.5 text-xs font-medium text-brand-slate">
                              {allEntries.length} nhóm · {totalSpecsCount} thông số
                            </span>
                          </div>
                          <h3 className="text-xl font-bold leading-snug tracking-tight text-brand-dark sm:text-2xl">
                            {product.title}
                          </h3>
                          <p className="text-sm text-brand-slate">
                            Bảng thông số được phân nhóm rõ ràng giúp bạn đối chiếu cấu hình trước khi đặt hàng.
                          </p>
                        </div>
                      </div>

                      {product.price > 0 && (
                        <div className="shrink-0 rounded-xl border border-brand-slate/15 bg-[#F8FAFC] px-4 py-3 text-left md:text-right">
                          <p className="text-xs font-medium text-brand-slate">Giá niêm yết</p>
                          <p className="mt-0.5 text-xl font-extrabold text-brand-dark">
                            {formatCurrency(product.price)}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Quick Filter Bar */}
                    <div className="mt-5 flex flex-col gap-3 border-t border-brand-slate/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="relative flex-1 sm:max-w-md">
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-slate" />
                        <input
                          type="text"
                          value={specSearch}
                          onChange={(e) => setSpecSearch(e.target.value)}
                          placeholder="Tìm nhanh thông số (VD: CPU, RAM, SSD, cổng kết nối...)"
                          className="w-full rounded-xl border border-brand-slate/20 bg-[#F8FAFC] py-2.5 pl-10 pr-9 text-sm text-brand-dark placeholder:text-brand-slate/70 focus:border-brand-accent focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-accent/20"
                        />
                        {specSearch && (
                          <button
                            type="button"
                            onClick={() => setSpecSearch('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-brand-slate hover:bg-brand-light hover:text-brand-dark"
                            aria-label="Xóa từ khóa tìm kiếm"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Mobile Group Pills */}
                      <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:hidden">
                        {filteredEntries.map(([groupName, specs]) => {
                          const isActive = currentActiveGroup === groupName;
                          return (
                            <button
                              key={groupName}
                              type="button"
                              onClick={() => scrollToSpecGroup(groupName)}
                              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                                isActive
                                  ? 'bg-brand-dark text-white'
                                  : 'border border-brand-slate/20 bg-white text-brand-slate hover:bg-brand-light hover:text-brand-dark'
                              }`}
                            >
                              <span>{groupName}</span>
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-xs ${
                                  isActive ? 'bg-brand-accent/25 text-brand-accent' : 'bg-brand-light text-brand-slate'
                                }`}
                              >
                                {specs.length}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Main 2-Column Content */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_1fr] lg:items-start">
                    {/* Sticky Left Sidebar Navigation */}
                    <aside className="hidden lg:sticky lg:top-6 lg:block">
                      <div className="rounded-2xl border border-brand-slate/15 bg-white p-4 shadow-sm">
                        <div className="mb-3 flex items-center gap-2 border-b border-brand-slate/10 pb-3">
                          <Layers className="h-4 w-4 text-brand-accent" />
                          <p className="text-xs font-bold uppercase tracking-wider text-brand-dark">
                            Nhóm thông số
                          </p>
                        </div>
                        <nav className="space-y-1.5">
                          {filteredEntries.map(([groupName, specs]) => {
                            const isActive = currentActiveGroup === groupName;
                            return (
                              <button
                                key={groupName}
                                type="button"
                                onClick={() => scrollToSpecGroup(groupName)}
                                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition-all ${
                                  isActive
                                    ? 'bg-brand-dark text-white shadow-sm'
                                    : 'text-brand-slate hover:bg-[#F4F7FA] hover:text-brand-dark'
                                }`}
                              >
                                <span className="truncate">{groupName}</span>
                                <span
                                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                                    isActive
                                      ? 'bg-brand-accent/20 text-brand-accent'
                                      : 'bg-[#ECEFF4] text-brand-slate'
                                  }`}
                                >
                                  {specs.length}
                                </span>
                              </button>
                            );
                          })}
                        </nav>
                      </div>
                    </aside>

                    {/* Right Spec Cards */}
                    <div className="space-y-6">
                      {filteredEntries.length === 0 ? (
                        <div className="rounded-2xl border border-brand-slate/15 bg-white p-10 text-center shadow-sm">
                          <p className="text-base font-semibold text-brand-dark">
                            Không tìm thấy thông số khớp với &ldquo;{specSearch}&rdquo;
                          </p>
                          <p className="mt-1 text-sm text-brand-slate">
                            Thử tìm với từ khóa ngắn hơn như CPU, RAM, SSD hoặc màn hình.
                          </p>
                          <button
                            type="button"
                            onClick={() => setSpecSearch('')}
                            className="mt-4 rounded-xl bg-brand-dark px-4 py-2 text-sm font-semibold text-white hover:bg-brand-navy"
                          >
                            Hiển thị lại toàn bộ thông số
                          </button>
                        </div>
                      ) : (
                        filteredEntries.map(([groupName, specs]) => (
                          <section
                            key={groupName}
                            id={`spec-${groupName}`}
                            className="scroll-mt-6 overflow-hidden rounded-2xl border border-brand-slate/15 bg-white shadow-sm"
                          >
                            {/* Section Card Header */}
                            <div className="flex items-center justify-between gap-3 border-b border-brand-slate/15 bg-[#EEF2F6] px-5 py-3.5 sm:px-6">
                              <div className="flex items-center gap-3">
                                <span className="h-5 w-1.5 rounded-full bg-brand-accent" />
                                <Cpu className="h-4 w-4 text-brand-navy" />
                                <h4 className="text-base font-bold text-brand-dark">{groupName}</h4>
                              </div>
                              <span className="rounded-full border border-brand-slate/15 bg-white px-2.5 py-0.5 text-xs font-semibold text-brand-slate">
                                {specs.length} mục
                              </span>
                            </div>

                            {/* Zebra-Striped Spec Table */}
                            <div className="divide-y divide-brand-slate/10">
                              {specs.map((spec, index) => (
                                <div
                                  key={`${groupName}-${index}`}
                                  className="grid grid-cols-1 gap-1.5 px-5 py-3.5 transition-colors odd:bg-white even:bg-[#F8FAFC] hover:bg-brand-accent/[0.06] sm:grid-cols-[240px_1fr] sm:gap-0 sm:px-6"
                                >
                                  <div className="pr-4 text-sm font-semibold text-brand-navy/75">
                                    {spec.key}
                                  </div>
                                  <div className="break-words text-sm font-medium leading-6 text-brand-dark sm:border-l sm:border-brand-slate/10 sm:pl-6">
                                    {spec.value}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </section>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </LayerShell>
      )}
    </div>
  );
};
