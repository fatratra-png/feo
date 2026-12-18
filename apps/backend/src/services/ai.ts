import { one, query } from '../db';
import { TTLCache, limiter } from '../lib/cache';
import { CuratedSong, Song } from '../lib/types';
import { aiPausedUntil, chatJson } from './llm';
import { Taste, mainArtist, tasteProfile } from './library';
import { isSongLike, youtube } from './youtube';

const SYSTEM = `Tu es le curateur musical de FEO, une app d'écoute utilisée surtout à Madagascar et dans le monde francophone.
Règles absolues :
- Ne propose QUE des chansons qui existent réellement, avec le titre et l'artiste exacts tels qu'on les trouve sur YouTube.
- Varie les artistes (jamais plus de 2 titres du même artiste dans une liste), sauf demande explicite.
- Respecte la langue, la culture, l'époque et l'énergie demandées. Les artistes malgaches sont les bienvenus quand c'est pertinent.
- Un genre nommé dans la demande est une contrainte, pas une suggestion : ne le remplace jamais par un genre voisin ou par de la pop internationale.
- Genres malgaches : salegy (Jaojoby, Wawa, Mily Clément, Ninie Doniah, Tianjama…), tsapiky, kilalaky, basesa, beko, vakodrazana, hira gasy. Pour eux, propose des artistes malgaches.
- Réponds uniquement en JSON valide, sans texte autour.`;

interface Suggestion {
  title: string;
  artist: string;
  reason?: string;
}

const resolveLimit = limiter(6);

/**
 * Turns AI "title/artist" suggestions into real, playable YouTube songs. The
 * video's own title/artist is kept: when the match is wrong, the label must not
 * pretend otherwise.
 */
async function resolveSuggestions(items: Tagged<Suggestion>[], exclude: Set<string>, avoid: string[] = []): Promise<Tagged<CuratedSong>[]> {
  const avoidSet = new Set(avoid.map((a) => a.toLowerCase()));
  const valid = items.filter((s) => s && typeof s.title === 'string' && typeof s.artist === 'string').slice(0, 30);
  const resolved = await Promise.all(
    valid.map((s) =>
      resolveLimit(() => youtube.resolve(s.title, s.artist)).then((song) =>
        song ? { ...song, reason: typeof s.reason === 'string' ? s.reason.slice(0, 80) : undefined, genre: s.genre } : null,
      ),
    ),
  );
  const out: Tagged<CuratedSong>[] = [];
  const seen = new Set(exclude);
  for (const song of resolved) {
    if (!song || seen.has(song.id) || !isSongLike(song)) continue;
    if (avoidSet.has(mainArtist(song.artist).toLowerCase())) continue;
    seen.add(song.id);
    out.push(song);
  }
  return out;
}

/** Caps the number of songs per artist so lists don't become one-artist loops. */
export function diversify<T extends Song>(songs: T[], perArtist = 2): T[] {
  const counts = new Map<string, number>();
  return songs.filter((s) => {
    const key = mainArtist(s.artist).toLowerCase();
    const n = counts.get(key) ?? 0;
    if (n >= perArtist) return false;
    counts.set(key, n + 1);
    return true;
  });
}

const describe = (s: Song) => `"${s.title}" — ${s.artist}`;

/* ------------------------------------------------------------------ */
/* Grounding: the model picks from real songs instead of naming them.  */
/* Free models invent most Malagasy titles (5 of 15 existed in a test); */
/* a numbered list of real YouTube songs leaves nothing to invent.      */
/* ------------------------------------------------------------------ */

type Tagged<T> = T & { genre?: string };

/** The candidate list shown to the model, with each song's genre when known. */
const numbered = (songs: Tagged<Song>[]) => songs.map((s, i) => `${i}. ${describe(s)}${s.genre ? ` [${s.genre}]` : ''}`).join('\n');

const PICK_FORMAT = '{"i":12,"reason":"raison courte en français, max 6 mots"} où "i" est le numéro d\'un titre de la liste';

interface Pick {
  i: number;
  reason?: string;
}

