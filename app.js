const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const DEF={
'index.php':`<h1>Welcome to localhost 🎉</h1>
<?php
$name = isset($_SESSION['user']) ? $_SESSION['user'] : "Student";
echo "<p>Hello $name, aaj ki date: " . date("Y-m-d H:i:s") . "</p>";
for ($i = 1; $i <= 3; $i++) {
  echo "<li>Item number " . $i . "</li>";
}
?>
<p><a href="guestbook.php">Guestbook (PHP + MySQL demo)</a> | <a href="login.php">Login demo</a></p>`,
'login.php':`<h2>Login</h2>
<?php
$users = ['admin' => '1234', 'ali' => 'abcd'];
if (isset($_POST['username'])) {
  $u = $_POST['username'];
  if (isset($users[$u]) && $users[$u] == $_POST['password']) {
    $_SESSION['user'] = $u;
    header("Location: index.php");
  } else {
    echo "<p style='color:red'>Error: username ya password galat hai.</p>";
  }
}
?>
<form method="post"><input name="username" placeholder="Username"> <input name="password" type="password" placeholder="Password"> <button>Login</button></form>`,
'guestbook.php':`<h2>Guestbook</h2>
<?php
query("CREATE TABLE IF NOT EXISTS guests (id, name, msg)");
if (isset($_POST['name'])) {
  query("INSERT INTO guests (name, msg) VALUES ('" . addslashes($_POST['name']) . "', '" . addslashes($_POST['msg']) . "')");
}
$rows = query("SELECT * FROM guests ORDER BY id DESC");
foreach ($rows as $r) {
  echo "<p><b>" . htmlspecialchars($r['name']) . "</b>: " . htmlspecialchars($r['msg']) . "</p>";
}
?>
<form method="post"><input name="name" placeholder="Name"> <input name="msg" placeholder="Message"> <button>Send</button></form>
<a href="index.php">Back</a>`};
let S={files:{...DEF},db:{},up:{apache:false,mysql:false},logs:[]},cur='index.php';
try{const x=localStorage.getItem('xb');if(x)S=Object.assign(S,JSON.parse(x))}catch(e){}
const save=()=>{try{localStorage.setItem('xb',JSON.stringify(S))}catch(e){}};
const time=()=>new Date().toTimeString().slice(0,8);
function log(m){S.logs.push(`[${time()}] ${m}`);S.logs=S.logs.slice(-60);$('log').textContent=S.logs.join('\n');$('log').scrollTop=1e6}

// ---- tabs
const T=[['panel','Control Panel'],['files','htdocs'],['browser','Browser'],['db','phpMyAdmin']];
$('tabs').innerHTML=T.map(t=>`<button data-t="${t[0]}">${t[1]}</button>`).join('');
function tab(n){T.forEach(t=>{$('t-'+t[0]).classList.toggle('hide',t[0]!=n)});[...$('tabs').children].forEach(b=>b.classList.toggle('on',b.dataset.t==n));if(n=='db')dbView();if(n=='files')fl()}
$('tabs').onclick=e=>e.target.dataset.t&&tab(e.target.dataset.t);

// ---- control panel
function svc(){$('svc').innerHTML=[['apache','Apache','80'],['mysql','MySQL','3306']].map(([k,n,p])=>`<div class="row" style="padding:6px 0"><span class="n"><span class="dot ${S.up[k]?'up':''}"></span><b>${n}</b> <span class="mu">port ${p}</span></span><button data-k="${k}" class="${S.up[k]?'':'pri'}">${S.up[k]?'Stop':'Start'}</button></div>`).join('')+`<div class="row" style="padding-top:6px"><button id="adm">Admin ↗ (Browser)</button><button id="rst">Reset all</button></div>`}
$('svc').onclick=e=>{const k=e.target.dataset.k;if(k){S.up[k]=!S.up[k];log(`${k} ${S.up[k]?'started':'stopped'}`);save();svc()}
 if(e.target.id=='adm'){tab('browser');$('url').value='index.php';visit('index.php')}
 if(e.target.id=='rst'&&confirm('Sab files aur database reset?')){S={files:{...DEF},db:{},up:{apache:false,mysql:false},logs:[]};save();svc();log('reset done')}}

