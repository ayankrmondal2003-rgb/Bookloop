'use strict';
// Front page for visitors, buyers and sellers. Every number comes from the loaded books.
const genuine=b=>!b.demo&&!b.sample;
const onShelf=()=>books.filter(b=>b.status==='available'&&!b.hidden);
const plural=(n,word)=>n+' '+word+(n===1?'':'s');
const guest=()=>mode==='aws'&&!token;
// A view only changes what is shown first. Every signed-in student can buy and sell.
const roleNames={visitor:'Visitor',buyer:'Buyer',seller:'Seller'};
const ownBooks=()=>books.filter(b=>b.mine&&!b.demo&&b.status!=='withdrawn');
function role() {
  if(guest()) return 'visitor';
  try { const v=sessionStorage.getItem('bookloop-view:'+identity()); if(v==='buyer'||v==='seller') return v; } catch {}
  return ownBooks().length?'seller':'buyer';
}
function setRole(value) {
  try { sessionStorage.setItem('bookloop-view:'+identity(),value); } catch {}
  tab=value==='seller'?'selling':'buying';
  render();
  $('.views [aria-pressed=true]')?.focus({preventScroll:true});
}
const requestsFor=(kind,test)=>books.filter(b=>!!b.mine===(kind==='seller')).flatMap(b=>b.requests.filter(r=>r.date&&test(r)).map(r=>({b,r})));
const waiting=kind=>requestsFor(kind,r=>r.status==='pending'&&future(r)).sort((x,y)=>(x.r.date+x.r.time).localeCompare(y.r.date+y.r.time));
const booked=kind=>requestsFor(kind,r=>r.status==='accepted');
function collegeCounts() {
  const counts=new Map();
  for(const b of onShelf()) counts.set(b.college,(counts.get(b.college)||0)+1);
  return [...counts].sort((a,b)=>b[1]-a[1]);
}
function heroColleges() {
  const top=collegeCounts().slice(0,3).map(([name])=>name);
  if(filters.college&&!top.includes(filters.college)) top[Math.min(top.length,2)]=filters.college;
  return [['','All colleges'],...top.map(c=>[c,c])].map(([value,label])=>
    btn(esc(label),'pick-college','chip',`data-college="${esc(value)}" aria-pressed="${filters.college===value}"`)).join('');
}
function tile(label,glyph,value,unit,note) {
  return `<div class="tile"><span class="tile-label"><span>${label}</span>${icon(glyph,14)}</span>
    <span class="figure"><strong>${value}</strong>${unit?`<small>${unit}</small>`:''}</span><span class="pill">${note}</span></div>`;
}
function campusTiles() {
  const real=books.filter(genuine),listed=onShelf(),open=listed.filter(genuine).length,extra=listed.length-open;
  const rates=real.filter(b=>(b.listingType||'sale')==='sale'&&b.newPrice>0).map(b=>Math.max(0,1-b.price/b.newPrice));
  const saving=rates.length?Math.round(rates.reduce((a,b)=>a+b,0)/rates.length*100):null;
  return tile('Books listed','tome',open,'',extra?`+${extra} demo books`:'Available now')+
    tile('Pickups booked','clock',real.filter(b=>b.status==='reserved').length,'','In progress')+
    tile('Avg. saving','swap',saving??'–',saving===null?'':'%','vs new price')+
    tile('Books reused','leaf',real.filter(b=>b.status==='completed').length,'','Handed over');
}
function buyerTiles() {
  return tile('Requests sent','send',waiting('buyer').length,'','Waiting')+
    tile('Pickups booked','clock',booked('buyer').length,'','Confirmed')+
    tile('Saved books','save',books.filter(b=>saved.includes(b.id)&&b.status!=='withdrawn').length,'','On your list')+
    tile('Alert matches','bell',newMatches().size,'','New books');
}
function sellerTiles() {
  const own=ownBooks();
  return tile('Your books','tome',own.filter(b=>b.status==='available').length,'','Available now')+
    tile('Requests','bell',waiting('seller').length,'','To answer')+
    tile('Pickups booked','clock',booked('seller').length,'','Confirmed')+
    tile('Passed on','leaf',own.filter(b=>b.status==='completed').length,'','Handed over');
}
function overview() {
  const [title,tiles]={visitor:['Swap overview',campusTiles],buyer:['Your buying',buyerTiles],seller:['Your selling',sellerTiles]}[role()];
  return `<section class="glass overview" id="overview"><div class="row"><h2>${title}</h2>${btn(icon('ne',15),'go-glance','circle','aria-label="Show details"')}</div>
    <div class="tiles">${tiles()}</div></section>`;
}
function heroPreview() {
  const listed=onShelf(),own=ownBooks(),others=listed.filter(b=>genuine(b)&&!b.mine&&!b.requests.some(activeRequest));
  const b=role()==='seller'?own.find(x=>x.status==='available')||own[0]:others[0]||listed.find(b=>!b.mine);
  if(!b) return '';
  return `<article class="glass preview-card"><span class="preview-photo">${imageFor(b)}</span>
    <span class="row"><strong class="title">${esc(b.title)}</strong>${badge(b)}</span>
    <span class="author">${esc(b.author)} · ${esc(edition(b))} · ${esc(b.college)}</span>
    <span class="row"><strong class="price">${priceLabel(b)}</strong>${btn(icon('pin',14)+(b.mine?'View listing':'Request pickup'),'detail','primary',`data-id="${b.id}"`)}</span></article>`;
}
const heroCopy={
  visitor:['Give your textbooks a second semester.','Buy, sell, exchange or donate textbooks with students on your campus. Meet at a safe pickup point and pay in person.'],
  buyer:['Find the books for your next semester.','Search books from students on your campus, request a pickup and check the copy before you pay.'],
  seller:['Pass your books to the next student.','List a book with four photos, answer requests and hand it over on campus.']
};
function heroButtons(view) {
  if(view==='seller') return btn(icon('plus',17)+'List a book','sell')+btn('My listings','selling','ghost');
  return btn('Browse books'+icon('ne',17),'go-books')+(view==='visitor'?btn('Create free account','signup','ghost'):
    mode==='offline'?btn('How pickup works','pickup-help','ghost'):btn('Get book alerts','new-alert','ghost'));
}
function hero() {
  const view=role(),[title,text]=heroCopy[view];
  return `<section class="hero"><div class="hero-copy">
    ${view==='visitor'?'<span class="overline"><i class="spot"></i><span>Campus marketplace · Winter Book Swap</span></span>':
      `<div class="views" role="group" aria-label="Choose your view">${[['buyer','Buying'],['seller','Selling']].map(([v,label])=>
        `<button data-do="view" data-view="${v}" aria-pressed="${view===v}">${label}</button>`).join('')}</div>`}
    <h1>${title}</h1><p>${text}</p>
    <div class="hero-actions">${heroButtons(view)}</div>
    ${view==='seller'?'':`<div class="chips" id="heroColleges" role="group" aria-label="College">${heroColleges()}</div>`}</div>
    <span class="pin lime"><i class="spot"></i><b>Library entrance</b><span>Pickup point</span></span>
    ${view==='seller'?'':collegeCounts().slice(0,4).map(([name,n],i)=>`<button class="pin p${i}" data-do="pick-college" data-college="${esc(name)}"><i class="spot"></i><b data-raw>${esc(name)}</b><span>${plural(n,'book')}</span></button>`).join('')}
    ${heroPreview()}${overview()}</section>`;
}

