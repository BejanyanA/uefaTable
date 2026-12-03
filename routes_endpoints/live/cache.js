// Stored copies of provider answers, shared by every visitor everywhere.
//
// One row per thing we fetch (a calendar date, the live list, the day's
// request count) in the D1 table `live_cache`. A database row, rather than
// Cloudflare's per-location cache, is what makes "visitors never multiply
// provider calls" true: every location reads the same copy.
//
// A row also says who is refreshing it. Whoever wins `claim` is the only one
// allowed to call the provider for that key until the claim runs out, so two
// requests arriving together make one provider call, not two.

const CLAIM_MS = 25 * 1000;

export async function read(env, key) {
  const row = await env.core_data
    .prepare(`SELECT body, fetched_at AS fetchedAt FROM live_cache WHERE key = ?`)
    .bind(key).first();
  if (!row || !row.body) return null;
  try {
    return { value: JSON.parse(row.body), fetchedAt: Number(row.fetchedAt) };
  } catch {
    return null;
  }
}

// True if a stored day, the live list or a competition's season holds this match id. Asked only
// before the first fetch of a match's details, so nobody can make us call the
// provider for ids we never listed. The search runs inside the database.
export async function listsMatch(env, id) {
  const row = await env.core_data
    .prepare(`SELECT 1 AS found FROM live_cache WHERE (key LIKE 'date:%' OR key = 'live' OR key LIKE 'matches:%') AND instr(body, ?) > 0 LIMIT 1`)
    .bind(`"id":${JSON.stringify(String(id))}`).first();
  return Boolean(row);
}

// True if a stored day, the live list, a season's matches or a table holds
// this team id. Asked only before the first fetch of a team's page, so
// nobody can make us call the provider for teams we never showed.
export async function listsTeam(env, id) {
  const row = await env.core_data
    .prepare(`SELECT 1 AS found FROM live_cache WHERE (key LIKE 'date:%' OR key = 'live' OR key LIKE 'matches:%' OR key LIKE 'standings:%') AND instr(body, ?) > 0 LIMIT 1`)
    .bind(`"id":${JSON.stringify(String(id))}`).first();
  return Boolean(row);
}

// Which of these keys have a stored copy.
export async function existing(env, keys) {
  if (keys.length === 0) return new Set();
  const { results } = await env.core_data
    .prepare(`SELECT key FROM live_cache WHERE body <> '' AND key IN (${keys.map(() => "?").join(",")})`)
    .bind(...keys).all();
  return new Set((results || []).map((r) => r.key));
}

// True if this request may refresh the key now.
export async function claim(env, key, now) {
  const until = now + CLAIM_MS;
  const updated = await env.core_data
    .prepare(`UPDATE live_cache SET refreshing_until = ? WHERE key = ? AND refreshing_until < ?`)
    .bind(until, key, now).run();
  if (updated.meta?.changes === 1) return true;
  const inserted = await env.core_data
    .prepare(`INSERT OR IGNORE INTO live_cache (key, body, fetched_at, refreshing_until) VALUES (?, '', 0, ?)`)
    .bind(key, until).run();
  return inserted.meta?.changes === 1;
}

// Store a fresh copy and give the claim back.
export async function write(env, key, value, now) {
  await env.core_data
    .prepare(
      `INSERT INTO live_cache (key, body, fetched_at, refreshing_until) VALUES (?, ?, ?, 0)
       ON CONFLICT(key) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at, refreshing_until = 0`
    )
    .bind(key, JSON.stringify(value), now).run();
}

// Merge `change` into a stored object in one step inside the database
// (JSON merge: a key set to null is removed), so two writers at the same
// moment do not undo each other. Creates the row if there is none.
export async function merge(env, key, change, now) {
  await env.core_data
    .prepare(
      `INSERT INTO live_cache (key, body, fetched_at, refreshing_until) VALUES (?, ?, ?, 0)
       ON CONFLICT(key) DO UPDATE SET
         body = json_patch(CASE WHEN json_valid(live_cache.body) THEN live_cache.body ELSE '{}' END, excluded.body),
         fetched_at = excluded.fetched_at`
    )
    .bind(key, JSON.stringify(change), now).run();
}

// Change a stored copy without making it look newer than it is.
export async function patch(env, key, change) {
  const current = await read(env, key);
  if (!current) return;
  const next = change(current.value);
  if (next === undefined) return;
  await env.core_data
    .prepare(`UPDATE live_cache SET body = ? WHERE key = ?`)
    .bind(JSON.stringify(next), key).run();
}

// After a failed refresh: let someone try again soon instead of holding the
// claim for its full length.
export async function release(env, key, retryAt) {
  await env.core_data
    .prepare(`UPDATE live_cache SET refreshing_until = ? WHERE key = ?`)
    .bind(retryAt, key).run();
}
