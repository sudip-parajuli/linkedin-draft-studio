const watchKey = 'linkedin-draft-studio-watch-v1';
const watchForm = document.querySelector('#watch-form');
const watchInput = document.querySelector('#watch-repo');
const watchButton = document.querySelector('#watch-check');
const scheduledButton = document.querySelector('#watch-scheduled');
const autoFeed = document.querySelector('#watch-auto');
const scienceButton = document.querySelector('#watch-science');
const watchStatus = document.querySelector('#watch-status');
const watchList = document.querySelector('#watch-list');
const watchQueue = document.querySelector('#watch-queue');
const filterQueue = document.querySelector('#queue-filter');
const reviewState = document.querySelector('#draft-review-state');
const saveDraftButton = document.querySelector('#save-draft');
const storageStatus = document.querySelector('#draft-storage-status');
const checkInterval = 30 * 60 * 1000;
const statusLabels = { draft: 'In review', ready: 'Ready to share manually', shared: 'Manually shared' };
const initialState = () => ({ repos: [], entries: {}, autoFeed: false });
let watchState = initialState();
let checking = false;
let lastAttempt = -Infinity;
let storageAvailable = true;
let activeDraftKey = null;
let loadingEditor = false;

function parseState(raw) {
  if (!raw) return initialState();
  const saved = JSON.parse(raw);
  if (!saved || !Array.isArray(saved.repos) || !saved.entries || typeof saved.entries !== 'object' || Array.isArray(saved.entries)) {
    throw new Error('Invalid saved watchlist');
  }
  return { repos: saved.repos, entries: saved.entries, autoFeed: saved.autoFeed === true };
}
try {
  watchState = parseState(localStorage.getItem(watchKey));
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
  button.addEventListener('click', callback);
  return button;
}

function renderWatchlist() {
  const feedAvailable = Boolean(scheduledFeedUrl());
  scheduledButton.disabled = checking || !storageAvailable || !feedAvailable;
  autoFeed.disabled = !storageAvailable || !feedAvailable;
  autoFeed.checked = watchState.autoFeed && feedAvailable;
  watchButton.disabled = checking || !storageAvailable || (!watchState.repos.length && !watchState.autoFeed);
  watchForm.querySelector('button').disabled = checking || !storageAvailable;
  scienceButton.disabled = checking || !storageAvailable || watchState.repos.includes('sudipparajuli800/science-youtube-automation');
  saveDraftButton.disabled = !storageAvailable;
  watchList.replaceChildren(...watchState.repos.map(repo => {
    const row = document.createElement('li');
    const button = watchAction('Unwatch', () => {
      if (saveWatchState({ ...watchState, repos: watchState.repos.filter(value => value !== repo) })) {
        watchStatus.textContent = 'Repository removed. Previously queued drafts are still available.';
      }
    });
    button.disabled = checking;
    row.append(repo, button);
    return row;
  }));

  const entries = Object.entries(watchState.entries)
    .filter(([, entry]) => {
      if (filterQueue.value === 'dismissed') return entry.dismissed === true;
      if (entry.dismissed || !entry.data) return false;
      if (filterQueue.value === 'shared') return entry.status === 'shared';
      return filterQueue.value === 'all' || entry.status !== 'shared';
    })
    .sort(([, left], [, right]) => (right.date || '').localeCompare(left.date || ''));
  watchQueue.replaceChildren(...entries.map(([key, entry]) => {
    const row = document.createElement('li');
    if (entry.dismissed) {
      row.append(entry.data?.milestone || 'Previously dismissed milestone', watchAction('Restore', () => {
        if (!entry.data) {
          // Earlier versions stored only a dismissal marker; remove it so the next scan may retrieve the source again.
          const next = { ...watchState.entries };
          delete next[key];
          if (saveWatchState({ ...watchState, entries: next })) watchStatus.textContent = 'Dismissal cleared. Check the feed again to recover this milestone.';
        } else {
          saveWatchState({ ...watchState, entries: { ...watchState.entries, [key]: { ...entry, dismissed: false } } });
        }
      }));
      return row;
    }
    row.append(entry.data.milestone || 'Untitled draft');
    const meta = document.createElement('span');
    meta.className = 'draft-meta';
    meta.textContent = [entry.date?.slice(0, 10), statusLabels[entry.status] || 'New draft', key === activeDraftKey ? 'Open in editor' : null].filter(Boolean).join(' · ');
    const actions = document.createElement('div');
    actions.className = 'queue-actions';
    actions.append(watchAction('Open draft', () => openDraft(key)), watchAction('Dismiss', () => {
      if (activeDraftKey === key) detachEditor();
      const current = watchState.entries[key];
      saveWatchState({ ...watchState, entries: { ...watchState.entries, [key]: { ...current, dismissed: true } } });
    }));
    row.append(meta, actions);
    return row;
  }));
  if (!entries.length) {
    const row = document.createElement('li');
    row.textContent = 'No drafts in this view.';
    watchQueue.append(row);
  }
}

