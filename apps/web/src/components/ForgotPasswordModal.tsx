'use client';

import React, { FormEvent, useEffect, useState } from 'react';
import { confirmPasswordReset, requestPasswordReset } from '../services/api';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  initialIdentifier?: string;
  onClose: () => void;
  onResetSuccess?: (email: string) => void;
}

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  isOpen,
  initialIdentifier = '',
  onClose,
  onResetSuccess,
}) => {
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setStep('request');
      setIdentifier(initialIdentifier);
      setMaskedEmail('');
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setDevOtp('');
      setInfo('');
      setError('');
      setCooldown(0);
    }
  }, [isOpen, initialIdentifier]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => (c <= 1 ? 0 : c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  if (!isOpen) return null;

  const handleRequestOtp = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!identifier.trim() || busy) return;
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await requestPasswordReset(identifier);
      setMaskedEmail(res.masked_email);
      setDevOtp(res.dev_otp || '');
      setInfo(res.message);
      setStep('reset');
      setCooldown(30);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi mã OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp với mật khẩu mới');
      return;
    }
    setBusy(true);
    try {
      const res = await confirmPasswordReset(identifier, otp, newPassword);
      if (onResetSuccess) onResetSuccess(res.email);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đặt lại mật khẩu');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-brand-dark/60 backdrop-blur-sm px-4" onMouseDown={onClose}>
      <section className="w-full max-w-md rounded-2xl bg-white border border-brand-slate/20 overflow-hidden shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between bg-brand-dark text-white px-6 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-brand-accent">UteTechStore</p>
            <h2 className="mt-0.5 text-lg font-bold text-white">
              {step === 'request' ? 'Quên mật khẩu' : 'Xác thực OTP & Đặt mật khẩu mới'}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="text-2xl leading-none text-brand-light/70 hover:text-white" aria-label="Đóng">
            ×
          </button>
        </div>

        <div className="p-6">
        {step === 'request' ? (
          <form onSubmit={handleRequestOtp} className="space-y-3 text-xs">
            <p className="text-brand-slate leading-relaxed">
              Nhập <strong className="text-brand-dark">tên tài khoản (username)</strong> hoặc <strong className="text-brand-dark">email</strong>. Mã OTP 6 số sẽ được gửi tới email của tài khoản đó.
            </p>
            <input
              required
              minLength={2}
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="VD: manager_td hoặc manager.td@utetechstore.com"
              className="w-full rounded-lg border border-brand-slate/25 bg-brand-light px-3 py-2.5 text-sm text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
            />
            {error && <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-red-700">{error}</p>}
            <button disabled={busy} className="w-full rounded-lg bg-brand-accent hover:bg-brand-accentHover py-2.5 text-xs font-bold text-brand-dark transition disabled:opacity-50">
              {busy ? 'Đang gửi mã OTP…' : 'Gửi mã OTP đặt lại mật khẩu'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleConfirmReset} className="space-y-3 text-xs">
            <div className="rounded-lg bg-brand-light border border-brand-slate/15 px-3 py-2 text-brand-slate">
              Tài khoản: <strong className="text-brand-dark">{identifier}</strong> · Email nhận OTP: <strong className="text-brand-dark">{maskedEmail}</strong>
            </div>
            <input
              required
              minLength={6}
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Nhập mã OTP 6 số *"
              className="w-full rounded-lg border border-brand-slate/25 bg-brand-light px-3 py-2.5 text-center font-mono text-base text-brand-dark tracking-[0.35em] focus:bg-white focus:border-brand-accent focus:outline-none"
            />
            <input
              required
              minLength={8}
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mật khẩu mới (tối thiểu 8 ký tự) *"
              className="w-full rounded-lg border border-brand-slate/25 bg-brand-light px-3 py-2.5 text-sm text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
            />
            <input
              required
              minLength={8}
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Xác nhận mật khẩu mới *"
              className="w-full rounded-lg border border-brand-slate/25 bg-brand-light px-3 py-2.5 text-sm text-brand-dark focus:bg-white focus:border-brand-accent focus:outline-none"
            />
            {devOtp && (
              <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-800">
                OTP test: <strong className="font-mono">{devOtp}</strong>
              </p>
            )}
            {info && <p className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-emerald-800">{info}</p>}
            {error && <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-red-700">{error}</p>}
            <button disabled={busy} className="w-full rounded-lg bg-brand-accent hover:bg-brand-accentHover py-2.5 text-xs font-bold text-brand-dark transition disabled:opacity-50">
              {busy ? 'Đang cập nhật…' : 'Xác nhận đổi mật khẩu'}
            </button>
            <div className="flex items-center justify-between pt-1">
              <button type="button" onClick={() => setStep('request')} className="text-brand-slate hover:text-brand-dark underline">
                ← Nhập lại tài khoản
              </button>
              <button
                type="button"
                disabled={busy || cooldown > 0}
                onClick={() => handleRequestOtp()}
                className="font-semibold text-brand-dark hover:text-brand-accent hover:underline disabled:text-brand-slate/40 disabled:no-underline"
              >
                {cooldown > 0 ? `Gửi lại OTP (${cooldown}s)` : 'Gửi lại mã OTP'}
              </button>
            </div>
          </form>
        )}
        </div>
      </section>
    </div>
  );
};
