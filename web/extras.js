'use strict';
// Sharing, reports, listing edits, pickup changes, sets, account settings and phone install.

const serverBook=b=>b&&!b.demo&&!b.sample&&mode!=='offline'&&b.status!=='withdrawn';
const roleOf=b=>b.mine?'seller':'buyer';
const listingReasons=['Fake or misleading','Wrong or copied photos','Offensive or personal content','Not a textbook'];
const personReasons=['Did not turn up','Unsafe behaviour','Fake or misleading','Offensive or personal content'];

// Save a small change, reload the records and keep the user on the same page.
async function saveChange(button,action,message) {
  if(busy) return false;
  busy=true;
  if(button) button.disabled=true;
  try {
    await action();
    try { await refresh(); } catch { tell('Saved. Refresh to load your changes.'); return true; }
    panel.close();
    tell(message);
    return true;
  } catch(error) { warn(error); return false; }
  finally { busy=false; if(button) button.disabled=false; }
}

/* Sets, courses and the college email badge */
function tags(b) {
  const list=[b.items?.length?`Set of ${b.items.length} books`:'',b.course||'',b.semester?'Semester '+b.semester:''].filter(Boolean);
  return list.length?`<span class="tags">${list.map(x=>`<span class="tag">${esc(x)}</span>`).join('')}</span>`:'';
}
function setList(b) {
  return b.items?.length?`<h4>Books in this set</h4><ul class="set-list" data-raw>${b.items.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'';
}
function collegeBadge(on,who) {
  return on?`<span class="college-badge">${icon('check',15)}<span>${who} has a college email</span></span>`:'';
}
function semesterOptions(current,any) {
  return option('',any,String(current||''))+Array.from({length:10},(_,i)=>option(String(i+1),'Semester '+(i+1),String(current||''))).join('');
}
function courseList() {
  const found=new Map();
  for(const b of books) if(b.course&&b.status!=='withdrawn') found.set(b.course.toLowerCase(),found.get(b.course.toLowerCase())||b.course);
  return [...found.values()].sort();
}
function bookLines(text) { return [].concat(text||[]).join('\n').split('\n').map(x=>x.trim()).filter(Boolean); }
function cleanSet(text) {
  const items=bookLines(text);
  if(items.length<2||items.length>10) throw new Error('List 2 to 10 books in this set, one on each line.');
  if(items.some(x=>x.length>100)) throw new Error('Keep each book title under 100 characters.');
  return items;
}

/* Sharing */
function bookLink(b) { return location.origin+location.pathname+'#book='+b.id; }
function shareBook(b) {
  active=b;
  const text=`${b.title} · ${priceLabel(b)} · ${b.college}`;
  modal('Share this book',`<h3 data-raw>${esc(b.title)}</h3>
    <div class="stack"><label>Link<input id="share-link" readonly value="${esc(bookLink(b))}"></label></div>
    ${btn('Copy link','copy-link','primary full')}
    <a class="btn secondary full" target="_blank" rel="noreferrer" href="https://wa.me/?text=${encodeURIComponent(text+'\n'+bookLink(b))}">Share on WhatsApp</a>
    ${navigator.share?btn('More ways to share','native-share','secondary full'):''}
    ${mode==='local'?'<p class="help">This link works only on this computer because BookLoop is running locally.</p>':''}`,'','detail');
}
async function copyLink() {
  const field=$('#share-link');
  try { await navigator.clipboard.writeText(field.value); }
  catch { field.select(); if(!document.execCommand('copy')) throw new Error('Select the link and copy it.'); }
  tell('Link copied');
}
function openLinkedBook() {
  const id=/^#book=([0-9a-f]{32})$/.exec(location.hash)?.[1];
  if(!id) return;
  history.replaceState(null,'',location.pathname+location.search);
  const b=books.find(x=>x.id===id&&x.status!=='withdrawn');
  if(b) detail(b); else tell('That book is no longer listed.');
}
window.addEventListener('hashchange',()=>{ if(mode&&!busy&&!panel.open) openLinkedBook(); });

/* Buttons below a listing */
function listingTools(b) {
  if(!serverBook(b)) return '';
  return `<div class="listing-tools">
    ${!b.hidden?btn('Share','share','text',`data-id="${b.id}"`):''}
    ${b.mine?(b.status==='available'?btn(icon('edit',16)+' Edit listing','edit','text',`data-id="${b.id}"`):''):
      btn('Report listing','report','text',`data-id="${b.id}"`)}</div>`;
}
const hiddenNote=b=>b.hidden?'<p class="warning">Hidden from other students while a moderator reviews it.</p>':'';

/* Reports */
function reportForm(b,rid='') {
  active=b;
  const person=rid?(b.mine?'buyer':'seller'):'';
  modal(person?'Report '+person:'Report listing',`<form id="report" class="stack" data-request="${esc(rid)}">
    <h3 data-raw>${esc(b.title)}</h3>
    <label>What is wrong?<select name="reason" required>${option('','Choose a reason')}${(person?personReasons:listingReasons).map(r=>option(r,r)).join('')}</select></label>
    <label>Details (optional)<textarea name="note" maxlength="200" rows="3" placeholder="What should the moderator check?"></textarea></label>
    <p class="help">Only a moderator sees your report. Your name is not shown to the other person. In an emergency, contact campus security.</p>
    <button class="btn primary">Send report</button></form>`);
}

/* Edit a listing */
function editForm(b) {
  active=b;
  const sale=(b.listingType||'sale')==='sale';
  modal('Edit listing',`<form id="edit" class="stack">
    <h3 data-raw>${esc(b.title)}</h3>
    ${b.items?`<label>Books in this set, one on each line<textarea name="items" rows="5" required>${esc(b.items.join('\n'))}</textarea></label>`:''}
    <label>Edition<input name="edition" required maxlength="40" value="${esc(b.edition)}"></label>
    ${sale?`<div class="pair"><label>Asking price (₹)<input name="price" type="number" min="1" max="99999" step="1" required value="${b.price}"></label>
      <label>New-copy price (₹, optional)<input name="newPrice" type="number" min="1" max="99999" step="1" value="${b.newPrice||''}"></label></div>`:''}
    ${b.listingType==='exchange'?`<label>Book wanted in return<input name="wanted" required maxlength="120" value="${esc(b.wanted)}"></label>`:''}
    <label>Condition<select name="condition">${conditions.map(c=>option(c,c,b.condition)).join('')}</select></label>
    <div class="pair"><label>Course (optional)<input name="course" maxlength="40" value="${esc(b.course)}" placeholder="e.g. CSE"></label>
      <label>Semester (optional)<select name="semester">${semesterOptions(b.semester,'Any semester')}</select></label></div>
    <label>Notes on wear (optional)<textarea name="notes" maxlength="300" rows="3">${esc(b.notes)}</textarea></label>
    <p class="help">To change the title or photos, make a new listing. Students who already asked see the price they asked at.</p>
    <button class="btn primary">Save changes</button></form>`,'seller');
}
async function submitEdit(data,button) {
  const change={...data,semester:Number(data.semester||0)};
  for(const key of ['price','newPrice']) if(data[key]) change[key]=Number(data[key]); else delete change[key];
  if('items' in data) change.items=cleanSet(data.items);
  for(const [key,value] of Object.entries(data))
    if(!['price','newPrice','items'].includes(key)&&hasContact(value,true)) throw new Error('Remove phone numbers, email addresses, handles and links.');
  await saveChange(button,()=>send('/api/books/'+active.id+'/edit',change),'Listing updated');
}

/* Suggest a different pickup time */
function askedPrice(b,r) {
  return (b.listingType||'sale')==='sale'&&r.price&&r.price!==b.price&&activeRequest(r)
    ?`<p class="help">Asked when the price was ${money(r.price)}. It is now ${money(b.price)}.</p>`:'';
}
function rescheduleBlock(b,r) {
  if(!serverBook(b)||!(r.status==='accepted'||(r.status==='pending'&&future(r)))) return '';
  const ids=`data-id="${b.id}" data-request="${r.id}"`,p=r.proposal;
  if(!p) return btn('Suggest another time','reschedule','text',ids);
  const own=p.by===roleOf(b);
  return `<div class="proposal"><strong>${own?'You suggested a new time':'New time suggested'}</strong>
    <span>${esc(p.place)} · ${when(p)}</span>
    ${own?`<span class="help">The current time stays until the other person agrees.</span>${btn('Take back suggestion','decline-time','text',ids)}`:
      `<div class="pair">${btn('Agree','accept-time','primary',ids)}${btn('Keep old time','decline-time','secondary',ids)}</div>`}</div>`;
}
function rescheduleForm(b,r) {
  active=b;
  modal('Suggest another time',`<h3 data-raw>${esc(b.title)}</h3>
    <p>Now: ${esc(r.place)} · ${when(r)}</p>
    <form id="reschedule" class="stack" data-request="${r.id}">
      <label>Meeting point<select name="place">${places.map(p=>option(p,p,r.place)).join('')}</select></label>
      <label>Pickup date<input type="date" name="date" min="${today()}" max="${today(30)}" value="${r.date<today()?today(1):r.date}" required></label>
      <label>Time (IST)<select name="time">${slots.map((s,i)=>option(s,['10 am','1 pm','4 pm'][i],r.time)).join('')}</select></label>
      <p class="help">The current time stays until the other person agrees.</p>
      <button class="btn primary">Send suggestion</button></form>`);
}

/* Account settings */
function preferenceControls() {
  return `<label>Language<select data-pref="lang">${Object.entries(prefs.languages).map(([k,v])=>option(k,v,prefs.lang)).join('')}</select></label>
    <label>Appearance<select data-pref="theme">${[['system','Same as device'],['light','Light'],['dark','Dark']].map(([k,v])=>option(k,v,prefs.theme)).join('')}</select></label>`;
}
document.addEventListener('change',e=>{
  const key=e.target.dataset?.pref;
  if(!key) return;
  const inPanel=panel.open;
  prefs.set(key,e.target.value);
  if(key==='lang') { render(); if(inPanel) profile(); }
});
function accountPanel() {
  const a=accountInfo;
  return `<section class="settings"><div class="stack pair">${preferenceControls()}</div>
    ${a&&mailAvailable?`<div class="setting"><div><strong>Email alerts</strong><p class="help">New requests, pickup changes and wishlist matches go to <span data-raw>${esc(a.address)}</span>.
      ${mode==='local'?'Local demo: emails are saved on this computer and never sent.':''}</p></div>
      ${btn(a.email?'Turn off':'Turn on','email-alerts','secondary',`aria-pressed="${a.email}" aria-label="${a.email?'Turn off':'Turn on'} email alerts"`)}</div>`:''}
    ${a?.collegeEmail?`<div class="setting">${collegeBadge(true,'Your account')}</div>`:''}
    ${installed()?'':`<div class="setting"><div><strong>Install on your phone</strong><p class="help">${installEvent?'Add BookLoop to your home screen.':'Open your browser menu and choose Add to Home screen.'}</p></div>
      ${installEvent?btn('Install','install','secondary'):''}</div>`}
    ${a&&'reports' in a?btn(`Review reports (${a.reports})`,'moderate','secondary full'):''}
    ${a?btn('Delete my account','delete-account','text full danger'):''}</section>`;
}
function deleteForm() {
  modal('Delete my account?',`<form id="delete-account" class="stack">
    <p class="warning">This removes your listings, photos, messages, ratings you gave, alerts and bookmarks. Open pickups are cancelled. It cannot be undone.</p>
    ${mode==='aws'?'<label>Password<input type="password" name="password" autocomplete="current-password" required maxlength="128"></label>':''}
    <label>Type DELETE to confirm<input name="confirm" required autocomplete="off" pattern="DELETE"></label>
    <button class="btn primary">Delete my account</button></form>${btn('Keep my account','close','secondary full')}`);
}
async function deleteAccount(data,button) {
  if(busy) return;
  busy=button.disabled=true;
  try {
    let access;
    if(mode==='aws') access=(await cognito('InitiateAuth',{AuthFlow:'USER_PASSWORD_AUTH',
      AuthParameters:{USERNAME:accountInfo.address,PASSWORD:data.password}})).AuthenticationResult?.AccessToken;
    if(mode==='aws'&&!access) throw new Error('Sign-in needs additional verification.');
    await send('/api/account',{action:'delete',confirm:data.confirm});
    // Remove the sign-in last, so a failed step can be tried again.
    if(access) await cognito('DeleteUser',{AccessToken:access});
    for(const key of ['saved:'+identity(),'key:'+identity()]) { memory.delete(key); try { localStorage.removeItem('bl:'+key); } catch {} }
    sessionStorage.removeItem('bookloop-token');
    draft=null;
    modal('Account deleted','<p>Your account and data are removed from BookLoop.</p>'+btn('Done','reload','primary full'));
  } catch(error) { warn(error); }
  finally { busy=button.disabled=false; }
}

/* Moderator review */
async function moderateScreen() {
  const {items}=await send('/api/moderate',{action:'list'});
  modal('Review reports',items.length?items.map(b=>`<article class="review" data-book="${b.id}">
    <h3 data-raw>${esc(b.title)}</h3><p data-raw>${esc(b.author)} · ${esc(b.college)}</p>
    ${b.hidden?'<span class="condition c2">Hidden</span>':''} ${b.sellerBlocked?'<span class="condition c2">Seller blocked</span>':''}
    ${b.notes?`<p class="notes">${esc(b.notes)}</p>`:''}
    ${b.reports.map(r=>`<div class="note"><strong>${esc(r.reason)}</strong> <small>About the ${esc(r.about)}</small>
      ${r.note?`<p data-raw>${esc(r.note)}</p>`:''}
      <div class="listing-tools">${btn('Dismiss','review','text',`data-act="dismiss" data-report="${r.id}"`)}
      ${r.about==='listing'?'':btn('Block '+r.about,'review','text danger',`data-act="block" data-report="${r.id}"`)}</div></div>`).join('')}
    <div class="listing-tools">${btn('View photos','review-photos','secondary')}
      ${btn(b.hidden?'Show listing again':'Hide listing','review','secondary',`data-act="${b.hidden?'restore':'hide'}"`)}
      ${b.sellerBlocked?btn('Unblock seller','review','text','data-act="unblock"'):''}</div>
    <div class="thumbs"></div></article>`).join(''):'<div class="empty"><h3>Nothing to review</h3></div>');
}
async function review(button) {
  if(busy) return;
  busy=button.disabled=true;
  try {
    await send('/api/moderate',{action:button.dataset.act,book:button.closest('.review').dataset.book,
      ...(button.dataset.report?{report:button.dataset.report}:{})});
    await refresh();
    await moderateScreen();
    tell('Review saved');
  } finally { busy=button.disabled=false; }
}
async function reviewPhotos(button) {
  const box=button.closest('.review'),grid=$('.thumbs',box);
  button.disabled=true;
  const photos=await Promise.all(views.map((_,index)=>send('/api/moderate',{action:'photo',book:box.dataset.book,index},true).catch(()=>null)));
  grid.replaceChildren(...photos.filter(Boolean).map((blob,i)=>{
    const img=new Image();
    img.src=URL.createObjectURL(blob); img.alt=views[i][0];
    img.onload=()=>URL.revokeObjectURL(img.src);
    return img;
  }));
  if(!grid.children.length) tell('Photos are unavailable.');
}

/* Home-screen install */
let installEvent=null;
const installed=()=>mode==='offline'||matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
window.addEventListener('beforeinstallprompt',e=>{ e.preventDefault(); installEvent=e; });
window.addEventListener('appinstalled',()=>{ installEvent=null; tell('BookLoop installed'); });
function enableOfflineShell() {
  if(mode!=='offline'&&'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
}

/* Called by the shared click and submit handlers. Returns true when handled. */
async function extraAction(action,button,b,rid) {
  const req=rid&&b?.requests?.find(r=>r.id===rid);
  switch(action) {
    case 'share': shareBook(b); return true;
    case 'copy-link': await copyLink(); return true;
    case 'native-share':
      try { await navigator.share({title:active.title,text:`${active.title} · ${priceLabel(active)}`,url:bookLink(active)}); }
      catch(e) { if(e.name!=='AbortError') await copyLink(); }
      return true;
    case 'edit': editForm(b); return true;
    case 'report': reportForm(b,rid); return true;
    case 'reschedule': rescheduleForm(b,req); return true;
    case 'accept-time': case 'decline-time': {
      const agree=action==='accept-time',{place,date,time}=req.proposal;
      await saveChange(button,()=>send(`/api/books/${b.id}/requests/${rid}/reschedule`,
        agree?{action:'accept',place,date,time}:{action:'decline'}),agree?'New time agreed':'The old time stays');
      return true;
    }
    case 'email-alerts':
      if(await saveChange(button,()=>send('/api/account',{action:'email',on:!accountInfo.email}),'Email setting saved')) profile();
      return true;
    case 'install': {
      const prompt=installEvent;
      installEvent=null;
      await prompt?.prompt();
      return true;
    }
    case 'delete-account': deleteForm(); return true;
    case 'moderate': await moderateScreen(); return true;
    case 'review': await review(button); return true;
    case 'review-photos': await reviewPhotos(button); return true;
    case 'reload': location.reload(); return true;
  }
  return false;
}
async function extraSubmit(form,data,button) {
  const rid=form.dataset.request;
  switch(form.id) {
    case 'report':
      await saveChange(button,()=>send('/api/books/'+active.id+'/report',{...data,...(rid?{request:rid}:{})}),'Report sent. Thank you.'); break;
    case 'edit': await submitEdit(data,button); break;
    case 'reschedule':
      if(!future(data)) throw new Error('Choose a future pickup time in India.');
      await saveChange(button,()=>send(`/api/books/${active.id}/requests/${rid}/reschedule`,{...data,action:'propose'}),'Suggestion sent'); break;
    case 'delete-account': await deleteAccount(data,button); break;
  }
}