/** Maps the model's picks back to candidates; unknown, repeated or excluded numbers are dropped. */
export function fromPicks<T extends Song>(candidates: T[], picks: unknown, exclude: Set<string> = new Set()): (T & { reason?: string })[] {
  const seen = new Set(exclude);
  const out: (T & { reason?: string })[] = [];
  for (const p of Array.isArray(picks) ? picks : []) {
    const raw = p && typeof p === 'object' ? (p as Pick).i : p;
    // Models sometimes quote numbers; null or "" must not become index 0.
    const i = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
    const song = Number.isInteger(i) ? candidates[i] : undefined;
    if (!song || seen.has(song.id)) continue;
    seen.add(song.id);
    const reason = typeof (p as Pick)?.reason === 'string' ? (p as Pick).reason!.trim().slice(0, 80) : '';
    out.push(reason ? { ...song, reason } : { ...song });
  }
  return out;
}

/** Interleaves lists (one per source) so no single source dominates the start. */
function roundRobin<T extends Song>(lists: T[][], exclude: Set<string> = new Set()): T[] {
  const seen = new Set(exclude);
  const out: T[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) {
    for (const list of lists) {
      const s = list[i];
      if (s && !seen.has(s.id)) {
        seen.add(s.id);
        out.push(s);
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Radio: keeps the music going when the queue runs out                */
/* ------------------------------------------------------------------ */

export interface RadioResult {
  songs: CuratedSong[];
  source: 'ai' | 'mix';
  model?: string;
}

/** Real candidates: YouTube's mixes of the last songs (and, for the AI, of a favourite). */
async function radioPool(seeds: Song[], exclude: Set<string>, taste: Taste, withFavourite: boolean): Promise<Song[]> {
  const favourite = withFavourite ? taste.topSongs.find((t) => !seeds.some((s) => s.id === t.id)) : undefined;
  const sources = [...seeds.slice(0, 2), ...(favourite ? [favourite] : [])];
  const mixes = await Promise.all(sources.map((s) => youtube.mix(s.id, 25)));
  const avoid = new Set(taste.avoidArtists.map((a) => a.toLowerCase()));
  // Interleaved so the radio follows the overall session, not just the last song.
  return diversify(roundRobin(mixes, exclude).filter((s) => !avoid.has(mainArtist(s.artist).toLowerCase())), 2);
}

/** AI radio picks per seed song: the free tier allows ~50 AI calls a day, don't repeat them. */
const radioCache = new TTLCache<{ songs: CuratedSong[]; model: string }>(45 * 60 * 1000, 300);

export async function radio(
  userId: string,
  seeds: Song[],
  excludeIds: string[],
  opts: { count?: number; smart?: boolean } = {},
): Promise<RadioResult> {
  const count = Math.min(opts.count ?? 10, 25);
  const taste = await tasteProfile(userId);
  const exclude = new Set([...excludeIds, ...seeds.map((s) => s.id), ...taste.recentIds.slice(0, 30)]);
  const smart = Boolean(opts.smart && seeds.length);

  const cacheKey = `${userId}:${seeds.slice(0, 2).map((s) => s.id).join(',')}`;
  if (smart) {
    const cached = radioCache.get(cacheKey);
    const fresh = cached?.songs.filter((s) => !exclude.has(s.id)) ?? [];
    if (cached && fresh.length >= 3) return { songs: fresh.slice(0, count), source: 'ai', model: cached.model };
  }

  const pool = await radioPool(seeds, exclude, taste, smart);
  const fromMix: RadioResult = { songs: pool.slice(0, count), source: 'mix' };
  if (!smart || pool.length <= count) return fromMix;

  const candidates = pool.slice(0, 45);
  try {
    const { data, model } = await chatJson<{ picks: Pick[] }>(
      [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: `L'utilisateur écoute en ce moment (du plus récent au plus ancien) :
${seeds.slice(0, 5).map(describe).join('\n')}

Ses artistes préférés : ${taste.topArtists.map((a) => a.name).join(', ') || 'inconnus'}
Artistes qu'il zappe souvent (à éviter) : ${taste.avoidArtists.join(', ') || 'aucun'}

Titres disponibles (tous réels et jouables) :
${numbered(candidates)}

Choisis ${count} titres de cette liste pour prolonger la session de façon fluide : même énergie et même univers, avec environ 30 % de découvertes. Écarte ce qui casse l'ambiance (autre genre, reprise douteuse, version live médiocre). Ordonne-les pour l'écoute.
Format : {"picks":[${PICK_FORMAT}]}`,
        },
      ],
      { budgetMs: 25_000, temperature: 0.5, maxTokens: 1200, priority: 'fast' },
    );
    const songs = fromPicks(candidates, data.picks);
    if (songs.length >= 3) {
      radioCache.set(cacheKey, { songs, model });
      return { songs: songs.slice(0, count), source: 'ai', model };
    }
  } catch (err) {
    console.warn('[ai] radio fell back to YouTube mix:', (err as Error).message);
  }
  return fromMix;
}

/* ------------------------------------------------------------------ */
/* Playlist from a natural-language prompt                             */
/* ------------------------------------------------------------------ */

export interface GeneratedPlaylist {
  name: string;
  description: string;
  songs: CuratedSong[];
  model: string;
}

/** Used when every model is rate-limited: plain YouTube search + mix, clearly flagged. */
async function playlistWithoutAi(prompt: string, count: number): Promise<GeneratedPlaylist> {
  const found = diversify(await youtube.search(prompt, 20), 2);
  const seen = new Set(found.map((s) => s.id));
  const mixes = found.length ? await Promise.all(found.slice(0, 2).map((s) => youtube.mix(s.id, 15))) : [];
  const extra = mixes.flat().filter((s) => !seen.has(s.id) && (seen.add(s.id), true));
  return {
    name: prompt.slice(0, 60),
    description: 'Sélection basée sur une recherche YouTube (IA momentanément indisponible).',
    songs: diversify([...found, ...extra], 2).slice(0, count),
    model: 'fallback',
  };
}

export async function playlistFromPrompt(userId: string, prompt: string, count = 20): Promise<GeneratedPlaylist> {
  try {
    return await playlistWithAi(userId, prompt, count);
  } catch (err) {
    if ((err as { code?: string }).code !== 'AI_UNAVAILABLE') throw err;
    return playlistWithoutAi(prompt, count);
  }
}

/** What the AI understood of the request: the genres it must cover, and in which proportion. */
export interface PlaylistBrief {
  genres?: { name: string; share?: number; query?: string }[];
}

const normGenre = (g: string) => g.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Which requested genre a song's tag belongs to ("Afrobeats" → "afro"), or null. */
export function matchGenre(tag: string | undefined, genres: string[]): string | null {
  if (!tag) return null;
  const t = normGenre(tag);
  return genres.find((g) => { const n = normGenre(g); return n && (t.includes(n) || n.includes(t)); }) ?? null;
}

/**
 * Keeps the AI's listening order but enforces the requested genre mix:
 * each genre gets its share of `count`, songs tagged with an unrequested
 * genre only fill what is left. Returns the picks and, per genre, how many
 * songs are still missing.
 */
export function balanceByGenre<T extends Song>(songs: Tagged<T>[], brief: PlaylistBrief, count: number) {
  const genres = (brief.genres ?? []).filter((g) => g?.name).slice(0, 4);
  if (!genres.length) return { picks: songs.slice(0, count), missing: new Map<string, number>(), spare: [] as Tagged<T>[] };
  const total = genres.reduce((a, g) => a + (g.share && g.share > 0 ? g.share : 1), 0);
  const quota = new Map(genres.map((g) => [g.name, Math.max(1, Math.round(((g.share && g.share > 0 ? g.share : 1) / total) * count))]));
  const names = genres.map((g) => g.name);
  const used = new Map<string, number>();
  const picks: Tagged<T>[] = [];
  const spare: Tagged<T>[] = [];
  for (const song of songs) {
    const g = matchGenre(song.genre, names);
    if (g && (used.get(g) ?? 0) < quota.get(g)!) {
      used.set(g, (used.get(g) ?? 0) + 1);
      picks.push(song);
    } else if (!g) {
      spare.push(song); // off-brief songs: only as a last resort
    }
  }
  const missing = new Map<string, number>();
  for (const name of names) {
    const lack = quota.get(name)! - (used.get(name) ?? 0);
    if (lack > 0) missing.set(name, lack);
  }
  return { picks: picks.slice(0, count), missing, spare };
}

/** Spreads `extra` evenly through `base` (top-ups shouldn't all land at the end). */
export function interleave<T>(base: T[], extra: T[]): T[] {
  if (!extra.length) return base;
  if (!base.length) return extra;
  const out: T[] = [];
  const step = (base.length + extra.length) / extra.length;
  let b = 0;
  for (let i = 0, e = 0; i < base.length + extra.length; i++) {
    if (e < extra.length && i >= Math.round(e * step + step / 2) - 1) out.push(extra[e++]);
    else out.push(base[b++]);
  }
  return out;
}

/** Real candidates per requested genre: a YouTube search for it, plus the mixes of the AI's surest songs. */
async function playlistPool(genres: NonNullable<PlaylistBrief['genres']>, seeds: Tagged<Suggestion>[]): Promise<Tagged<Song>[]> {
  const names = genres.map((g) => g.name);
  const [searches, resolved] = await Promise.all([
    Promise.all(genres.map((g) => youtube.search(g.query || `${g.name} music`, 20).catch(() => [] as Song[]))),
    resolveSuggestions(seeds.slice(0, 6), new Set()),
  ]);
  const seedSongs = resolved.map((s) => ({ ...s, genre: matchGenre(s.genre, names) ?? undefined }));
  const mixes = await Promise.all(seedSongs.slice(0, 3).map((s) => youtube.mix(s.id, 15).then((m) => m.map((x) => ({ ...x, genre: s.genre })))));
  const tagged = searches.map((list, k) => list.map((x) => ({ ...x, genre: names[k] })));
  const strip = ({ reason: _r, ...song }: Tagged<CuratedSong>) => song;
  return diversify(roundRobin<Tagged<Song>>([seedSongs.map(strip), ...tagged, ...mixes]), 2).slice(0, 70);
}

async function playlistWithAi(userId: string, prompt: string, count: number): Promise<GeneratedPlaylist> {
  const taste = await tasteProfile(userId);
  // 1. Understand the request: genres, how to find each on YouTube, a few songs the model is sure of.
  const { data: plan, model: planModel } = await chatJson<{ name?: string; description?: string; brief?: PlaylistBrief; seeds?: Tagged<Suggestion>[] }>(
    [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `Demande de playlist : « ${prompt} »
Artistes que l'utilisateur aime (à n'utiliser que si cela colle à la demande) : ${taste.topArtists.map((a) => a.name).join(', ') || 'inconnus'}.

1. "brief" : chaque genre ou style explicitement demandé, avec sa part (parts égales si rien n'est précisé) et une requête YouTube courte qui trouve des chansons de ce genre (ex. "salegy malagasy"). Si aucun genre n'est nommé, déduis 1 à 2 styles de l'ambiance.
2. "seeds" : 4 à 6 chansons très connues de ces genres dont tu es certain qu'elles existent, chacune avec son "genre" (un des noms du brief).
Format : {"name":"titre accrocheur, max 40 caractères","description":"une phrase en français","brief":{"genres":[{"name":"salegy","share":0.5,"query":"salegy malagasy"}]},"seeds":[{"title":"...","artist":"...","genre":"salegy"}]}`,
      },
    ],
    { budgetMs: 30_000, temperature: 0.4, maxTokens: 900, priority: 'fast' },
  );
  const genres = (plan.brief?.genres ?? []).filter((g) => g?.name).slice(0, 4);
  const brief: PlaylistBrief = { genres: genres.length ? genres : [{ name: prompt.slice(0, 40), query: prompt }] };
  const pool = await playlistPool(brief.genres!, plan.seeds ?? []);
  if (pool.length < 3) return playlistWithoutAi(prompt, count);

  // 2. Choose and order among real songs. If this call fails, the pool itself is a fair playlist.
  let chosen: Tagged<CuratedSong>[] = pool;
  let model = planModel;
  try {
    const shares = brief.genres!.map((g) => `${g.name}${g.share ? ` ${Math.round(g.share * 100)} %` : ''}`).join(', ');
    const res = await chatJson<{ picks: Pick[] }>(
      [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: `Demande de playlist : « ${prompt} »
Genres et parts : ${shares}

Titres disponibles (tous réels et jouables), avec leur genre :
${numbered(pool)}

Choisis ${count} titres de cette liste qui collent le mieux à la demande, en respectant les parts de chaque genre. Écarte ceux qui ne correspondent pas (autre genre, autre ambiance, reprise douteuse). Ordonne-les pour une écoute agréable (montée en énergie si c'est pertinent), en alternant les genres.
Format : {"picks":[${PICK_FORMAT}]}`,
        },
      ],
      { budgetMs: 30_000, temperature: 0.4, maxTokens: 1500, priority: 'fast' },
    );
    const picked = fromPicks(pool, res.data.picks);
    if (picked.length >= 3) {
      chosen = picked;
      model = res.model;
    }
  } catch (err) {
    console.warn('[ai] playlist pick failed, using the candidates as they are:', (err as Error).message);
  }

  // The requested genre mix is enforced here, not left to the model.
  const { picks, missing, spare } = balanceByGenre(chosen, brief, count);
  const seen = new Set(picks.map((s) => s.id));
  const fills: Tagged<CuratedSong>[] = [];
  for (const [name, lack] of missing) {
    const extra = pool.filter((s) => !seen.has(s.id) && matchGenre(s.genre, [name])).slice(0, lack);
    for (const s of extra) seen.add(s.id);
    fills.push(...extra.map((s) => ({ ...s, reason: `Pour la touche ${name}` })));
  }
  let songs: Tagged<CuratedSong>[] = interleave(picks, fills);
  if (songs.length < count) songs.push(...[...spare, ...pool].filter((s) => !seen.has(s.id) && (seen.add(s.id), true)));
  return {
    name: (plan.name || prompt).slice(0, 60),
    description: (plan.description || '').slice(0, 240),
    songs: songs.slice(0, count).map(({ genre: _genre, ...s }) => s),
    model,
  };
}

/* ------------------------------------------------------------------ */
/* Smart search: "la chanson qui fait na na na de 2010"                */
/* ------------------------------------------------------------------ */

export async function smartSearch(q: string): Promise<{ interpretation: string; songs: CuratedSong[]; model: string }> {
  const { data, model } = await chatJson<{ interpretation: string; songs: Suggestion[]; queries: string[] }>(
    [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `Un utilisateur cherche de la musique avec cette description : « ${q} »
Identifie ce qu'il cherche (chanson précise floue, ambiance, époque, paroles approximatives…).
Format : {"interpretation":"ce que tu as compris, une phrase en français","songs":[{"title":"...","artist":"...","reason":"max 8 mots"}],"queries":["1 à 2 requêtes YouTube courtes pour compléter"]}
Donne jusqu'à 10 chansons, la plus probable en premier.`,
      },
    ],
    { budgetMs: 40_000, temperature: 0.4, priority: 'fast' },
  );

  const [resolved, ...extra] = await Promise.all([
    resolveSuggestions(data.songs ?? [], new Set()),
    ...(data.queries ?? []).slice(0, 2).map((query) => youtube.search(query, 6).catch(() => [] as Song[])),
  ]);
  const seen = new Set(resolved.map((s) => s.id));
  const more = extra.flat().filter((s) => !seen.has(s.id) && (seen.add(s.id), true));
  return { interpretation: data.interpretation || '', songs: [...resolved, ...more].slice(0, 24), model };
}

