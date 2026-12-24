# LinkedIn Draft Studio

Open index.html to draft a LinkedIn post and Featured entry. Start with a manual milestone, a built-in example, or a public github.com release or merged pull request URL. Tagged releases and the latest-release link work. Review imported notes and add audience context before generating and copying drafts.

The site reads public milestone metadata directly from GitHub's REST API. It needs no credentials, backend, or paid services and is subject to GitHub's public API limits. Imported Markdown is editable text. Notes imported into the milestone form are limited to 800 characters. Drafts stay in the current tab. Copying is manual and the site does not connect to LinkedIn.

Host the files from the root of the main branch on GitHub Pages.

The watchlist stores up to 10 public repositories, queued milestones, and dismissal markers in local browser storage. It checks the latest page of up to 30 releases and 30 recently updated closed PRs per repo and queues published releases and confirmed merges once. It backfills recent results on the first check. Use Check now to refresh manually. Automatic checks run when the page is visible and a check is due, with a 30-minute interval. Checks do not run when the site is closed and the queue does not sync across browsers.

## Scheduled checks with GitHub Actions

The public repository runs the scanner every six hours and on relevant pushes to main. The browser merges the published feed into the queue when checking watched repositories. **Load scheduled drafts** brings in the whole configured feed. Automatic browser discovery works on the default github.io project URL.

To run independently, fork this repository publicly, edit watched-repos.json, enable Actions and GitHub Pages, then run **Scan GitHub milestones**. Its built-in GitHub token writes public milestone metadata to the draft-feed branch. Only include public repositories whose release and PR notes you want in a public feed. Adding a repository in the browser enables local monitoring. Add it to watched-repos.json in your own fork to enable scheduled monitoring. Enable scheduled workflows in new forks. GitHub may delay runs or disable schedules after prolonged inactivity.

The scheduled scanner includes published releases and merged pull requests. Commits, LinkedIn publishing and scheduling, and image generation are outside this version. Every generated post requires manual review and copying.
