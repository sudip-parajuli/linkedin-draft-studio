import { readFile, writeFile } from 'node:fs/promises';

const output = process.argv[2];
if (!output) throw new Error('Supply a path for the draft feed.');
const repos = JSON.parse(await readFile(new URL('../watched-repos.json', import.meta.url), 'utf8'));
const repositoryPattern = /^[a-z\d-]+\/(?!\.{1,2}$)[a-z\d_.-]+$/i;
if (!Array.isArray(repos) || repos.length > 10 || !repos.every(repo => typeof repo === 'string' && repositoryPattern.test(repo))) {
  throw new Error('watched-repos.json must list up to 10 public owner/repo names.');
}

const headers = { Accept: 'application/vnd.github+json' };
if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;

async function* list(repo, kind, query = '') {
  for (let page = 1; ; page++) {
    const response = await fetch('https://api.github.com/repos/' + repo + '/' + kind + '?per_page=100&page=' + page + query, {
      headers,
      signal: AbortSignal.timeout(20000),
      redirect: 'error'
    });
    if (!response.ok) throw new Error(repo + ' ' + kind + ' returned HTTP ' + response.status);
    yield* await response.json();
    if (!response.headers.get('link')?.includes('rel="next"')) return;
  }
}

const items = {};
const counts = {};
for (const repo of new Set(repos.map(value => value.toLowerCase()))) {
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

const feed = { version: 1, items: Object.fromEntries(Object.entries(items).sort(([a], [b]) => a.localeCompare(b))) };
await writeFile(output, JSON.stringify(feed, null, 2) + '\n');
console.log(JSON.stringify(counts, null, 2));
