import type { SetupAnswers, SetupInput, SetupPack, SetupTemplate } from './quorum';
import { ADDONS, PACKS, TEMPLATES } from '../agentPacks.js';
import { Segmented, Toggle } from './controls';
import { IconCheck } from './icons';

// the setup interview: a template, the add-ons it presets (agentPacks.js) and a few short answers that shape a
// Quorum-built Agent OS. Shared by onboarding (first creation) and Settings, Memory (run again). Lists are typed as
// comma-separated text and split on save
const TEMPLATE_IDS: SetupTemplate[] = ['personal', 'founder', 'team-lead'];
export const TEMPLATE_INFO = TEMPLATE_IDS.map((id) => ({ id, name: TEMPLATES[id].name, desc: TEMPLATES[id].desc }));

export type SetupDraft = { template: SetupTemplate; role: string; goals: string; projects: string; people: string; organize: 'areas' | 'plain'; packs: SetupPack[]; autoPeople: boolean };
export const emptyDraft = (): SetupDraft => ({ template: 'personal', role: '', goals: '', projects: '', people: '', organize: 'areas', packs: [...TEMPLATES.personal.packs], autoPeople: true });
export const draftFrom = (a: Partial<SetupAnswers> | null | undefined): SetupDraft => {
  const template = a?.template ?? 'personal';
  return {
    template, role: a?.role ?? '', goals: a?.goals ?? '', projects: (a?.projects ?? []).join(', '), people: (a?.people ?? []).join(', '), organize: a?.organize === 'plain' ? 'plain' : 'areas',
    packs: Array.isArray(a?.packs) ? a.packs : [...TEMPLATES[template].packs], autoPeople: a?.autoPeople !== false,
  };
};
// the main process parses the lists (starter.js normalizeAnswers), so the renderer sends the typed text as is
export const answersFrom = (d: SetupDraft): SetupInput => ({ template: d.template, role: d.role, goals: d.goals, projects: d.projects, people: d.people, organize: d.organize, packs: d.packs, autoPeople: d.autoPeople });
export const draftIsEmpty = (d: SetupDraft) => !d.role.trim() && !d.goals.trim() && !d.projects.trim() && !d.people.trim();

export function SetupForm({ draft, onChange, note, lockOrganize = false }: { draft: SetupDraft; onChange: (d: SetupDraft) => void; note?: string | null; lockOrganize?: boolean }) {
  const set = <K extends keyof SetupDraft>(k: K, v: SetupDraft[K]) => onChange({ ...draft, [k]: v });
  return (
    <div className="setup-form">
      {note && <p className="setup-note">{note}</p>}
      <div className="setup-tiles" role="radiogroup" aria-label="Template">
        {TEMPLATE_INFO.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={draft.template === t.id} className={`onb-tile setup-tile ${draft.template === t.id ? 'on' : ''}`} onClick={() => { if (t.id !== draft.template) onChange({ ...draft, template: t.id, packs: [...TEMPLATES[t.id].packs] }); }}>
            <span><strong>{t.name}</strong><em>{t.desc}</em></span>
          </button>
        ))}
      </div>
      <label className="set-field wide onb-field"><span className="onb-label">Your role</span><input value={draft.role} placeholder="Product designer at a small studio" onChange={(e) => set('role', e.target.value)} /></label>
      <label className="set-field wide onb-field"><span className="onb-label">Working toward</span><input value={draft.goals} placeholder="Ship the first version this quarter" onChange={(e) => set('goals', e.target.value)} /></label>
      <label className="set-field wide onb-field"><span className="onb-label">Projects</span><input value={draft.projects} placeholder="Names, separated by commas" onChange={(e) => set('projects', e.target.value)} /></label>
      <label className="set-field wide onb-field"><span className="onb-label">People</span><input value={draft.people} placeholder="Who you work with, separated by commas" onChange={(e) => set('people', e.target.value)} /></label>
      <div className="setup-addons-head"><span className="onb-label">Add-ons</span><span className="setup-example">Always included: inbox, daily notes, people, projects, knowledge, meetings and session logs, with routines to start the day, capture, recall, sort the inbox, prep and follow up meetings, and save a session. Pick any number of add-ons.</span></div>
      <div className="setup-addons" role="group" aria-label="Add-ons">
        {ADDONS.map((id) => {
          const on = draft.packs.includes(id);
          return (
            <button key={id} type="button" role="checkbox" aria-checked={on} className={`onb-tile setup-tile setup-addon ${on ? 'on' : ''}`}
              onClick={() => set('packs', on ? draft.packs.filter((x) => x !== id) : [...draft.packs, id])}>
              <span className="setup-check" aria-hidden="true">{on && <IconCheck width={12} height={12} />}</span>
              <span><strong>{PACKS[id].name}</strong><em>{PACKS[id].desc}</em></span>
            </button>
          );
        })}
      </div>
      <div className="onb-row setup-auto">
        <span className="setup-auto-text"><strong>Notes for people you meet often</strong><em id="setup-auto-desc">Quorum adds a note for anyone in three or more of your meetings in the last two months.</em></span>
        <Toggle on={draft.autoPeople} onChange={(v) => set('autoPeople', v)} label="Notes for people you meet often" />
      </div>
      <div className="onb-row setup-organize">
        <span className="onb-label">Folders</span>
        <Segmented kind="radio" inline label="Folder names" disabled={lockOrganize} value={draft.organize} onChange={(v) => set('organize', v)}
          options={[{ id: 'areas', label: 'Numbered areas' }, { id: 'plain', label: 'Plain names' }]} />
        <code className="setup-example">{lockOrganize ? 'kept as the folder was built' : draft.organize === 'areas' ? '02-people/, 03-projects/' : 'people/, projects/'}</code>
      </div>
      <p className="setup-privacy">Each project and person gets a note, the routines go in <code>.claude/skills/</code>, and the answers are written into the folder's CLAUDE.md and <code>.quorum/setup.json</code> on this Mac. Quorum updates the routines and READMEs it wrote when you have not edited them; an add-on you turn off removes only its files you never changed. The prefill asks your chosen model source once, with your name and profile line.</p>
    </div>
  );
}
