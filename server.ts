import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const DATA_DIR = path.resolve(__dirname, 'data', 'articulators');
const MANIFEST_PATH = path.resolve(DATA_DIR, 'manifest.json');
const BONWILL_PATH = path.resolve(DATA_DIR, 'bonwill-calibrations.json');

const ALLOWED_PRESET_IDS = new Set([
  'artex-cr',
  'kavo-protar',
  'sam-3',
  'stratos-300',
]);

interface BonwillOffsetRecord {
  x: number;
  y: number;
  z: number;
  savedAt: number;
}

interface StoredArticulatorMeta {
  presetId: string;
  filename: string;
  displayName?: string;
  rotateZUp: boolean;
  byteLength: number;
  savedAt: number;
  bonwillOffset?: { x: number; y: number; z: number };
}

type ManifestMap = Record<string, StoredArticulatorMeta>;
type BonwillMap = Record<string, BonwillOffsetRecord>;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readManifest(): ManifestMap {
  ensureDataDir();
  if (!fs.existsSync(MANIFEST_PATH)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(MANIFEST_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as ManifestMap;
    }
    return {};
  } catch {
    return {};
  }
}

function writeManifest(manifest: ManifestMap): void {
  ensureDataDir();
  const tmpPath = path.resolve(DATA_DIR, 'manifest.json.tmp');
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid manifest path');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf-8');
  fs.renameSync(tmpPath, MANIFEST_PATH);
}

function readBonwillMap(): BonwillMap {
  ensureDataDir();
  if (!fs.existsSync(BONWILL_PATH)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(BONWILL_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as BonwillMap;
    }
    return {};
  } catch {
    return {};
  }
}

function writeBonwillMap(map: BonwillMap): void {
  ensureDataDir();
  const tmpPath = path.resolve(DATA_DIR, 'bonwill-calibrations.json.tmp');
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid bonwill calibration path');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(map, null, 2), 'utf-8');
  fs.renameSync(tmpPath, BONWILL_PATH);
}

function parseCoord(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  const clamped = Math.max(-300, Math.min(300, val));
  return Number(clamped.toFixed(2));
}

function resolveSafeStlPath(presetId: string): string | null {
  if (!ALLOWED_PRESET_IDS.has(presetId)) {
    return null;
  }
  const target = path.resolve(DATA_DIR, `${presetId}.stl`);
  if (!target.startsWith(DATA_DIR + path.sep)) {
    return null;
  }
  return target;
}

function sanitizeFilename(input: unknown, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const base = path.basename(input).replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_').trim();
  if (!base) return fallback;
  const clipped = base.slice(0, 120);
  return clipped.toLowerCase().endsWith('.stl') ? clipped : `${clipped}.stl`;
}

function sanitizeDisplayName(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const cleaned = input.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60);
  return cleaned || undefined;
}

function isPlausibleStlBuffer(buf: Buffer): boolean {
  if (!Buffer.isBuffer(buf) || buf.length < 84) {
    return false;
  }
  // Check ASCII STL header ("solid")
  const headText = buf.subarray(0, Math.min(256, buf.length)).toString('utf8').trimStart();
  if (headText.toLowerCase().startsWith('solid')) {
    const tailText = buf.subarray(Math.max(0, buf.length - 256)).toString('utf8').toLowerCase();
    if (tailText.includes('endsolid') || headText.toLowerCase().includes('facet')) {
      return true;
    }
  }
  // Check Binary STL structure: 80-byte header + uint32 triangle count + 50 bytes/triangle
  const triCount = buf.readUInt32LE(80);
  const expectedSize = 84 + triCount * 50;
  return triCount > 0 && triCount < 15_000_000 && Math.abs(buf.length - expectedSize) <= 16;
}

