'use client';

import React, { FormEvent, useState } from 'react';
import { AuthUser, loginUser } from '../services/api';

interface Props { isOpen: boolean; onClose: () => void; onSuccess: (user: AuthUser) => void; }

export const LoginModal: React.FC<Props> = ({ isOpen, onClose, onSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  if (!isOpen) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setLoading(true);
    try { onSuccess(await loginUser(email, password)); setEmail(''); setPassword(''); }
    catch (err) { setError(err instanceof Error ? err.message : 'Đăng nhập thất bại'); }
    finally { setLoading(false); }
  };

  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 px-4" onMouseDown={onClose}>
    <section className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
      <div className="mb-6 flex items-start justify-between"><div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-gray-400">UteTechStore</p><h2 className="mt-1 text-2xl font-bold text-gray-950">Đăng nhập tài khoản</h2></div><button onClick={onClose} className="text-2xl leading-none text-gray-400 hover:text-gray-950" aria-label="Đóng">×</button></div>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium text-gray-700">Email<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-950" placeholder="you@company.com" /></label>
        <label className="block text-sm font-medium text-gray-700">Mật khẩu<input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-950" placeholder="Nhập mật khẩu" /></label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button disabled={loading} className="w-full rounded-lg bg-gray-950 py-3 text-sm font-semibold text-white transition hover:bg-black disabled:opacity-50">{loading ? 'Đang xác thực…' : 'Đăng nhập'}</button>
      </form>
      <p className="mt-5 text-center text-xs text-gray-500">Tài khoản mới mặc định có quyền USER. Quyền quản trị được cấp riêng.</p>
    </section>
  </div>;
};
