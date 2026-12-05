import type { SetupPack, SetupTemplate } from './src/quorum';
export type PackInfo = { name: string; desc: string; always?: boolean; version: number; areas: string[]; routines: string[]; confidential?: string[] };
export const PACKS: Record<'core' | SetupPack, PackInfo>;
export const ADDONS: SetupPack[];
export const TEMPLATES: Record<SetupTemplate, { name: string; desc: string; packs: SetupPack[] }>;
export function routinesOf(packs: string[]): string[];