/* ------------------------------------------------------------------ */
/* Home "Pour toi" mixes                                               */
/* ------------------------------------------------------------------ */

export interface Mix {
  id: string;
  title: string;
  subtitle: string;
  kind: 'ai' | 'radio' | 'query';
  coverIds: string[];
  songs?: CuratedSong[];
}

const HOME_TTL_HOURS = 8;
const generating = new Set<string>();
/** After a failed generation, wait before retrying (home is polled while pending). */
const lastFailure = new Map<string, number>();
const RETRY_AFTER_MS = 10 * 60 * 1000;

const STARTERS: { title: string; subtitle: string; query: string }[] = [
  { title: 'Gasy Vibes', subtitle: 'Le meilleur de la musique malgache', query: 'musique malagasy hits' },
  { title: 'Hits du moment', subtitle: 'Ce que tout le monde écoute', query: 'new hit song official music video 2026' },
  { title: 'Afro Heat', subtitle: 'Afrobeats & amapiano', query: 'afrobeats amapiano hits' },
  { title: 'Chill & Focus', subtitle: 'Pour travailler ou se poser', query: 'chill acoustic song' },
  { title: 'Soirée Dance', subtitle: "De l'énergie pour la fête", query: 'dance pop hit official video' },
  { title: 'Douceur R&B', subtitle: 'Soul et R&B tout en finesse', query: 'rnb soul hits' },
];