function newEntry(item, reference, date) {
  return { date, data: milestoneFromGitHub(reference, item) };
}

function openDraft(key) {
  if (activeDraftKey) saveActiveEditor();
  const entry = watchState.entries[key];
  if (!entry?.data || entry.dismissed) return;
  loadingEditor = true;
  activeDraftKey = key;
  for (const [field, value] of Object.entries(entry.data)) {
    const input = form.elements.namedItem(field);
    if (input) input.value = value;
  }
  document.querySelector('#example').value = '';
  reviewState.value = statusLabels[entry.status] ? entry.status : 'draft';
  if (entry.drafts) {
    post.value = entry.drafts.post || '';
    profile.value = entry.drafts.profile || '';
    try { displaySources(build(readBrief()).urls); } catch { displaySources([]); }
  } else {
    render();
  }
  loadingEditor = false;
  storageStatus.textContent = 'Saved in this browser. Your edits are saved as you type.';
  saveActiveEditor();
  post.focus();
}

function saveActiveEditor() {
  if (loadingEditor || !activeDraftKey || !storageAvailable) return false;
  const entry = watchState.entries[activeDraftKey];
  if (!entry || entry.dismissed) return false;
  const next = { ...entry, data: readBrief(), drafts: { post: post.value, profile: profile.value }, status: reviewState.value };
  if (!saveWatchState({ ...watchState, entries: { ...watchState.entries, [activeDraftKey]: next } })) {
    storageStatus.textContent = 'Draft was not saved. Copy your work before closing the tab.';
    return false;
  }
  storageStatus.textContent = 'Saved in this browser. Your edits are saved as you type.';
  return true;
}

function detachEditor() {
  if (activeDraftKey) saveActiveEditor();
  activeDraftKey = null;
  reviewState.value = 'draft';
  storageStatus.textContent = 'Use Save draft to queue to keep a manual draft.';
  renderWatchlist();
}

