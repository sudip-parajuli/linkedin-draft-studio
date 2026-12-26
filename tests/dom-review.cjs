// Optional DOM integration smoke test: npm install --no-save jsdom@26
const { JSDOM, VirtualConsole } = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const origin = 'https://example.github.io/review-studio/';
const hash = 'a'.repeat(40);
let feedReads = 0;
const errors = [];
const source = fs.readFileSync(path.join(root,'index.html'),'utf8')
  .replace(/<script src="(github|watch)\.js\?[^\"]+"><\/script>/g, (_,name)=>'<script>'+fs.readFileSync(path.join(root,name+'.js'),'utf8')+'</script>');
const publicFeed = {version:1,items:{'pull:42':{repo:'owner/project',type:'pull',date:'2026-12-24T10:00:00Z',source:{title:'Ship image conversion',number:42,merged_at:'2026-12-24T10:00:00Z',html_url:'https://github.com/owner/project/pull/42',body:'Added browser conversion.'}}}};
function create(saved) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError',err=>errors.push(err.message));
  return new JSDOM(source, {url:origin, runScripts:'dangerously', pretendToBeVisual:true,virtualConsole,beforeParse(window){
    window.AbortSignal = globalThis.AbortSignal;
    if(saved)window.localStorage.setItem('linkedin-draft-studio-watch-v1',saved);
    window.fetch = async url=>{
      if(url==='https://raw.githubusercontent.com/example/review-studio/draft-feed/milestones.json'){feedReads++;return new Response(JSON.stringify(publicFeed));}
      if(url===`https://api.github.com/repos/owner/project/commits/${hash}`)return new Response(JSON.stringify({sha:hash,commit:{message:'feat: save drafts\n\nStore editable text locally.'},html_url:`https://github.com/owner/project/commit/${hash}`}));
      if(url.startsWith('https://api.github.com/repos/sudipparajuli800/science-youtube-automation/'))return new Response('[]');
      throw new Error(`Unexpected real fetch attempt: ${url}`);
    };
  }});
}
async function run(){
  let dom=create();
  const get = selector=>dom.window.document.querySelector(selector);
  const value = selector=>get(selector).value;
  const text = selector=>get(selector).textContent;
  const event=(selector,type)=>get(selector).dispatchEvent(new dom.window.Event(type,{bubbles:true,cancelable:true}));
  const set=(selector,v,type='input')=>{get(selector).value=v;event(selector,type);};
  const button=label=>[...dom.window.document.querySelectorAll('#watch-queue button')].find(x=>x.textContent===label);
  const wait=async(selector,wanted)=>{for(let i=0;i<100;i++){if(text(selector).includes(wanted))return;await new Promise(r=>setTimeout(r,5));}throw new Error(`Expected ${wanted}, got ${text(selector)}`);};
  assert.equal(feedReads,0);
  get('#watch-auto').checked=true;event('#watch-auto','change');
  await wait('#watch-status','1 new draft queued');
  assert.equal(feedReads,1);
  button('Open draft').click();
  assert.match(value('#post'),/Ship image conversion/);
  set('#post','My reviewed LinkedIn draft.');set('#profile','My reviewed Featured section.');set('#draft-review-state','ready','change');
  const saved=dom.window.localStorage.getItem('linkedin-draft-studio-watch-v1');
  dom.window.close();dom=create(saved);
  await wait('#watch-status','0 new drafts queued');
  assert.equal(dom.window.document.querySelectorAll('#watch-queue li').length,1);
  button('Open draft').click();
  assert.equal(value('#post'),'My reviewed LinkedIn draft.');assert.equal(value('#profile'),'My reviewed Featured section.');assert.equal(value('#draft-review-state'),'ready');
  set('#draft-review-state','shared','change');await wait('#watch-queue','No drafts in this view');
  set('#queue-filter','shared','change');await wait('#watch-queue','Manually shared');
  button('Dismiss').click();set('#queue-filter','dismissed','change');button('Restore').click();set('#queue-filter','shared','change');await wait('#watch-queue','Manually shared');
  set('#example','toolpot','change');get('#save-draft').click();set('#post','Edited ToolPot post');
  set('#github-url',`https://github.com/owner/project/commit/${hash}`);event('#github-import','submit');await wait('#github-status','Imported');
  assert.match(value('#milestone'),/recorded change aaaaaaa/);assert.equal(value('#details'),'Store editable text locally.');
  event('#brief','submit');get('#save-draft').click();set('#queue-filter','all','change');assert.equal(dom.window.document.querySelectorAll('#watch-queue li').length,3);get('#new-blank').click();assert.equal(value('#project'),'');assert.equal(value('#post'),'');assert.equal(dom.window.document.querySelectorAll('#watch-queue li').length,3);
  get('#watch-science').click();await wait('#watch-list','sudipparajuli800/science-youtube-automation');await wait('#watch-status','0 new drafts queued');
  assert.deepEqual(errors,[]);
  dom.window.close();
  console.log('PASS: scheduled opt-in, deduplication, persistence, editorial states, dismissal/restore, manual draft, commit import, opt-in public science watch. All requests mocked.');
}
run().catch(error=>{console.error(error);process.exit(1);});
