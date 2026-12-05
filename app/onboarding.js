// first run on a fresh install: create an Agent OS folder when the user has none, report what the Mac has granted,
// and open the right System Settings pane. The wizard in the window drives these; settings.onboarded ends it
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { savedBrain } from './brainDetect.js';
import { SUGGEST_SYSTEM, parseSuggestion, plan, readSetup, rerunSetup, suggestPrompt, writeStarter } from './starter.js';

const PANES = {
  microphone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  audio: 'x-apple.systempreferences:com.apple.preference.security?Privacy_AudioCapture',
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  calendar: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars',
};

// the plain starter, for a folder created without the interview: core and the Personal add-ons
export function createVault(dir, name = 'My memory') {
  writeStarter(dir, plan({ name, answers: {} }));
  return dir;
}

export const defaultVaultDir = () => path.join(homedir(), 'Documents', 'Quorum');

// refuse: why a folder may not be used (the development copy and the installed app's folders, cli/devGuard.mjs), or null
export function registerOnboarding({ ipcMain, settings, saveSettings, inspectBrain, connect, refuse = () => null, systemPreferences, shell, helperAsk, axTrusted, pickDir, claudeStatus, modelStatus, log, hadSettings = false, runText = null, hasModel = () => false, owner = () => '', about = () => '', afterSetup = () => {}, frequent = () => [] }) {
  // an install that already has settings is not a first run; mark it so the flag stays stable
  if (hadSettings && !settings.onboarded) { settings.onboarded = 'existing'; saveSettings(); }
  const within = (ms, p, fallback) => Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))]);
  // each permission answers on its own clock, so one slow check cannot turn the others into "unknown"
  const permissions = async () => {
    const [accessibility, calendar] = await Promise.all([
      // the helper is the process that reads the meeting chat, so its trust is the one that counts; Electron's own answer is the fallback
      within(3000, axTrusted(), null).then((t) => (t == null ? systemPreferences.isTrustedAccessibilityClient(false) : t) ? 'granted' : 'not-determined'),
      within(3000, helperAsk('calStatus').then((r) => r?.status ?? 'unknown'), 'unknown').catch(() => 'unknown'),
    ]);
    // system audio has no Electron query; the helper reports it when capture starts
    return { microphone: systemPreferences.getMediaAccessStatus('microphone'), audio: 'unknown', accessibility, calendar };
  };
  // status answers at once so the window knows whether to show the wizard; the slow checks come separately
  ipcMain.handle('onboarding-status', () => ({ firstRun: !settings.onboarded, defaultVaultDir: defaultVaultDir() }));
  // the permissions alone, for the wizard's poll after Allow; no Claude Code run and no model probe each time
  ipcMain.handle('onboarding-permissions', async () => ({ permissions: await permissions() }));
  ipcMain.handle('onboarding-checks', async () => ({
    permissions: await permissions(),
    claude: await within(15000, claudeStatus().catch(() => ({ installed: false })), { installed: false, pending: true }),
    model: await within(4000, modelStatus().catch(() => null), null),
  }));
  // with interview answers the folder is shaped around the person (starter.js); without them it is the plain starter
  ipcMain.handle('onboarding-create-vault', (_e, dir, name, answers = null) => {
    const target = String(dir || defaultVaultDir());
    // before any file is written
    const no = refuse(target);
    if (no) throw new Error(no);
    const title = String(name || 'My memory');
    const p = plan({ name: title, answers: answers && typeof answers === 'object' ? answers : {} });
    writeStarter(target, p);
    log('created Agent OS', target, 'template', p.answers.template, 'packs', p.packs.join(','));
    // the folder Quorum just built is the Agent OS and its notes folder, whatever holds it
    const b = connect(inspectBrain(target, { root: target, vault: target }));
    settings.brainMade = 'quorum';
    // every folder Quorum built a brain in stays listed after a disconnect, so Delete my data never removes one (dataReset.js)
    settings.brainsMade = [...new Set([...(Array.isArray(settings.brainsMade) ? settings.brainsMade : []), path.resolve(target)])];
    saveSettings();
    afterSetup(null);
    return { ...b, made: 'quorum' };
  });
  // prefill for the interview from the person's own model source; nothing when none is chosen, and a slow or odd
  // answer is just no prefill
  // one model call per app run: concurrent askers share it and later askers get the same answer
  let suggesting = null;
  // the people met most often lately come with it, from the meeting notes already on this Mac
  ipcMain.handle('onboarding-setup-suggest', async () => {
    let often = [];
    try { often = frequent(); } catch {}
    if (!runText || !hasModel()) return { available: false, frequent: often };
    return { ...(await suggestOnce()), frequent: often };
  });
  const suggestOnce = () => {
    suggesting ??= (async () => {
      try {
        const out = await within(40000, runText(suggestPrompt({ owner: owner(), about: about() }), SUGGEST_SYSTEM), null);
        return { available: true, suggestion: out == null ? null : parseSuggestion(out) };
      } catch (e) {
        log('setup suggestion failed', e?.message || e);
        return { available: true, suggestion: null };
      }
    })();
    return suggesting;
  };
  // the saved answers of a Quorum-built folder, and the interview again on the connected folder
  ipcMain.handle('setup-read', () => (settings.brainRoot && !refuse(settings.brainRoot) ? readSetup(settings.brainRoot) : null));
  ipcMain.handle('setup-rerun', (_e, answers) => {
    if (!settings.brainRoot || !existsSync(settings.brainRoot)) throw new Error('No memory system is connected');
    const no = refuse(settings.brainRoot) ?? (settings.vaultPath ? refuse(settings.vaultPath) : null);
    if (no) throw new Error(no);
    const prev = readSetup(settings.brainRoot);
    const name = prev?.name || savedBrain(settings)?.name || 'My memory';
    const r = rerunSetup(settings.brainRoot, { name, answers: answers ?? {} });
    log('setup re-run', settings.brainRoot, r.written.length, 'new,', r.updated.length, 'updated,', r.removed.length, 'removed,', r.kept.length, 'kept');
    if (settings.brainMade === 'quorum') afterSetup(r);
    return { ...savedBrain(settings), made: settings.brainMade ?? null, written: r.written, updated: r.updated, removed: r.removed, kept: r.kept };
  });
  ipcMain.handle('onboarding-open-permission', (_e, which) => { if (PANES[which]) shell.openExternal(PANES[which]); });
  // where a new Agent OS goes: a folder the user picks or creates in the dialog; null when they cancel
  ipcMain.handle('onboarding-pick-dir', () => pickDir());
  ipcMain.handle('onboarding-request-microphone', () => systemPreferences.askForMediaAccess('microphone'));
  ipcMain.handle('onboarding-done', () => { settings.onboarded = new Date().toISOString(); saveSettings(); return true; });
}