const queryMixId = (q: string) => `q-${Buffer.from(q).toString('base64url')}`;

/**
 * Covers of the genre starters. Each is a YouTube search (seconds through
 * yt-dlp): served stale for up to a day while refreshing in the background,
 * so the home page never waits on them after the first time.
 */
const starterCache = new TTLCache<string[]>(30 * 60 * 1000, 50);
const starterCovers = (q: string) =>
  starterCache.swr(q, async () => (await youtube.search(q, 20)).map((x) => x.id).slice(0, 4), 24 * 3600 * 1000);

/** Fills the starter covers at boot, so even the first visitor gets an instant home page. */
export function warmStarters() {
  for (const s of STARTERS) starterCovers(s.query).catch(() => undefined);
}

/** Instant, non-AI mixes: radios from favourite artists, or genre starters. */
async function fallbackMixes(taste: Taste): Promise<Mix[]> {
  const mixes: Mix[] = [];
  const seen = new Set<string>();
  for (const song of taste.topSongs) {
    const artist = mainArtist(song.artist);
    if (seen.has(artist.toLowerCase())) continue;
    seen.add(artist.toLowerCase());
    mixes.push({ id: `radio-${song.id}`, title: `Radio ${artist}`, subtitle: `Inspirée par « ${song.title} »`, kind: 'radio', coverIds: [song.id] });
    if (mixes.length >= 3) break;
  }
  const starters = await Promise.all(
    STARTERS.slice(0, 6 - mixes.length).map(async (s) => {
      const coverIds = await starterCovers(s.query).catch(() => [] as string[]);
      return { id: queryMixId(s.query), title: s.title, subtitle: s.subtitle, kind: 'query' as const, coverIds };
    }),
  );
  // A starter whose search found no actual songs would open empty: hide it.
  return [...mixes, ...starters.filter((m) => m.coverIds.length > 0)];
}

