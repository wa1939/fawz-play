import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useLanguage } from '@/contexts/LanguageContext';
import BottomNav from '@/components/BottomNav';
import FreeAgentMarketplace from '@/components/player/FreeAgentMarketplace';
import { ChevronLeft } from 'lucide-react';
import { bilingual } from '@/lib/format';
import { fetchTournamentDetails, type QueryClient } from '@/features/tournament/api/queries';
import { tournamentKeys } from '@/features/tournament/api/queryKeys';
import { AsyncContent } from '@/features/tournament/presentation/AsyncContent';
import { useAuth } from '@/contexts/AuthContext';
import { fetchRegistrationState } from '@/features/tournament/api/registrationQueries';
import { getTournamentErrorMessageByCode } from '@/features/tournament/api/errors';
import { DivisionBadge } from '@/features/tournament/presentation/DivisionBadge';

const FreeAgentsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t, dir, lang } = useLanguage();
  const { user } = useAuth();
  const nav = useNavigate();

  const query = useQuery({
    queryKey: id ? tournamentKeys.tournament(id) : ['tournaments', 'missing'],
    enabled: !!id,
    queryFn: () => fetchTournamentDetails(supabase as unknown as QueryClient, id!),
  });
  const registration = useQuery({
    queryKey: id ? tournamentKeys.registration(id) : ['tournaments', 'missing', 'registration'],
    enabled: !!id && !!user && query.data?.sport?.key === 'football',
    queryFn: () => fetchRegistrationState(supabase, id!),
  });
  return <AsyncContent loading={query.isLoading} error={query.error} data={query.data} onRetry={() => query.refetch()} emptyView={<p className="p-8 text-center">{t('البطولة غير موجودة', 'Tournament not found')}</p>}>
  {(tournament) => (
    <div className="min-h-screen bg-background pb-24" dir={dir}>
      <div className="px-4 safe-top pb-3 flex items-center gap-3">
        <button onClick={() => nav(`/tournaments/${id}`)} className="p-2 -ms-2 rounded-full bg-foreground/5">
          <ChevronLeft className={`w-5 h-5 ${dir === 'rtl' ? 'rotate-180' : ''}`} />
        </button>
        <div>
          <p className="text-xs text-muted-foreground">{bilingual(tournament.name_ar, tournament.name_en, lang)}</p>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold">{t('اللاعبون الأحرار', 'Free agents')}</h1><DivisionBadge division={tournament.gender_division} lang={lang} /></div>
        </div>
      </div>
      <div className="px-4">
        {tournament.sport?.key !== 'football' ? <p className="rounded-md border bg-card p-4 text-sm text-muted-foreground">{t('سوق اللاعبين متاح لكرة القدم فقط.', 'The player market is available only for Football.')}</p> : !user ? <p className="rounded-md border bg-card p-4 text-sm text-muted-foreground">{t('سجّل الدخول لعرض سوق اللاعبين.', 'Sign in to view the player market.')}</p> : registration.isLoading ? <p className="rounded-md border bg-card p-4 text-sm text-muted-foreground">{t('جارٍ التحقق من الأهلية...', 'Checking eligibility...')}</p> : registration.error ? <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm">{t('تعذر التحقق من أهلية السوق.', 'Could not verify market eligibility.')}</p> : registration.data?.allowedActions.includes('view_market') ? <FreeAgentMarketplace tournamentId={id!} sport={tournament.sport} /> : <p className="rounded-md border bg-card p-4 text-sm text-muted-foreground">{registration.data?.primaryBlockingCode ? getTournamentErrorMessageByCode(registration.data.primaryBlockingCode, lang) : t('سوق اللاعبين غير متاح لهذه البطولة.', 'The player market is not available for this tournament.')}</p>}
      </div>
      <BottomNav />
    </div>
  )}
  </AsyncContent>;
};

export default FreeAgentsPage;
