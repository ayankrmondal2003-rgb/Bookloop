'use strict';

function isbnNumber(raw) {
  const n=raw.toUpperCase().replace(/[\s-]/g,'');
  const valid=/^97[89]\d{10}$/.test(n)
    ? [...n].reduce((sum,d,i)=>sum+Number(d)*(i%2?3:1),0)%10===0
    : /^\d{9}[\dX]$/.test(n)&&[...n].reduce((sum,d,i)=>sum+(d==='X'?10:Number(d))*(10-i),0)%11===0;
  if(!valid) throw new Error('Check the ISBN digits and try again.');
  return n;
}

function isbnPanel() {
  return `<details class="assist"><summary>Scan or look up ISBN</summary>
    <p>Scan on this device or type an ISBN. Look up sends the ISBN to Open Library and, if needed, Crossref. Photos stay on this device during lookup.</p>
    <div class="stack">
      <label>ISBN<input id="isbn" maxlength="20" placeholder="ISBN-10 or ISBN-13" value="${esc(draft.isbn)}"></label>
      <div class="pair">${btn('Scan back photo','scan-back','secondary')}${btn('Look up','lookup','primary')}</div>
      <label>Use another barcode photo<input id="barcode-file" type="file" accept="image/*" capture="environment"></label>
      <span id="isbn-feedback" role="status"></span>
    </div></details>`;
}

// The scanner is the largest file, so fetch it only when someone needs a code.
let codesReady;
function loadCodes() {
  return codesReady??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='codes.js';
    script.onload=()=>resolve();
    script.onerror=()=>{
      codesReady=undefined; script.remove();
      reject(new Error('Could not load the scanner. Check the connection or type the code.'));
    };
    document.head.append(script);
  });
}

async function decodePhoto(blob,isbn) {
  if(blob.size>16*1024*1024) throw new Error('Choose an image under 16 MB.');
  await loadCodes();
  let image;
  try {
    image=await createImageBitmap(blob);
    return BookCodes.decode(image,isbn);
  } catch {
    throw new Error('Could not read the code. Try a close, straight photo in good light or type it in.');
  } finally { image?.close(); }
}

async function scanPhoto(blob,isbn) {
  const field=$(isbn?'#isbn':'#handover-code');
  const status=$(isbn?'#isbn-feedback':'#qr-feedback');
  status.textContent='Reading image…';
  try {
    const value=await decodePhoto(blob,isbn);
    if(!field.isConnected) return;
    if(isbn) {
      field.value=draft.isbn=isbnNumber(value);
      status.textContent='ISBN found. Choose Look up to update suggestions. Manual edits are kept.';
    } else {
      if(!/^[a-f0-9]{16}$/.test(value)) throw new Error('Use a BookLoop pickup QR.');
      field.value=value;
      status.textContent='Code scanned. Confirm after handing over the book.';
    }
  } catch(e) { status.textContent=e.message; }
}

function isbn13(n) {
  if(n.length===13) return n;
  const body='978'+n.slice(0,9);
  const sum=[...body].reduce((total,d,i)=>total+Number(d)*(i%2?3:1),0);
  return body+((10-sum%10)%10);
}

async function bookJSON(url) {
  try {
    const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(5500)});
    return response.ok?await response.json():null;
  } catch { return null; }
}

function authorNames(names) {
  return [...new Set(names.filter(n=>typeof n==='string').map(n=>n.trim()).filter(Boolean))];
}

