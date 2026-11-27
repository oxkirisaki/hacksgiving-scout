// One-shot scan from the CLI: `node src/cli-scan.js`
import { runScan } from './scan.js';

const s = await runScan({ trigger: 'cli' });
console.log(JSON.stringify({
  runId: s.runId,
  counts: s.counts,
  errors: s.errors,
  newPrograms: s.newPrograms,
  removedPrograms: s.removedPrograms,
  feeFlips: s.feeFlips,
  endingSoon: s.endingSoon,
  lido: s.lido,
  candidates: s.candidates.map((c) => ({ name: c.name, platform: c.platform, slug: c.slug, why: c.why, prior: c.filter?.prior })),
  githubIssues: s.githubIssues || [],
  rejectedCount: s.rejectedCount,
  runPath: s.runPath,
}, null, 1));