/** Real candidates for the home mixes: YouTube's mixes of favourites by different artists. */
async function homePool(taste: Taste): Promise<Song[]> {
  const seeds: Song[] = [];
  for (const song of taste.topSongs) {
    if (!seeds.some((s) => mainArtist(s.artist).toLowerCase() === mainArtist(song.artist).toLowerCase())) seeds.push(song);
    if (seeds.length >= 4) break;
  }
  const mixes = await Promise.all(seeds.map((s) => youtube.mix(s.id, 25)));
  const avoid = new Set(taste.avoidArtists.map((a) => a.toLowerCase()));
  const pool = roundRobin(mixes, new Set(taste.topSongs.map((s) => s.id))).filter((s) => !avoid.has(mainArtist(s.artist).toLowerCase()));
  return diversify(pool, 3).slice(0, 80);
}

async function generateAiMixes(userId: string, taste: Taste): Promise<Mix[]> {
  const pool = await homePool(taste);
  if (pool.length < 16) throw new Error('not enough candidates for home mixes');
  const { data } = await chatJson<{ mixes: { title: string; subtitle: string; picks: Pick[] }[] }>(
    [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `Profil d'écoute de l'utilisateur :
- Artistes préférés (score) : ${taste.topArtists.map((a) => `${a.name} (${a.score})`).join(', ')}
- Titres favoris : ${taste.topSongs.slice(0, 8).map(describe).join(' ; ')}
- À éviter : ${taste.avoidArtists.join(', ') || 'rien'}

Titres disponibles (tous réels et jouables) :
${numbered(pool)}

Avec ces titres uniquement, crée 4 mix personnalisés et distincts :
1. « Dans ta lignée » : au plus près de ses goûts actuels.
2. Une découverte : des artistes absents de ses favoris qu'il aimerait.
3. Un mix d'ambiance adapté à ses goûts (ex. calme, soirée, motivation).
4. Un mix libre et cohérent avec ce qui reste (un pays, une époque, une énergie).
Chaque mix : titre court et créatif en français (max 28 caractères), sous-titre d'une phrase, 10 titres. Un titre ne figure que dans un seul mix.
Format : {"mixes":[{"title":"...","subtitle":"...","picks":[${PICK_FORMAT}]}]}`,
      },
    ],
    { budgetMs: 90_000, temperature: 0.8, maxTokens: 2500 },
  );

  const used = new Set<string>();
  const mixes: Mix[] = [];
  for (const [i, m] of (data.mixes ?? []).slice(0, 4).entries()) {
    const songs = fromPicks(pool, m?.picks, used);
    if (songs.length < 4) continue;
    for (const s of songs) used.add(s.id);
    mixes.push({ id: `ai-${i}`, title: (m.title || 'Mix').slice(0, 40), subtitle: (m.subtitle || '').slice(0, 140), kind: 'ai', coverIds: songs.slice(0, 4).map((s) => s.id), songs });
  }
  return mixes;
}

