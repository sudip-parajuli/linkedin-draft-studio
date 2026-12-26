import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const repositoryPattern = /^[a-z\d-]+\/(?!\.{1,2}$)[a-z\d_.-]+$/i;

export function validateRepositories(repos) {
  if (!Array.isArray(repos) || repos.length > 10 || !repos.every(repo => typeof repo === 'string' && repositoryPattern.test(repo))) {
    throw new Error('watched-repos.json must list up to 10 public owner/repo names.');
  }
  return [...new Set(repos.map(value => value.toLowerCase()))];
}

export async function scanRepositories(repos, request = fetch, token = '') {
  const headers = { Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const get = path => request('https://api.github.com/repos/' + path, {
    headers, signal: AbortSignal.timeout(20000), redirect: 'error'
  });
  async function* list(repo, kind, query = '') {
    for (let page = 1; ; page++) {
      const response = await get(repo + '/' + kind + '?per_page=100&page=' + page + query);
      if (!response.ok) throw new Error(repo + ' ' + kind + ' returned HTTP ' + response.status);
      const results = await response.json();
      if (!Array.isArray(results)) throw new Error(repo + ' ' + kind + ' returned an invalid list');
      yield* results;
      if (!response.headers.get('link')?.includes('rel="next"')) return;
    }
  }

  const items = {};
  const counts = {};
  const skipped = [];
  for (const repo of validateRepositories(repos)) {
    // A token may be able to read non-public repositories. Check visibility before
    // fetching any milestone body because the destination feed is intentionally public.
    const metadata = await get(repo);
    if (metadata.status === 404) { skipped.push(repo); continue; }
    if (!metadata.ok) throw new Error(repo + ' metadata returned HTTP ' + metadata.status);
    const info = await metadata.json();
    if (info.private !== false || info.visibility !== 'public') { skipped.push(repo); continue; }
    counts[repo] = {};
    for (const [kind, endpoint, dateField, query] of [
      ['release', 'releases', 'published_at', ''],
      ['pull', 'pulls', 'merged_at', '&state=closed']
    ]) {
      let count = 0;
      for await (const item of list(repo, endpoint, query)) {
        if (!item[dateField] || item.draft) continue;
        items[kind + ':' + item.id] = {
          repo,
          type: kind,
          date: item[dateField],
          source: {
            title: item.title,
            name: item.name,
            tag_name: item.tag_name,
            prerelease: item.prerelease,
            number: item.number,
            merged_at: item.merged_at,
            body: (item.body || '').slice(0, 800),
            html_url: item.html_url
          }
        };
        count++;
      }
      counts[repo][kind] = count;
    }
  }
  return { feed: { version: 1, items: Object.fromEntries(Object.entries(items).sort(([a], [b]) => a.localeCompare(b))) }, counts, skipped };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = process.argv[2];
  if (!output) throw new Error('Supply a path for the draft feed.');
  const repos = JSON.parse(await readFile(new URL('../watched-repos.json', import.meta.url), 'utf8'));
  const { feed, counts, skipped } = await scanRepositories(repos, fetch, process.env.GITHUB_TOKEN);
  await writeFile(output, JSON.stringify(feed, null, 2) + '\n');
  if (skipped.length) console.warn('Skipped non-public or unavailable configured repositories: ' + skipped.join(', '));
  console.log(JSON.stringify(counts, null, 2));
}
