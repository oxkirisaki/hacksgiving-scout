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

export async function rememberFinding(finding) {
  const record = { ts: new Date().toISOString(), ...finding };
  if (mode === 'gateway' && config.pineconeGatewayUrl && config.pineconeIndex) {
    return gatewayCall('pinecone', config.pineconeGatewayUrl, `/indexes/${config.pineconeIndex}/upsert`, {
      body: { vectors: [{ id: finding.id, values: [], metadata: record }] },
    });
  }
  await mkdir(config.dataDir, { recursive: true });
  await appendFile(memoryPath, JSON.stringify(record) + '\n');
  return { stubbed: true, stored: 'local data/memory.jsonl', id: finding.id };
}

export async function rememberRun(summary) {
  return rememberFinding({ id: `run:${summary.runId}`, kind: 'scan-summary', ...summary });
}
