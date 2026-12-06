import { describe, expect, it } from 'vitest';
import { canAdmin, flagHiddenPages, modeOf, resolvePage, voiceMode, workspacePages, TEAM_PAGES, WORKSPACE_PAGES } from '../src/settingsNav.ts';

describe('the Admin button', () => {
  it('shows for everyone in the Local edition', () => {
    for (const role of ['owner', 'admin', 'member', null, undefined]) expect(canAdmin('local', role)).toBe(true);
  });

  it('shows for everyone in Cloud too, members included, since it holds their own AI settings and Connectors', () => {
    for (const role of ['owner', 'admin', 'member', null, undefined]) expect(canAdmin('cloud', role)).toBe(true);
  });
});

describe('which nav shows', () => {
  it('follows from the page: workspace pages open the Admin nav, the rest the account nav', () => {
    for (const p of WORKSPACE_PAGES) expect(modeOf(p)).toBe('admin');
    for (const p of ['memory', 'meetings', 'voice']) expect(modeOf(p)).toBe('account');
    for (const p of ['developers', 'guardrails']) expect(modeOf(p)).toBe('admin');
    expect(modeOf('connectors')).toBe('account');
  });

  it('lists the top pages alone in the Local edition, in a Cloud build without a hosted account, and for a member', () => {
    expect(workspacePages('local', false)).toEqual(['general', 'notifications', 'developers', 'guardrails']);
    expect(workspacePages('local', true, true)).toEqual(['general', 'notifications', 'developers', 'guardrails']);
    expect(workspacePages('cloud', null)).toEqual(['general', 'notifications', 'developers', 'guardrails']);
    expect(workspacePages('cloud', false)).toEqual(['general', 'notifications', 'developers', 'guardrails']);
    expect(workspacePages('cloud', false, true)).toEqual(['general', 'notifications', 'developers', 'guardrails']);
    expect(workspacePages('cloud', true, true, 'member')).toEqual(['general', 'notifications', 'developers', 'guardrails']);
  });

  it('adds Teams and Billing once a Cloud build reached a hosted account, and the team pages only with a team on', () => {
    expect(workspacePages('cloud', true)).toEqual([...['general', 'notifications', 'developers', 'guardrails'], 'organization', 'teams', 'billing']);
    expect(workspacePages('cloud', true, false, 'admin')).toEqual([...['general', 'notifications', 'developers', 'guardrails'], 'organization', 'teams', 'billing']);
    expect(workspacePages('cloud', true, true, 'owner')).toEqual([...['general', 'notifications', 'developers', 'guardrails'], 'organization', 'teams', 'billing', 'knowledge', 'members', 'org-connectors', 'org-voice', 'org-guardrails']);
    for (const p of TEAM_PAGES) expect(workspacePages('cloud', true, false)).not.toContain(p);
  });

  it('lists no workspace pages while signed out of a hosted account', () => {
    expect(workspacePages('cloud', true, true, 'owner', false)).toEqual(['general', 'notifications', 'developers', 'guardrails']);
  });

  it('sends a remembered Organization or Teams page to General once signed out', () => {
    const listed = workspacePages('cloud', true, true, 'owner', false);
    expect(resolvePage('organization', true, listed)).toBe('general');
    expect(resolvePage('teams', true, listed)).toBe('general');
    expect(resolvePage('organization', true, workspacePages('cloud', true, false, 'owner'))).toBe('organization');
  });
});

