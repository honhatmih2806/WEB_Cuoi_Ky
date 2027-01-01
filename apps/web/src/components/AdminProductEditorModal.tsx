'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Cpu,
  FileText,
  Film,
  ImagePlus,
  Link2,
  Plus,
  Star,
  Store as StoreIcon,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AdminProductSpecInput,
  createAdminProduct,
  fetchAdminProductDetails,
  fetchBrands,
  fetchCategories,
  updateAdminProductDetails,
  uploadAdminProductMedia,
} from '../services/api';
import { isVideoMediaUrl, ProductImage, resolveMediaUrl } from './ProductImage';

interface StoreBranchOption {
  id: string;
  code: string;
  name: string;
  manager_name?: string | null;
}

interface AdminProductEditorModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  productId?: string | null;
  token: string;
  stores: StoreBranchOption[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

const SPEC_TEMPLATES: Record<string, { label: string; rows: AdminProductSpecInput[] }> = {
  pc: {
    label: 'Mẫu Laptop / PC',
    rows: [
      { spec_group: 'Cấu hình chính', spec_key: 'CPU', spec_value: '' },
      { spec_group: 'Cấu hình chính', spec_key: 'VGA', spec_value: '' },
      { spec_group: 'Cấu hình chính', spec_key: 'RAM', spec_value: '' },
      { spec_group: 'Cấu hình chính', spec_key: 'Lưu trữ', spec_value: '' },
      { spec_group: 'Hiển thị & Mở rộng', spec_key: 'Màn hình', spec_value: '' },
      { spec_group: 'Hiển thị & Mở rộng', spec_key: 'Khe mở rộng / Kết nối', spec_value: '' },
    ],
  },
  phone: {
    label: 'Mẫu Điện thoại / Tablet',
    rows: [
      { spec_group: 'Cấu hình chính', spec_key: 'Chip xử lý', spec_value: '' },
      { spec_group: 'Cấu hình chính', spec_key: 'RAM / Bộ nhớ', spec_value: '' },
      { spec_group: 'Hiển thị', spec_key: 'Màn hình', spec_value: '' },
      { spec_group: 'Camera', spec_key: 'Camera sau / trước', spec_value: '' },
      { spec_group: 'Pin & Sạc', spec_key: 'Dung lượng pin & Sạc nhanh', spec_value: '' },
      { spec_group: 'Hệ điều hành', spec_key: 'Hệ điều hành & Kết nối', spec_value: '' },
    ],
  },
  audio: {
    label: 'Mẫu Âm thanh / Phụ kiện',
    rows: [
      { spec_group: 'Thông số chính', spec_key: 'Công nghệ kết nối', spec_value: '' },
      { spec_group: 'Thông số chính', spec_key: 'Thời lượng pin', spec_value: '' },
      { spec_group: 'Thông số chính', spec_key: 'Chống ồn / Driver', spec_value: '' },
      { spec_group: 'Thiết kế', spec_key: 'Trọng lượng & Chất liệu', spec_value: '' },
      { spec_group: 'Tương thích', spec_key: 'Hệ điều hành hỗ trợ', spec_value: '' },
      { spec_group: 'Bảo hành', spec_key: 'Chính sách bảo hành', spec_value: 'Chính hãng 12 tháng' },
    ],
  },
};

const FALLBACK_BRANDS = [
  { slug: 'apple', name: 'Apple' },
  { slug: 'nvidia', name: 'NVIDIA' },
  { slug: 'asus', name: 'ASUS' },
  { slug: 'dell', name: 'Dell' },
  { slug: 'lenovo', name: 'Lenovo' },
  { slug: 'samsung', name: 'Samsung' },
  { slug: 'sony', name: 'Sony' },
  { slug: 'google', name: 'Google' },
  { slug: 'logitech-keychron', name: 'Logitech & Keychron' },
];

const FALLBACK_CATEGORIES = [
  { slug: 'laptops', name: 'Laptops & MacBooks' },
  { slug: 'pc-components', name: 'Linh Kiện & GPU' },
  { slug: 'memory', name: 'RAM & Bộ Nhớ' },
  { slug: 'monitors', name: 'Màn Hình Đồ Họa' },
  { slug: 'smartphones', name: 'Điện Thoại Flagship' },
  { slug: 'tablets', name: 'Máy Tính Bảng' },
  { slug: 'audio', name: 'Âm Thanh Hi-Fi' },
  { slug: 'accessories', name: 'Phụ Kiện Cao Cấp' },
];

export function AdminProductEditorModal({
  isOpen,
  mode,
  productId,
  token,
  stores,
  onClose,
  onSaved,
}: AdminProductEditorModalProps) {
  const [brands, setBrands] = useState<{ slug: string; name: string }[]>(FALLBACK_BRANDS);
  const [categories, setCategories] = useState<{ slug: string; name: string }[]>(FALLBACK_CATEGORIES);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Form fields
  const [title, setTitle] = useState('');
  const [sku, setSku] = useState('');
  const [brandSlug, setBrandSlug] = useState('apple');
  const [categorySlug, setCategorySlug] = useState('laptops');
  const [price, setPrice] = useState<number>(25000000);
  const [originalPrice, setOriginalPrice] = useState<number>(27990000);
  const [stock, setStock] = useState<number>(10);
  const [badge, setBadge] = useState<string>('MỚI VỀ');
  const [briefDesc, setBriefDesc] = useState('');
  const [fullDesc, setFullDesc] = useState('');

  // Mixed media gallery (images + videos simultaneously)
  const [mediaList, setMediaList] = useState<string[]>([]);
  const [thumbnailUrl, setThumbnailUrl] = useState<string>('');
  const [mediaUrlInput, setMediaUrlInput] = useState<string>('');

  // Structured technical specifications
  const [specs, setSpecs] = useState<AdminProductSpecInput[]>([
    { spec_group: 'Cấu hình chính', spec_key: 'CPU', spec_value: '' },
    { spec_group: 'Cấu hình chính', spec_key: 'RAM', spec_value: '' },
    { spec_group: 'Cấu hình chính', spec_key: 'Lưu trữ', spec_value: '' },
  ]);

  // Initial store branch allocations (create mode only)
  const [storeAllocs, setStoreAllocs] = useState<Record<string, { assigned: boolean; stock: number }>>({});

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchBrands().then((list) => {
      if (active && list.length > 0) setBrands(list.map((b) => ({ slug: b.slug, name: b.name })));
    });
    fetchCategories().then((list) => {
      if (active && list.length > 0) setCategories(list.map((c) => ({ slug: c.slug, name: c.name })));
    });
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setMediaUrlInput('');

    if (mode === 'create') {
      setTitle('');
      setSku('');
      setBrandSlug('apple');
      setCategorySlug('laptops');
      setPrice(25000000);
      setOriginalPrice(27990000);
      setStock(10);
      setBadge('MỚI VỀ');
      setBriefDesc('');
      setFullDesc('');
      setMediaList([]);
      setThumbnailUrl('');
      setSpecs([
        { spec_group: 'Cấu hình chính', spec_key: 'CPU', spec_value: '' },
        { spec_group: 'Cấu hình chính', spec_key: 'RAM', spec_value: '' },
        { spec_group: 'Cấu hình chính', spec_key: 'Lưu trữ', spec_value: '' },
      ]);
      setStoreAllocs({});
      return;
    }

    if (mode === 'edit' && productId) {
      let active = true;
      setLoadingDetails(true);
      fetchAdminProductDetails(token, productId)
        .then((d) => {
          if (!active) return;
          setTitle(d.title || '');
          setSku(d.sku || '');
          setBrandSlug(d.brand_slug || 'apple');
          setCategorySlug(d.category_slug || 'laptops');
          setPrice(Number(d.price || 0));
          setOriginalPrice(Number(d.original_price || d.price || 0));
          setStock(Number(d.stock || 0));
          setBadge(d.badge || '');
          setBriefDesc(d.brief_desc || '');
          setFullDesc(d.full_desc || '');
          const gal: string[] = Array.isArray(d.gallery) ? d.gallery.filter(Boolean) : [];
          setMediaList(gal);
          setThumbnailUrl(d.thumbnail || gal.find((u) => !isVideoMediaUrl(u)) || '');
          setSpecs(
            Array.isArray(d.specifications) && d.specifications.length > 0
              ? d.specifications.map((s: any) => ({
                  spec_group: s.spec_group || 'Cấu hình chính',
                  spec_key: s.spec_key || '',
                  spec_value: s.spec_value || '',
                }))
              : [{ spec_group: 'Cấu hình chính', spec_key: '', spec_value: '' }]
          );
        })
        .catch((err: any) => {
          if (active) setErrorMsg(err.message || 'Không thể tải thông tin sản phẩm');
        })
        .finally(() => {
          if (active) setLoadingDetails(false);
        });
      return () => {
        active = false;
      };
    }
  }, [isOpen, mode, productId, token]);

  if (!isOpen) return null;

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;

    setUploadingMedia(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadAdminProductMedia(token, selected);
      const urls = uploaded.map((item) => item.url);
      setMediaList((prev) => {
        const next = [...prev];
        urls.forEach((u) => {
          if (!next.includes(u)) next.push(u);
        });
        return next;
      });
      if (!thumbnailUrl) {
        const firstImg = uploaded.find((u) => u.media_type === 'image')?.url;
        if (firstImg) setThumbnailUrl(firstImg);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Tải tệp thất bại');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleAddMediaUrl = () => {
    const clean = mediaUrlInput.trim();
    if (!clean) return;
    if (
      !clean.startsWith('http://') &&
      !clean.startsWith('https://') &&
      !clean.startsWith('/uploads/') &&
      !clean.startsWith('/videos/') &&
      !clean.startsWith('/images/')
    ) {
      setErrorMsg('Đường dẫn ảnh/video cần bắt đầu bằng http://, https://, /uploads/, /videos/ hoặc /images/');
      return;
    }
    setErrorMsg('');
    setMediaList((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    if (!thumbnailUrl && !isVideoMediaUrl(clean)) {
      setThumbnailUrl(clean);
    }
    setMediaUrlInput('');
  };

  const handleRemoveMedia = (url: string) => {
    setMediaList((prev) => {
      const next = prev.filter((u) => u !== url);
      if (thumbnailUrl === url) {
        setThumbnailUrl(next.find((u) => !isVideoMediaUrl(u)) || '');
      }
      return next;
    });
  };

  const handleMoveMedia = (index: number, delta: -1 | 1) => {
    setMediaList((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleApplyTemplate = (key: keyof typeof SPEC_TEMPLATES) => {
    const tpl = SPEC_TEMPLATES[key];
    setSpecs((prev) => {
      const nonEmpty = prev.filter((r) => r.spec_key.trim() || r.spec_value.trim());
      if (nonEmpty.length === 0) return tpl.rows.map((r) => ({ ...r }));
      const existingKeys = new Set(nonEmpty.map((r) => r.spec_key.trim().toLowerCase()));
      const additions = tpl.rows.filter((r) => !existingKeys.has(r.spec_key.trim().toLowerCase()));
      return [...nonEmpty, ...additions.map((r) => ({ ...r }))];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');

    const cleanedSpecs = specs
      .map((s, idx) => ({
        spec_group: (s.spec_group || 'Cấu hình chính').trim() || 'Cấu hình chính',
        spec_key: s.spec_key.trim(),
        spec_value: s.spec_value.trim(),
        order_index: idx,
      }))
      .filter((s) => s.spec_key.length > 0 && s.spec_value.length > 0);

    const effectiveThumb =
      thumbnailUrl && !isVideoMediaUrl(thumbnailUrl)
        ? thumbnailUrl
        : mediaList.find((u) => !isVideoMediaUrl(u)) || undefined;

    try {
      if (mode === 'create') {
        const store_allocations = Object.entries(storeAllocs)
          .filter(([, cfg]) => cfg.assigned)
          .map(([store_id, cfg]) => ({
            store_id,
            stock: Math.max(0, Number(cfg.stock) || 0),
            business_status: 'ACTIVE',
          }));

        const res = await createAdminProduct(token, {
          title: title.trim(),
          sku: sku.trim(),
          brand_slug: brandSlug,
          category_slug: categorySlug,
          price: Number(price),
          original_price: originalPrice && originalPrice >= price ? Number(originalPrice) : Number(price),
          stock: Number(stock),
          badge: badge.trim() || undefined,
          thumbnail: effectiveThumb,
          gallery: mediaList.length > 0 ? mediaList : undefined,
          brief_desc: briefDesc.trim(),
          full_desc: fullDesc.trim(),
          specifications: cleanedSpecs.length > 0 ? cleanedSpecs : undefined,
          store_allocations: store_allocations.length > 0 ? store_allocations : undefined,
        });

        const imgCount = mediaList.filter((u) => !isVideoMediaUrl(u)).length;
        const vidCount = mediaList.filter((u) => isVideoMediaUrl(u)).length;
        onSaved(
          `Đã nhập sản phẩm ${res.sku} (${imgCount} ảnh, ${vidCount} video, ${cleanedSpecs.length} thông số${
            store_allocations.length > 0 ? `, gán ${store_allocations.length} cơ sở` : ''
          })!`
        );
      } else if (productId) {
        await updateAdminProductDetails(token, productId, {
          title: title.trim(),
          brand_slug: brandSlug,
          category_slug: categorySlug,
          price: Number(price),
          original_price: originalPrice && originalPrice >= price ? Number(originalPrice) : Number(price),
          badge: badge.trim(),
          thumbnail: effectiveThumb ?? '',
          gallery: mediaList,
          brief_desc: briefDesc.trim(),
          full_desc: fullDesc.trim(),
          specifications: cleanedSpecs,
        });
        const imgCount = mediaList.filter((u) => !isVideoMediaUrl(u)).length;
        const vidCount = mediaList.filter((u) => isVideoMediaUrl(u)).length;
        onSaved(
          `Đã cập nhật chi tiết ${sku} (${imgCount} ảnh, ${vidCount} video, ${cleanedSpecs.length} thông số kỹ thuật)!`
        );
      }
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Không thể lưu sản phẩm');
    } finally {
      setSaving(false);
    }
  };

  const imageCount = mediaList.filter((u) => !isVideoMediaUrl(u)).length;
  const videoCount = mediaList.filter((u) => isVideoMediaUrl(u)).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-brand-dark/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-brand-slate/20 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl my-auto"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-brand-dark text-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-base font-extrabold">
              {mode === 'create'
                ? 'Nhập Sản Phẩm Mới Vào Kho'
                : `Cập Nhật Hình Ảnh, Video, Thông Số & Mô Tả (${sku})`}
            </h3>
            <p className="text-xs text-brand-light/75 mt-0.5">
              Hỗ trợ tải đồng thời nhiều hình ảnh &amp; video, bảng thông số kỹ thuật theo nhóm và mô tả đầy đủ hiển thị trực tiếp trên cửa hàng.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-brand-navy text-brand-light/80 hover:text-white transition"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {loadingDetails ? (
          <div className="py-16 text-center text-sm text-brand-slate">
            Đang tải chi tiết sản phẩm, thư viện media &amp; thông số kỹ thuật...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6 text-sm">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between gap-2">
                <span>{errorMsg}</span>
                <button type="button" onClick={() => setErrorMsg('')} className="p-0.5 hover:bg-rose-100 rounded">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* SECTION 1: BASIC INFO */}
            <section className="space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-brand-navy border-b border-brand-slate/15 pb-1.5">
                1. Thông Tin Cơ Bản
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8">
                  <label className="block text-xs font-bold text-brand-dark mb-1">Tên sản phẩm *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="VD: MacBook Pro 14 M4 Max 36GB / 1TB SSD"
                    className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg text-sm text-brand-dark focus:outline-none focus:border-brand-accent"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-bold text-brand-dark mb-1">Mã SKU *</label>
                  <input
                    type="text"
                    required
                    disabled={mode === 'edit'}
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="VD: APL-MBP14-M4"
                    className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg text-sm font-mono text-brand-dark disabled:bg-brand-light disabled:text-brand-slate"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-brand-dark mb-1">Hãng sản xuất</label>
                  <select
                    value={brandSlug}
                    onChange={(e) => setBrandSlug(e.target.value)}
                    className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg bg-white text-sm"
                  >
                    {brands.map((b) => (
                      <option key={b.slug} value={b.slug}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-brand-dark mb-1">Danh mục</label>
                  <select
                    value={categorySlug}
                    onChange={(e) => setCategorySlug(e.target.value)}
                    className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg bg-white text-sm"
                  >
                    {categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-brand-dark mb-1">Giá bán (VNĐ) *</label>
                  <input
                    type="number"
                    min={1000}
                    required
                    value={price}
                    onChange={(e) => setPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg text-sm font-bold text-brand-dark"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-brand-dark mb-1">Giá niêm yết (VNĐ)</label>
                  <input
                    type="number"
                    min={1000}
                    value={originalPrice}
                    onChange={(e) => setOriginalPrice(Number(e.target.value))}
                    placeholder="Bằng hoặc cao hơn giá bán"
                    className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg text-sm text-brand-dark"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mode === 'create' && (
                  <div>
                    <label className="block text-xs font-bold text-brand-dark mb-1">Số lượng nhập Kho Tổng *</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={stock}
                      onChange={(e) => setStock(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg text-sm font-bold"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-brand-dark mb-1">Nhãn nổi bật (Badge)</label>
                  <input
                    type="text"
                    value={badge}
                    onChange={(e) => setBadge(e.target.value)}
                    placeholder="VD: MỚI VỀ, FLAGSHIP, AI WORKSTATION..."
                    className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg text-sm"
                  />
                </div>
              </div>
            </section>

            {/* SECTION 2: IMAGES & VIDEOS (SIMULTANEOUS UPLOAD + URL) */}
            <section className="space-y-3 p-4 rounded-2xl bg-brand-light/70 border border-brand-slate/15">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-brand-dark flex items-center gap-1.5">
                    <ImagePlus className="w-4 h-4 text-brand-accent" />
                    2. Hình Ảnh &amp; Video Sản Phẩm (Có thể bổ sung đồng thời)
                  </h4>
                  <p className="text-[11px] text-brand-slate mt-0.5">
                    Chọn cùng lúc nhiều ảnh (JPG, PNG, WEBP ≤ 15MB) và video (MP4, WEBM, MOV ≤ 80MB), hoặc dán đường dẫn trực tiếp.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span className="px-2 py-0.5 rounded-full bg-white border border-brand-slate/20 text-brand-dark">
                    {imageCount} ảnh
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800">
                    {videoCount} video
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-brand-dark hover:bg-brand-navy text-brand-accent text-xs font-extrabold cursor-pointer transition shrink-0">
                  <Upload className="w-4 h-4" />
                  <span>{uploadingMedia ? 'Đang tải tệp lên...' : 'Tải lên Ảnh / Video (Nhiều tệp)'}</span>
                  <input
                    type="file"
                    multiple
                    disabled={uploadingMedia}
                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                    onChange={handleUploadFiles}
                    className="hidden"
                  />
                </label>

                <div className="flex flex-1 gap-2">
                  <div className="relative flex-1">
                    <Link2 className="w-3.5 h-3.5 text-brand-slate absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={mediaUrlInput}
                      onChange={(e) => setMediaUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddMediaUrl();
                        }
                      }}
                      placeholder="Hoặc dán link ảnh / video (.jpg, .png, .mp4, .webm)..."
                      className="w-full pl-8 pr-3 py-2 bg-white border border-brand-slate/25 rounded-xl text-xs focus:outline-none focus:border-brand-accent"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddMediaUrl}
                    className="px-3.5 py-2 rounded-xl border border-brand-dark bg-white hover:bg-brand-dark hover:text-white text-brand-dark text-xs font-bold transition shrink-0"
                  >
                    + Thêm link
                  </button>
                </div>
              </div>

              {mediaList.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3 pt-1">
                  {mediaList.map((url, idx) => {
                    const isVid = isVideoMediaUrl(url);
                    const isThumb = !isVid && (thumbnailUrl === url || (!thumbnailUrl && idx === 0));
                    return (
                      <div
                        key={`${url}-${idx}`}
                        className={`relative rounded-xl border bg-white overflow-hidden flex flex-col ${
                          isThumb ? 'border-brand-accent ring-2 ring-brand-accent/60' : 'border-brand-slate/20'
                        }`}
                      >
                        <div className="relative aspect-square bg-brand-light flex items-center justify-center overflow-hidden">
                          {isVid ? (
                            <video
                              src={resolveMediaUrl(url)}
                              muted
                              controls
                              playsInline
                              className="w-full h-full object-cover bg-black"
                            />
                          ) : (
                            <ProductImage
                              src={url}
                              alt={`Media ${idx + 1}`}
                              className="w-full h-full object-contain p-1.5"
                            />
                          )}
                          <span
                            className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                              isVid
                                ? 'bg-indigo-600 text-white inline-flex items-center gap-0.5'
                                : isThumb
                                ? 'bg-brand-dark text-brand-accent'
                                : 'bg-white/90 text-brand-dark border border-brand-slate/20'
                            }`}
                          >
                            {isVid ? (
                              <>
                                <Film className="w-2.5 h-2.5" />
                                VIDEO
                              </>
                            ) : isThumb ? (
                              'ẢNH CHÍNH'
                            ) : (
                              `ẢNH ${idx + 1}`
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveMedia(url)}
                            title="Xóa media này"
                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="px-1.5 py-1.5 bg-white border-t border-brand-slate/10 flex items-center justify-between gap-1 text-[10px]">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveMedia(idx, -1)}
                              className="p-1 rounded hover:bg-brand-light disabled:opacity-30"
                              title="Chuyển sang trái"
                            >
                              <ArrowLeft className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === mediaList.length - 1}
                              onClick={() => handleMoveMedia(idx, 1)}
                              className="p-1 rounded hover:bg-brand-light disabled:opacity-30"
                              title="Chuyển sang phải"
                            >
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                          {!isVid && !isThumb && (
                            <button
                              type="button"
                              onClick={() => setThumbnailUrl(url)}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold"
                              title="Đặt làm ảnh đại diện hiển thị ngoài trang chủ"
                            >
                              <Star className="w-2.5 h-2.5" />
                              Ảnh chính
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-5 px-4 rounded-xl border border-dashed border-brand-slate/30 bg-white text-center text-xs text-brand-slate">
                  Chưa có ảnh/video nào. Bạn có thể bấm <strong>Tải lên Ảnh / Video</strong> để chọn nhiều ảnh và video cùng lúc.
                </div>
              )}
            </section>

            {/* SECTION 3: TECHNICAL SPECIFICATIONS */}
            <section className="space-y-3 p-4 rounded-2xl bg-white border border-brand-slate/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-brand-dark flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-brand-accent" />
                    3. Thông Số Kỹ Thuật (Hiển thị trên tab Thông số kỹ thuật)
                  </h4>
                  <p className="text-[11px] text-brand-slate mt-0.5">
                    6 dòng đầu tiên sẽ hiển thị nổi bật dạng 6 thẻ trọng tâm (CPU, VGA, RAM, Lưu trữ...) và toàn bộ được gom theo nhóm ở Bảng thông số đầy đủ.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(Object.keys(SPEC_TEMPLATES) as Array<keyof typeof SPEC_TEMPLATES>).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => handleApplyTemplate(k)}
                      className="px-2.5 py-1 rounded-lg bg-brand-light hover:bg-brand-dark hover:text-brand-accent text-[11px] font-bold text-brand-dark border border-brand-slate/20 transition"
                    >
                      + {SPEC_TEMPLATES[k].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-1 text-[11px] font-bold uppercase text-brand-slate">
                  <span className="col-span-3">Nhóm thông số</span>
                  <span className="col-span-3">Tên thông số (VD: CPU, RAM)</span>
                  <span className="col-span-5">Giá trị chi tiết</span>
                  <span className="col-span-1 text-right">Xóa</span>
                </div>
                {specs.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={row.spec_group}
                      onChange={(e) =>
                        setSpecs((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, spec_group: e.target.value } : r))
                        )
                      }
                      placeholder="VD: Cấu hình chính"
                      className="sm:col-span-3 px-2.5 py-2 border border-brand-slate/25 rounded-lg text-xs bg-brand-light/40 focus:bg-white focus:outline-none focus:border-brand-accent"
                    />
                    <input
                      type="text"
                      value={row.spec_key}
                      onChange={(e) =>
                        setSpecs((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, spec_key: e.target.value } : r))
                        )
                      }
                      placeholder="VD: CPU, VGA, RAM..."
                      className="sm:col-span-3 px-2.5 py-2 border border-brand-slate/25 rounded-lg text-xs font-semibold text-brand-dark focus:outline-none focus:border-brand-accent"
                    />
                    <input
                      type="text"
                      value={row.spec_value}
                      onChange={(e) =>
                        setSpecs((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, spec_value: e.target.value } : r))
                        )
                      }
                      placeholder="VD: NVIDIA Grace 72 nhân Arm Neoverse V2..."
                      className="sm:col-span-5 px-2.5 py-2 border border-brand-slate/25 rounded-lg text-xs text-brand-dark focus:outline-none focus:border-brand-accent"
                    />
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setSpecs((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 transition"
                        title="Xóa dòng thông số này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  setSpecs((prev) => [
                    ...prev,
                    {
                      spec_group: prev[prev.length - 1]?.spec_group || 'Cấu hình chính',
                      spec_key: '',
                      spec_value: '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-dark text-brand-dark hover:bg-brand-dark hover:text-white text-xs font-bold transition"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm dòng thông số kỹ thuật
              </button>
            </section>

            {/* SECTION 4: PRODUCT DESCRIPTION */}
            <section className="space-y-3 p-4 rounded-2xl bg-white border border-brand-slate/20">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-brand-dark flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-brand-accent" />
                4. Mô Tả Sản Phẩm (Hiển thị trên thẻ sản phẩm &amp; tab Mô tả sản phẩm)
              </h4>
              <div>
                <label className="block text-xs font-bold text-brand-dark mb-1">Mô tả ngắn (1–2 câu tóm tắt nổi bật)</label>
                <input
                  type="text"
                  value={briefDesc}
                  onChange={(e) => setBriefDesc(e.target.value)}
                  placeholder="VD: Trạm làm việc AI siêu mạnh tích hợp chip Grace Blackwell, tối ưu huấn luyện mô hình lớn."
                  className="w-full px-3 py-2 border border-brand-slate/25 rounded-lg text-xs text-brand-dark focus:outline-none focus:border-brand-accent"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-brand-dark mb-1">
                  Mô tả chi tiết sản phẩm (hiển thị trong tab &ldquo;Mô tả sản phẩm&rdquo;)
                </label>
                <textarea
                  rows={5}
                  value={fullDesc}
                  onChange={(e) => setFullDesc(e.target.value)}
                  placeholder="Nhập bài giới thiệu chi tiết về hiệu năng, thiết kế, công nghệ nổi bật, phụ kiện đi kèm và trải nghiệm thực tế (hỗ trợ xuống dòng nhiều đoạn)..."
                  className="w-full px-3 py-2.5 border border-brand-slate/25 rounded-lg text-xs text-brand-dark leading-relaxed focus:outline-none focus:border-brand-accent"
                />
              </div>
            </section>

            {/* SECTION 5: INITIAL BRANCH ALLOCATIONS (CREATE MODE ONLY) */}
            {mode === 'create' && stores.length > 0 && (
              <section className="space-y-2.5 p-4 rounded-2xl bg-brand-light/50 border border-brand-slate/15">
                <label className="text-xs font-extrabold uppercase tracking-wider text-brand-dark flex items-center gap-1.5">
                  <StoreIcon className="w-4 h-4 text-brand-accent" />
                  5. Gán Ngay Cho Các Cơ Sở Manager (Tùy chọn — tự trừ từ Kho Tổng)
                </label>
                <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                  {stores.map((st) => {
                    const cfg = storeAllocs[st.id] || { assigned: false, stock: 5 };
                    return (
                      <div
                        key={st.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-brand-slate/20 bg-white"
                      >
                        <label className="flex items-center gap-2 cursor-pointer min-w-0 text-xs">
                          <input
                            type="checkbox"
                            checked={cfg.assigned}
                            onChange={(e) =>
                              setStoreAllocs((prev) => ({
                                ...prev,
                                [st.id]: { assigned: e.target.checked, stock: cfg.stock || 5 },
                              }))
                            }
                          />
                          <span className="truncate font-semibold text-brand-dark">
                            {st.name} ({st.code})
                            {st.manager_name ? ` · ${st.manager_name}` : ''}
                          </span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          disabled={!cfg.assigned}
                          value={cfg.stock}
                          onChange={(e) =>
                            setStoreAllocs((prev) => ({
                              ...prev,
                              [st.id]: { ...cfg, stock: Number(e.target.value) },
                            }))
                          }
                          className="w-16 px-2 py-1 border border-brand-slate/25 rounded-lg text-center text-xs font-bold bg-white disabled:opacity-40"
                          title="Số lượng tồn ban đầu tại cơ sở"
                        />
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Footer */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-brand-slate/15">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 border border-brand-slate/25 rounded-xl text-xs font-semibold text-brand-dark hover:bg-brand-light transition"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving || uploadingMedia}
                className="px-5 py-2.5 bg-brand-dark hover:bg-brand-navy text-brand-accent text-xs font-extrabold rounded-xl transition disabled:opacity-50"
              >
                {saving
                  ? 'Đang lưu...'
                  : mode === 'create'
                  ? 'Thêm Sản Phẩm Vào Kho'
                  : 'Lưu Thay Đổi Sản Phẩm'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
