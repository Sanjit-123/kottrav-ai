import React from 'react';
import { clsx } from 'clsx';
import { useLanguage } from '../../utils/i18n';

const STATUS_STYLES: Record<string, { badge: string; dot: string }> = {
  approved: { badge: 'bg-[#F0F9F4] text-[#1E7E48] border-[#CBEAD7]', dot: 'bg-[#249A57]' },
  completed: { badge: 'bg-[#F0F9F4] text-[#1E7E48] border-[#CBEAD7]', dot: 'bg-[#249A57]' },
  delivered: { badge: 'bg-[#F0F9F4] text-[#1E7E48] border-[#CBEAD7]', dot: 'bg-[#249A57]' },
  paid: { badge: 'bg-[#F0F9F4] text-[#1E7E48] border-[#CBEAD7]', dot: 'bg-[#249A57]' },
  passed: { badge: 'bg-[#F0F9F4] text-[#1E7E48] border-[#CBEAD7]', dot: 'bg-[#249A57]' },
  reserved: { badge: 'bg-[#F0F9F4] text-[#1E7E48] border-[#CBEAD7]', dot: 'bg-[#249A57]' },
  available: { badge: 'bg-[#F0F9F4] text-[#1E7E48] border-[#CBEAD7]', dot: 'bg-[#249A57]' },
  active: { badge: 'bg-[#F0F9F4] text-[#1E7E48] border-[#CBEAD7]', dot: 'bg-[#249A57]' },
  sufficient: { badge: 'bg-[#F0F9F4] text-[#1E7E48] border-[#CBEAD7]', dot: 'bg-[#249A57]' },
  verified: { badge: 'bg-[#F0F9F4] text-[#1E7E48] border-[#CBEAD7]', dot: 'bg-[#249A57]' },

  confirmed: { badge: 'bg-[#FBF3FA] text-[#7A1E72] border-[#EAD0E8]', dot: 'bg-[#8E2485]' },
  in_production: { badge: 'bg-[#FBF3FA] text-[#7A1E72] border-[#EAD0E8]', dot: 'bg-[#8E2485]' },
  in_progress: { badge: 'bg-[#FBF3FA] text-[#7A1E72] border-[#EAD0E8]', dot: 'bg-[#8E2485]' },
  dispatched: { badge: 'bg-[#FBF3FA] text-[#7A1E72] border-[#EAD0E8]', dot: 'bg-[#8E2485]' },
  in_transit: { badge: 'bg-[#FBF3FA] text-[#7A1E72] border-[#EAD0E8]', dot: 'bg-[#8E2485]' },
  ready_for_dispatch: { badge: 'bg-[#FBF3FA] text-[#7A1E72] border-[#EAD0E8]', dot: 'bg-[#8E2485]' },
  allocated: { badge: 'bg-[#FBF3FA] text-[#7A1E72] border-[#EAD0E8]', dot: 'bg-[#8E2485]' },
  converted: { badge: 'bg-[#FBF3FA] text-[#7A1E72] border-[#EAD0E8]', dot: 'bg-[#8E2485]' },

  draft: { badge: 'bg-[#F6F3F5] text-[#5E525D] border-[#E4DBE2]', dot: 'bg-[#8E808C]' },
  pending: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  awaiting_materials: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  quality_check: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  pending_verification: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  partially_delivered: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  partially_paid: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  advance_paid: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  partial: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  partial_rework: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  rework_required: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  busy: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  shortage_approved: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },
  raised: { badge: 'bg-[#FEF8EC] text-[#9A6513] border-[#F3DFB8]', dot: 'bg-[#D99126]' },

  shortage: { badge: 'bg-[#FDF2F2] text-[#B33939] border-[#F3CCCC]', dot: 'bg-[#C94D4D]' },
  rejected: { badge: 'bg-[#FDF2F2] text-[#B33939] border-[#F3CCCC]', dot: 'bg-[#C94D4D]' },
  failed: { badge: 'bg-[#FDF2F2] text-[#B33939] border-[#F3CCCC]', dot: 'bg-[#C94D4D]' },
  cancelled: { badge: 'bg-[#FDF2F2] text-[#B33939] border-[#F3CCCC]', dot: 'bg-[#C94D4D]' },
  suspended: { badge: 'bg-[#FDF2F2] text-[#B33939] border-[#F3CCCC]', dot: 'bg-[#C94D4D]' },
  unavailable: { badge: 'bg-[#FDF2F2] text-[#B33939] border-[#F3CCCC]', dot: 'bg-[#C94D4D]' },
  unpaid: { badge: 'bg-[#FDF2F2] text-[#B33939] border-[#F3CCCC]', dot: 'bg-[#C94D4D]' },
  insufficient: { badge: 'bg-[#FDF2F2] text-[#B33939] border-[#F3CCCC]', dot: 'bg-[#C94D4D]' },
};

export const StatusBadge: React.FC<{ status: string; label?: string; className?: string }> = ({
  status,
  label,
  className,
}) => {
  const { isTa, t } = useLanguage();
  const key = (status || 'draft').toLowerCase();
  const style = STATUS_STYLES[key] || {
    badge: 'bg-[#F6F3F5] text-[#5E525D] border-[#E4DBE2]',
    dot: 'bg-[#8E808C]',
  };
  const rawText = label || status.replace(/_/g, ' ');
  const text = isTa ? t(label || key) !== (label || key) ? t(label || key) : t(rawText) : rawText;
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize whitespace-nowrap',
        style.badge,
        className
      )}
    >
      <span className={clsx('h-1.5 w-1.5 rounded-full shrink-0', style.dot)} />
      {text}
    </span>
  );
};
