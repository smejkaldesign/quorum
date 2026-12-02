// Meeting sources: the tools that already record someone's meetings. One manifest per source; the Sources page lists
// them all and each note a source writes carries `source: <id>` and `source_id: <the meeting's id there>`, which is
// what every method dedupes on (first save wins). docs/specs/meeting-sources.md.
export const SOURCES = [
  {
    id: 'granola',
    name: 'Granola',
    kind: 'mcp',
    url: 'https://mcp.granola.ai/mcp',
    folder: 'granola',
    description: 'Notes and summaries from your Granola meetings, kept in sync while Quorum runs.',
    methods: ['connect', 'folder'],
    extras: ['transcripts'],
    recommended: 'connect',
    why: 'Keeps syncing and uses no model tokens.',
    adapter: 'granola',
  },
  {
    // no direct connection in the Local edition: Quorum Cloud imports Zoom through the relay (ee/platforms.js); here the
    // person's own agent does, through the Zoom MCP it already has, soon after each Zoom call on the calendar ends
    id: 'zoom',
    name: 'Zoom',
    kind: 'mcp',
    url: 'https://mcp.zoom.us/mcp',
    // Zoom serves its MCP from regional hosts too (mcp-us.zoom.us, mcp-eu.zoom.us and others)
    hostPattern: '^mcp(-[a-z]+)?\\.zoom\\.us$',
    folder: 'zoom',
    description: 'Your Zoom My Notes and AI Companion summaries, filed soon after each call through your own agent.',
    methods: ['agent'],
    extras: ['transcripts'],
    recommended: 'agent',
    why: 'Your agent already has Zoom connected, so Quorum needs no Zoom sign-in of its own.',
    // what the agent lists and reads; Zoom names many notes generically, so the calendar gives each its title
    lists: 'your Zoom My Notes (the notes you and Zoom AI Companion took in each meeting)',
    reads: 'its AI Companion summary and your own notes',
    calls: 'zoom',
    adapter: null,
  },
];

export const BY_ID = Object.fromEntries(SOURCES.map((s) => [s.id, s]));
// what the renderer gets: everything but the adapter name
export const publicManifest = ({ adapter, ...rest }) => rest;
