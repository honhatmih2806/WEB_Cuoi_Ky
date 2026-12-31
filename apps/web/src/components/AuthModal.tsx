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
  initialMode?: 'login' | 'register';
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
}

type AuthMode = 'login' | 'register' | 'otp' | 'forgot' | 'reset';

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, initialMode = 'login', onClose, onSuccess }) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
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

  // Sync mode when opening and reset state whenever closed so users never get stuck in OTP/reset mode.
  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError('');
      setInfo('');
      return;
    }
    setMode(initialMode);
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
  }, [isOpen, initialMode]);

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
        const phoneCheck = validateVietnamesePhone(phone);
        if (!phoneCheck.valid) {
          throw new Error(phoneCheck.error || 'Số điện thoại không hợp lệ');
        }
        const response = await registerUser(email, password, name, phone.trim());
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
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-brand-dark/60 backdrop-blur-sm px-4" onMouseDown={onClose}>
      <section className="w-full max-w-lg rounded-2xl bg-white border border-brand-slate/20 overflow-hidden shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between bg-brand-dark text-white px-7 py-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand-accent">UteTechStore</p>
            <h2 className="mt-1 text-2xl font-bold text-white">{titleMap[mode]}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-3xl leading-none text-brand-light/70 hover:text-white"
            aria-label="Đóng"
          >
            ×
          </button>
        </div>

        <div className="p-7">
        <form onSubmit={submit} className="space-y-4">
          {mode === 'register' && (
            <>
              <input
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Họ và tên *"
                className="w-full rounded-xl border border-brand-slate/25 bg-brand-light px-4 py-3 text-base text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
              />
              <input
                required
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                placeholder="Số điện thoại 10 số * (VD: 0912345678)"
                className="w-full rounded-xl border border-brand-slate/25 bg-brand-light px-4 py-3 text-base font-mono text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
              />
              {phone.length > 0 && !validateVietnamesePhone(phone).valid && (
                <p className="text-sm text-rose-600 -mt-2">{validateVietnamesePhone(phone).error}</p>
              )}
              <p className="text-xs text-brand-slate -mt-1">
                Lưu ý: Mỗi email và mỗi số điện thoại chỉ được đăng ký 1 tài khoản duy nhất.
              </p>
            </>
          )}

          {(mode === 'login' || mode === 'register' || mode === 'otp') && (
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email *"
              className="w-full rounded-xl border border-brand-slate/25 bg-brand-light px-4 py-3 text-base text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none disabled:bg-brand-slate/10 disabled:text-brand-slate"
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
              className="w-full rounded-xl border border-brand-slate/25 bg-brand-light px-4 py-3 text-base text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
            />
          )}

          {mode === 'login' && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="text-sm font-medium text-brand-slate hover:text-brand-dark underline underline-offset-2"
              >
                Quên mật khẩu?
              </button>
            </div>
          )}

          {mode === 'forgot' && (
            <>
              <p className="text-sm text-brand-slate leading-relaxed">
                Nhập <strong className="text-brand-dark">tên tài khoản (username)</strong> hoặc <strong className="text-brand-dark">email</strong> đã đăng ký. Hệ thống sẽ gửi mã OTP 6 chữ số về email gắn với tài khoản đó.
              </p>
              <input
                required
                minLength={2}
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Tên tài khoản hoặc Email *"
                className="w-full rounded-xl border border-brand-slate/25 bg-brand-light px-4 py-3 text-base text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
              />
            </>
          )}

          {mode === 'reset' && (
            <>
              <div className="rounded-xl bg-brand-light border border-brand-slate/15 px-4 py-2.5 text-sm text-brand-slate">
                Tài khoản: <strong className="text-brand-dark">{identifier}</strong>
                {maskedEmail && (
                  <>
                    {' '}· OTP gửi về <strong className="text-brand-dark">{maskedEmail}</strong>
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
                className="w-full rounded-xl border border-brand-slate/25 bg-brand-light px-4 py-3 text-center font-mono text-lg text-brand-dark tracking-[0.4em] focus:bg-white focus:border-brand-accent focus:outline-none"
              />
              <input
                required
                minLength={8}
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mật khẩu mới (tối thiểu 8 ký tự) *"
                className="w-full rounded-xl border border-brand-slate/25 bg-brand-light px-4 py-3 text-base text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
              />
              <input
                required
                minLength={8}
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Nhập lại mật khẩu mới *"
                className="w-full rounded-xl border border-brand-slate/25 bg-brand-light px-4 py-3 text-base text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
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
              className="w-full rounded-xl border border-brand-slate/25 bg-brand-light px-4 py-3 text-center font-mono text-lg text-brand-dark tracking-[0.4em] focus:bg-white focus:border-brand-accent focus:outline-none"
            />
          )}

          {(mode === 'otp' || mode === 'reset') && devOtp && (
            <p className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-sm text-amber-800">
              Chế độ test (SMTP chưa cấu hình): Mã OTP của bạn là <strong className="font-mono">{devOtp}</strong>.
            </p>
          )}

          {info && (
            <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-800">
              {info}
            </p>
          )}
          {error && (
            <p className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
              {error}
            </p>
          )}

          <button
            disabled={busy}
            className="w-full rounded-xl bg-brand-accent hover:bg-brand-accentHover py-3.5 text-base font-bold text-brand-dark transition shadow-sm disabled:opacity-50"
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
          <div className="mt-5 flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={() => switchMode(mode === 'reset' ? 'forgot' : 'login')}
              className="text-brand-slate hover:text-brand-dark underline"
            >
              {mode === 'reset' ? '← Nhập lại tài khoản' : '← Quay lại đăng nhập'}
            </button>
            <button
              type="button"
              disabled={resending || cooldown > 0}
              onClick={handleResendOtp}
              className="font-semibold text-brand-dark hover:text-brand-accent hover:underline disabled:text-brand-slate/40 disabled:no-underline"
            >
              {resending ? 'Đang gửi…' : cooldown > 0 ? `Gửi lại OTP (${cooldown}s)` : 'Gửi lại mã OTP'}
            </button>
          </div>
        ) : mode === 'forgot' ? (
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="mt-5 w-full text-sm text-brand-slate hover:text-brand-dark underline"
          >
            ← Quay lại đăng nhập
          </button>
        ) : (
          <button
            type="button"
            onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
            className="mt-5 w-full text-sm font-medium text-brand-slate hover:text-brand-dark underline"
          >
            {mode === 'login' ? 'Chưa có tài khoản? Đăng ký ngay' : 'Đã có tài khoản? Quay lại đăng nhập'}
          </button>
        )}
        </div>
      </section>
    </div>
  );
};
