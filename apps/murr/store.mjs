// Хранилище картинок дня. С DATABASE_URL — PostgreSQL (переживает перезапуски Render),
// без него — папка на диске (для разработки; на бесплатном Render диск стирается).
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
    return {
      kind: 'postgres',
      async get(day) {
        const r = await pool.query('SELECT webp FROM murr_images WHERE day=$1', [day]);
        return r.rows[0]?.webp ?? null;
      },
      async put(day, webp, cost) {
        await pool.query(
          'INSERT INTO murr_images(day,webp,cost_rub) VALUES($1,$2,$3) ON CONFLICT (day) DO NOTHING',
          [day, webp, cost ?? null]);
      },
      async days() {
        const r = await pool.query('SELECT day FROM murr_images ORDER BY day');
        return r.rows.map((x) => x.day);
      },
      async spent() {
        const r = await pool.query('SELECT COALESCE(SUM(cost_rub),0) AS s FROM murr_images');
        return Number(r.rows[0].s);
      },
    };
  }
  await fs.mkdir(dataDir, { recursive: true });
  const file = (d) => path.join(dataDir, `day-${d}.webp`);
  const meta = path.join(dataDir, 'costs.json');
  const readMeta = async () => { try { return JSON.parse(await fs.readFile(meta, 'utf8')); } catch { return {}; } };
  return {
    kind: 'disk',
    async get(day) { try { return await fs.readFile(file(day)); } catch { return null; } },
    async put(day, webp, cost) {
      await fs.writeFile(file(day), webp, { flag: 'wx' }).catch(() => {});
      const m = await readMeta(); m[day] = cost ?? 0;
      await fs.writeFile(meta, JSON.stringify(m));
    },
    async days() {
      const names = await fs.readdir(dataDir);
      return names.map((n) => /^day-(\d+)\.webp$/.exec(n)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
    },
    async spent() { return Object.values(await readMeta()).reduce((a, b) => a + Number(b), 0); },
  };
}