// ---- files
function fl(){$('flist').innerHTML=Object.keys(S.files).map(f=>`<button data-f="${f}" class="${f==cur?'on':''}">${esc(f)}</button>`).join('');$('fname').value=cur;$('fedit').value=S.files[cur]??''}
$('flist').onclick=e=>{if(e.target.dataset.f){cur=e.target.dataset.f;fl()}};
$('fsave').onclick=()=>{const n=$('fname').value.trim();if(!n)return;if(n!=cur){delete S.files[cur]}S.files[n]=$('fedit').value;cur=n;save();fl();log('Saved htdocs/'+n+' in this clone')};
$('fnew').onclick=()=>{const n=prompt('File name?','new.php');if(n){S.files[n]='';cur=n;save();fl()}};
$('fdel').onclick=()=>{if(Object.keys(S.files).length>1&&confirm('Delete '+cur+'?')){delete S.files[cur];cur=Object.keys(S.files)[0];save();fl()}};

// ---- mini MySQL
const val=v=>{v=v.trim();if(/^null$/i.test(v))return null;if(/^'/.test(v))return v.slice(1,-1).replace(/\\(.)/g,'$1');return isNaN(v)?v:Number(v)};
const cmp=(a,op,b)=>op=='='?a==b:op=='!='?a!=b:op=='>'?a>b:a<b;
function pred(w){const or=w.split(/\s+or\s+/i).map(o=>o.split(/\s+and\s+/i).map(c=>{const k=c.trim().match(/^(\w+)\s*(!=|<>|>=|<=|=|>|<|like)\s*(.+)$/is);if(!k)throw Error('Bad WHERE: '+c);const v=val(k[3]),op=k[2].toLowerCase(),n=k[1];if(op=='like'){const re=new RegExp('^'+String(v).replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/%/g,'.*').replace(/_/g,'.')+'$','i');return x=>re.test(x[n])}return x=>op=='<>'?x[n]!=v:op=='>='?x[n]>=v:op=='<='?x[n]<=v:cmp(x[n],op,v)}));return x=>or.some(a=>a.every(f=>f(x)))}
function sql(q){
 if(!S.up.mysql)throw Error("MySQL is not running (Control Panel se Start karein)");
 q=q.trim().replace(/;$/,'');let m,D=S.db;
 const need=t=>{if(!D[t])throw Error(`Table '${t}' doesn't exist`);return D[t]};
 if(m=q.match(/^create table\s+(if not exists\s+)?(\w+)\s*\((.*)\)$/is)){if(D[m[2]]){if(m[1])return 0;throw Error('Table exists')}D[m[2]]={cols:m[3].split(',').map(c=>c.trim().split(/\s+/)[0]),rows:[],ai:0};save();return 0}
 if(m=q.match(/^insert into\s+(\w+)\s*(?:\((.*?)\))?\s*values\s*(.*)$/is)){const t=need(m[1]),cols=m[2]?m[2].split(',').map(s=>s.trim()):t.cols;let n=0;
  for(const g of m[3].matchAll(/\(((?:'(?:[^'\\]|\\.)*'|[^)'])*)\)/g)){const vs=(g[1].match(/'(?:[^'\\]|\\.)*'|[^,]+/g)||[]).map(val),r={};t.cols.forEach(c=>r[c]=null);cols.forEach((c,i)=>r[c]=vs[i]);if(r.id==null&&t.cols.includes('id'))r.id=++t.ai;else if(typeof r.id=='number')t.ai=Math.max(t.ai,r.id);t.rows.push(r);n++}
  save();return n}
 if(m=q.match(/^select\s+(.*?)\s+from\s+(\w+)(?:\s+where\s+(.+?))?(?:\s+order by\s+(\w+)(?:\s+(asc|desc))?)?(?:\s+limit\s+(\d+))?$/is)){const t=need(m[2]);let r=t.rows.slice();
  if(m[3])r=r.filter(pred(m[3]));
  if(m[4]){const d=/desc/i.test(m[5]||'')?-1:1;r.sort((a,b)=>(a[m[4]]>b[m[4]]?1:-1)*d)}
  if(m[6])r=r.slice(0,+m[6]);
  if(/^count\(\*\)$/i.test(m[1].trim()))return[{'COUNT(*)':r.length}];
  if(m[1].trim()!='*'){const c=m[1].split(',').map(s=>s.trim());r=r.map(x=>Object.fromEntries(c.map(k=>[k,x[k]])))}
  return r.map(x=>({...x}))}
 if(m=q.match(/^delete from\s+(\w+)(?:\s+where\s+(.+))?$/is)){const t=need(m[1]),b=t.rows.length;t.rows=m[2]?t.rows.filter(x=>!pred(m[2])(x)):[];save();return b-t.rows.length}
 if(m=q.match(/^update\s+(\w+)\s+set\s+(\w+)\s*=\s*('(?:[^'\\]|\\.)*'|[^\s]+)(?:\s+where\s+(.+))?$/is)){const t=need(m[1]);let n=0;t.rows.forEach(x=>{if(!m[4]||pred(m[4])(x)){x[m[2]]=val(m[3]);n++}});save();return n}
 if(m=q.match(/^drop table\s+(if exists\s+)?(\w+)$/is)){delete D[m[2]];save();return 0}
 if(/^show tables$/i.test(q))return Object.keys(D).map(k=>({Tables:k}));
 throw Error('Unsupported SQL: '+q.slice(0,60))}