async function bookSuggestions(n,feedback) {
  const isbn=isbn13(n);
  const primary=await bookJSON('https://openlibrary.org/api/books?bibkeys=ISBN:'+n+'&format=json&jscmd=details');
  const entry=primary?.['ISBN:'+n]?.details;
  let title=entry?.title, edition=entry?.edition_name;
  let names=authorNames((entry?.authors||[]).map(a=>a?.name));
  // Edition records sometimes name only the lead author. Never treat "et al." as a name.
  const credit=String(entry?.by_statement||'').trim().replace(/^by\s+/i,'');
  const abbreviated=/\.\.\.|…|\bet al\b/i.test(credit);
  const incomplete=names.length<=1||abbreviated;
  if(!title||incomplete) {
    feedback.textContent='Checking Open Library for additional authors…';
    const search=await bookJSON('https://openlibrary.org/search.json?isbn='+isbn+'&fields=title,author_name&limit=1');
    const work=search?.docs?.[0];
    title ||= work?.title;
    const authors=authorNames(work?.author_name||[]);
    if(authors.length>names.length) names=authors;
  }
  if(credit&&!abbreviated&&(!names.length||(names.length===1&&credit.includes(names[0])&&/[,;]|\band\b/i.test(credit)))) {
    names=[credit.replace(/\.$/,'')];
  }
  let crossref=false;
  if(!title||!names.length||!edition||(abbreviated&&names.length===1)) {
    feedback.textContent='Checking Crossref for missing details…';
    const data=await bookJSON('https://api.crossref.org/works?filter=isbn:'+isbn+',type:book&rows=1');
    const book=data?.message?.items?.[0];
    if(book?.type==='book'&&book.ISBN?.some(id=>String(id).replace(/[\s-]/g,'')===isbn)) {
      const authors=authorNames((book.author||[]).map(a=>a.name||[a.given,a.family].filter(Boolean).join(' ')));
      crossref=(!title&&!!book.title?.[0])||(!edition&&!!book['edition-number'])||authors.length>names.length;
      title ||= book.title?.[0];
      edition ||= book['edition-number'];
      if(authors.length>names.length) names=authors;
    }
  }
  return {fields:{title,author:names.join(', '),edition},crossref};
}

async function lookupISBN(button) {
  const feedback=$('#isbn-feedback'),form=$('#details');
  button.disabled=true;
  try {
    const n=isbnNumber($('#isbn').value);
    draft.isbn=n;
    feedback.textContent='Checking Open Library…';
    const {fields,crossref}=await bookSuggestions(n,feedback);
    if(!form.isConnected||$('#isbn').value.replace(/[\s-]/g,'').toUpperCase()!==n) return;
    const missing=[];
    draft.suggestions??={};
    for(const [name,value] of Object.entries(fields)) {
      const input=form.elements.namedItem(name);
      if(input.value&&input.value!==draft.suggestions[name]) continue;
      const text=String(value??'').trim();
      input.value=draft.suggestions[name]=text.length<=input.maxLength?text:'';
      if(!input.value) missing.push(name);
    }
    draft.fields=Object.fromEntries(new FormData(form));
    priceHint();
    feedback.textContent=(crossref?'Crossref supplied additional details. ':'')+
      (missing.length?'Enter manually — '+missing.join(', ')+'.':'Check the title, author and edition against your copy before publishing.');
  } catch(e) {
    feedback.textContent=e.message.startsWith('Check the ISBN')?e.message:'Lookup unavailable. Enter the details manually.';
  } finally { button.disabled=false; }
}

function handoverButton(b,r) {
  if(r.status!=='accepted'||b.sample||(b.demo&&!sharedDemo)||mode==='offline'||b.status==='withdrawn') return '';
  const label=b.mine?'Verify pickup':'Show pickup QR';
  return btn((b.demo?'Demo · ':'')+label,'handover','primary',`data-id="${b.id}" data-request="${r.id}"`);
}

function transferPath(book,rid) {
  return '/api/handover/'+book.id+'/'+rid;
}

async function openTransfer(book,rid,button) {
  active=book;
  const req=book.requests.find(r=>r.id===rid);
  const intro=`<h3>${esc(book.title)}</h3>${offerTerms(book,req)}${book.demo?'<p class="note">Practice only. No physical book changes hands.</p>':''}`;
  if(book.mine) {
    modal('Verify pickup',intro+`<form id="transfer" class="stack" data-request="${rid}">
      <label>Scan the buyer’s QR<input type="file" id="qr-file" accept="image/*" capture="environment"></label>
      <label>Or enter their pickup code<input id="handover-code" autocomplete="off" maxlength="20" required></label>
      <span id="qr-feedback" role="status"></span>
      <button class="btn primary">${book.demo?'Complete demo':'Confirm book handed over'}</button></form>`);
    return;
  }
  busy=button.disabled=true;
  try {
    // The typed code still works if the QR generator cannot load.
    const generator=loadCodes().then(()=>true,()=>false);
    const result=await send(transferPath(book,rid)+'/code',{});
    const drawable=await generator;
    modal('Pickup QR',`<div class="ticket"><h3>${esc(book.title)}</h3>
      ${drawable?'<canvas id="qr" aria-label="Pickup QR code"></canvas>':'<p>The QR image could not load. Read this code to the seller.</p>'}
      <strong>${esc(result.code.match(/.{4}/g).join(' '))}</strong>
      <span class="valid">${icon('clock',16)}<span>Valid for 10 minutes</span></span></div>
      ${meetingBox(book,req)}${offerTerms(book,req)}${book.demo?'<p class="note">Practice only. No physical book changes hands.</p>':''}
      <p class="ticket-help">Show only to the seller at handover. Opening a new code replaces this one.</p>`,'screen','',{foot:btn('Done','close')});
    if(drawable) BookCodes.draw($('#qr'),result.code);
  } finally { busy=button.disabled=false; }
}

