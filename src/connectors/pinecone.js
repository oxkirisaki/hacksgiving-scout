// Pinecone — memory: store each candidate/finding + scan metadata so the
// agent remembers what it already reported and never re-reports it.
//
// Gateway routes (connector detail page is the source of truth; these are the
// routes seen in public entries):
//   POST <gateway>/indexes/<index>/upsert   { vectors: [{id, values, metadata}] }
//   POST <gateway>/indexes/<index>/query    { vector, topK, includeMetadata }
//   POST <gateway>/rerank                   { model, query, documents }
// The index must be created in the Pinecone console FIRST (the connector may
// not have index-create permission). Stub mode: local JSONL memory file.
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

export async function rememberFinding(finding) {
  const record = { ts: new Date().toISOString(), ...finding };
  if (mode === 'gateway' && config.pineconeGatewayUrl && config.pineconeIndex) {
    return gatewayCall('pinecone', config.pineconeGatewayUrl, `/indexes/${config.pineconeIndex}/upsert`, {
      body: {
        vectors: [{
          id: finding.id,
          values: hashVector(`${finding.id}:${finding.kind || ''}:${record.ts}`),
          metadata: record,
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
