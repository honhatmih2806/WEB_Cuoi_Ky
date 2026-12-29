'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  MessageSquare,
  RefreshCw,
  Reply,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  Store as StoreIcon,
  Trash2,
} from 'lucide-react';
import { ProductImage } from './ProductImage';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

interface ManagedReviewItem {
  id: string;
  product_id: string;
  product_title?: string;
  product_sku?: string;
  product_thumbnail?: string;
  store_id: string | null;
  store_code: string | null;
  store_name: string | null;
  author_name: string;
  review_type: 'REVIEW' | 'QA' | string;
  rating: number | null;
  comment: string | null;
  is_comment_deleted: boolean;
  comment_deleted_by: string | null;
  comment_deleted_at: string | null;
  verified_purchase: boolean;
  reply_content: string | null;
  replied_by_name: string | null;
  replied_by_role: string | null;
  replied_at: string | null;
  created_at: string;
}

interface ReviewSummary {
  total: number;
  reviews_count: number;
  qa_count: number;
  unreplied_count: number;
  avg_rating: number;
}

interface ReviewManagementPanelProps {
  token: string;
  mode: 'admin' | 'manager';
  storeId?: string;
  storeLabel?: string;
  onCountsChange?: (counts: { total: number; unreplied: number }) => void;
}

export const ReviewManagementPanel: React.FC<ReviewManagementPanelProps> = ({
  token,
  mode,
  storeId,
  storeLabel,
  onCountsChange,
}) => {
  const [items, setItems] = useState<ManagedReviewItem[]>([]);
  const [stores, setStores] = useState<{ id: string; code: string; name: string }[]>([]);
  const [summary, setSummary] = useState<ReviewSummary>({
    total: 0,
    reviews_count: 0,
    qa_count: 0,
    unreplied_count: 0,
    avg_rating: 0,
  });

  const [selectedStoreFilter, setSelectedStoreFilter] = useState<string>(storeId || '');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'REVIEW' | 'QA'>('ALL');
  const [replyFilter, setReplyFilter] = useState<'ALL' | 'UNREPLIED' | 'REPLIED'>('ALL');
  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [totalRecords, setTotalRecords] = useState<number>(0);

  const [loading, setLoading] = useState<boolean>(true);
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  // Reply inline composer state
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<string>('');
  const [savingReply, setSavingReply] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const PAGE_SIZE = 15;

  const effectiveStoreId = mode === 'manager' ? storeId || '' : selectedStoreFilter;

  const showNotice = (text: string, isError = false) => {
    setNotice({ text, isError });
    setTimeout(() => setNotice(null), 4000);
  };

  const loadReviews = useCallback(async () => {
    if (!token) return;
    if (mode === 'manager' && !storeId) return;
    setLoading(true);
    try {
      const url = new URL(`${API_BASE}/reviews/manage`);
      if (effectiveStoreId) url.searchParams.set('store_id', effectiveStoreId);
      url.searchParams.set('review_type', typeFilter);
      url.searchParams.set('reply_status', replyFilter);
      if (appliedSearch) url.searchParams.set('search', appliedSearch);
      url.searchParams.set('page', String(page));
      url.searchParams.set('page_size', String(PAGE_SIZE));

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể tải danh sách đánh giá & hỏi đáp');
      }
      const d = json.data;
      setItems(d.items || []);
      if (d.stores) setStores(d.stores);
      const nextSummary: ReviewSummary = d.summary || {
        total: 0,
        reviews_count: 0,
        qa_count: 0,
        unreplied_count: 0,
        avg_rating: 0,
      };
      setSummary(nextSummary);
      setTotalRecords(json.meta?.total ?? (d.items || []).length);
      if (onCountsChange) {
        onCountsChange({ total: nextSummary.total, unreplied: nextSummary.unreplied_count });
      }
    } catch (err: any) {
      showNotice(err.message || 'Lỗi tải dữ liệu đánh giá', true);
    } finally {
      setLoading(false);
    }
  }, [token, mode, storeId, effectiveStoreId, typeFilter, replyFilter, appliedSearch, page, onCountsChange]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const handleSaveReply = async (reviewId: string) => {
    const trimmed = replyDraft.trim();
    if (trimmed.length < 2) {
      showNotice('Nội dung trả lời tối thiểu 2 ký tự.', true);
      return;
    }
    setSavingReply(true);
    try {
      const res = await fetch(`${API_BASE}/reviews/${reviewId}/reply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reply_content: trimmed }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể gửi phản hồi');
      }
      setReplyingId(null);
      setReplyDraft('');
      showNotice('Đã gửi phản hồi chính thức cho khách hàng!');
      await loadReviews();
    } catch (err: any) {
      showNotice(err.message || 'Lỗi gửi phản hồi', true);
    } finally {
      setSavingReply(false);
    }
  };

  const handleDeleteComment = async (item: ManagedReviewItem) => {
    const isStar = item.rating !== null && item.rating !== undefined;
    const confirmMsg = isStar
      ? `Bạn có chắc muốn GỠ NỘI DUNG BÌNH LUẬN của "${item.author_name}"?\n\nLưu ý: Đánh giá ${item.rating} sao vàng của khách hàng sẽ ĐƯỢC GIỮ NGUYÊN (không thể xóa sao).`
      : `Bạn có chắc muốn XÓA bình luận hỏi đáp của "${item.author_name}"?`;
    if (typeof window !== 'undefined' && !window.confirm(confirmMsg)) {
      return;
    }
    setDeletingId(item.id);
    try {
      const res = await fetch(`${API_BASE}/reviews/${item.id}/comment`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Không thể xóa bình luận');
      }
      showNotice(json.data?.message || 'Đã cập nhật thành công.');
      await loadReviews();
    } catch (err: any) {
      showNotice(err.message || 'Lỗi xử lý bình luận', true);
    } finally {
      setDeletingId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalRecords / PAGE_SIZE));

  return (
    <div className="space-y-6">
      {/* Header + Notice */}
      <div className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accent">
            {mode === 'admin' ? 'QUẢN TRỊ ĐÁNH GIÁ TOÀN CHUỖI' : 'CHĂM SÓC KHÁCH HÀNG CHI NHÁNH'}
          </span>
          <h2 className="text-lg font-extrabold text-brand-dark mt-0.5">
            Đánh Giá Sao Vàng &amp; Hỏi Đáp Khách Hàng
          </h2>
          <p className="text-xs text-brand-slate mt-0.5">
            {mode === 'admin'
              ? 'Theo dõi, trả lời hỏi đáp và kiểm duyệt bình luận sản phẩm trên tất cả các cửa hàng.'
              : `Chỉ hiển thị đánh giá và bình luận hỏi đáp thuộc chi nhánh ${storeLabel || 'bạn quản lý'}.`}
          </p>
        </div>

        <button
          type="button"
          onClick={loadReviews}
          className="px-3.5 py-2 border border-brand-slate/25 bg-white hover:bg-brand-light rounded-lg text-xs font-semibold text-brand-dark inline-flex items-center gap-1.5 self-start lg:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {/* Policy Banner */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Nguyên tắc minh bạch đánh giá:</strong> Khách đã mua tại chi nhánh được đánh giá <strong>sao vàng (1–5★) + bình luận</strong>; khách chưa mua chỉ gửi <strong>bình luận hỏi đáp</strong>. Admin &amp; Manager có quyền <strong>trả lời</strong> và <strong>gỡ nội dung bình luận</strong> vi phạm, nhưng <strong>không thể xóa sao vàng</strong> của khách hàng.
        </p>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold ${
            notice.isError
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-slate">Tổng tương tác</span>
          <p className="text-xl font-extrabold text-brand-dark mt-1">{summary.total}</p>
        </div>
        <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Đánh giá sao vàng</span>
          <p className="text-xl font-extrabold text-brand-dark mt-1">{summary.reviews_count}</p>
        </div>
        <div className="bg-white border border-brand-slate/15 rounded-xl p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700">Bình luận hỏi đáp</span>
          <p className="text-xl font-extrabold text-brand-dark mt-1">{summary.qa_count}</p>
        </div>
        <div
          className={`border rounded-xl p-4 shadow-sm ${
            summary.unreplied_count > 0
              ? 'bg-amber-50 border-amber-300'
              : 'bg-white border-brand-slate/15'
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Chưa trả lời</span>
          <p className="text-xl font-extrabold text-amber-900 mt-1">{summary.unreplied_count}</p>
        </div>
        <div className="bg-brand-dark text-white border border-brand-navy rounded-xl p-4 shadow-sm col-span-2 lg:col-span-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accent">Điểm sao trung bình</span>
          <div className="flex items-center gap-1.5 mt-1">
            <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
            <span className="text-xl font-extrabold">
              {summary.reviews_count > 0 ? `${summary.avg_rating.toFixed(1)}/5` : '0.0/5'}
            </span>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-brand-slate/15 rounded-2xl p-4 shadow-sm flex flex-wrap items-center gap-3 text-xs">
        {mode === 'admin' && (
          <select
            aria-label="Lọc đánh giá theo cửa hàng"
            value={selectedStoreFilter}
            onChange={(e) => {
              setSelectedStoreFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 border border-brand-slate/25 rounded-lg bg-brand-light font-semibold text-brand-dark focus:outline-none focus:border-brand-accent"
          >
            <option value="">Tất cả cửa hàng</option>
            {stores.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name} ({st.code})
              </option>
            ))}
          </select>
        )}

        <div className="inline-flex rounded-lg border border-brand-slate/20 bg-brand-light p-0.5">
          {[
            { id: 'ALL' as const, label: 'Tất cả' },
            { id: 'REVIEW' as const, label: '★ Đánh giá sao' },
            { id: 'QA' as const, label: 'Hỏi đáp' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setTypeFilter(opt.id);
                setPage(1);
              }}
              className={`px-2.5 py-1.5 rounded-md font-semibold transition ${
                typeFilter === opt.id ? 'bg-brand-dark text-white' : 'text-brand-slate hover:text-brand-dark'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-lg border border-brand-slate/20 bg-brand-light p-0.5">
          {[
            { id: 'ALL' as const, label: 'Mọi trạng thái' },
            { id: 'UNREPLIED' as const, label: 'Chưa trả lời' },
            { id: 'REPLIED' as const, label: 'Đã trả lời' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setReplyFilter(opt.id);
                setPage(1);
              }}
              className={`px-2.5 py-1.5 rounded-md font-semibold transition ${
                replyFilter === opt.id ? 'bg-brand-dark text-white' : 'text-brand-slate hover:text-brand-dark'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchInput.trim());
            setPage(1);
          }}
          className="flex-1 min-w-[220px] flex items-center gap-1.5"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-brand-slate absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm sản phẩm, khách hàng, nội dung..."
              className="w-full pl-8 pr-3 py-2 border border-brand-slate/25 rounded-lg bg-white text-xs focus:outline-none focus:border-brand-accent"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-2 rounded-lg bg-brand-dark hover:bg-brand-navy text-white font-semibold"
          >
            Tìm
          </button>
        </form>
      </div>

      {/* Review & Q&A List */}
      {loading && items.length === 0 ? (
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-10 text-center text-xs text-brand-slate">
          Đang tải danh sách đánh giá &amp; hỏi đáp...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white border border-brand-slate/15 rounded-2xl p-10 text-center text-xs text-brand-slate">
          Không tìm thấy đánh giá hoặc câu hỏi đáp nào phù hợp với bộ lọc hiện tại.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isStar = item.rating !== null && item.rating !== undefined;
            const isReplying = replyingId === item.id;

            return (
              <div
                key={item.id}
                className="bg-white border border-brand-slate/15 rounded-2xl p-5 shadow-sm space-y-3 text-xs"
              >
                {/* Top Meta: Product + Store + Type */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-brand-slate/10 pb-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {item.product_thumbnail && (
                      <ProductImage
                        src={item.product_thumbnail}
                        alt={item.product_title || 'Sản phẩm'}
                        className="w-12 h-12 rounded-lg object-contain bg-brand-light border border-brand-slate/15 p-1 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-bold text-brand-dark truncate">{item.product_title || item.product_id}</p>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        {item.product_sku && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-brand-light text-brand-slate border border-brand-slate/15">
                            {item.product_sku}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-brand-navy/10 text-brand-dark">
                          <StoreIcon className="w-3 h-3 text-brand-accent" />
                          {item.store_name || 'Toàn hệ thống'}
                          {item.store_code ? ` (${item.store_code})` : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {isStar ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <ShieldCheck className="w-3 h-3" />
                        Đánh giá sao (Đã mua)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded bg-sky-50 text-sky-700 border border-sky-200">
                        <MessageSquare className="w-3 h-3" />
                        Hỏi đáp
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold px-2 py-1 rounded ${
                        item.reply_content
                          ? 'bg-teal-50 text-teal-800 border border-teal-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {item.reply_content ? 'Đã trả lời' : 'Chờ trả lời'}
                    </span>
                  </div>
                </div>

                {/* Author + Stars + Comment */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-brand-dark">{item.author_name}</span>
                      {isStar && (
                        <span className="inline-flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`w-3.5 h-3.5 ${
                                n <= (item.rating || 0)
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-gray-200 fill-gray-200'
                              }`}
                            />
                          ))}
                          <span className="ml-1 font-bold text-amber-700">{item.rating}/5★</span>
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-brand-slate">{item.created_at}</span>
                  </div>

                  {item.is_comment_deleted ? (
                    <div className="px-3 py-2 rounded-lg bg-brand-light border border-dashed border-brand-slate/30 text-[11px] italic text-brand-slate">
                      Nội dung bình luận đã được gỡ bỏ
                      {item.comment_deleted_by ? ` bởi ${item.comment_deleted_by}` : ''}
                      {item.comment_deleted_at ? ` lúc ${item.comment_deleted_at}` : ''}.{' '}
                      <strong className="not-italic text-amber-700">Số sao đánh giá vẫn được giữ nguyên.</strong>
                    </div>
                  ) : (
                    <p className="text-brand-dark/90 leading-relaxed whitespace-pre-line bg-brand-light/50 rounded-xl px-3.5 py-2.5 border border-brand-slate/10">
                      {item.comment}
                    </p>
                  )}
                </div>

                {/* Existing Reply Display */}
                {item.reply_content && !isReplying && (
                  <div className="ml-4 pl-3.5 border-l-2 border-brand-accent bg-teal-50/40 rounded-r-xl p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-brand-dark text-brand-accent">
                          {item.replied_by_role === 'ADMIN' ? 'Admin' : 'Quản lý chi nhánh'}
                        </span>
                        <span className="font-semibold text-brand-dark">{item.replied_by_name}</span>
                      </div>
                      <span className="text-[10px] text-brand-slate">{item.replied_at}</span>
                    </div>
                    <p className="text-brand-dark leading-relaxed whitespace-pre-line">{item.reply_content}</p>
                  </div>
                )}

                {/* Inline Reply Composer */}
                {isReplying && (
                  <div className="ml-4 p-3.5 rounded-xl bg-brand-light border border-brand-accent/40 space-y-2.5">
                    <label className="block text-[11px] font-bold text-brand-dark">
                      Nhập câu trả lời ({mode === 'admin' ? 'Admin' : 'Quản lý chi nhánh'}):
                    </label>
                    <textarea
                      rows={3}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder="Nhập nội dung giải đáp cho khách hàng..."
                      className="w-full px-3 py-2 rounded-lg border border-brand-slate/25 bg-white text-xs focus:outline-none focus:border-brand-accent"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setReplyingId(null);
                          setReplyDraft('');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-brand-slate/25 bg-white hover:bg-gray-50 font-semibold text-brand-slate"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={savingReply}
                        onClick={() => handleSaveReply(item.id)}
                        className="px-4 py-1.5 rounded-lg bg-brand-dark hover:bg-brand-navy text-white font-bold disabled:opacity-50"
                      >
                        {savingReply ? 'Đang gửi...' : 'Gửi phản hồi'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Action Row */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setReplyingId(item.id);
                      setReplyDraft(item.reply_content || '');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-brand-dark hover:bg-brand-navy text-white font-semibold inline-flex items-center gap-1.5"
                  >
                    <Reply className="w-3.5 h-3.5" />
                    {item.reply_content ? 'Sửa câu trả lời' : 'Trả lời khách hàng'}
                  </button>

                  {isStar ? (
                    !item.is_comment_deleted ? (
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDeleteComment(item)}
                        className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {deletingId === item.id ? 'Đang gỡ...' : 'Gỡ bình luận (giữ sao)'}
                      </button>
                    ) : (
                      <span className="px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold">
                        Đã gỡ bình luận · Sao được bảo toàn
                      </span>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => handleDeleteComment(item)}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {deletingId === item.id ? 'Đang xóa...' : 'Xóa bình luận hỏi đáp'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs pt-2">
          <span className="text-brand-slate">
            Trang <strong className="text-brand-dark">{page}</strong> / {totalPages} ({totalRecords} mục)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-brand-slate/25 bg-white font-semibold disabled:opacity-40"
            >
              ← Trước
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-brand-slate/25 bg-white font-semibold disabled:opacity-40"
            >
              Sau →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