async function createServer() {
  ensureDataDir();
  const app = express();
  app.disable('x-powered-by');

  // List permanently saved articulator preset overrides
  app.get('/api/articulators', (_req: Request, res: Response) => {
    const manifest = readManifest();
    const items: StoredArticulatorMeta[] = [];
    for (const presetId of ALLOWED_PRESET_IDS) {
      const meta = manifest[presetId];
      const stlPath = resolveSafeStlPath(presetId);
      if (meta && stlPath && fs.existsSync(stlPath)) {
        items.push(meta);
      }
    }
    res.json({ items });
  });

  // List permanently saved Bonwill guide coordinate calibrations per articulator preset
  app.get('/api/articulators/bonwill', (_req: Request, res: Response) => {
    const map = readBonwillMap();
    const items: BonwillMap = {};
    for (const presetId of ALLOWED_PRESET_IDS) {
      const rec = map[presetId];
      if (rec && Number.isFinite(rec.x) && Number.isFinite(rec.y) && Number.isFinite(rec.z)) {
        items[presetId] = rec;
      }
    }
    res.json({ items });
  });

  // Permanently save Bonwill guide coordinates for a selected articulator preset
  app.put(
    '/api/articulators/:presetId/bonwill',
    express.json({ limit: '16kb' }),
    (req: Request, res: Response) => {
      const presetId = String(req.params.presetId ?? '');
      if (!ALLOWED_PRESET_IDS.has(presetId)) {
        res.status(400).json({ error: '유효하지 않은 교합기 프리셋 ID입니다.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      const x = parseCoord(body.x);
      const y = parseCoord(body.y);
      const z = parseCoord(body.z);
      if (x === null || y === null || z === null) {
        res.status(400).json({ error: '유효한 Bonwill XYZ 좌표(숫자)가 필요합니다.' });
        return;
      }
      try {
        const record: BonwillOffsetRecord = { x, y, z, savedAt: Date.now() };
        const map = readBonwillMap();
        map[presetId] = record;
        writeBonwillMap(map);

        // Also mirror onto manifest metadata if this preset has a saved STL override
        const manifest = readManifest();
        if (manifest[presetId]) {
          manifest[presetId] = {
            ...manifest[presetId],
            bonwillOffset: { x, y, z },
          };
          writeManifest(manifest);
        }

        res.json({ ok: true, presetId, item: record });
      } catch {
        res.status(500).json({ error: 'Bonwill 기준 좌표를 저장하지 못했습니다.' });
      }
    }
  );

  // Restore default Bonwill guide coordinates for a preset
  app.delete('/api/articulators/:presetId/bonwill', (req: Request, res: Response) => {
    const presetId = String(req.params.presetId ?? '');
    if (!ALLOWED_PRESET_IDS.has(presetId)) {
      res.status(400).json({ error: '유효하지 않은 교합기 프리셋 ID입니다.' });
      return;
    }
    try {
      const map = readBonwillMap();
      delete map[presetId];
      writeBonwillMap(map);

      const manifest = readManifest();
      if (manifest[presetId]?.bonwillOffset) {
        const nextMeta = { ...manifest[presetId] };
        delete nextMeta.bonwillOffset;
        manifest[presetId] = nextMeta;
        writeManifest(manifest);
      }

      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Bonwill 기준 좌표 복원 중 오류가 발생했습니다.' });
    }
  });

  // Download a permanently saved articulator preset STL binary
  app.get('/api/articulators/:presetId/stl', (req: Request, res: Response) => {
    const presetId = String(req.params.presetId ?? '');
    const stlPath = resolveSafeStlPath(presetId);
    if (!stlPath || !fs.existsSync(stlPath)) {
      res.status(404).json({ error: '저장된 교합기 STL 파일이 없습니다.' });
      return;
    }
    const manifest = readManifest();
    const safeName = sanitizeFilename(manifest[presetId]?.filename, `${presetId}.stl`);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.sendFile(stlPath);
  });

  // Replace a default articulator preset with an uploaded STL file and persist to disk
  app.put(
    '/api/articulators/:presetId',
    express.raw({ type: 'application/octet-stream', limit: '50mb' }),
    (req: Request, res: Response) => {
      const presetId = String(req.params.presetId ?? '');
      const stlPath = resolveSafeStlPath(presetId);
      if (!stlPath) {
        res.status(400).json({ error: '유효하지 않은 기본 교합기 ID입니다.' });
        return;
      }

      const bodyBuf = req.body;
      if (!Buffer.isBuffer(bodyBuf) || !isPlausibleStlBuffer(bodyBuf)) {
        res.status(400).json({ error: '유효한 바이너리 또는 ASCII STL 파일이 아닙니다.' });
        return;
      }

      const filename = sanitizeFilename(req.query.filename, `${presetId}_custom.stl`);
      const displayName = sanitizeDisplayName(req.query.displayName);
      const rotateZUp = String(req.query.rotateZUp) === 'true';

      try {
        ensureDataDir();
        const tmpPath = path.resolve(DATA_DIR, `${presetId}.stl.tmp`);
        if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
          res.status(400).json({ error: '잘못된 저장 경로입니다.' });
          return;
        }
        fs.writeFileSync(tmpPath, bodyBuf);
        fs.renameSync(tmpPath, stlPath);

        const manifest = readManifest();
        const record: StoredArticulatorMeta = {
          presetId,
          filename,
          displayName,
          rotateZUp,
          byteLength: bodyBuf.length,
          savedAt: Date.now(),
        };
        manifest[presetId] = record;
        writeManifest(manifest);

        res.json({ ok: true, item: record });
      } catch {
        res.status(500).json({ error: '교합기 STL 파일을 서버에 저장하지 못했습니다.' });
      }
    }
  );

  // Update metadata (e.g., Z-Up orientation toggle or custom display name)
  app.patch(
    '/api/articulators/:presetId',
    express.json({ limit: '64kb' }),
    (req: Request, res: Response) => {
      const presetId = String(req.params.presetId ?? '');
      const stlPath = resolveSafeStlPath(presetId);
      if (!stlPath || !fs.existsSync(stlPath)) {
        res.status(404).json({ error: '교체된 교합기 STL을 찾을 수 없습니다.' });
        return;
      }
      const manifest = readManifest();
      const existing = manifest[presetId];
      if (!existing) {
        res.status(404).json({ error: '교합기 메타데이터가 없습니다.' });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const updated: StoredArticulatorMeta = {
        ...existing,
        rotateZUp:
          typeof body.rotateZUp === 'boolean' ? body.rotateZUp : existing.rotateZUp,
        displayName:
          body.displayName !== undefined
            ? sanitizeDisplayName(body.displayName)
            : existing.displayName,
        savedAt: Date.now(),
      };
      manifest[presetId] = updated;
      writeManifest(manifest);
      res.json({ ok: true, item: updated });
    }
  );

  // Delete a permanently saved preset override (restore built-in default preset)
  app.delete('/api/articulators/:presetId', (req: Request, res: Response) => {
    const presetId = String(req.params.presetId ?? '');
    const stlPath = resolveSafeStlPath(presetId);
    if (!stlPath) {
      res.status(400).json({ error: '유효하지 않은 기본 교합기 ID입니다.' });
      return;
    }
    try {
      if (fs.existsSync(stlPath)) {
        fs.unlinkSync(stlPath);
      }
      const manifest = readManifest();
      delete manifest[presetId];
      writeManifest(manifest);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: '기본 교합기 복원 중 오류가 발생했습니다.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ArticLab 3D server listening on http://0.0.0.0:${PORT}`);
  });
}

void createServer();