describe('resolving a remembered page', () => {
  it('puts Notifications behind the Admin button', () => {
    expect(modeOf('notifications')).toBe('admin');
    expect(resolvePage('notifications', false)).toBe('memory');
    expect(resolvePage('notifications', true, ['general', 'notifications'])).toBe('notifications');
  });

  it('shows Voice typing with dictation on, the Dictionary with only listening on, and nothing with both off', () => {
    expect(voiceMode(true, true)).toBe('voice');
    expect(voiceMode(false, true)).toBe('dictionary');
    expect(voiceMode(false, false)).toBe(null);
    expect(flagHiddenPages('dictionary')).toEqual([]);
    expect(resolvePage('voice', true, undefined, flagHiddenPages(null))).toBe('memory');
    expect(resolvePage('voice', true, undefined, flagHiddenPages('dictionary'))).toBe('voice');
    expect(resolvePage('org-voice', true, undefined, flagHiddenPages(null))).toBe('org-voice');
  });

  it('hides the Guardrails page with the guardrails flag off and sends a remembered visit to General', () => {
    expect(flagHiddenPages('voice')).toEqual([]);
    expect(flagHiddenPages('voice', false)).toEqual(['guardrails', 'org-guardrails']);
    expect(flagHiddenPages(null, false)).toEqual(['voice', 'guardrails', 'org-guardrails']);
    expect(resolvePage('guardrails', true, undefined, flagHiddenPages('voice', false))).toBe('general');
    expect(resolvePage('guardrails', true, undefined, flagHiddenPages('voice', true))).toBe('guardrails');
    expect(resolvePage('org-guardrails', true, undefined, flagHiddenPages('voice', true, true))).toBe('org-guardrails');
  });

  it('keeps a page the current nav may show', () => {
    expect(resolvePage('org-voice', true)).toBe('org-voice');
    expect(resolvePage('meetings', false)).toBe('meetings');
    expect(resolvePage('billing', true, ['general', 'teams', 'billing'])).toBe('billing');
  });

  it('sends a member who remembered a workspace page back to Memory', () => {
    expect(resolvePage('general', false)).toBe('memory');
    expect(resolvePage('org-connectors', false)).toBe('memory');
  });

  it('lands a remembered team page on General once the team is off or the build stops listing it', () => {
    expect(resolvePage('members', true, ['general', 'teams', 'billing'])).toBe('general');
    expect(resolvePage('org-guardrails', true, ['general'])).toBe('general');
    expect(resolvePage('members', true, ['general', 'teams', 'billing', 'knowledge', 'members'])).toBe('members');
    expect(resolvePage('meetings', true, ['general'])).toBe('meetings');
    expect(resolvePage('connectors', true, ['general', 'notifications', 'developers', 'guardrails'])).toBe('connectors');
  });

  it('maps the retired Profile and Platform pages and anything unknown to Memory or Account', () => {
    expect(resolvePage('profile', true)).toBe('general');
    expect(resolvePage('preferences', true)).toBe('general');
    expect(resolvePage('calendar', true)).toBe('meetings');
    expect(resolvePage('platform', true)).toBe('memory');
    expect(resolvePage('nope', true)).toBe('memory');
    expect(WORKSPACE_PAGES).not.toContain('platform');
  });
});

describe('the guardrails flags', () => {
  it('hide the workspace Guardrails page unless custom rules are on, and the personal page with the main flag', () => {
    expect(flagHiddenPages('voice', true, false)).toEqual(['org-guardrails']);
    expect(flagHiddenPages('voice', true, true)).toEqual([]);
    expect(flagHiddenPages('voice', false, true)).toEqual(['guardrails', 'org-guardrails']);
    expect(resolvePage('org-guardrails', true, undefined, flagHiddenPages('voice', true, false))).toBe('general');
  });
});

describe('the workspaces gate', () => {
  it('leaves Billing as the only Cloud page while workspaces are off', async () => {
    const { workspacePages, TOP_ADMIN_PAGES } = await import('../src/settingsNav.ts');
    expect(workspacePages('cloud', true, true, 'owner', true, false)).toEqual([...TOP_ADMIN_PAGES, 'billing']);
    expect(workspacePages('cloud', true, true, 'owner', true, true)).toContain('organization');
  });
  it('leaves Billing as the only Cloud page on the free plan, with workspaces on', async () => {
    const { workspacePages, TOP_ADMIN_PAGES } = await import('../src/settingsNav.ts');
    expect(workspacePages('cloud', true, true, 'owner', true, true, false)).toEqual([...TOP_ADMIN_PAGES, 'billing']);
    expect(workspacePages('cloud', true, true, 'owner', true, true, true)).toContain('members');
  });
  it('reads a Cloud plan the same way main does', async () => {
    const { SERVICE_PLANS } = await import('../src/workspacesOn.ts');
    const { hasService } = await import('../ee/billing.js');
    for (const plan of ['free', 'paid', 'cloud', 'internal', 'other']) expect(SERVICE_PLANS.includes(plan)).toBe(hasService(plan));
  });
  it('hides the Knowledge tab while workspaces are off', async () => {
    const { mainTabs } = await import('../src/mainTabs.ts');
    const account = { signedIn: true, workspace: { id: 'w' } };
    expect(mainTabs('cloud', account, false)).toEqual(['home', 'memory']);
    expect(mainTabs('cloud', account, true)).toEqual(['home', 'memory', 'knowledge']);
  });
});
