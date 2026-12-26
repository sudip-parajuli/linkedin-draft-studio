const importForm = document.querySelector('#github-import');
const importStatus = document.querySelector('#github-status');
const importButton = importForm.querySelector('button');

function githubReference(value) {
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('Paste a public GitHub release, pull request, or commit URL.');
  }

  const match = url.pathname.match(/^\/([\w-]+)\/([\w.-]+)\/(pull\/[1-9]\d*|commit\/[a-f0-9]{7,40}|releases\/(?:latest|tag\/.+?))\/?$/);
  if (url.origin !== 'https://github.com' || url.username || url.password || !match) {
    throw new Error('Use a github.com release, pull request, or commit link.');
  }

  const [, owner, repository, path] = match;
  const repoPath = `${owner}/${repository}`;
  if (repository === '.' || repository === '..') throw new Error('Enter a valid repository name.');
  if (path.startsWith('commit/')) return { repoPath, type: 'commit', endpoint: 'commits/' + path.slice(7) };
  if (path.startsWith('pull/')) {
    return { repoPath, type: 'pull', endpoint: 'pulls/' + path.slice(5) };
  }
  if (path === 'releases/latest') return { repoPath, type: 'release', endpoint: path };
  try {
    return { repoPath, type: 'release', endpoint: 'releases/tags/' + encodeURIComponent(decodeURIComponent(path.slice(13))) };
  } catch {
    throw new Error('The release tag in that link is invalid.');
  }
}

async function githubRequest(path) {
  const response = await fetch(`https://api.github.com/repos/${path}`, {
    headers: { Accept: 'application/vnd.github+json' },
    credentials: 'omit',
    signal: AbortSignal.timeout(12000)
  });
  if (response.status === 403 || response.status === 429) {
    throw new Error('GitHub temporarily limited or denied public access. Try again later or enter the milestone manually.');
  }
  if (response.status === 404) {
    throw new Error('GitHub could not find that public release, pull request, or commit. Check the link and repository visibility.');
  }
  if (!response.ok) throw new Error('GitHub is temporarily unavailable. Try again or enter the milestone manually.');

  return response.json();
}

function milestoneFromGitHub(reference, item) {
  if (reference.type === 'commit') {
    const message = item.commit?.message?.trim() || '';
    if (!/^[a-f0-9]{40}$/i.test(item.sha || '') || !message || !item.html_url) throw new Error('GitHub did not return a valid public commit.');
    const [title, ...body] = message.split(/\r?\n/);
    const project = reference.repoPath.split('/')[1].slice(0, 100);
    return { project, milestone: `${project} recorded change ${item.sha.slice(0, 7)} · ${title}`.slice(0, 220), audience: '', details: body.join('\n').trim().slice(0, 800), evidence: item.html_url };
  }
  if (reference.type === 'pull' && !item.merged_at) {
    throw new Error('This pull request has not been merged. Choose a merged pull request.');
  }
  const title = (item.title || item.name || item.tag_name || '').trim();
  const project = (item.base?.repo?.name || reference.repoPath.split('/')[1]).slice(0, 100);
  const milestone = reference.type === 'pull'
    ? `${project} merged #${item.number} · ${title}`
    : `${project} published ${item.prerelease ? 'prerelease ' : 'release '}${item.tag_name}${title && title !== item.tag_name ? ' · ' + title : ''}`;
  return {
    project,
    milestone: milestone.slice(0, 220),
    audience: '',
    details: (item.body || '').trim().slice(0, 800),
    evidence: item.html_url
  };
}

importForm.addEventListener('submit', async event => {
  event.preventDefault();
  importButton.disabled = true;
  importStatus.textContent = 'Reading GitHub…';
  try {
    const reference = githubReference(importForm.elements.githubUrl.value);
    const item = await githubRequest(reference.repoPath + "/" + reference.endpoint);
    const data = milestoneFromGitHub(reference, item);
    if (typeof detachEditor === 'function') detachEditor();
    for (const [key, value] of Object.entries(data)) form.elements.namedItem(key).value = value;
    document.querySelector('#example').value = '';
    post.value = '';
    profile.value = '';
    displaySources([]);
    importStatus.textContent = 'Imported. Edit the notes and add audience context if useful, then generate drafts.';
    form.elements.milestone.focus();
  } catch (error) {
    importStatus.textContent = ['TimeoutError', 'TypeError'].includes(error.name)
      ? 'Could not reach GitHub. Try again or enter the milestone manually.'
      : error.message;
  } finally {
    importButton.disabled = false;
  }
});
