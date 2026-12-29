'use client';

import React from 'react';

export const ORDER_STATUS_META: Record<string, { label: string; step: number; badgeClass: string }> = {
  PENDING: {
    label: 'Chờ xác nhận',
    step: 1,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  PROCESSING: {
    label: 'Đang đóng gói',
    step: 2,
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  SHIPPED: {
    label: 'Đang giao hàng',
    step: 3,
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  DELIVERED: {
    label: 'Đã giao thành công',
    step: 4,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  CANCELLED: {
    label: 'Đã hủy đơn',
    step: 0,
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  RETURN_REQUESTED: {
    label: 'Yêu cầu trả hàng - Hoàn tiền',
    step: 4,
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  RETURNED: {
    label: 'Đã trả hàng - Hoàn tiền',
    step: 0,
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
  },
};

export function getOrderStatusMeta(status: string) {
  return (
    ORDER_STATUS_META[(status || '').toUpperCase()] || {
      label: status,
      step: 1,
      badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
    }
  );
}

interface Props {
  status: string;
  cancelledAt?: string | null;
  cancelReason?: string | null;
}

const STEPS = [
  { num: 1, label: '1. Chờ xác nhận' },
  { num: 2, label: '2. Đóng gói seal' },
  { num: 3, label: '3. Đang giao hàng' },
  { num: 4, label: '4. Hoàn tất' },
];

export const OrderStatusProgress: React.FC<Props> = ({ status, cancelledAt, cancelReason }) => {
  const normalized = (status || '').toUpperCase();
  if (normalized === 'CANCELLED') {
    return (
      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-0.5">
        <div className="font-bold">Đơn hàng đã bị hủy — Tồn kho đã được hoàn trả về chi nhánh</div>
        {cancelledAt && <div className="text-[11px] text-rose-700">Thời gian hủy: {cancelledAt}</div>}
        {cancelReason && <div className="text-[11px] text-rose-700">Lý do: {cancelReason}</div>}
      </div>
    );
  }

  if (normalized === 'RETURNED' || normalized === 'RETURN_REQUESTED') {
    return (
      <div className="p-3 rounded-lg bg-orange-50 border border-orange-200 text-xs text-orange-900 space-y-0.5">
        <div className="font-bold">
          {normalized === 'RETURNED'
            ? 'Đơn hàng đã được Trả hàng & Hoàn tiền thành công'
            : 'Đang chờ cửa hàng xử lý yêu cầu Trả hàng - Hoàn tiền'}
        </div>
        {cancelReason && <div className="text-[11px] text-orange-800">Lý do: {cancelReason}</div>}
      </div>
    );
  }

  const currentStep = getOrderStatusMeta(normalized).step;

  return (
    <div className="grid grid-cols-4 gap-1.5 text-center py-2 border-y border-brand-slate/15 text-[10px]">
      {STEPS.map((s) => {
        const active = s.num <= currentStep;
        return (
          <div
            key={s.num}
            className={`pt-1.5 border-t-2 transition-colors ${
              active ? 'font-bold text-brand-dark border-brand-accent' : 'font-medium text-brand-slate/50 border-brand-slate/20'
            }`}
          >
            {s.label}
          </div>
        );
      })}
    </div>
  );
};
