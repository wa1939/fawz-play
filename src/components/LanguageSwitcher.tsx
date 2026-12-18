import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Globe } from 'lucide-react';

const LanguageSwitcher: React.FC<{ variant?: 'light' | 'dark' }> = ({ variant = 'light' }) => {
  const { lang, toggleLanguage } = useLanguage();

  return (
    <button
      onClick={toggleLanguage}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all ${ variant === 'light' ? 'bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/20 backdrop-blur-sm' : 'bg-foreground/5 text-foreground hover:bg-foreground/10' }`}
    >
      <Globe className="w-4 h-4" />
      <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
    </button>
  );
};

export default LanguageSwitcher;