function impactSummary() {
  const completed=books.filter(b=>!b.demo&&!b.sample&&b.status==='completed');
  const priced=completed.filter(b=>(b.listingType||'sale')==='sale'&&b.newPrice>0);
  const savings=priced.reduce((sum,b)=>sum+Math.max(0,b.newPrice-b.price),0);
  const mine=completed.filter(b=>b.mine||b.requests.some(r=>r.status==='completed'));
  return `<section class="impact"><h2>Books back in use</h2>
    <div><span><strong>${completed.length}</strong>All handovers</span>
    <span><strong>${mine.length}</strong>Your handovers</span>
    <span><strong>${money(savings)}</strong>Estimated savings</span></div>
    <p>Across all colleges, excluding demos. ${priced.length?`Savings compare asking and new-copy prices for ${priced.length} ${priced.length===1?'book':'books'}.`:'Add a new-copy price when selling to estimate savings.'}</p></section>`;
}

// Refresh only an active session. Never replace an open form or an in-flight action.
let checking=false;
async function checkActivity() {
  const chat=panel.open?$('#chat'):null;
  // An explicit test permits a short polling window even if another tab is active.
  const inactive=()=>document.hidden&&Date.now()>testPollUntil;
  if(checking||inactive()||busy||(panel.open&&(!chat||chat.hidden))||!mode||mode==='offline'||(mode==='aws'&&!token)) return;
  const before=books,version=navVersion,account=token,profile=user;
  checking=true;
  try {
    const {books:latest,alerts:rules}=await loadBooks();
    if(before!==books||version!==navVersion||account!==token||profile!==user||busy||inactive()) return;
    if(chat) {
      if(!panel.open||!chat.isConnected) return;
      const {id,request}=chat.dataset;
      const current=latest.find(b=>b.id===id)?.requests.find(r=>r.id===request);
      const old=before.find(b=>b.id===id)?.requests.find(r=>r.id===request);
      if(!current) {panel.close();tell('Chat no longer available');}
      else {
        const expired=current.status==='pending'&&!future(current);
        if(expired||current.messageCount!==old?.messageCount||current.status!==old?.status||current.unread) {
          books=latest;
          alerts=rules;
          await syncChat(chat);
        }
        return;
      }
    }
    if(panel.open||(JSON.stringify(before)===JSON.stringify(latest)&&JSON.stringify(alerts)===JSON.stringify(rules))) return;
    const previousMatches=newMatches();
    const newIds=newMatches(latest,rules);
    const previews=rules.flatMap(a=>a.preview?[a.preview]:[]);
    const matched=latest.concat(previews).find(b=>!previousMatches.has(b.id)&&newIds.has(b.id));
    const unread=new Map(before.flatMap(b=>b.requests.map(r=>[r.id,r.unread||0])));
    const incoming=latest.find(b=>b.requests.some(r=>r.unread>(unread.get(r.id)||0)));
    alerts=rules;
    const previous=new Map(before.flatMap(b=>b.requests.map(r=>[r.id,r.status])));
    const changes=latest.flatMap(b=>b.requests.filter(r=>r.id&&previous.get(r.id)!==r.status)
      .map(r=>({b,r})));
    const asked=items=>new Set(items.flatMap(b=>b.requests.filter(r=>r.proposal&&r.proposal.by!==roleOf(b)).map(r=>r.id+JSON.stringify(r.proposal))));
    const earlier=asked(before),newTime=[...asked(latest)].some(key=>!earlier.has(key));
    books=latest;
    if(page==='activity'||page==='saved') render();
    else {
      header();
      if(!filters.college||campuses().includes(filters.college)) { grid();updateHome(); }
      else { filters.college='';render(); }
    }
    if(incoming) tell('New message - '+incoming.title);
    else if(newTime) tell('New time suggested');
    else if(matched) tell((matched.testOnly?'Demo wishlist match - ':'Wishlist match - ')+matched.title);
    else if(changes.length) {
      const {b,r}=changes[0];
      const message=b.mine&&r.status==='pending'?'New pickup request':requestStatus(r);
      tell((b.demo?'Demo · ':'')+message+' · '+b.title+(changes.length>1?' +'+(changes.length-1):''));
    }
  } catch(e) {
    if(e.code===401&&account&&!token&&!draft) location.reload();
  } finally { checking=false; }
}
setInterval(checkActivity,15000);
document.addEventListener('visibilitychange',checkActivity);
window.addEventListener('focus',checkActivity);

