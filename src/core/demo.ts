import type { DeepParents, RawTask } from './tasks';

let n = 0;
const t = (id: string, title: string, extra: Partial<RawTask> = {}): RawTask => ({
  id, title, position: String(n++).padStart(8, '0'), status: 'needsAction', ...extra,
});
const d = (ymd: string) => `${ymd}T00:00:00.000Z`;
const done = { status: 'completed' as const };

/** Sample tasks shown when no Google Client ID is set. */
export const demoTasks: RawTask[] = [
  t('elm', 'Elm St renovation', { notes: 'Kitchen and main bath reno for the Hendersons.' }),
  t('sw', 'Site walkthrough', { parent: 'elm', due: d('2026-12-08') }),
  t('fi', 'Framing inspection', { parent: 'elm', due: d('2026-12-08'), ...done }),
  t('pp', 'Progress photos for client', { parent: 'elm', due: d('2026-12-08') }),
  t('pl', 'Punch list review', { parent: 'elm', due: d('2026-12-09') }),
  t('ki', 'Kitchen', { parent: 'elm', ...done }),
  t('mb', 'Main bath', { parent: 'elm' }),
  t('kc', 'Kitchen cabinet order', { parent: 'elm', due: d('2026-12-11') }),
  t('ms', 'Measure openings', { parent: 'elm', ...done }),
  t('po', 'Place order', { parent: 'elm', due: d('2026-12-11') }),
  t('er', 'Book electrical rough-in', { parent: 'elm', due: d('2027-01-30') }),
  t('oak', 'Oak Ave addition'),
  t('dr', 'Final drawings', { parent: 'oak', due: d('2027-02-20') }),
  t('bp', 'Building permit', { parent: 'oak', due: d('2027-03-14') }),
  t('adm', 'Office admin'),
  t('rq', 'Send revised quote to Patel', { parent: 'adm', due: d('2026-12-08') }),
  t('dw', 'Approve drywall invoice', { parent: 'adm', due: d('2026-12-09'), ...done }),
  t('tm', 'Team meeting agenda', { parent: 'adm', due: d('2026-12-09') }),
  t('cw', 'Call window supplier'),
  t('tx', 'Quarterly taxes', { due: d('2027-01-15') }),
  t('tr', 'Truck maintenance'),
  t('ha', 'Hire apprentice', { due: d('2027-02-02') }),
  t('wr', 'Website refresh'),
  t('old', 'Order dumpster', done),
];

/** Deeper nesting kept by CloudNein (Google holds these one level down). */
export const demoDeepParents: DeepParents = {
  fi: 'sw', pp: 'sw', pl: 'sw', ki: 'pl', mb: 'pl', ms: 'kc', po: 'kc',
};

/** Sample colours, links and comments for demo mode. */
export const demoExtras: import('./extras').ExtrasMap = {
  elm: {
    color: 'sand',
    links: [{ url: 'https://example.com/henderson-plans' }],
    comments: [{ id: 'c1', text: 'Client prefers Tuesday site visits.', at: '2026-12-07T15:30:00.000Z' }],
  },
  oak: { color: 'sage' },
  adm: { color: 'sky' },
};
