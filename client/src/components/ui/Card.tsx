import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { useLanguage } from '../../utils/i18n';

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div
    className={twMerge(
      clsx(
        'rounded-lg border border-[#E6DCE4] bg-white shadow-[0_1px_2px_rgba(42,31,41,0.04),0_1px_3px_rgba(42,31,41,0.02)]',
        className
      )
    )}
  >
    {children}
  </div>
);

export const CardHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, action, className }) => {
  const { t } = useLanguage();
  return (
    <div
      className={twMerge(
        clsx(
          'flex flex-wrap items-center justify-between gap-3 border-b border-[#EDE5EC] px-5 py-3.5',
          className
        )
      )}
    >
      <div>
        <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[#2A1F29]">{t(title)}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-[#746773]">{t(subtitle)}</p>}
      </div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  );
};

export const CardBody: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div className={twMerge(clsx('p-5', className))}>{children}</div>
);