function searchWords(value) {
  return value.normalize('NFKD').toLowerCase().replace(/([a-z])\p{M}+/gu,'$1')
    .match(/[\p{L}\p{M}\p{N}+#]+/gu)||[];
}

function matchesBook(book,terms) {
  if(!terms.length) return true;
  const fields=[book.title,book.author,book.branch,book.college,book.edition,book.course,book.semester&&'Semester '+book.semester,...(book.items||[])].filter(Boolean);
  const words=fields.flatMap(searchWords);
  // Recognise common course initials, including titles like Data Structures and Algorithms.
  const initials=fields.slice(0,2).map(field=>searchWords(field)
    .filter(word=>!['of','the','and','to','in','for'].includes(word)).map(word=>word[0]).join(''));
  return terms.every(term=>words.some(word=>word.includes(term))||
    (term.length>=2&&initials.includes(term)));
}

let sellerFilter='all';
function needsReply(book) {
  return book.requests.some(r=>r.status==='pending'&&future(r));
}
function sellerOverview(selling) {
  const real=selling.filter(b=>!b.demo&&!b.sample);
  const groups=[
    ['all','All listings',selling],
    ['pending','Needs reply',real.filter(needsReply)],
    ['available','Available',real.filter(b=>b.status==='available')],
    ['reserved','Reserved',real.filter(b=>b.status==='reserved')],
    ['completed','Handed over',real.filter(b=>b.status==='completed')]
  ];
  const practice=selling.filter(b=>b.demo||b.sample);
  if(practice.length) groups.push(['practice','Practice',practice]);
  const current=groups.find(([key])=>key===sellerFilter)||groups[0];
  const total=real.reduce((sum,b)=>sum+(b.status==='completed'&&(b.listingType||'sale')==='sale'?Number(b.price):0),0);
  const html=`<section class="seller-summary" aria-label="Seller dashboard">
    <div class="seller-stats">${groups.map(([key,label,items])=>btn(
      `<strong>${items.length}</strong>${label}`,'seller-filter','metric',
      `data-filter="${key}" aria-pressed="${key===current[0]}"`)).join('')}</div>
    <p>Completed sales &middot; <strong>${money(total)}</strong> in asking prices. Excludes exchanges and donations.</p>
    ${practice.length?'<p>Practice books appear only in All listings and Practice. Their prices are excluded.</p>':''}
    </section>`;
  return {html,items:current[2]};
}

const listingTypes={sale:'For sale',exchange:'Book exchange',donation:'Free donation'};
function priceLabel(book) {
  if(book.listingType==='exchange') return 'Exchange';
  if(book.listingType==='donation') return 'Free';
  return money(book.price);
}
function offerTerms(book,request) {
  if(book.listingType==='donation') return '<p class="terms">Free donation. No payment or swap required.</p>';
  if(book.listingType!=='exchange') return '';
  return `<div class="terms"><p><b>Wanted in return</b> &middot; ${esc(book.wanted)}</p>
    ${request?.offered?`<p><b>Offered</b> &middot; ${esc(request.offered)}</p>`:''}
    <p>Inspect both books before swapping. No cash payment.</p></div>`;
}
function reputation(role,score) {
  return score?`<span class="reputation">${role} &middot; &#9733; ${score.average.toFixed(1)} / 5 (${score.count} ${score.count===1?'rating':'ratings'})</span>`:'';
}
function ratingControl(book,req) {
  if(book.demo||book.sample||mode==='offline'||book.status==='withdrawn'||req.status!=='completed') return '';
  const role=book.mine?'buyer':'seller';
  if(req.myRating) return `<span class="reputation">You rated the ${role} &#9733; ${req.myRating} / 5</span>`;
  return btn('Rate '+role,'rate','secondary',`data-id="${book.id}" data-request="${req.id}"`);
}
function ratePickup(book,rid) {
  active=book;
  const role=book.mine?'buyer':'seller';
  modal('Rate '+role,`<form id="rating" class="stack" data-request="${rid}">
    <h3>${esc(book.title)}</h3>
    <fieldset class="stars"><legend>How was your pickup with this ${role}?</legend>
    ${[1,2,3,4,5].map(n=>`<label><input type="radio" required name="stars" value="${n}" aria-label="${n} ${n===1?'star':'stars'}"><span>${n} &#9733;</span></label>`).join('')}
    </fieldset>
    <p class="help">1 is poor and 5 is excellent. Your score counts toward the ${role}'s average. ${book.mine?'Sellers see buyer averages on requests.':'Seller averages appear on listings.'} You can submit once.</p>
    <button class="btn primary">Submit rating</button></form>`);
}

let alerts=[],testPollUntil=0;
function availableMatches(alert,items=books) {
  const words=searchWords(alert.query);
  const candidates=alert.preview?[alert.preview,...items]:items;
  return candidates.filter(b=>!b.demo&&!b.sample&&!b.mine&&!b.hidden&&b.status==='available'
    &&(!alert.campus||b.college.toLowerCase()===alert.campus.toLowerCase())
    &&(!alert.kind||b.listingType===alert.kind)
    &&(!alert.maximum||b.price<=alert.maximum)&&matchesBook(b,words));
}
function newMatches(items=books,rules=alerts) {
  return new Set(rules.flatMap(a=>availableMatches(a,items).filter(b=>!a.seen.includes(b.id)).map(b=>b.id)));
}
function wishlistPanel() {
  if(mode==='offline') return '';
  return `<section class="wishlist"><div class="row"><h2>Wishlist alerts</h2>
    ${btn('+ New alert','new-alert','secondary')}</div>
    <p class="help">Find real books listed by other students. Check here when you sign in or keep this tab open for alerts.</p>
    ${alerts.map(a=>{
      const matches=availableMatches(a),fresh=matches.filter(b=>!a.seen.includes(b.id)).length;
      const terms=[a.campus,listingTypes[a.kind],a.maximum?'Up to '+money(a.maximum):''].filter(Boolean);
      return `<div class="wish-row"><div><strong>${esc(a.query)}</strong>
        <p class="help">${esc(terms.join(' / ')||'All campuses and offers')}</p></div>
        ${btn((fresh?fresh+' new / ':'')+matches.length+' '+(matches.length===1?'match':'matches'),'view-alert',fresh?'primary':'secondary',`data-id="${a.id}"`)}
        ${a.testing||a.preview?btn(a.testing?'Cancel test':'End test','end-test','text',`data-id="${a.id}"`):btn('Test alert','test-alert','text',`data-id="${a.id}"`)}
        ${btn('Remove','remove-alert','text',`data-id="${a.id}"`)}
        ${a.testing?'<p class="test-note" role="status">Demo scheduled. Leave this page open for up to 30 seconds. No refresh needed.</p>':a.preview?'<p class="test-note" role="status">Demo match received. Only you can see it. Expires after 5 minutes.</p>':''}</div>`;
    }).join('')}</section>`;
}
function newAlert() {
  if(mode==='aws'&&!token) return gate();
  modal('New wishlist alert',`<form class="stack" id="wishlist">
    <label>Title, subject or author<input name="query" maxlength="100" required value="${esc(filters.q)}" placeholder="e.g. Engineering mechanics"></label>
    <label>College (optional)<input name="campus" list="wish-campuses" maxlength="100" value="${esc(filters.college)}" placeholder="Any college"></label>
    <datalist id="wish-campuses">${campuses(false).map(c=>option(c,c)).join('')}</datalist>
    <label>Offer type<select name="kind">${option('','All offers',filters.listingType)}
      ${Object.entries(listingTypes).map(([k,v])=>option(k,v,filters.listingType)).join('')}</select></label>
    <label>Maximum price in rupees (optional)<input type="number" name="maximum" min="1" max="99999" value="${esc(filters.max)}"></label>
    <p class="help">Your account can have up to 12 alerts. Current matches appear immediately under Saved. ${accountInfo?.email?'New matches are also emailed to you.':mailAvailable?'Turn on email alerts in your account to get them by email.':'No email is sent.'}</p>
    <button class="btn primary">Create alert</button></form>`);
}
async function saveAlert(data) {
  busy=true;
  try {
    const result=await send('/api/wishlist',data);
    alerts=result.alerts;
    if(data.action==='test') testPollUntil=Date.now()+45000;
    if(!alerts.some(a=>a.testing)) testPollUntil=0;
    panel.close();
    page='saved'; filters=defaults(); ++navVersion;
    render();
    if(data.action==='test') tell('Demo scheduled - no public book will be created');
    if(data.action==='end-test') tell('Demo removed. Your alert stays active.');
    if(data.action==='add') tell('Wishlist alert saved');
    if(data.action==='remove') tell('Alert removed');
  } finally {busy=false;}
}
async function viewAlert(id) {
  const alert=alerts.find(a=>a.id===id);
  const matches=availableMatches(alert);
  const real=matches.filter(b=>!b.testOnly);
  if(real.some(b=>!alert.seen.includes(b.id)))
    await saveAlert({action:'seen',id,books:real.map(b=>b.id)});
  if(alert.preview) await saveAlert({action:'end-test',id});
  modal('Wishlist matches',`<h3>${esc(alert.query)}</h3>
    ${matches.length?matches.map(b=>b.testOnly?`<div class="terms"><strong>Demo match &middot; ${esc(b.title)}</strong><p>${esc(b.college)} &middot; ${priceLabel(b)}</p><p>Test complete. This example cannot be reserved. Your alert remains active.</p></div>`:btn(`<span>${esc(b.title)} &middot; ${priceLabel(b)}<br><small>${esc(b.college)}</small></span>`,
      'detail','secondary full wish-link',`data-id="${b.id}"`)).join(''):'<p>No matching copies yet. This alert stays active.</p>'}`);
}

function chatButton(b,r) {
  if(b.demo||b.sample||mode==='offline'||b.status==='withdrawn') return '';
  if(!r.messageCount&&r.status!=='accepted'&&!(r.status==='pending'&&future(r))) return '';
  const label=b.mine?'Chat with buyer':'Chat with seller';
  return btn(label+(r.unread?' ('+r.unread+' new)':''),'chat','secondary',
    `data-id="${b.id}" data-request="${r.id}"`);
}
async function openChat(book,rid) {
  const req=book.requests.find(r=>r.id===rid);
  modal(book.mine?'Chat with buyer':'Chat with seller',`<div class="thread">
    <div class="chat-book">${imageFor(book)}<div><strong class="title">${esc(book.title)}</strong><span>${when(req)}</span><span class="muted">${esc(req.place)}</span></div></div>
    <p class="caution">${icon('shield',18)}<span>This chat is for you and your pickup partner. Keep contact details and pickup codes private.</span></p>
    <div id="messages" role="log" aria-label="Pickup messages">Loading messages...</div></div>`,'screen chat','',{lead:'left',
    foot:`<form id="chat" data-id="${book.id}" data-request="${rid}">
      <textarea required name="message" rows="1" maxlength="240" aria-label="Message" placeholder="Ask about the book or meeting point"></textarea>
      <button class="btn primary" disabled aria-label="Send message">${icon('right',22)}</button>
    </form><p class="help"><span id="chat-status"></span> · Updates every 15 seconds</p>`});
  await syncChat($('#chat'));
}
async function syncChat(form,text) {
  if(!panel.open||!form.isConnected||busy) return;
  const {id,request}=form.dataset;
  const book=books.find(b=>b.id===id);
  const req=book?.requests.find(r=>r.id===request);
  if(!req) return;
  const submit=form.querySelector('button'),field=form.elements.message;
  busy=true;
  submit.disabled=true;
  try {
    const data=await send('/api/books/'+id+'/requests/'+request+'/chat',
      text===undefined?{action:'read'}:{action:'send',message:text});
    if(!form.isConnected||!panel.open) return;
    req.messageCount=data.messages.length;
    req.unread=0;
    const log=$('#messages');
    log.innerHTML=data.messages.map(m=>{
      const mine=m.role===(book.mine?'seller':'buyer');
      const time=new Date(m.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
      return `<div class="message ${mine?'outbound':''}"><p class="bubble">${esc(m.text)}</p><small>${mine?'You':book.mine?'Buyer':'Seller'} · ${esc(time)} IST</small></div>`;
    }).join('')||'<p class="help">No messages yet. Start the conversation below.</p>';
    panel.scrollTop=panel.scrollHeight;
    if(text!==undefined&&field.value===text) field.value='';
    form.hidden=!data.open;
    $('#chat-status').textContent=data.open?data.messages.length+' of 30 messages':'This conversation is read-only.';
    $('#error').hidden=true;
    if(page==='activity') render(); else header();
  } catch(error) {
    if(form.isConnected&&panel.open) {
      if(error.code===401) {location.reload();return;}
      if(error.code===403||error.code===404) {panel.close();tell('This chat is no longer available.');return;}
      warn(error);
    }
  } finally {busy=false;submit.disabled=false;}
}
