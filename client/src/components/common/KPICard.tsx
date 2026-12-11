import React from 'react';
import { Card } from '../ui/Card';
import { useLanguage } from '../../utils/i18n';

export const KPICard: React.FC<{
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  accent?: 'primary' | 'success' | 'warning' | 'danger';
}> = ({ title, value, subtitle, icon, accent = 'primary' }) => {
  const { t } = useLanguage();
  const accentColors = {
    primary: 'border-[#E8DCE6] bg-[#FAF7F2] text-[#8E2485]',
    success: 'border-[#D5ECDF] bg-[#F2FAF5] text-[#249A57]',
    warning: 'border-[#F3E2C1] bg-[#FEF9EE] text-[#C8811A]',
    danger: 'border-[#F3D2D2] bg-[#FDF4F4] text-[#C94D4D]',
  };

  return (
    <Card className="px-4 py-3.5 transition-shadow hover:shadow-[0_2px_6px_rgba(42,31,41,0.06)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.03em] text-[#746773]">{t(title)}</p>
          <p className="mt-1.5 text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#2A1F29] tabular-nums">
            {value}
          </p>
          {subtitle && <p className="mt-1 truncate text-[11px] text-[#746773]">{subtitle}</p>}
        </div>
        {icon && (
          <div className={`shrink-0 rounded-md border p-2 ${accentColors[accent]}`}>{icon}</div>
        )}
      </div>
    </Card>
  );
};
