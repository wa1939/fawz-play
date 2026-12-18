import type { ReactNode } from "react";
import { AlertCircle, LockKeyhole, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TournamentError, toTournamentError } from "../api/errors";

type Props<T> = {
  loading: boolean;
  error?: unknown;
  data: T | undefined | null;
  isEmpty?: (data: T) => boolean;
  loadingView?: ReactNode;
  emptyView?: ReactNode;
  onRetry?: () => void;
  children: (data: T) => ReactNode;
};

export function AsyncContent<T>({ loading, error, data, isEmpty, loadingView, emptyView, onRetry, children }: Props<T>) {
  if (loading) return <div aria-busy="true">{loadingView ?? <div className="h-24 animate-pulse rounded-md bg-muted" />}</div>;
  if (error) {
    const normalized = error instanceof TournamentError ? error : toTournamentError(error);
    const forbidden = normalized.code === "FORBIDDEN" || normalized.code === "UNAUTHENTICATED";
    const notFound = normalized.code === "NOT_FOUND";
    return <div role="alert" className="rounded-md border border-border bg-card p-6 text-center">
      {forbidden ? <LockKeyhole className="mx-auto mb-2 h-6 w-6 text-muted-foreground" /> : notFound ? <SearchX className="mx-auto mb-2 h-6 w-6 text-muted-foreground" /> : <AlertCircle className="mx-auto mb-2 h-6 w-6 text-destructive" />}
      <p className="font-bold">{forbidden ? "You don’t have access to this content" : notFound ? "This item was not found" : "We couldn’t load this content"}</p>
      {!forbidden && !notFound && <p className="mt-1 text-sm text-muted-foreground">Please check your connection and try again.</p>}
      {onRetry && !forbidden && !notFound && <Button className="mt-4" variant="outline" onClick={onRetry}>Try again</Button>}
    </div>;
  }
  if (data == null) return emptyView ?? null;
  if (isEmpty?.(data)) return <>{emptyView ?? null}</>;
  return <>{children(data)}</>;
}
