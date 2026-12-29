'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Trash2, Upload, X } from 'lucide-react';
import { deleteMyAvatar, uploadMyAvatar } from '../services/api';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';
const API_ORIGIN = API_BASE.replace(/\/api\/v1\/?$/, '');

export function resolveAvatarUrl(avatarUrl?: string | null): string | null {
  if (!avatarUrl || !avatarUrl.trim()) return null;
  if (/^https?:\/\//i.test(avatarUrl) || avatarUrl.startsWith('data:') || avatarUrl.startsWith('blob:')) {
    return avatarUrl;
  }
  return `${API_ORIGIN}${avatarUrl.startsWith('/') ? '' : '/'}${avatarUrl}`;
}

export function getInitials(name?: string | null): string {
  const clean = (name || '').trim();
  if (!clean) return 'U';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface UserAvatarProps {
  name?: string | null;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-7 h-7 text-[10px]',
  md: 'w-9 h-9 text-xs',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  avatarUrl,
  size = 'sm',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);
  const resolved = resolveAvatarUrl(avatarUrl);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  if (resolved && !imgError) {
    return (
      <img
        src={resolved}
        alt={name || 'Ảnh đại diện'}
        onError={() => setImgError(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover border border-brand-accent/50 bg-brand-light shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      className={`${SIZE_CLASSES[size]} rounded-full bg-brand-navy text-brand-accent border border-brand-accent/40 font-extrabold inline-flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      {getInitials(name)}
    </span>
  );
};

interface AvatarUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentAvatarUrl?: string | null;
  fullName?: string | null;
  role?: string | null;
  token?: string;
  onUpdated: (newAvatarUrl: string | null) => void;
}

export const AvatarUploadModal: React.FC<AvatarUploadModalProps> = ({
  isOpen,
  onClose,
  currentAvatarUrl,
  fullName,
  role,
  token,
  onUpdated,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setSelectedFile(null);
      setPreviewUrl(null);
      setError('');
      setBusy(false);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
      setError('Chỉ hỗ trợ ảnh định dạng JPG, PNG, WEBP hoặc GIF.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Dung lượng ảnh tối đa 5MB. Vui lòng chọn ảnh nhẹ hơn.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      setError('Vui lòng chọn ảnh từ máy tính trước khi lưu.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await uploadMyAvatar(selectedFile, token);
      onUpdated(res.avatar_url);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Tải lên ảnh đại diện thất bại');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    setBusy(true);
    setError('');
    try {
      await deleteMyAvatar(token);
      onUpdated(null);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Không thể gỡ ảnh đại diện');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-brand-dark/60 backdrop-blur-sm flex items-center justify-center p-4"
      onMouseDown={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Cập nhật ảnh đại diện"
    >
      <div
        className="bg-white rounded-2xl border border-brand-slate/20 w-full max-w-md overflow-hidden shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-brand-dark text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-brand-accent" />
            <div>
              <h3 className="text-sm font-bold text-white">Cập Nhật Ảnh Đại Diện</h3>
              <p className="text-[11px] text-brand-light/75">
                {fullName || 'Tài khoản'} {role ? `· ${role}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-brand-navy text-brand-light/75 hover:text-white"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-xs">
          {/* Live Circular Preview */}
          <div className="flex flex-col items-center gap-3">
            <UserAvatar
              name={fullName}
              avatarUrl={previewUrl || currentAvatarUrl}
              size="xl"
              className="ring-4 ring-brand-light shadow-md"
            />
            <div className="text-center">
              <p className="font-bold text-brand-dark">{fullName || 'Người dùng'}</p>
              <p className="text-[11px] text-brand-slate mt-0.5">
                Hỗ trợ JPG, PNG, WEBP, GIF · Tối đa 5MB
              </p>
            </div>
          </div>

          {/* File Input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-3 px-4 rounded-xl border-2 border-dashed border-brand-slate/30 hover:border-brand-accent bg-brand-light/60 hover:bg-brand-light text-brand-dark font-semibold transition flex items-center justify-center gap-2"
          >
            <Upload className="w-4 h-4 text-brand-accent" />
            <span>{selectedFile ? `Đã chọn: ${selectedFile.name}` : 'Chọn ảnh từ máy tính...'}</span>
          </button>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-slate/10">
            {currentAvatarUrl ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleRemove}
                className="px-3 py-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Gỡ ảnh
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-brand-slate/25 text-brand-slate hover:bg-brand-light font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busy || !selectedFile}
                onClick={handleUpload}
                className="px-4 py-2 rounded-lg bg-brand-dark hover:bg-brand-navy text-white font-bold disabled:opacity-45"
              >
                {busy ? 'Đang lưu...' : 'Lưu ảnh đại diện'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
