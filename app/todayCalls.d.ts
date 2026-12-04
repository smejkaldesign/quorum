import type { TodayCall } from './src/quorum';
export const SAME_CALL_MS: number;
export const WAIT_MS: number;
export function waitingCalls(args: { events?: { id?: string; title?: string; start: string; end: string; attendees?: { self?: boolean }[] }[]; filed?: { date?: string | null }[]; sources?: Record<string, { connected?: boolean } | undefined>; platformOf?: (e: unknown) => TodayCall['platform']; joinOf?: (e: unknown) => string | null; isSelf?: (a: { self?: boolean; email?: string }) => boolean; now?: number }): TodayCall[];
export const NONE_TIP: string;
export function waitingLine(call: Pick<TodayCall, 'state' | 'waitingOn'>): string;