// ---- mini PHP -> JS
function arrs(c){let o='',st=[];for(let i=0;i<c.length;i++){const ch=c[i],m=/^array\s*\(/.exec(c.slice(i,i+12));
if(m&&!/[\w$]/.test(c[i-1]||'')){st.push({t:'a',s:o.length});o+='[';i+=m[0].length-1;continue}
if(ch=='['){const p=o.trimEnd();st.push({t:!/[\w$\]\)\u0001]$/.test(p)||/\breturn$/.test(p)?'a':'i',s:o.length});o+=ch;continue}
if(ch=='('){st.push({t:'p'});o+=ch;continue}
if(ch==')'||ch==']'){const e=st.pop();if(e&&e.t=='a'){const g=o.slice(e.s+1);o=g.includes('=>')?o.slice(0,e.s)+'{'+g.replace(/=>/g,':')+'}':o+']'}else o+=ch;continue}
o+=ch}return o}
function tr(code){const P=[];
 code=code.replace(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g,(a,d,s)=>{P.push(d!==undefined&&!d.includes('$')?'"'+d+'"':d!==undefined?'`'+d.replace(/`/g,'\\`').replace(/\\"/g,'"').replace(/\$(\w+)/g,(x,v)=>'${$'+v+'}')+'`':JSON.stringify(s.replace(/\\'/g,"'")));return '\u0001'+(P.length-1)+'\u0001'});
 code=arrs(code).replace(/\belseif\b/g,'else if').replace(/\b(include|require)(_once)?\s+([^;]+);/g,'include($3);')
  .replace(/foreach\s*\(\s*(.+?)\s+as\s+\$(\w+)\s*=>\s*\$(\w+)\s*\)/g,'for(const [$$$2,$$$3] of Object["entries"]($1))')
  .replace(/foreach\s*\(\s*(.+?)\s+as\s+\$(\w+)\s*\)/g,'for(const $$$2 of Object["values"]($1))')
  .replace(/\.=/g,'+=')
  .replace(/(?<=[\w\u0001\)\]])\s*\.(?!\d)\s*(?=[\$\w\u0001\(])/g,' + ')
  .replace(/\b(echo|print)\s+([^;]+);/g,'echo($2);');
 return code.replace(/\u0001(\d+)\u0001/g,(a,i)=>P[i])}
const fmt=(f,d=new Date())=>f.replace(/[YmdHisDM]/g,c=>({Y:d.getFullYear(),m:('0'+(d.getMonth()+1)).slice(-2),d:('0'+d.getDate()).slice(-2),H:('0'+d.getHours()).slice(-2),i:('0'+d.getMinutes()).slice(-2),s:('0'+d.getSeconds()).slice(-2),D:d.toDateString().slice(0,3),M:d.toDateString().slice(4,7)})[c]);
function runPHP(src,get,post){let out='';
 const env={echo:x=>{out+=x},query:sql,date:fmt,time:()=>Math.floor(Date.now()/1e3),isset:x=>x!==undefined&&x!==null,empty:x=>!x,count:a=>Object.keys(a).length,strlen:s=>String(s).length,strtoupper:s=>String(s).toUpperCase(),strtolower:s=>String(s).toLowerCase(),htmlspecialchars:esc,addslashes:s=>String(s).replace(/(['"\\])/g,'\\$1'),implode:(g,a)=>Object.values(a).join(g),str_repeat:(s,n)=>String(s).repeat(n),intval:x=>parseInt(x)||0,rand:(a,b)=>a+Math.floor(Math.random()*(b-a+1)),number_format:(n,d=0)=>Number(n).toFixed(d),include:f=>{out+=runPHP(S.files[f]??'',get,post)},header:h=>{const m=/^Location:\s*(.+)/i.exec(h);if(m)throw{redir:m[1].trim()}},die:t=>{out+=t||'';throw{stop:1}},session_start:()=>{},session_destroy:()=>{for(const k in S.sess)delete S.sess[k]},explode:(d,s)=>String(s).split(d),str_replace:(a,b,s)=>String(s).split(a).join(b),trim:s=>String(s).trim(),in_array:(v,a)=>Object.values(a).includes(v),json_encode:x=>JSON.stringify(x),is_numeric:x=>x!==''&&!isNaN(x),$_SESSION:(S.sess=S.sess||{}),$_GET:get,$_POST:post,$_SERVER:{REQUEST_METHOD:Object.keys(post).length?'POST':'GET'}};
 let body='';src=src.replace(/<\?=([\s\S]*?)\?>/g,'<?php echo $1; ?>');
 const re=/<\?php([\s\S]*?)(?:\?>|$)/g;let last=0,m;
 while(m=re.exec(src)){body+=`echo(${JSON.stringify(src.slice(last,m.index))});`+tr(m[1])+'\n';last=re.lastIndex}
 body+=`echo(${JSON.stringify(src.slice(last))});`;
 try{new Function('env','with(env){'+body+'}')(env)}catch(e){if(e&&e.redir){REDIR=e.redir;return out}if(e&&e.stop)return out;out+=`<div style="color:#c0392b;border:1px solid;padding:8px"><b>Fatal error:</b> ${esc(e.message)}</div>`}
 return out}

// ---- upload + real XAMPP folder sync
const readText=f=>new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsText(f)});
// All project files live inside this clone's virtual htdocs (localStorage).
// No connection to a separately installed XAMPP folder is required.
$('fup').onclick=()=>$('fpick').click();
$('fpick').onchange=async e=>{
  const L=[...e.target.files];
  for(const f of L){const t=await readText(f);S.files[f.name]=t;cur=f.name}
  e.target.value='';save();fl();log('Uploaded '+L.length+' file(s) into virtual htdocs');
};

// ---- Apache (browser)
let REDIR=null,HOPS=0;const INJ=`<script>document.addEventListener('click',e=>{const a=e.target.closest('a');if(a&&a.getAttribute('href')&&!/^(#|https?:)/.test(a.getAttribute('href'))){e.preventDefault();parent.postMessage({go:a.getAttribute('href')},'*')}});document.addEventListener('submit',e=>{e.preventDefault();const f=e.target;parent.postMessage({go:f.getAttribute('action')||'',post:f.method.toLowerCase()=='post',data:Object.fromEntries(new FormData(f))},'*')});<\/script>`;
function visit(u,post={}){const[path,qs]=u.replace(/^\//,'').split('?');const get=Object.fromEntries(new URLSearchParams(qs||''));const f=path||'index.php';$('url').value=u;
 if(!S.up.apache){$('frame').srcdoc='<body style="font-family:sans-serif;padding:20px"><h2>ERR_CONNECTION_REFUSED</h2><p>Apache is not running. Control Panel se Start karein.</p>';log('GET /'+u+' → refused');return}
 if(!(f in S.files)){$('frame').srcdoc='<body style="font-family:sans-serif;padding:20px"><h1>404 Not Found</h1><p>/'+esc(f)+'</p>';log(`${Object.keys(post).length?'POST':'GET'} /${u} 404`);return}
 const html=/\.php$/.test(f)?runPHP(S.files[f],get,post):S.files[f];save();if(REDIR&&HOPS<5){const r=REDIR;REDIR=null;HOPS++;log('Redirect → '+r);return visit(r)}HOPS=0;REDIR=null;
 $('frame').srcdoc='<body style="font-family:system-ui,sans-serif;padding:12px">'+html+INJ;log(`${Object.keys(post).length?'POST':'GET'} /${u} 200`)}
$('go').onclick=()=>visit($('url').value.trim());$('url').onkeydown=e=>{if(e.key=='Enter')$('go').click()};
addEventListener('message',e=>{if(e.source!==$('frame').contentWindow||!e.data||e.data.go===undefined)return;const d=e.data;const base=d.go||$('url').value.split('?')[0];
 if(d.post)visit(base,d.data);else visit(base+(d.data&&Object.keys(d.data).length?'?'+new URLSearchParams(d.data):''))});

// ---- phpMyAdmin
const tbl=(rows,cols)=>!rows.length?'<span class="mu">(empty)</span>':`<table><tr>${cols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr>${rows.map(r=>`<tr>${cols.map(c=>`<td>${esc(r[c])}</td>`).join('')}</tr>`).join('')}</table>`;
function dbView(){const k=Object.keys(S.db);$('dbv').innerHTML=k.length?k.map(n=>`<p><b>${esc(n)}</b> <span class="mu">(${S.db[n].rows.length} rows)</span></p>`+tbl(S.db[n].rows,S.db[n].cols)).join(''):'<span class="mu">No tables yet</span>'}
$('runsql').onclick=()=>{let h='';for(const q of $('sql').value.split(/;\s*(?=\n|$)/).filter(s=>s.trim())){try{const r=sql(q);h+=Array.isArray(r)?tbl(r,r[0]?Object.keys(r[0]):[]):`<p class="mu">OK — ${r} row(s) affected</p>`;log('SQL: '+q.trim().slice(0,50))}catch(e){h+=`<p style="color:var(--bad)">${esc(e.message)}</p>`}}$('res').innerHTML=h;dbView()};

svc();log('Virtual XAMPP ready — no external XAMPP connection needed');tab('panel');


// ---- virtual project backup / restore
$('backup').onclick=()=>{
  const blob=new Blob([JSON.stringify({format:'virtual-xampp-project',version:1,files:S.files,db:S.db},null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='virtual-xampp-project.json';a.click();URL.revokeObjectURL(a.href);
  log('Project backup downloaded');
};
$('restore').onclick=()=>$('restorepick').click();
$('restorepick').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    const data=JSON.parse(await readText(f));
    if(!data.files||typeof data.files!=='object')throw Error('Invalid project backup');
    if(!confirm('Current virtual htdocs and database will be replaced. Continue?')){e.target.value='';return}
    S.files=data.files;S.db=data.db||{};cur=Object.keys(S.files)[0]||'index.php';
    save();fl();svc();dbView();log('Project backup restored');
  }catch(err){alert('Backup import failed: '+err.message)}
  e.target.value='';
};
