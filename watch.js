const watchKey = 'linkedin-draft-studio-watch-v1';
const watchForm = document.querySelector('#watch-form');
const watchInput = document.querySelector('#watch-repo');
const watchButton = document.querySelector('#watch-check');
const scheduledButton = document.querySelector('#watch-scheduled');
const watchStatus = document.querySelector('#watch-status');
const watchList = document.querySelector('#watch-list');
const watchQueue = document.querySelector('#watch-queue');
const checkInterval = 30 * 60 * 1000;
let watchState = { repos: [], entries: {} };
let checking = false;
let lastAttempt = -Infinity;
let storageAvailable = true;

try {
  const saved = localStorage.getItem(watchKey);
  if (saved) watchState = JSON.parse(saved);
} catch {
  storageAvailable = false;
}

function saveWatchState(next) {
  try {
    localStorage.setItem(watchKey, JSON.stringify(next));
    watchState = next;
    renderWatchlist();
    return true;
  } catch {
    watchStatus.textContent = 'Could not save the watchlist. Check that browser storage is available.';
    return false;
  }
}

function parseRepository(value) {
  const match = value.trim().match(/^(?:https:\/\/github\.com\/)?([a-z\d-]+)\/([a-z\d_.-]+?)\/?$/i);
  if (!match || ['.', '..'].includes(match[2])) {
    throw new Error('Enter a public GitHub repository as owner/repo or its github.com URL.');
  }
  return (match[1] + '/' + match[2]).toLowerCase();
}

function watchAction(label, callback) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.textContent = label;
  button.disabled = checking;
  button.addEventListener('click', callback);
  return button;
}

function renderWatchlist() {
  scheduledButton.disabled = checking || !storageAvailable || !scheduledFeedUrl();
  watchButton.disabled = checking || !storageAvailable || !watchState.repos.length;
  watchForm.querySelector('button').disabled = checking || !storageAvailable;
  watchList.replaceChildren(...watchState.repos.map(repo => {
    const row = document.createElement('li');
    row.append(repo, watchAction('Unwatch', () => {
      if (saveWatchState({ ...watchState, repos: watchState.repos.filter(value => value !== repo) })) {
        watchStatus.textContent = 'Repository removed. Previously queued drafts are still available.';
      }
    }));
    return row;
  }));

  const entries = Object.entries(watchState.entries)
    .filter(([, entry]) => !entry.dismissed)
    .sort(([, left], [, right]) => right.date.localeCompare(left.date));
  watchQueue.replaceChildren(...entries.map(([key, entry]) => {
    const row = document.createElement('li');
    row.append(entry.data.milestone, watchAction('Open draft', () => {
      for (const [field, value] of Object.entries(entry.data)) form.elements.namedItem(field).value = value;
      document.querySelector('#example').value = '';
      render();
      post.focus();
    }), watchAction('Dismiss', () => {
      saveWatchState({ ...watchState, entries: { ...watchState.entries, [key]: { dismissed: true } } });
    }));
    return row;
  }));
  if (!entries.length) {
    const row = document.createElement('li');
    row.textContent = 'No drafts queued.';
    watchQueue.append(row);
  }
}

async function checkWatchedRepos(repos = watchState.repos, scheduledOnly = false) {
  if (checking || !storageAvailable || (!repos.length && !scheduledOnly)) return;
  checking = true;
  lastAttempt = Date.now();
  renderWatchlist();
  watchStatus.textContent = 'Checking GitHub…';
  const entries = {};
  const errors = [];
  let added = 0;

  const feedUrl = scheduledFeedUrl();
  if (feedUrl) {
    try {
      const response = await fetch(feedUrl, { cache: 'no-cache', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('Scheduled feed unavailable');
      const feed = await response.json();
      if (feed.version !== 1) throw new Error('Unknown feed version');
      for (const [key, item] of Object.entries(feed.items)) {
        if ((!scheduledOnly && !repos.includes(item.repo)) || Object.hasOwn(watchState.entries, key)) continue;
        entries[key] = { date: item.date, data: milestoneFromGitHub({ repoPath: item.repo, type: item.type }, item.source) };
        added++;
      }
    } catch {
      if (scheduledOnly) errors.push('the scheduled feed');
    }
  }

  for (const repoPath of scheduledOnly ? [] : repos) {
    const feeds = [
      { type: 'release', path: 'releases?per_page=30', date: 'published_at' },
      { type: 'pull', path: 'pulls?state=closed&sort=updated&direction=desc&per_page=30', date: 'merged_at' }
    ];
    const results = await Promise.allSettled(feeds.map(feed => githubRequest(repoPath + '/' + feed.path)));
    for (const [index, result] of results.entries()) {
      const feed = feeds[index];
      if (result.status === 'rejected') {
        errors.push(repoPath + (feed.type === 'pull' ? ' pull requests' : ' releases'));
        continue;
      }
      for (const item of result.value) {
        if (!item[feed.date] || item.draft) continue;
        const key = feed.type + ':' + item.id;
        if (Object.hasOwn(watchState.entries, key) || Object.hasOwn(entries, key)) continue;
        entries[key] = { date: item[feed.date], data: milestoneFromGitHub({ repoPath, type: feed.type }, item) };
        added++;
      }
    }
  }

  checking = false;
  if (saveWatchState({ ...watchState, entries: { ...entries, ...watchState.entries } })) {
    const count = added === 1 ? '1 new draft queued.' : added + ' new drafts queued.';
    watchStatus.textContent = errors.length
      ? count + ' Could not check ' + errors.join(', ') + '. Verify the repositories are public or try again later.'
      : count;
  } else {
    renderWatchlist();
  }
}

watchForm.addEventListener('submit', event => {
  event.preventDefault();
  try {
    const repo = parseRepository(watchInput.value);
    if (watchState.repos.includes(repo)) throw new Error('This repository is already on your watchlist.');
    if (watchState.repos.length >= 10) throw new Error('You can watch up to 10 repositories in this browser.');
    if (saveWatchState({ ...watchState, repos: [...watchState.repos, repo] })) {
      watchInput.value = '';
      checkWatchedRepos([repo]);
    }
  } catch (error) {
    watchStatus.textContent = error.message;
  }
});

function checkWhenVisible() {
  if (document.visibilityState === 'visible' && Date.now() - lastAttempt >= checkInterval) checkWatchedRepos();
}

function scheduledFeedUrl() {
  const match = location.hostname.match(/^([a-z\d-]+)\.github\.io$/i);
  const project = location.pathname.split('/')[1];
  if (!match || !/^[\w.-]+$/.test(project)) return '';
  return 'https://raw.githubusercontent.com/' + match[1] + '/' + project + '/draft-feed/milestones.json';
}

scheduledButton.addEventListener('click', () => checkWatchedRepos([], true));
watchButton.addEventListener('click', () => checkWatchedRepos());
window.addEventListener('storage', event => {
  if (event.key !== watchKey && event.key !== null) return;
  watchState = event.newValue ? JSON.parse(event.newValue) : { repos: [], entries: {} };
  renderWatchlist();
});
document.addEventListener('visibilitychange', checkWhenVisible);
setInterval(checkWhenVisible, 60 * 1000);
renderWatchlist();
if (!storageAvailable) watchStatus.textContent = 'Browser storage is unavailable. You can still import individual milestones.';
checkWhenVisible();
