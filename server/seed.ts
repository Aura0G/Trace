import type { Note, Project } from '../shared/types.js';

export interface TraceData {
  version: 1;
  projects: Project[];
  notes: Note[];
}

export function emptyData(): TraceData {
  return { version: 1, projects: [], notes: [] };
}

/**
 * Fictional demo data for first run. No real repositories, secrets or
 * machine-specific paths — every project and ticket below is made up.
 */
export function seedData(nowMs: number = Date.now()): TraceData {
  const iso = (minutesAgo: number): string => new Date(nowMs - minutesAgo * 60_000).toISOString();
  const DAY = 1440;

  const projects: Project[] = [
    {
      id: 'prj_harborline',
      name: 'Harborline',
      description: 'Nightly statement export service. CSV and PDF statements are generated from a billing queue.',
      repository: 'harbor-internal/harborline',
      archived: false,
      archivedAt: null,
      createdAt: iso(22 * DAY),
      updatedAt: iso(34),
    },
    {
      id: 'prj_kestrel',
      name: 'Kestrel Cache',
      description: 'Offline-first cache layer for the field mobile client.',
      repository: 'harbor-internal/kestrel-cache',
      archived: false,
      archivedAt: null,
      createdAt: iso(15 * DAY),
      updatedAt: iso(300),
    },
    {
      id: 'prj_tally',
      name: 'Tally Legacy',
      description: 'Retired invoicing prototype. Kept for reference only; replaced by Harborline.',
      repository: 'harbor-internal/tally-legacy',
      archived: true,
      archivedAt: iso(10 * DAY),
      createdAt: iso(60 * DAY),
      updatedAt: iso(10 * DAY),
    },
  ];

  const notes: Note[] = [
    {
      id: 'nte_harbor_stream',
      projectId: 'prj_harborline',
      title: 'Statement rows are streamed, never buffered',
      body:
        'Nightly statement exports used to build every row in memory, which put the worker close to its 512 MB ceiling on months with heavy usage.\n\nDecision: the export job now pipes rows straight into the CSV and PDF writers through a transform stream. Peak memory stays flat no matter how many rows the night produces.\n\nTrade-off we accepted: a failed run leaves a partial file on disk, so the job writes to a `.part` file and only renames it when the stream finishes.',
      type: 'decision',
      branch: 'feat/streaming-export',
      ticket: 'HARB-482',
      filePath: 'src/export/csvWriter.ts',
      url: null,
      nextAction: null,
      createdAt: iso(2.2 * DAY),
      updatedAt: iso(34),
    },
    {
      id: 'nte_harbor_backpressure',
      projectId: 'prj_harborline',
      title: 'Nightly export stalled after ~12k rows',
      body:
        'Symptom: the export worker finished 12,000 rows in a few seconds and then sat idle with nothing in the logs.\n\nCause: after the switch to streams, `write()` returned `false` and the loop kept pushing rows anyway. The buffer grew while the PDF writer waited, and the promise that should have resumed the loop was never awaited.\n\nFix: await `once(writer, "drain")` whenever `write()` returns `false`. Reproduced before the fix with `npm run export:fixture -- --rows 25000`; that run now completes in about 40 seconds.\n\nFor next time: the stall looks like a database hang, but the query has already finished. Check worker memory and stream backpressure first.',
      type: 'debugging',
      branch: 'fix/export-backpressure',
      ticket: 'HARB-497',
      filePath: 'src/export/csvWriter.ts',
      url: null,
      nextAction: null,
      createdAt: iso(6 * 60),
      updatedAt: iso(190),
    },
    {
      id: 'nte_harbor_fixture',
      projectId: 'prj_harborline',
      title: 'Export fixture without real statements',
      body:
        'Local exports run against a synthetic statement table, so nobody needs customer data in a dev environment.\n\nSteps:\n1. `make fixture-db` creates `var/fixture.sqlite` with 500 synthetic statement rows.\n2. `EXPORT_FIXTURE_DB=var/fixture.sqlite npm run export:fixture` runs one export against it.\n3. Add `--rows 25000` when testing memory behaviour or backpressure.\n\nThe generator is deterministic, so row counts and totals stay the same between runs.',
      type: 'setup',
      branch: 'main',
      ticket: null,
      filePath: 'scripts/fixture-db.ts',
      url: 'https://docs.example.com/harborline/fixtures',
      nextAction: null,
      createdAt: iso(2 * DAY),
      updatedAt: iso(25 * 60),
    },
    {
      id: 'nte_harbor_retries',
      projectId: 'prj_harborline',
      title: 'Retry policy for failed statement emails',
      body:
        'Three customers reported late statements last month after the delivery job retried silently for two days.\n\nThe delivery queue now counts attempts, but we never agreed on a rule for when to stop. Whatever we pick has to match what support tells customers.',
      type: 'follow-up',
      branch: 'chore/inbox-retries',
      ticket: 'HARB-509',
      filePath: null,
      url: null,
      nextAction:
        "Decide whether failed statement emails stop after the third attempt, then write the rule into the delivery README before Friday's release.",
      createdAt: iso(4 * DAY),
      updatedAt: iso(2 * DAY),
    },
    {
      id: 'nte_kestrel_keys',
      projectId: 'prj_kestrel',
      title: 'Cache invalidation uses versioned keys, not deletes',
      body:
        'Deleting entries in IndexedDB during an update froze the field app whenever the cache held more than a few thousand records.\n\nDecision: every cache key now carries a schema version (`v3:...`). A deploy bumps the version and old entries are pruned lazily in the background, so startup never blocks on invalidation.\n\nCost: storage can briefly hold two versions of the same data. The background prune is good enough for typical installs.',
      type: 'decision',
      branch: 'main',
      ticket: 'KES-112',
      filePath: 'packages/cache/src/keys.ts',
      url: null,
      nextAction: null,
      createdAt: iso(3 * DAY),
      updatedAt: iso(300),
    },
    {
      id: 'nte_kestrel_stale',
      projectId: 'prj_kestrel',
      title: 'Stale sync banner after offline queue flush',
      body:
        'After a long offline stretch the app kept showing the amber sync banner even though the queue had flushed.\n\nThe burst of requests at reconnect meant the banner subscribed to queue events before the flush finished, and the final `idle` event fired before the subscription existed.\n\nFix: derive the banner from queue state (`queue.pendingCount`) instead of listening for edge events. Confirmed with two clients sharing one relay and one of them offline for 20 minutes.',
      type: 'debugging',
      branch: 'fix/sync-banner',
      ticket: 'KES-118',
      filePath: 'packages/sync/src/banner.ts',
      url: null,
      nextAction: null,
      createdAt: iso(5 * DAY),
      updatedAt: iso(26 * 60),
    },
    {
      id: 'nte_kestrel_compaction',
      projectId: 'prj_kestrel',
      title: 'Queue compaction for long offline stretches',
      body:
        'Field devices can be offline for days. The queue stores every mutation and nothing decides when to merge them.\n\nBefore writing compaction code, measure it. Two clients sharing one relay can simulate the long offline case by stopping the relay overnight.',
      type: 'follow-up',
      branch: 'feat/queue-compaction',
      ticket: 'KES-121',
      filePath: 'packages/sync/src/queue.ts',
      url: null,
      nextAction: 'Measure queue size after 48 hours offline; add compaction only if it exceeds 10 MB.',
      createdAt: iso(6 * DAY),
      updatedAt: iso(3.5 * DAY),
    },
    {
      id: 'nte_kestrel_relay',
      projectId: 'prj_kestrel',
      title: 'Run two clients against one relay',
      body:
        'Reproductions that need two clients start from one local relay process.\n\n1. `npm run relay:dev -- --port 7317`\n2. `npm run client:dev -- --profile a --relay http://127.0.0.1:7317`\n3. `npm run client:dev -- --profile b --relay http://127.0.0.1:7317`\n\nEach profile keeps its own cache, which is what makes offline and reconnect bugs reproducible on one machine.',
      type: 'setup',
      branch: 'main',
      ticket: null,
      filePath: 'tools/relay-dev.ts',
      url: 'https://docs.example.com/kestrel/relay',
      nextAction: null,
      createdAt: iso(8 * DAY),
      updatedAt: iso(4.5 * DAY),
    },
    {
      id: 'nte_tally_pdf',
      projectId: 'prj_tally',
      title: 'Prototype stayed on the old PDF library',
      body:
        'The invoicing prototype kept the original PDF library because the replacement changed page-break behaviour on multi-page invoices.\n\nThis project is retired: Harborline owns statement output now. Left here as background for why the PDF writer in Harborline has its own page-break tests.',
      type: 'decision',
      branch: 'legacy',
      ticket: null,
      filePath: 'pdf/render.ts',
      url: null,
      nextAction: null,
      createdAt: iso(45 * DAY),
      updatedAt: iso(40 * DAY),
    },
    {
      id: 'nte_tally_numbering',
      projectId: 'prj_tally',
      title: 'Invoice numbering restarted after the 2024 migration',
      body:
        'When the prototype data was migrated in 2024 the sequence was reset, so a handful of numbers appear twice across old and new rows.\n\nIf anyone reconciles historical invoices, treat the migration date as the boundary rather than looking for a gap in the sequence.',
      type: 'debugging',
      branch: 'legacy',
      ticket: null,
      filePath: 'db/migrations/0007_sequence.ts',
      url: null,
      nextAction: null,
      createdAt: iso(46 * DAY),
      updatedAt: iso(41 * DAY),
    },
  ];

  return { version: 1, projects, notes };
}
