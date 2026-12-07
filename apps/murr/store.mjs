// Хранилище. С DATABASE_URL — PostgreSQL (переживает перезапуски Render),
// без него — папка на диске (для разработки; на бесплатном Render диск стирается).
// Три вида данных: картинки дня, записи key→JSON (ответы, хотелки, сюрпризы…) и файлы (фото/голос сюрпризов).
import fs from 'node:fs/promises';
import path from 'node:path';

export async function openStore({ databaseUrl, dataDir }) {
  if (databaseUrl) {
    const pg = (await import('pg')).default;
    const pool = new pg.Pool({
      connectionString: databaseUrl,
      ssl: /localhost|127\.0\.0\.1/.test(databaseUrl) ? false : { rejectUnauthorized: false },
      max: 3,
    });
    await pool.query(`CREATE TABLE IF NOT EXISTS murr_images (
      day int PRIMARY KEY, webp bytea NOT NULL, cost_rub numeric, created_at timestamptz DEFAULT now())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS murr_kv (key text PRIMARY KEY, val jsonb NOT NULL, updated_at timestamptz DEFAULT now())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS murr_blobs (id text PRIMARY KEY, mime text NOT NULL, data bytea NOT NULL, created_at timestamptz DEFAULT now())`);
    return {
      kind: 'postgres',
      async get(day) { const r = await pool.query('SELECT webp FROM murr_images WHERE day=$1', [day]); return r.rows[0]?.webp ?? null; },
      async put(day, webp, cost) {
        await pool.query('INSERT INTO murr_images(day,webp,cost_rub) VALUES($1,$2,$3) ON CONFLICT (day) DO NOTHING', [day, webp, cost ?? null]);
      },
      async days() { const r = await pool.query('SELECT day FROM murr_images ORDER BY day'); return r.rows.map((x) => x.day); },
      async spent() { const r = await pool.query('SELECT COALESCE(SUM(cost_rub),0) AS s FROM murr_images'); return Number(r.rows[0].s); },
      async kvGet(key) { const r = await pool.query('SELECT val FROM murr_kv WHERE key=$1', [key]); return r.rows[0]?.val ?? null; },
      async kvSet(key, val) {
        await pool.query('INSERT INTO murr_kv(key,val) VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET val=$2, updated_at=now()', [key, JSON.stringify(val)]);
      },
      async kvDel(key) { await pool.query('DELETE FROM murr_kv WHERE key=$1', [key]); },
      async kvList(prefix) {
        const r = await pool.query('SELECT key,val FROM murr_kv WHERE key LIKE $1 ORDER BY key', [prefix.replace(/[%_\\]/g, '\\$&') + '%']);
        return r.rows.map((x) => [x.key, x.val]);
      },
      async blobPut(id, mime, data) { await pool.query('INSERT INTO murr_blobs(id,mime,data) VALUES($1,$2,$3) ON CONFLICT (id) DO NOTHING', [id, mime, data]); },
      async blobGet(id) { const r = await pool.query('SELECT mime,data FROM murr_blobs WHERE id=$1', [id]); return r.rows[0] ? { mime: r.rows[0].mime, data: r.rows[0].data } : null; },
      async blobDel(id) { await pool.query('DELETE FROM murr_blobs WHERE id=$1', [id]); },
    };
  }
  await fs.mkdir(dataDir, { recursive: true });
  const file = (d) => path.join(dataDir, `day-${d}.webp`);
  const metaFile = path.join(dataDir, 'costs.json');
  const kvFile = path.join(dataDir, 'kv.json');
  const readJson = async (f, d) => { try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch { return d; } };
  let kv = await readJson(kvFile, {});
  let kvChain = Promise.resolve();
  const saveKv = () => (kvChain = kvChain.then(() => fs.writeFile(kvFile, JSON.stringify(kv))));
  const blobPath = (id) => path.join(dataDir, 'blob-' + id.replace(/[^a-z0-9]/gi, ''));
  return {
    kind: 'disk',
    async get(day) { try { return await fs.readFile(file(day)); } catch { return null; } },
    async put(day, webp, cost) {
      await fs.writeFile(file(day), webp, { flag: 'wx' }).catch(() => {});
      const m = await readJson(metaFile, {}); m[day] = cost ?? 0;
      await fs.writeFile(metaFile, JSON.stringify(m));
    },
    async days() {
      const names = await fs.readdir(dataDir);
      return names.map((n) => /^day-(\d+)\.webp$/.exec(n)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
    },
    async spent() { return Object.values(await readJson(metaFile, {})).reduce((a, b) => a + Number(b), 0); },
    async kvGet(key) { return key in kv ? structuredClone(kv[key]) : null; },
    async kvSet(key, val) { kv[key] = structuredClone(val); await saveKv(); },
    async kvDel(key) { delete kv[key]; await saveKv(); },
    async kvList(prefix) { return Object.keys(kv).filter((k) => k.startsWith(prefix)).sort().map((k) => [k, structuredClone(kv[k])]); },
    async blobPut(id, mime, data) { await fs.writeFile(blobPath(id), data); await fs.writeFile(blobPath(id) + '.mime', mime); },
    async blobGet(id) {
      try { return { mime: await fs.readFile(blobPath(id) + '.mime', 'utf8'), data: await fs.readFile(blobPath(id)) }; } catch { return null; }
    },
    async blobDel(id) { await fs.rm(blobPath(id), { force: true }); await fs.rm(blobPath(id) + '.mime', { force: true }); },
  };
}
