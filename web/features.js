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

async function decodePhoto(blob,isbn) {
  if(blob.size>16*1024*1024) throw new Error('Choose an image under 16 MB.');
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
    feedback.textContent=(crossref?'Crossref supplied additional details. ':'')+
      (missing.length?'Enter manually — '+missing.join(', ')+'.':'Check the title, author and edition against your copy before publishing.');
  } catch(e) {
    feedback.textContent=e.message.startsWith('Check the ISBN')?e.message:'Lookup unavailable. Enter the details manually.';
  } finally { button.disabled=false; }
}

function handoverButton(b,r) {
  if(r.status!=='accepted'||b.sample||(b.demo&&!sharedDemo)||mode==='offline') return '';
  const label=b.mine?'Verify pickup':'Show pickup QR';
  return btn((b.demo?'Demo · ':'')+label,'handover','secondary',`data-id="${b.id}" data-request="${r.id}"`);
}

function transferPath(book,rid) {
  return '/api/handover/'+book.id+'/'+rid;
}

async function openTransfer(book,rid,button) {
  active=book;
  const intro=`<h3>${esc(book.title)}</h3>${book.demo?'<p class="note">Practice only. No physical book changes hands.</p>':''}`;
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
    const result=await send(transferPath(book,rid)+'/code',{});
    modal('Pickup QR',intro+`<div class="ticket">
      <canvas id="qr" aria-label="Pickup QR code"></canvas>
      <strong>${esc(result.code.match(/.{4}/g).join(' '))}</strong>
      <p>Show only to the seller at handover. Valid for 10 minutes. Opening a new code replaces this one.</p>
      ${btn('Done','close','secondary full')}</div>`);
    BookCodes.draw($('#qr'),result.code);
  } finally { busy=button.disabled=false; }
}

function impactSummary() {
  const completed=books.filter(b=>!b.demo&&!b.sample&&b.status==='completed');
  const priced=completed.filter(b=>b.newPrice>0);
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
  if(checking||document.hidden||busy||panel.open||!mode||mode==='offline'||(mode==='aws'&&!token)) return;
  const before=books,version=navVersion,account=token,profile=user;
  checking=true;
  try {
    const latest=await loadBooks();
    if(before!==books||version!==navVersion||account!==token||profile!==user||busy||panel.open||document.hidden) return;
    if(JSON.stringify(before)===JSON.stringify(latest)) return;
    const previous=new Map(before.flatMap(b=>b.requests.map(r=>[r.id,r.status])));
    const changes=latest.flatMap(b=>b.requests.filter(r=>r.id&&previous.get(r.id)!==r.status)
      .map(r=>({b,r})));
    books=latest;
    if(page==='activity') render();
    else {
      header();
      if(!filters.college||campuses().includes(filters.college)) grid();
      else { filters.college='';render(); }
    }
    if(changes.length) {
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
