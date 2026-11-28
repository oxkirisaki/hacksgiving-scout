// Pinecone — memory: store each candidate/finding + scan metadata so the
// agent remembers what it already reported and never re-reports it.
//
// Gateway routes (from the Pinecone connection detail usage_snippet —
// the source of truth; the legacy /indexes/<index>/upsert path 403s with
// "endpoint is not supported by the Pinecone connector"):
//   POST <gateway>/indexes/<index>/vectors/upsert { vectors: [{id, values, metadata}] }
//   GET  <gateway>/indexes/<index>/vectors/fetch?ids=<id>
//   POST <gateway>/indexes/<index>/vectors/query  { vector, topK, includeMetadata }
//   POST <gateway>/indexes/<index>/describe_index_stats {}
// The index must be a CLASSIC dense index (dimension 128, cosine) created
// via the Pinecone API — the console's create page only builds document-schema
// indexes, which the vectors API cannot write to. See custom.pinecone.
import { gatewayCall, mode } from './gateway.js';
import { config } from '../config.js';
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const memoryPath = join(config.dataDir, 'memory.jsonl');

// Pinecone index dimension. Create the index in the Pinecone console with
// dimension 128, metric cosine, serverless (free tier).
export const PINECONE_DIM = 128;

// Deterministic content-hash vector — there is no embedding model in this
// loop, so the vector is a key, not a semantic embedding: FNV-1a hash of
// the finding id+text seeds a PRNG, L2-normalized. Metadata carries the
// finding; the vector only makes upsert/query work. Semantic embeddings
// (Pinecone inference) are a follow-up, not claimed here.
export function hashVector(seedStr, dim = PINECONE_DIM) {
  let h = 0x811c9dc5;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let s = h >>> 0;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const v = Array.from({ length: dim }, () => rand() * 2 - 1);
  const norm = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

// Pinecone metadata accepts only flat primitives — nested objects/arrays
// are rejected with 400. Flatten: keep strings/numbers/booleans, stringify
// the rest, drop what cannot be serialized. (28 Nov: rememberRun sent the
// whole run summary as metadata — nested counts/candidates/lido — and the
// upsert failed silently, leaving totalVectorCount 0.)
function flatMetadata(record) {
  const out = {};
  for (const [k, v] of Object.entries(record)) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') out[k] = v;
    else {
      try {
        out[k] = JSON.stringify(v);
      } catch {
        // Drop unserializable values — a failed upsert is worse than a
        // missing metadata field.
      }
    }
  }
  return out;
}

export async function rememberFinding(finding) {
  const record = { ts: new Date().toISOString(), ...finding };
  if (mode === 'gateway' && config.pineconeGatewayUrl && config.pineconeIndex) {
    return gatewayCall('pinecone', config.pineconeGatewayUrl, `/indexes/${config.pineconeIndex}/vectors/upsert`, {
      body: {
        vectors: [{
          id: finding.id,
          values: hashVector(`${finding.id}:${finding.kind || ''}:${record.ts}`),
          metadata: flatMetadata(record),
        }],
      },
    });
  }
  await mkdir(config.dataDir, { recursive: true });
  await appendFile(memoryPath, JSON.stringify(record) + '\n');
  return { stubbed: true, stored: 'local data/memory.jsonl', id: finding.id };
}

export async function rememberRun(summary) {
  return rememberFinding({ id: `run:${summary.runId}`, kind: 'scan-summary', ...summary });
}
