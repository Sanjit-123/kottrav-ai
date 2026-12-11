import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useLanguage } from '../../utils/i18n';

export const KPICard: React.FC<{
  title: string;
  value: string | number;
  subtitle?: string;
  badge?: string;
  icon?: React.ReactNode;
  accent?: 'primary' | 'success' | 'warning' | 'danger';
  to?: string;
}> = ({ title, value, subtitle, badge, icon, accent = 'primary', to }) => {
  const { t } = useLanguage();

  const accentStyles = {
    primary: {
      dot: 'bg-[#8E2485]',
      icon: 'text-[#8E2485]',
      pill: 'bg-[#F7EDF6] text-[#7D1E75] border-[#EAD3E7]',
    },
    success: {
      dot: 'bg-[#249A57]',
      icon: 'text-[#249A57]',
      pill: 'bg-[#EEF9F3] text-[#1E7E47] border-[#CEEBD9]',
    },
    warning: {
      dot: 'bg-[#C8811A]',
      icon: 'text-[#C8811A]',
      pill: 'bg-[#FEF7E8] text-[#9A600D] border-[#F3DFB4]',
    },
    danger: {
      dot: 'bg-[#C94D4D]',
      icon: 'text-[#C94D4D]',
      pill: 'bg-[#FDF1F1] text-[#A93535] border-[#F1CACA]',
    },
  }[accent];

  const inner = (
    <div
      className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-xl border border-[#E6DCE4] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(34,25,33,0.04)] transition-all ${
        to
          ? 'hover:border-[#8E2485]/40 hover:shadow-[0_4px_14px_rgba(42,31,41,0.06)]'
          : 'hover:border-[#D9CAD6]'
      }`}
    >
      {/* Top label & status row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${accentStyles.dot}`} />
          <p className="truncate text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6B5E6A]">
            {t(title)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {badge && (
            <span
              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${accentStyles.pill}`}
            >
              {badge}
            </span>
          )}
          {icon && (
            <span className={`flex h-6 w-6 items-center justify-center rounded-md bg-[#FAF7F9] ${accentStyles.icon}`}>
              {React.isValidElement(icon)
                ? React.cloneElement(icon as React.ReactElement<any>, { className: 'h-3.5 w-3.5' })
                : icon}
            </span>
          )}
        </div>
      </div>

      {/* Metric figure */}
      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <p className="truncate text-[23px] font-bold leading-none tracking-[-0.025em] text-[#221921] tabular-nums">
          {value}
        </p>
        {to && (
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#9B8B99] opacity-0 transition-opacity group-hover:opacity-100" />
        )}
      </div>

      {/* Consistent footer bar so every card shares exact visual baseline */}
      <div className="mt-3 flex min-h-[20px] items-center justify-between border-t border-[#F3EDF2] pt-2">
        <p className="truncate text-[11px] font-medium text-[#7B6E7A]">
          {subtitle ? t(subtitle) : t('Live ERP telemetry')}
        </p>
      </div>
    </div>
  );

  if (to) {
    return (
      <Link to={to} className="block h-full focus:outline-none">
        {inner}
      </Link>
    );
  }

  return inner;
};
