# LinkedIn Draft Studio

[Open the live studio](https://sudip-parajuli.github.io/linkedin-draft-studio/) to draft a LinkedIn post or Featured entry. Start with a manual milestone, a built-in example, or a public GitHub release, merged pull request or commit URL. Tagged releases and the latest-release link work. Commit imports use the commit message only (not the patch), and represent a change rather than proof of a public launch. Review imported notes and add audience context before generating drafts.

The site reads public milestone metadata from GitHub's REST API without credentials or paid services, subject to GitHub's public API limits. Imported notes are editable and limited to 800 characters. Save a manual draft to the queue to keep it in local browser storage. Opening a queued draft saves subsequent edits locally. Use the review state to separate drafts in review, ready for manual sharing, and those you manually shared. Copying does not mark a draft as shared. Status and draft text are never uploaded by the studio. No LinkedIn account connection, automatic publication, scheduling, or image generation is included.

## Watchlist

Add up to 10 public repositories to watch in this browser. The first check imports recent published releases and merged PRs; later checks deduplicate sources and retain reviewed/dismissed items. They check up to 30 releases and 30 recently updated closed PRs per repository. Check now refreshes manually. When open and visible, the site checks every 30 minutes. The Daily Deep Space suggestion is opt-in. The watchlist, queue and edits are local to this browser and do not sync across devices. Dismissed entries can be restored from the Dismissed view (older dismissal markers may need another refresh).

## Scheduled checks with GitHub Actions

Every six hours or on a relevant push to main, the scanner fetches the configured public repositories in `watched-repos.json` and writes public release and merged PR metadata to the `draft-feed` branch. **Load scheduled drafts** imports that feed into the browser queue. Enable **Automatically load scheduled drafts** to import it when the page opens or the visible-page check is due; this does not publish anything to LinkedIn. Automatic feed discovery works on the default github.io project URL.

To run independently, fork the public repository, edit `watched-repos.json`, enable Actions and GitHub Pages (from the main branch root), then run **Scan GitHub milestones**. Only list public repositories whose public milestone notes you intend to include in a public feed. The scanner checks repo visibility before fetching bodies and skips non-public or unavailable repos. Adding a repository in the browser alone does not add it to your hosted feed. GitHub may delay runs or disable schedules after prolonged inactivity.

## Development checks

Run `node --test tests/scan-github.test.mjs` to test scheduled scanning with mocked GitHub responses, including private-repository isolation, paging, and filtering unmerged/draft entries. Run `node --check github.js && node --check watch.js` to validate the browser scripts. With `jsdom@26` installed locally, `node tests/dom-review.cjs` exercises the queue, storage, review status and explicit commit import without live requests. An optional Playwright check (`node tests/browser-review.cjs`, with Playwright and Chromium installed) exercises the same path in a real browser.

The scheduled scanner only monitors published releases and merged pull requests; use the explicit import form for significant direct commits. This avoids flooding a professional review queue with routine commits.