async function readCache<T>(key: string): Promise<T | null> {
  const row = await one<{ value: T }>(`SELECT value FROM ai_cache WHERE key = $1 AND expires_at > NOW()`, [key]);
  return row?.value ?? null;
}

async function writeCache(key: string, value: unknown, hours: number) {
  await query(
    `INSERT INTO ai_cache (key, value, expires_at) VALUES ($1, $2, NOW() + make_interval(hours => $3))
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at`,
    [key, JSON.stringify(value), hours],
  );
}

/** Starts AI mix generation in the background; the home endpoint never waits for it. */
export function refreshAiMixes(userId: string, taste: Taste, force = false) {
  if (generating.has(userId) || taste.topArtists.length === 0 || aiPausedUntil()) return false;
  if (!force && Date.now() - (lastFailure.get(userId) ?? 0) < RETRY_AFTER_MS) return false;
  generating.add(userId);
  generateAiMixes(userId, taste)
    .then((mixes) => {
      if (!mixes.length) throw new Error('no playable mix');
      lastFailure.delete(userId);
      return writeCache(`home:${userId}`, { mixes, at: new Date().toISOString() }, HOME_TTL_HOURS);
    })
    .catch((err) => {
      lastFailure.set(userId, Date.now());
      console.warn('[ai] home mixes failed:', err.message);
    })
    .finally(() => generating.delete(userId));
  return true;
}

