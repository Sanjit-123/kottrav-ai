import React from 'react';
import { clsx } from 'clsx';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}) => {
  const variants = {
    primary:
      'bg-[#8E2485] text-white border border-[#7D1D75] shadow-[0_1px_1px_rgba(42,31,41,0.12),inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-[#731B6B]',
    secondary:
      'bg-[#B07D4F] text-white border border-[#9B6B40] shadow-[0_1px_1px_rgba(42,31,41,0.1),inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-[#96673E]',
    outline:
      'bg-white text-[#2A1F29] border border-[#DED3DC] shadow-[0_1px_1px_rgba(42,31,41,0.03)] hover:bg-[#FAF7F2] hover:border-[#C9B7C6]',
    danger:
      'bg-[#C94D4D] text-white border border-[#B53D3D] shadow-[0_1px_1px_rgba(42,31,41,0.1),inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-[#B23E3E]',
    ghost:
      'bg-transparent text-[#4B3D49] border border-transparent hover:bg-[#F5EEF4] hover:text-[#2A1F29]',
  };

  const sizes = {
    sm: 'h-7 px-2.5 text-xs',
    md: 'h-9 px-3.5 text-[13px]',
    lg: 'h-10 px-4.5 text-sm',
  };

  return (
    <button
      className={clsx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium tracking-[-0.005em] transition-all duration-150 active:translate-y-[0.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8E2485]/30 focus-visible:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed disabled:active:translate-y-0 whitespace-nowrap',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
};
