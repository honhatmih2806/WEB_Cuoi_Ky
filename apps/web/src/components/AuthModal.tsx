'use client';

import React, { FormEvent, useEffect, useState } from 'react';
import {
  AuthUser,
  confirmPasswordReset,
  loginUser,
  registerUser,
  requestPasswordReset,
  resendOtp,
  verifyOtp,
} from '../services/api';
import { sanitizePhoneInput, validateVietnamesePhone } from '../services/validation';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
}

type AuthMode = 'login' | 'register' | 'otp' | 'forgot' | 'reset';

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');

  // Forgot / Reset Password states
  const [identifier, setIdentifier] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Reset modal state whenever closed so users never get stuck in OTP/reset mode.
  useEffect(() => {
    if (!isOpen) {
      setMode('login');
      setPassword('');
      setOtp('');
      setIdentifier('');
      setMaskedEmail('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
      setInfo('');
      setDevOtp('');
      setBusy(false);
      setResending(false);
      setCooldown(0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  if (!isOpen) return null;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError('');
    setInfo('');
    if (nextMode === 'forgot') {
      setIdentifier(email);
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setDevOtp('');
    } else if (nextMode !== 'otp' && nextMode !== 'reset') {
      setOtp('');
      setDevOtp('');
    }
  };

  const handleResendOtp = async () => {
    if (resending || cooldown > 0) return;
    setError('');
    setInfo('');
    setResending(true);
    try {
      if (mode === 'otp') {
        if (!email.trim()) return;
        const res = await resendOtp(email);
        setDevOtp(res.dev_otp || '');
        setInfo(
          res.email_sent
            ? `Đã gửi lại mã OTP tới ${res.email}. Vui lòng kiểm tra hộp thư (kể cả Spam).`
            : res.message
        );
      } else if (mode === 'reset') {
        if (!identifier.trim()) return;
        const res = await requestPasswordReset(identifier);
        setMaskedEmail(res.masked_email);
        setDevOtp(res.dev_otp || '');
        setInfo(res.message);
      }
      setCooldown(30);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi lại mã OTP');
    } finally {
      setResending(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);

    try {
      if (mode === 'login') {
        const user = await loginUser(email, password);
        onSuccess(user);
      } else if (mode === 'register') {
        const response = await registerUser(email, password, name, phone.trim() || undefined);
        setDevOtp(response.dev_otp || '');
        setInfo(
          response.email_sent
            ? `Mã OTP 6 số đã được gửi tới ${response.email}. Vui lòng kiểm tra hộp thư (kể cả mục Spam).`
            : 'SMTP chưa được cấu hình trên máy chủ. Bạn có thể dùng mã OTP test hiển thị bên dưới.'
        );
        setMode('otp');
        setCooldown(30);
      } else if (mode === 'otp') {
        const user = await verifyOtp(email, otp);
        onSuccess(user);
      } else if (mode === 'forgot') {
        const res = await requestPasswordReset(identifier);
        setMaskedEmail(res.masked_email);
        setDevOtp(res.dev_otp || '');
        setInfo(res.message);
        setOtp('');
        setMode('reset');
        setCooldown(30);
      } else if (mode === 'reset') {
        if (newPassword !== confirmPassword) {
          throw new Error('Mật khẩu xác nhận không khớp với mật khẩu mới');
        }
        const res = await confirmPasswordReset(identifier, otp, newPassword);
        setEmail(res.email);
        setPassword('');
        setOtp('');
        setNewPassword('');
        setConfirmPassword('');
        setDevOtp('');
        setMode('login');
        setInfo(res.message);
      }
    } catch (err: any) {
      if (err?.code === 'ERR_AUTH_UNVERIFIED') {
        setMode('otp');
        setError('Tài khoản chưa xác thực Email OTP. Hãy nhập mã OTP đã nhận hoặc bấm "Gửi lại mã OTP".');
      } else {
        setError(err instanceof Error ? err.message : 'Thao tác thất bại');
      }
    } finally {
      setBusy(false);
    }
  };

  const titleMap: Record<AuthMode, string> = {
    login: 'Đăng nhập',
    register: 'Tạo tài khoản',
    otp: 'Xác thực Email OTP',
    forgot: 'Quên mật khẩu',
    reset: 'Đặt lại mật khẩu',
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 px-4" onMouseDown={onClose}>
      <section className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-start justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400">UteTechStore</p>
            <h2 className="mt-1 text-2xl font-bold text-gray-950">{titleMap[mode]}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-2xl leading-none text-gray-400 hover:text-gray-950"
            aria-label="Đóng"
          >
            ×
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === 'register' && (
            <>
              <input
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Họ và tên *"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-gray-950 focus:outline-none"
              />
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                placeholder="Số điện thoại 10 số (tùy chọn, VD: 0912345678)"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm font-mono focus:border-gray-950 focus:outline-none"
              />
              {phone.length > 0 && !validateVietnamesePhone(phone).valid && (
                <p className="text-xs text-rose-600 -mt-2">{validateVietnamesePhone(phone).error}</p>
              )}
            </>
          )}

          {(mode === 'login' || mode === 'register' || mode === 'otp') && (
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email *"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-gray-950 focus:outline-none disabled:bg-gray-100 disabled:text-gray-500"
              disabled={mode === 'otp'}
            />
          )}

          {(mode === 'login' || mode === 'register') && (
            <input
              required
              minLength={mode === 'register' ? 8 : 1}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'Mật khẩu (tối thiểu 8 ký tự) *' : 'Mật khẩu *'}
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-gray-950 focus:outline-none"
            />
          )}

          {mode === 'login' && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="text-xs font-medium text-gray-600 hover:text-gray-950 underline underline-offset-2"
              >
                Quên mật khẩu?
              </button>
            </div>
          )}

          {mode === 'forgot' && (
            <>
              <p className="text-xs text-gray-600 leading-relaxed">
                Nhập <strong>tên tài khoản (username)</strong> hoặc <strong>email</strong> đã đăng ký. Hệ thống sẽ gửi mã OTP 6 chữ số về email gắn với tài khoản đó.
              </p>
              <input
                required
                minLength={2}
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Tên tài khoản hoặc Email *"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-gray-950 focus:outline-none"
              />
            </>
          )}

          {mode === 'reset' && (
            <>
              <div className="rounded-lg bg-gray-50 border border-gray-200 px-3 py-2 text-xs text-gray-700">
                Tài khoản: <strong>{identifier}</strong>
                {maskedEmail && (
                  <>
                    {' '}· OTP gửi về <strong>{maskedEmail}</strong>
                  </>
                )}
              </div>
              <input
                required
                minLength={6}
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="Nhập mã OTP 6 chữ số *"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-center font-mono text-base tracking-[0.35em] focus:border-gray-950 focus:outline-none"
              />
              <input
                required
                minLength={8}
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mật khẩu mới (tối thiểu 8 ký tự) *"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-gray-950 focus:outline-none"
              />
              <input
                required
                minLength={8}
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu mới *"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-gray-950 focus:outline-none"
              />
            </>
          )}

          {mode === 'otp' && (
            <input
              required
              minLength={6}
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Nhập mã OTP 6 chữ số"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-center font-mono text-base tracking-[0.35em] focus:border-gray-950 focus:outline-none"
            />
          )}

          {(mode === 'otp' || mode === 'reset') && devOtp && (
            <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
              Chế độ test (SMTP chưa cấu hình): Mã OTP của bạn là <strong className="font-mono">{devOtp}</strong>.
            </p>
          )}

          {info && (
            <p className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
              {info}
            </p>
          )}
          {error && (
            <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}

          <button
            disabled={busy}
            className="w-full rounded-lg bg-gray-950 py-3 text-sm font-semibold text-white transition hover:bg-black disabled:opacity-50"
          >
            {busy
              ? 'Đang xử lý…'
              : mode === 'otp'
              ? 'Xác thực OTP'
              : mode === 'forgot'
              ? 'Gửi mã OTP đặt lại mật khẩu'
              : mode === 'reset'
              ? 'Xác nhận đổi mật khẩu'
              : mode === 'login'
              ? 'Đăng nhập'
              : 'Đăng ký và gửi OTP'}
          </button>
        </form>

        {mode === 'otp' || mode === 'reset' ? (
          <div className="mt-4 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => switchMode(mode === 'reset' ? 'forgot' : 'login')}
              className="text-gray-500 hover:text-gray-950 underline"
            >
              {mode === 'reset' ? '← Nhập lại tài khoản' : '← Quay lại đăng nhập'}
            </button>
            <button
              type="button"
              disabled={resending || cooldown > 0}
              onClick={handleResendOtp}
              className="font-semibold text-gray-900 hover:underline disabled:text-gray-400 disabled:no-underline"
            >
              {resending ? 'Đang gửi…' : cooldown > 0 ? `Gửi lại OTP (${cooldown}s)` : 'Gửi lại mã OTP'}
            </button>
          </div>
        ) : mode === 'forgot' ? (
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="mt-4 w-full text-xs text-gray-500 hover:text-gray-950 underline"
          >
            ← Quay lại đăng nhập
          </button>
        ) : (
          <button
            type="button"
            onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
            className="mt-4 w-full text-xs text-gray-500 hover:text-gray-950 underline"
          >
            {mode === 'login' ? 'Chưa có tài khoản? Đăng ký ngay' : 'Đã có tài khoản? Quay lại đăng nhập'}
          </button>
        )}
      </section>
    </div>
  );
};
