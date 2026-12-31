// 로그인 없이 확장을 확인하는 가짜 PR 페이지. 버튼은 가짜지만 diff와 AI 답은 진짜다.
// 실행: node test/preview-server.js  →  http://localhost:4173/sindresorhus/ky/pull/881
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { send } from './chrome-shim.js';
import '../src/background.js';

const PORT = 4173;
const REAL = [[/\/pull\//, 'https://github.com'], [/merge_requests/, 'https://gitlab.com'], [/pullrequests/, 'https://bitbucket.org']];
const LANG = process.env.PRQ_LANG || 'en';
const MESSAGES = await readFile(new URL('../_locales/' + LANG + '/messages.json', import.meta.url), 'utf8');
// 설정 화면까지 같은 가짜 chrome으로 돌린다. 저장은 이 서버의 메모리에만 된다.
const SHIM = 'const rpc=(m)=>fetch("/rpc",{method:"POST",body:JSON.stringify(m)}).then(r=>r.json());const MSG=' + MESSAGES.replace(/\n/g, '') + ';window.chrome={i18n:{getUILanguage:()=>"' + LANG + '",getMessage:(k,a=[])=>MSG[k].message.replace(/[$]([0-9])/g,(_,n)=>a[n-1])},runtime:{onMessage:{addListener:(f)=>{window.onMsg=f}},sendMessage:async(m)=>{const r=await rpc(m);if(m.type==="gate")openPanel();return r}},tabs:{sendMessage:async(_,m)=>{let ok;parent.onMsg(m,{},(v)=>{ok=v});return ok}},storage:{session:{get:(k)=>rpc({type:"_get",k,area:"session"}),onChanged:{addListener(){}}},local:{get:(k)=>rpc({type:"_get",k}),set:(o)=>rpc({type:"_set",o})}},permissions:{request:async()=>true,remove:async()=>true},scripting:{registerContentScripts:async()=>{},unregisterContentScripts:async()=>{}}};function openPanel(){document.getElementById("panel")?.remove();const f=document.createElement("iframe");f.id="panel";f.src="/src/panel.html?tab=1";f.style.cssText="position:fixed;top:0;right:0;width:380px;height:100%;border:0;border-left:1px solid #8888";document.body.append(f);document.body.style.marginRight="380px"}if(parent!==window)window.close=()=>{parent.document.body.style.marginRight="";parent.document.getElementById("panel").remove()};';
const PAGES = {
  github: '<button id="open" onclick="review.showModal()">Submit review…</button><dialog id="review"><form method="dialog"><textarea></textarea><label><input type="radio" name="reviewEvent" value="comment" checked>Comment</label><label><input type="radio" name="reviewEvent" value="approve">Approve</label><button id="submit" type="submit"><span data-component="text"><div>Submit <span>review</span></div></span><span data-component="trailingVisual"><kbd>command enter ⌘⏎</kbd></span></button></form></dialog><hr><button id="merge"><span>Squash and merge</span></button><button id="confirm">Confirm squash and merge</button><button id="other">Close pull request</button>',
  gitlab: '<button id="approve" class="btn btn-confirm" data-testid="approve-button">승인하기</button><button id="revoke" class="btn btn-default" data-testid="approve-button">Revoke approval</button><button id="merge" data-testid="merge-button">Merge</button><form onsubmit="return false"><textarea id="note"></textarea><button id="comment" data-testid="comment-button">Comment</button></form>',
  bitbucket: '<button id="approve" aria-label="Approve this pull request"><span>Approve</span></button><button id="merge">Merge</button><button id="unapprove">Unapprove</button>',
};

createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/rpc') {
    let body = '';
    for await (const c of req) body += c;
    const m = JSON.parse(body);
    if (m.type === '_get') return res.end(JSON.stringify(await chrome.storage[m.area || 'local'].get(m.k)));
    if (m.type === '_set') return res.end(JSON.stringify(await chrome.storage.local.set(m.o) ?? {}));
    return res.end(JSON.stringify(await send(m) ?? null));
  }
  if (/^\/src\/\w+\.html$/.test(path)) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end((await readFile(new URL('..' + path, import.meta.url), 'utf8')).replace('<style>', '<script>' + SHIM + '</script><style>'));
  }
  if (path.startsWith('/src/')) {
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    return res.end(await readFile(new URL('..' + path, import.meta.url)));
  }
  if (/\.diff$|!api/.test(path)) return res.writeHead(302, { Location: REAL.find(([re]) => re.test(path))[1] + path }).end();
  const kind = /merge_requests/.test(path) ? 'gitlab' : /pull-requests/.test(path) ? 'bitbucket' : 'github';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end('<!doctype html><title>Preview PR</title><script>' + SHIM + 'window.acted=[]</script><script src="/src/detect.js"></script><script src="/src/content.js"></script><body style="font:15px system-ui;padding:40px"><h1>' + kind + ' 가짜 PR</h1>' + PAGES[kind] + '<script>document.querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>acted.push(b.id)))</script>');
}).listen(PORT, '127.0.0.1', () => console.log('http://localhost:' + PORT + '/sindresorhus/ky/pull/881'));
