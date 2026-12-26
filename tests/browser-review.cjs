const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, headless:true});
  try {
    const page = await browser.newPage();
    const origin = 'https://example.github.io/review-studio/';
    const repoRoot = path.resolve(__dirname,'..');
    const errors = [];
    let feedReads = 0;
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('https://example.github.io/review-studio/**',async route=> {
      const file = new URL(route.request().url()).pathname.split('/').pop() || 'index.html';
      const body = await fs.readFile(path.join(repoRoot,file));
      await route.fulfill({status:200,contentType:file.endsWith('.js')?'application/javascript':'text/html',body});
    });
    await page.route('https://raw.githubusercontent.com/example/review-studio/draft-feed/milestones.json',async route=> {
      feedReads++;
      await route.fulfill({json:{version:1,items:{'pull:42':{repo:'owner/project',type:'pull',date:'2026-12-24T10:00:00Z',source:{title:'Ship image conversion',number:42,merged_at:'2026-12-24T10:00:00Z',html_url:'https://github.com/owner/project/pull/42',body:'Added browser conversion.'}}}}});
    });
    const commitHash='a'.repeat(40);
    await page.route('https://api.github.com/repos/owner/project/commits/*',route=>route.fulfill({json:{sha:commitHash,commit:{message:'feat: save drafts\n\nStore editable text locally.'},html_url:`https://github.com/owner/project/commit/${commitHash}`}}));
    await page.route('https://api.github.com/repos/sudipparajuli800/science-youtube-automation/**',route=>route.fulfill({json:[]}));
    const waitText = (selector,text)=>page.waitForFunction(({selector,text})=>document.querySelector(selector).textContent.includes(text),{selector,text});
    await page.goto(origin);
    assert.equal(feedReads,0);
    await page.locator('#watch-auto').check();
    await waitText('#watch-status','1 new draft queued');
    assert.equal(feedReads,1);
    await page.getByRole('button',{name:'Open draft'}).click();
    assert.match(await page.locator('#post').inputValue(),/Ship image conversion/);
    await page.locator('#post').fill('My reviewed LinkedIn draft.');
    await page.locator('#profile').fill('My reviewed Featured section.');
    await page.locator('#draft-review-state').selectOption('ready');
    await page.reload();
    await waitText('#watch-status','0 new drafts queued');
    assert.equal(await page.locator('#watch-queue li').count(),1);
    await page.getByRole('button',{name:'Open draft'}).click();
    assert.equal(await page.locator('#post').inputValue(),'My reviewed LinkedIn draft.');
    assert.equal(await page.locator('#profile').inputValue(),'My reviewed Featured section.');
    assert.equal(await page.locator('#draft-review-state').inputValue(),'ready');
    await page.locator('#draft-review-state').selectOption('shared');
    await waitText('#watch-queue','No drafts in this view');
    await page.locator('#queue-filter').selectOption('shared');
    await waitText('#watch-queue','Manually shared');
    await page.getByRole('button',{name:'Dismiss',exact:true}).click();
    await page.locator('#queue-filter').selectOption('dismissed');
    await page.getByRole('button',{name:'Restore'}).click();
    await page.locator('#queue-filter').selectOption('shared');
    await waitText('#watch-queue','Manually shared');
    // Manual example is saved separately; import of a commit must not overwrite the earlier draft.
    await page.locator('#example').selectOption('toolpot');
    await page.locator('#save-draft').click();
    await page.locator('#post').fill('Edited ToolPot post');
    await page.locator('#github-url').fill(`https://github.com/owner/project/commit/${commitHash}`);
    await page.getByRole('button',{name:'Import milestone'}).click();
    await waitText('#github-status','Imported');
    assert.match(await page.locator('#milestone').inputValue(),/recorded change aaaaaaa/);
    assert.equal(await page.locator('#details').inputValue(),'Store editable text locally.');
    await page.getByRole('button',{name:'Generate drafts'}).click();
    await page.locator('#save-draft').click();
    await page.locator('#queue-filter').selectOption('all');
    assert.equal(await page.locator('#watch-queue li').count(),3);
    await page.locator('#watch-science').click();
    await waitText('#watch-list','sudipparajuli800/science-youtube-automation');
    assert.deepEqual(errors,[]);
    console.log('PASS: opt-in scheduled import, dedupe, saved edits across reload, review states, dismiss/restore, manual creation, commit import, science watchlist suggestion; no live requests or LinkedIn actions.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
