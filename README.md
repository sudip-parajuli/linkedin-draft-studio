# LinkedIn Draft Studio

Open index.html to draft a LinkedIn post and Featured entry. Start with a manual milestone, a built-in example, or a public github.com release or merged pull request URL. Tagged releases and the latest-release link work. Review imported notes and add audience context before generating and copying drafts.

The site reads public milestone metadata directly from GitHub's REST API. It needs no credentials, backend, or paid services and is subject to GitHub's public API limits. Imported Markdown is editable text. Notes imported into the milestone form are limited to 800 characters. Drafts stay in the current tab. Copying is manual and the site does not connect to LinkedIn.

Host the files from the root of the main branch on GitHub Pages.

The watchlist stores up to 10 public repositories, queued milestones, and dismissal markers in local browser storage. It checks the latest page of up to 30 releases and 30 recently updated closed PRs per repo and queues published releases and confirmed merges once. It backfills recent results on the first check. Use Check now to refresh manually. Automatic checks run when the page is visible and a check is due, with a 30-minute interval. Checks do not run when the site is closed and the queue does not sync across browsers.
