import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Star } from 'lucide-react';

interface Props {
  stats?: any;
  compact?: boolean;
}

const MVPCard: React.FC<Props> = ({ stats, compact }) => {
  const { t } = useLanguage();
  if (!stats?.mvp_name) return null;

  const rating = typeof stats.mvp_rating === 'number' ? stats.mvp_rating.toFixed(1) : null;

  if (compact) {
    return (
      <div className="flex items-center gap-2 text-[11px]">
        <Star className="w-3 h-3 text-yellow-500 flex-shrink-0" />
        <span className="text-muted-foreground">{t('نجم المباراة', 'MOTM')}:</span>
        <span className="font-bold truncate" dir="auto">{stats.mvp_name}</span>
        {rating && <span className="ms-auto text-[10px] font-black text-primary tabular-nums bg-primary/10 px-1.5 py-0.5 rounded">{rating}</span>}
      </div>
    );
  }

  return (
    <div className="/10 /5 border border-primary/30 rounded-md p-4 shadow-card">
      <div className="flex items-center gap-3">
        <div className="w-14 h-14 rounded-md from-yellow-400 to-amber-500 flex items-center justify-center flex-shrink-0 shadow-elevated">
          <Star className="w-7 h-7 text-ink fill-white" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold text-primary uppercase tracking-wider">{t('نجم المباراة', 'Player of the Match')}</p>
          <p className="text-lg font-black truncate" dir="auto">{stats.mvp_name}</p>
          {stats.mvp_stat && (
            <p className="text-xs text-muted-foreground truncate" dir="auto">{stats.mvp_stat}</p>
          )}
        </div>
        {rating && (
          <div className="text-center flex-shrink-0">
            <div className="text-2xl font-black text-primary tabular-nums leading-none">{rating}</div>
            <div className="text-[9px] text-muted-foreground uppercase mt-0.5">{t('تقييم', 'Rating')}</div>
          </div>
        )}
      </div>
    </div>
  );
};

export default MVPCard;
