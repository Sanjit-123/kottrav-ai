import React from 'react';
import { AlertCircle, Inbox, Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { useLanguage } from '../../utils/i18n';

export const LoadingState: React.FC<{ message?: string }> = ({
  message = 'Loading live ERP data...',
}) => {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <Loader2 className="h-7 w-7 animate-spin text-[#8E2485]" />
      <p className="mt-3 text-sm text-[#746773]">{t(message)}</p>
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#EAE1E8] bg-white px-6 py-12 text-center">
      <div className="rounded-full bg-[#FAF7F2] p-3 text-[#746773]">
        <Inbox className="h-6 w-6" />
      </div>
      <h4 className="mt-3 text-sm font-semibold text-[#2A1F29]">{t(title)}</h4>
      <p className="mt-1 max-w-sm text-xs text-[#746773]">{t(description)}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => {
  const { isTa, t } = useLanguage();
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-[#F1CACA] bg-[#FBEDED] px-6 py-10 text-center">
      <AlertCircle className="h-7 w-7 text-[#C94D4D]" />
      <h4 className="mt-2 text-sm font-semibold text-[#C94D4D]">
        {isTa ? 'தரவை ஏற்ற முடியவில்லை' : 'Unable to load data'}
      </h4>
      <p className="mt-1 text-xs text-[#746773]">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-4">
          {t('Retry')}
        </Button>
      )}
    </div>
  );
};