document.querySelector('#new-blank').addEventListener('click', () => {
  detachEditor();
  form.reset();
  post.value = '';
  profile.value = '';
  displaySources([]);
  status.textContent = '';
  form.elements.project.focus();
});
saveDraftButton.addEventListener('click', () => {
  if (!post.value.trim() && !profile.value.trim() && !render()) return;
  if (activeDraftKey) { saveActiveEditor(); return; }
  const data = readBrief();
  try { build(data); } catch (error) { storageStatus.textContent = error.message; return; }
  const key = 'manual:' + (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const entry = { date: new Date().toISOString(), data, drafts: { post: post.value, profile: profile.value }, status: reviewState.value };
  if (saveWatchState({ ...watchState, entries: { ...watchState.entries, [key]: entry } })) {
    activeDraftKey = key;
    storageStatus.textContent = 'Saved in this browser. Your edits are saved as you type.';
    renderWatchlist();
  }
});
form.addEventListener('input', event => { if (event.target.id !== 'example') saveActiveEditor(); });
post.addEventListener('input', saveActiveEditor);
profile.addEventListener('input', saveActiveEditor);
reviewState.addEventListener('change', () => {
  if (activeDraftKey) saveActiveEditor();
  else storageStatus.textContent = 'Save draft to queue to keep this review status.';
});
filterQueue.addEventListener('change', renderWatchlist);

async function checkWatchedRepos(repos = watchState.repos, scheduledOnly = false) {
  const includeAllScheduled = scheduledOnly || watchState.autoFeed;
  if (checking || !storageAvailable || (!repos.length && !includeAllScheduled)) return;
  checking = true;
  lastAttempt = Date.now();
  renderWatchlist();
  watchStatus.textContent = 'Checking GitHub…';
  const entries = {};
  const errors = [];

  try {
    const feedUrl = scheduledFeedUrl();
    if (feedUrl) {
      try {
        const response = await fetch(feedUrl, { cache: 'no-cache', signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error('Scheduled feed unavailable');
        const feed = await response.json();
        if (feed.version !== 1 || !feed.items || typeof feed.items !== 'object') throw new Error('Unknown feed version');
        for (const [key, item] of Object.entries(feed.items)) {
          if ((!includeAllScheduled && !repos.includes(item.repo)) || Object.hasOwn(watchState.entries, key)) continue;
          entries[key] = newEntry(item.source, { repoPath: item.repo, type: item.type }, item.date);
        }
      } catch {
        if (includeAllScheduled) errors.push('the scheduled feed');
      }
    } else if (includeAllScheduled) {
      errors.push('the scheduled feed (available on GitHub Pages)');
    }

    for (const repoPath of scheduledOnly ? [] : repos) {
      const feeds = [
        { type: 'release', path: 'releases?per_page=30', date: 'published_at' },
        { type: 'pull', path: 'pulls?state=closed&sort=updated&direction=desc&per_page=30', date: 'merged_at' }
      ];
      const results = await Promise.allSettled(feeds.map(feed => githubRequest(repoPath + '/' + feed.path)));
      for (const [index, result] of results.entries()) {
        const feed = feeds[index];
        if (result.status === 'rejected' || !Array.isArray(result.value)) {
          errors.push(repoPath + (feed.type === 'pull' ? ' pull requests' : ' releases'));
          continue;
        }
        for (const item of result.value) {
          if (!item[feed.date] || item.draft) continue;
          const key = feed.type + ':' + item.id;
          if (Object.hasOwn(watchState.entries, key) || Object.hasOwn(entries, key)) continue;
          entries[key] = newEntry(item, { repoPath, type: feed.type }, item[feed.date]);
        }
      }
    }
  } catch (error) {
    errors.push('one or more milestone sources');
  } finally {
    checking = false;
    // Re-read state: edits, dismissals, and new manual drafts entered during fetches take precedence.
    const freshEntries = Object.fromEntries(Object.entries(entries).filter(([key]) => !Object.hasOwn(watchState.entries, key)));
    if (saveWatchState({ ...watchState, entries: { ...freshEntries, ...watchState.entries } })) {
      const added = Object.keys(freshEntries).length;
      const count = added === 1 ? '1 new draft queued.' : added + ' new drafts queued.';
      watchStatus.textContent = errors.length
        ? count + ' Could not check ' + errors.join(', ') + '. Verify the repositories are public or try again later.'
        : count;
    } else renderWatchlist();
  }
}

function addRepository(value) {
  try {
    const repo = parseRepository(value);
    if (watchState.repos.includes(repo)) throw new Error('This repository is already on your watchlist.');
    if (watchState.repos.length >= 10) throw new Error('You can watch up to 10 repositories in this browser.');
    if (saveWatchState({ ...watchState, repos: [...watchState.repos, repo] })) {
      watchInput.value = '';
      checkWatchedRepos([repo]);
    }
  } catch (error) { watchStatus.textContent = error.message; }
}
watchForm.addEventListener('submit', event => { event.preventDefault(); addRepository(watchInput.value); });
scienceButton.addEventListener('click', () => addRepository('sudipparajuli800/Science-Youtube-Automation'));

function checkWhenVisible() {
  if (document.visibilityState === 'visible' && Date.now() - lastAttempt >= checkInterval) checkWatchedRepos();
}

function scheduledFeedUrl() {
  const match = location.hostname.match(/^([a-z\d-]+)\.github\.io$/i);
  const project = location.pathname.split('/')[1];
  if (!match || !/^[\w.-]+$/.test(project)) return '';
  return 'https://raw.githubusercontent.com/' + match[1] + '/' + project + '/draft-feed/milestones.json';
}

autoFeed.addEventListener('change', () => {
  if (saveWatchState({ ...watchState, autoFeed: autoFeed.checked }) && watchState.autoFeed) checkWatchedRepos([], true);
});
scheduledButton.addEventListener('click', () => checkWatchedRepos([], true));
watchButton.addEventListener('click', () => checkWatchedRepos());
window.addEventListener('storage', event => {
  if (event.key !== watchKey && event.key !== null) return;
  try {
    watchState = parseState(event.newValue);
    if (activeDraftKey && !watchState.entries[activeDraftKey]) activeDraftKey = null;
    renderWatchlist();
  } catch { watchStatus.textContent = 'Could not read updated browser storage.'; }
});
document.addEventListener('visibilitychange', checkWhenVisible);
setInterval(checkWhenVisible, 60 * 1000);
renderWatchlist();
if (!storageAvailable) watchStatus.textContent = 'Browser storage is unavailable. You can still import individual milestones.';
checkWhenVisible();