export async function homeMixes(userId: string): Promise<{ mixes: Mix[]; aiPending: boolean; aiReady: boolean; taste: Taste }> {
  const [taste, cached] = await Promise.all([tasteProfile(userId), readCache<{ mixes: Mix[] }>(`home:${userId}`)]);
  const fallback = await fallbackMixes(taste);
  if (cached?.mixes?.length) {
    const ai = cached.mixes.map(({ songs, ...m }) => m);
    return { mixes: [...ai, ...fallback].slice(0, 8), aiPending: false, aiReady: true, taste };
  }
  // Need at least a few signals before the AI can personalise anything.
  const pending = taste.totalPlays >= 3 ? refreshAiMixes(userId, taste) || generating.has(userId) : false;
  return { mixes: fallback, aiPending: pending, aiReady: false, taste };
}

export async function mixDetail(userId: string, mixId: string): Promise<{ songs: CuratedSong[] } | null> {
  if (mixId.startsWith('ai-')) {
    const cached = await readCache<{ mixes: Mix[] }>(`home:${userId}`);
    const mix = cached?.mixes.find((m) => m.id === mixId);
    return mix?.songs ? { songs: mix.songs } : null;
  }
  if (mixId.startsWith('radio-')) {
    const songs = await youtube.mix(mixId.slice(6), 30);
    return { songs: diversify(songs, 3) };
  }
  if (mixId.startsWith('q-')) {
    const q = Buffer.from(mixId.slice(2), 'base64url').toString('utf8').slice(0, 150);
    return { songs: diversify(await youtube.search(q, 30), 3) };
  }
  return null;
}
