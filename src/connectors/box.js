// Box — reports: write the daily scan report where the hunter can read it.
//
// Gateway upload route (verified in the forum thread — do NOT use
// `2.0/files/content`, it 403s through the gateway):
//   POST <gateway>/upload/files/content   multipart, `attributes` BEFORE `file`
// List: GET <gateway>/2.0/folders/0/items
// Stub mode: local file in data/reports/.
import { gatewayCall, mode } from './gateway.js';
import { config } from '../config.js';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function uploadReport(filename, markdown) {
  if (mode === 'gateway' && config.boxGatewayUrl) {
    const form = new FormData();
    form.append('attributes', JSON.stringify({
      name: filename,
      parent: { id: config.boxFolderId || '0' },
    }));
    form.append('file', new Blob([markdown], { type: 'text/markdown' }), filename);
    const url = config.boxGatewayUrl.replace(/\/$/, '') + '/upload/files/content';
    const res = await fetch(url, { method: 'POST', body: form, signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`box upload HTTP ${res.status}`);
    return res.json();
  }
  const dir = join(config.dataDir, 'reports');
  await mkdir(dir, { recursive: true });
  const path = join(dir, filename);
  await writeFile(path, markdown);
  return { stubbed: true, stored: path };
}