/* Dashboard */
const panelHead=(title,note,side='')=>`<div class="panel-head"><div><h3>${title}</h3><p>${note}</p></div>${side}</div>`;
function subjectMix() {
  const listed=onShelf(),counts=new Map();
  for(const b of listed) { const name=b.branch||b.course||'Other'; counts.set(name,(counts.get(name)||0)+1); }
  const parts=[...counts].filter(([name])=>name!=='Other').sort((a,b)=>b[1]-a[1]).slice(0,3);
  const rest=listed.length-parts.reduce((sum,[,n])=>sum+n,0);
  if(rest) parts.push(['Other',rest]);
  const share=n=>n/listed.length*100,gap=parts.length>1?1.5:0;
  let from=0;
  const rings=parts.map(([,n],i)=>{
    const ring=`<circle class="m${i}" cx="60" cy="60" r="50" pathLength="100" stroke-dasharray="${Math.max(.5,share(n)-gap)} 100" stroke-dashoffset="${-from}"/>`;
    from+=share(n); return ring;
  }).join('');
  const demos=listed.filter(b=>!genuine(b)).length;
  return `<section class="glass panel">${panelHead('Subject mix','Books available now')}
    <div class="mix"><svg class="donut" width="120" height="120" viewBox="0 0 120 120" aria-hidden="true"><circle class="ring" cx="60" cy="60" r="50"/>${rings}</svg>
    <ul>${parts.map(([name,n],i)=>`<li><i class="spot m${i}"></i><span><b>${Math.round(share(n))}%</b><small>${esc(name)}</small></span></li>`).join('')}</ul></div>
    <p class="total"><strong>${listed.length}</strong><span>active listings</span>${demos?`<span>· ${demos} demo</span>`:''}</p></section>`;
}
function priceChart() {
  const priced=onShelf().filter(b=>(b.listingType||'sale')==='sale'),bands=Array(8).fill(0);
  for(const b of priced) bands[Math.min(7,Math.floor(b.price/100))]++;
  const most=Math.max(...bands),peak=bands.indexOf(most),range=i=>i===7?'₹700+':`₹${i*100}–${i*100+99}`;
  const bars=bands.map((n,i)=>{
    const h=n?Math.max(6,n/most*130):2;
    return `<g class="${i===peak?'peak':''}"><title>${range(i)} · ${plural(n,'book')}</title><rect x="${i*50+13}" y="${140-h}" width="24" height="${h}" rx="${Math.min(8,h/2)}"/><text x="${i*50+25}" y="160" text-anchor="middle">${i===7?'700+':i*100}</text></g>`;
  }).join('');
  return `<section class="glass panel chart">${panelHead('Books by price','Asking prices in rupees',most?`<span class="pill solid" data-raw>${range(peak)} · ${plural(most,'book')}</span>`:'')}
    ${most?`<svg viewBox="0 0 400 166" role="img" aria-label="Books by price">${[10,53,97,140].map(y=>`<line x1="0" x2="400" y1="${y}" y2="${y}"/>`).join('')}${bars}</svg>`:'<p class="quiet-note">No books for sale yet.</p>'}</section>`;
}
function nextPickup() {
  const kind=role(),mine=[...booked(kind).filter(({r})=>future(r)),...(kind==='buyer'?waiting(kind):[])];
  mine.sort((x,y)=>(x.r.status==='accepted'?0:1)-(y.r.status==='accepted'?0:1)||(x.r.date+x.r.time).localeCompare(y.r.date+y.r.time));
  if(!mine.length) return `<section class="glass panel">${panelHead(kind==='seller'?'Your next handover':'Your next pickup','Nothing booked yet')}
    <p class="quiet-note">${kind==='seller'?'When you accept a request, the meeting details will show here.':'Request a book and your meeting details will show here.'}</p>
    <div class="panel-actions">${kind==='seller'?'':btn('Browse books','go-books')}${btn('How pickup works','pickup-help','ghost')}</div></section>`;
  const {b,r}=mine[0],ok=r.status==='accepted';
  return `<section class="glass panel">${panelHead(esc(requestLabel(b,r)),b.mine?'Selling':'Buying',`<span class="pill">${ok?'Confirmed':'Waiting'}</span>`)}
    <button class="book-row" data-do="detail" data-id="${b.id}">${imageFor(b)}<span><strong class="title">${esc(b.title)} · ${priceLabel(b)}</strong><small>${esc(b.college)}</small></span></button>
    <div class="where"><span>${icon('pin',15)}<span>${esc(r.place)} · ${esc(b.college)}</span></span><span>${icon('cal',15)}<span>${when(r)}</span></span></div>
    <div class="panel-actions">${(ok&&handoverButton(b,r))||btn('View my activity',b.mine?'selling':'buying')}${chatButton(b,r)}</div></section>`;
}
const bookRow=(b,note,side='')=>`<button class="book-row" data-do="detail" data-id="${b.id}">${imageFor(b)}<span><strong class="title">${esc(b.title)}</strong><small>${note}</small></span>${side}</button>`;
function requestInbox() {
  const list=waiting('seller');
  return `<section class="glass panel">${panelHead('Requests to answer','Students who want your books',list.length?`<span class="pill solid">${list.length} new</span>`:'')}
    ${list.length?list.slice(0,3).map(({b,r})=>bookRow(b,`${esc(r.place)} · ${when(r)}`,icon('right',17))).join('')+`<div class="panel-actions">${btn('Answer requests','selling')}</div>`:
      '<p class="quiet-note">No one is waiting for your answer.</p>'}</section>`;
}
function listingPanel() {
  const own=ownBooks().sort((x,y)=>y.requests.length-x.requests.length);
  return `<section class="glass panel">${panelHead('Your listings','Most requested first',own.length?btn('View all','selling','text'):'')}
    ${own.length?own.slice(0,3).map(b=>bookRow(b,`${priceLabel(b)} · ${plural(b.requests.length,'request')}`,
      `<span class="pill">${{available:'Available',reserved:'Reserved',completed:'Handed over'}[b.status]}</span>`)).join(''):
      `<p class="quiet-note">Have a book you finished with? Add it here for the next student.</p><div class="panel-actions">${btn('List a book','sell')}</div>`}</section>`;
}
function savedPanel() {
  const list=books.filter(b=>saved.includes(b.id)&&b.status!=='withdrawn');
  return `<section class="glass panel">${panelHead('Saved for later','Books on your list',list.length?btn('View all','saved','text'):'')}
    ${list.length?list.slice(0,3).map(b=>bookRow(b,`${priceLabel(b)} · ${esc(b.college)}`,
      b.status==='available'?icon('right',17):`<span class="pill">${b.status==='reserved'?'Reserved':'Handed over'}</span>`)).join(''):
      '<p class="quiet-note">Tap the bookmark on a book to keep it here.</p>'}</section>`;
}
function joinPanel(title,note,steps,button) {
  return `<section class="glass panel">${panelHead(title,note)}<ol class="how small">${steps.map(x=>`<li><p>${x}</p></li>`).join('')}</ol>
    <div class="panel-actions">${button}</div></section>`;
}
const visitorBuy=()=>joinPanel('Want a book?','For buyers',['Search by title, author or campus','Request a pickup time and place','Check the book, then pay in person'],btn('How pickup works','pickup-help','ghost'));
const visitorSell=()=>joinPanel('Have books to sell?','For sellers',['Create a free account with your email','Add four photos and your price','Accept a request and meet on campus'],btn('Create free account','signup'));
function conversations(kind) {
  return books.filter(b=>!kind||!!b.mine===(kind==='seller')).flatMap(b=>b.requests.filter(r=>chatButton(b,r)).map(r=>({b,r})))
    .sort((x,y)=>(y.r.unread||0)-(x.r.unread||0)||(y.r.messageCount||0)-(x.r.messageCount||0));
}
function chatRow({b,r}) {
  return `<button class="chat-row" data-do="chat" data-id="${b.id}" data-request="${r.id}"><span class="avatar">${esc(b.title.slice(0,2).toUpperCase())}</span>
    <span><strong class="title">${esc(b.title)}</strong><small>${b.mine?'Buyer':'Seller'} · ${plural(r.messageCount||0,'message')}</small></span>${r.unread?`<span class="pill">${r.unread} new</span>`:icon('right',17)}</button>`;
}
function recentChats() {
  const kind=role(),list=conversations(kind);
  return `<section class="glass panel">${panelHead('Recent messages',kind==='seller'?'Chats with buyers':'Chats with sellers',list.length?btn('View all','chats','text'):'')}
    ${list.length?list.slice(0,2).map(chatRow).join('')+`<button class="reply" data-do="chat" data-id="${list[0].b.id}" data-request="${list[0].r.id}"><span>Ask about the book or meeting point</span>${icon('send',16)}</button>`:
      `<p class="quiet-note">${kind==='seller'?'A chat opens when a student requests your book.':'A chat opens when you request a book.'}</p>`}</section>`;
}
const desks={
  visitor:['Your campus at a glance',()=>[subjectMix(),priceChart(),visitorBuy(),visitorSell()]],
  buyer:['Your buying desk',()=>[nextPickup(),savedPanel(),recentChats(),priceChart()]],
  seller:['Your selling desk',()=>[requestInbox(),nextPickup(),listingPanel(),recentChats()]]
};
function glance() {
  const view=role(),[title,panels]=desks[view];
  return `<section class="glance ${view}-desk" id="glance"><div class="glance-head"><h2>${title}</h2>${mode==='offline'||guest()?'':'<p>Updates every 15 seconds</p>'}</div>
    <div class="panels">${panels().join('')}</div></section>`;
}
// Keep the figures current without moving the reader's focus.
function updateHome() {
  for(const [id,draw] of [['overview',overview],['glance',glance]]) {
    const old=$('#'+id);
    if(old&&!old.contains(document.activeElement)) { old.outerHTML=draw(); hydrate($('#'+id)); }
  }
}
function showChats() {
  const list=conversations();
  modal('Chat',list.length?`<div class="chat-list">${list.map(chatRow).join('')}</div>`:
    `<div class="empty"><h3>No chats yet</h3><p>A chat opens when you request a book or a student requests yours.</p>${btn('Browse books','browse')}</div>`);
}
function pickupHelp() {
  modal('How pickup works',`<ol class="how">${[
    ['Request a book','Choose a meeting point on campus, a date and a time.'],
    ['Wait for the seller','The seller accepts, and the copy is reserved for you.'],
    ['Meet and inspect','Meet in a public place and check the book before you pay.'],
    ['Show your pickup QR','The seller scans it to confirm the book was handed over.']
  ].map(([a,b])=>`<li><div><h3>${a}</h3><p>${b}</p></div></li>`).join('')}</ol>`,'','',{foot:btn('Browse books','go-books')});
}
function homeAction(action,button) {
  const calm=matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
  const show=id=>$(id)?.scrollIntoView({behavior:calm,block:'start'});
  if(action==='go-books') { panel.close(); show('#books'); }
  else if(action==='go-glance') show('#glance');
  else if(action==='pickup-help') pickupHelp();
  else if(action==='view') setRole(button.dataset.view);
  else if(action==='chats') showChats();
  else if(action==='pick-college') {
    filters.college=button.dataset.college; $('#campus').value=filters.college; grid();
    $('#heroColleges [aria-pressed=true]')?.focus({preventScroll:true});
    show('#books');
  } else return false;
  return true;
}
