import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

interface Props {
  stats?: any;
  nameA: string;
  nameB: string;
}

const MomentumBar: React.FC<Props> = ({ stats, nameA, nameB }) => {
  const { t } = useLanguage();
  const ma = stats?.momentum_a;
  const mb = stats?.momentum_b;
  const wa = stats?.win_prob_a;
  const wb = stats?.win_prob_b;
  const wd = stats?.win_prob_draw;

  const hasMomentum = typeof ma === 'number' && typeof mb === 'number';
  const hasWinProb = typeof wa === 'number' && typeof wb === 'number';

  if (!hasMomentum && !hasWinProb) return null;

  return (
    <div className="bg-card rounded-md p-4 border border-border shadow-card space-y-3">
      {hasMomentum && (
        <div>
          <div className="flex items-center justify-between text-[10px] font-bold text-muted-foreground uppercase tracking-wide mb-1.5">
            <span>{t('الأفضلية الآن', 'Momentum')}</span>
            <span className="text-primary">{ma > mb ? nameA : mb > ma ? nameB : t('متعادل', 'Even')}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tabular-nums w-8">{ma}%</span>
            <div className="flex-1 h-2.5 bg-muted rounded-full overflow-hidden flex">
              <div className="to-primary-glow" style={{ width: `${ma}%` }} />
              <div className="to-yellow-400" style={{ width: `${mb}%` }} />
            </div>
            <span className="text-xs font-bold tabular-nums w-8 text-end">{mb}%</span>
          </div>
        </div>
      )}
      {hasWinProb && (
        <div>
          <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wide mb-1.5">{t('احتمال الفوز', 'Win probability')}</div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-primary/10 rounded-lg py-1.5">
              <div className="text-base font-black text-primary tabular-nums">{wa}%</div>
              <div className="text-[9px] text-muted-foreground truncate" dir="auto">{nameA}</div>
            </div>
            {typeof wd === 'number' && (
              <div className="bg-muted/60 rounded-lg py-1.5">
                <div className="text-base font-black tabular-nums">{wd}%</div>
                <div className="text-[9px] text-muted-foreground">{t('تعادل', 'Draw')}</div>
              </div>
            )}
            <div className={`${typeof wd !== 'number' ? 'col-start-3' : ''} bg-court/10 rounded-lg py-1.5`}>
              <div className="text-base font-black text-ink tabular-nums">{wb}%</div>
              <div className="text-[9px] text-muted-foreground truncate" dir="auto">{nameB}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MomentumBar;
