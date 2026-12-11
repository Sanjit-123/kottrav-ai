import React from 'react';
import { X } from 'lucide-react';

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, subtitle, children, maxWidth = 'max-w-xl' }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A1F29]/45 p-4 backdrop-blur-[2px] overflow-y-auto">
      <div
        className={`w-full ${maxWidth} rounded-lg border border-[#E6DCE4] bg-white shadow-[0_20px_50px_rgba(42,31,41,0.18)] my-8`}
      >
        <div className="flex items-start justify-between border-b border-[#EDE5EC] px-5 py-4">
          <div>
            <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[#2A1F29]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-[#746773]">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-[#746773] transition-colors hover:bg-[#FAF7F2] hover:text-[#2A1F29]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 max-h-[78vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};
