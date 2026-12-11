import React from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../utils/i18n';

export const Breadcrumbs: React.FC<{
  items: { label: string; to?: string }[];
}> = ({ items }) => {
  const { t } = useLanguage();
  return (
    <nav className="mb-3 flex items-center gap-1.5 text-xs text-[#746773]">
      {items.map((item, idx) => (
        <React.Fragment key={idx}>
          {idx > 0 && <ChevronRight className="h-3.5 w-3.5" />}
          {item.to ? (
            <Link to={item.to} className="hover:text-[#8E2485]">
              {t(item.label)}
            </Link>
          ) : (
            <span className="font-medium text-[#2A1F29]">{t(item.label)}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
};
