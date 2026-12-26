import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanRepositories, validateRepositories } from '../scripts/scan-github.mjs';

const fixture = (body, status=200, link='') => new Response(JSON.stringify(body), { status, headers: link ? { link } : {} });

test('normalizes and rejects invalid watchlists', () => {
  assert.deepEqual(validateRepositories(['Owner/Project', 'owner/project']), ['owner/project']);
  assert.throws(() => validateRepositories(['owner/..']));
  assert.throws(() => validateRepositories(Array.from({length:11}, (_,i) => `owner/p${i}`)));
});

test('scans only verified public repos, filters unpublished releases/unmerged PRs and follows pages', async () => {
  const called = [];
  const routes = {
    '/repos/owner/public': fixture({private:false, visibility:'public'}),
    '/repos/owner/secret': fixture({private:true, visibility:'private'}),
    '/repos/owner/missing': fixture({},404),
    '/repos/owner/public/releases?per_page=100&page=1': fixture([{id:1,published_at:'2026-12-20',draft:false,body:'x'.repeat(900),html_url:'https://github.com/owner/public/releases/tag/v1'}, {id:2,published_at:'2026-12-21',draft:true}],200,'<https://api.github.com/next>; rel="next"'),
    '/repos/owner/public/releases?per_page=100&page=2': fixture([{id:3,published_at:'2026-12-22',draft:false,html_url:'https://github.com/owner/public/releases/tag/v2'}]),
    '/repos/owner/public/pulls?per_page=100&page=1&state=closed': fixture([{id:10,merged_at:null},{id:11,merged_at:'2026-12-23',html_url:'https://github.com/owner/public/pull/11'}]),
  };
  const fetch = async (url, opts) => { const p=new URL(url); const key=p.pathname+p.search; called.push(key); assert.ok(routes[key],key); assert.equal(opts.redirect,'error'); return routes[key]; };
  const result = await scanRepositories(['owner/public','owner/secret','owner/missing'],fetch,'test-token');
  assert.deepEqual(result.skipped,['owner/secret','owner/missing']);
  assert.deepEqual(result.counts, {'owner/public':{release:2,pull:1}});
  assert.deepEqual(Object.keys(result.feed.items),['pull:11','release:1','release:3']);
  assert.equal(result.feed.items['release:1'].source.body.length,800);
  assert.ok(called.every(p => !p.startsWith('/repos/owner/secret/') && !p.startsWith('/repos/owner/missing/')));
});

test('does not publish a partial feed when metadata checks fail transiently', async () => {
  await assert.rejects(scanRepositories(['owner/public'],async()=>fixture({},503)),/metadata returned HTTP 503/);
});
