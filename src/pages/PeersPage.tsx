import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Search, Trophy, Users } from 'lucide-react';

import BottomNav from '@/components/BottomNav';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/integrations/supabase/client';
import {
  collectActivatedUserIds,
  type DirectoryCursor,
  fetchPeerDirectoryPage,
  fetchVisibleParticipations,
  flattenDirectoryPages,
  nextDirectoryCursor,
} from '@/lib/directoryQueries';
import { metaFor } from '@/lib/sports';

const PAGE_SIZE = 60;

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timeout);
  }, [delayMs, value]);
  return debounced;
}

const PeersPage: React.FC = () => {
  const { t, dir } = useLanguage();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);

  const {
    data: directoryPages,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['peer_directory_page', debouncedSearch],
    initialPageParam: undefined as DirectoryCursor | undefined,
    queryFn: ({ pageParam }) => fetchPeerDirectoryPage(supabase, {
      search: debouncedSearch,
      cursor: pageParam,
    }),
    getNextPageParam: nextDirectoryCursor,
    enabled: Boolean(user),
  });

  const peers = useMemo(
    () => flattenDirectoryPages(directoryPages?.pages),
    [directoryPages],
  );
  const shown = useMemo(() => peers.slice(-PAGE_SIZE), [peers]);
  const visibleActivatedIds = useMemo(
    () => collectActivatedUserIds(shown),
    [shown],
  );

  const { data: visibleParticipations = [] } = useQuery({
    queryKey: ['peer_participations_visible', visibleActivatedIds],
    queryFn: () => fetchVisibleParticipations(supabase, visibleActivatedIds),
    enabled: visibleActivatedIds.length > 0,
  });

  const activitiesByUser = useMemo(() => {
    const map = new Map<string, unknown[]>();
    for (const participation of visibleParticipations) {
      const row = participation as { user_id?: string };
      if (!row.user_id) continue;
      const activities = map.get(row.user_id) ?? [];
      activities.push(participation);
      map.set(row.user_id, activities);
    }
    return map;
  }, [visibleParticipations]);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || !sentinelRef.current) return;
    const element = sentinelRef.current;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !isFetchingNextPage) {
        void fetchNextPage();
      }
    }, { rootMargin: '400px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  return (
    <div className="min-h-screen bg-background pb-24" dir={dir}>
      <div className="px-4 safe-top pb-2">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-md flex items-center justify-center">
            <Users className="w-5 h-5 text-ink" />
          </div>
          <div>
            <h1 className="text-xl font-bold">{t('اللاعبون', 'Peers')}</h1>
            <p className="text-xs text-muted-foreground">{peers.length} {t('لاعب', 'players')}</p>
          </div>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder={t('بحث...', 'Search...')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      <div className="px-4 space-y-2 mt-2">
        {isLoading && <p className="py-8 text-center text-sm text-muted-foreground">{t('جارٍ التحميل...', 'Loading...')}</p>}
        {isError && (
          <button type="button" className="w-full py-8 text-center text-sm text-destructive" onClick={() => void refetch()}>
            {t('تعذر تحميل اللاعبون. اضغط للمحاولة مجددًا.', 'Could not load peers. Tap to retry.')}
          </button>
        )}
        {!isLoading && !isError && peers.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">{t('لا توجد نتائج', 'No results')}</p>
        )}
        {shown.map((peer) => {
          const activities = peer.activated_user_id
            ? activitiesByUser.get(peer.activated_user_id) ?? []
            : [];
          return (
            <div key={peer.directory_id} className="bg-card rounded-md p-3 border border-border shadow-card">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <span className="text-sm font-bold text-primary">
                    {(peer.full_name_en || peer.full_name_ar || '?')[0].toUpperCase()}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {t(peer.full_name_ar || peer.full_name_en || '', peer.full_name_en || peer.full_name_ar || '')}
                  </p>
                  {activities.length > 0 && (
                    <div className="flex items-center gap-1 mt-1 flex-wrap">
                      <Trophy className="w-3 h-3 text-primary flex-shrink-0" />
                      <p className="text-[10px] text-muted-foreground truncate">
                        {activities.map((activity) => {
                          const row = activity as { tournament?: { sport?: { key?: string } } };
                          const meta = metaFor(row.tournament?.sport?.key);
                          return meta ? `${meta.emoji} ${t(meta.nameAr, meta.nameEn)}` : t('بطولة', 'Tournament');
                        }).join(' • ')}
                      </p>
                    </div>
                  )}
                </div>
                {activities.length > 0 && (
                  <span className="bg-primary/10 text-primary text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0">
                    {activities.length}
                  </span>
                )}
              </div>
            </div>
          );
        })}
        {hasNextPage && (
          <div ref={sentinelRef} className="h-10 flex items-center justify-center text-xs text-muted-foreground">
            {t('جارٍ التحميل...', 'Loading...')}
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  );
};

export default PeersPage;
