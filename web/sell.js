'use strict';
let stream, meter, cameraVersion=0;
function stopCamera() {
  cameraVersion++;
  clearInterval(meter);
  if(stream) stream.getTracks().forEach(track=>track.stop());
  stream=null;
}
window.addEventListener('pagehide',stopCamera);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&stream){ stopCamera(); if(panel.open&&draft) capture(); }
});
function steps(n) {
  return `<div class="steps">${['Photos','Details','Review'].map((s,i)=>`<span class="${i<=n?'done':''}" ${i===n?'aria-current="step"':''}>${i<n?icon('check',16):i+1} ${s}</span>`).join('')}</div>`;
}
function capture(index=draft.index,message='') {
  draft.index=index;
  const photo=draft.photos[index], complete=draft.photos.every(p=>p?.reviewed);
  const label=views[index][0];
  const warning=photo&&!photo.reviewed;
  modal('List a book',`${steps(0)}
    <div class="capture-head"><h3>${label}</h3><small>${index+1} / 4</small></div><p>${views[index][1]}</p>
    <div class="slots">${views.map(([view],i)=>`<button data-do="slot" data-n="${i}" class="${index===i?'chosen':''}" aria-label="${view}">
      ${draft.photos[i]?`<img src="${draft.photos[i].data}" alt="">${icon(draft.photos[i].reviewed?'check':'alert',16)}`:icon('camera',19)}
      <span>${['Front','Back','Spine','Page / wear'][i]}</span></button>`).join('')}</div>
    ${photo?`<div class="preview"><img src="${photo.data}" alt="${label}"></div>`:
      `<div class="guide ${index===2?'spine':''}"><div>${icon('book',38)}</div><span>Keep the entire ${['cover','back','spine','page'][index]} visible</span></div>`}
    ${warning?`<div class="warning" role="alert"><strong>Retake recommended</strong> ${esc(photo.warnings.join(' '))}</div>`:
      photo?`<p class="checked">${icon('check',17)} ${photo.warnings.length?'Manually reviewed':'Photo added'} · Check that the wear is visible.</p>`:''}
    ${message?`<p class="warning" role="alert">${esc(message)}</p>`:''}
    <div class="capture-tools">${btn(icon('camera')+(photo?' Retake':' Take photo'),'camera',photo?'secondary':'primary')}
      ${btn(icon('photo')+' Choose file','file','secondary')}</div>
    <input hidden id="upload" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif">
    <input hidden id="native" type="file" accept="image/*" capture="environment">
    ${warning?btn('Use after manual review','override','primary full'):photo?btn((complete?'Continue to details':'Next photo')+icon('right',18),complete?'details':'next','primary full'):''}
    <p class="help">Use your own photos. For a set, show every book in the cover and spine photos. Keep names and contact details out of view. We check light and focus on this device and remove location metadata.</p>
    ${btn('Discard draft','discard','text discard')}`,'seller');
}
async function openCamera() {
  if(!navigator.mediaDevices?.getUserMedia) {
    $('#native').click(); return;
  }
  const i=draft.index;
  modal(views[i][0],`<p>${views[i][1]}</p>
    <div class="camera ${i===2?'spine':''}"><video playsinline muted autoplay></video><div class="corners"></div></div>
    <p class="caption" id="meter" aria-live="polite">Starting camera…</p>
    ${btn(icon('camera')+' Capture photo','shutter','primary full','disabled')}
    ${btn('Use a file instead','fallback','secondary full')}`,'seller','return');
  const token=cameraVersion;
  try {
    const handle=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}}});
    if(token!==cameraVersion){handle.getTracks().forEach(t=>t.stop());return;}
    stream=handle;
    const video=$('video');
    video.srcObject=handle;
    await video.play();
    if(token!==cameraVersion)return;
    $('[data-do=shutter]').disabled=false;
    meter=setInterval(()=>{
      if(!video.videoWidth)return;
      $('#meter').textContent=measure(video,video.videoWidth,video.videoHeight).warnings[0]||'Hold steady and keep all edges in view.';
    },720);
  } catch {
    if(token===cameraVersion) capture(i,'Camera unavailable. Choose a file or allow camera access and try again.');
  }
}
async function receivePhoto(fn) {
  if(busy||!draft)return;
  busy=true;
  const i=draft.index;
  try {
    draft.photos[i]=await fn();
    capture(i);
  } catch(error) {
    capture(i,error.message||'Try another photo.');
  } finally {busy=false;}
}
function receiveFile(file) {return receivePhoto(()=>prepareFile(file));}
function showDetails() {
  const f=draft.fields;
  const field=(name,label,placeholder,extra='',max=100)=>`<label>${label}<input name="${name}" placeholder="${placeholder}" maxlength="${max}" required value="${esc(f[name])}" ${extra}></label>`;
  modal('Book details',`${steps(1)}
    ${mode==='offline'?'':isbnPanel()}
    <form id="details" class="stack">
      <label>What are you listing?<select name="bundle">${option('','One book',f.bundle||'')}${option('yes','A set of books',f.bundle)}</select></label>
      <label data-bundle>Books in this set, one on each line<textarea name="items" rows="4" placeholder="Engineering Mathematics III&#10;Digital Circuits">${esc(bookLines(f.items).join('\n'))}</textarea></label>
      <label>Listing type<select name="listingType">${Object.entries(listingTypes).map(([k,v])=>option(k,v,f.listingType||'sale')).join('')}</select></label>
      <label data-exchange>Book wanted in return<input name="wanted" value="${esc(f.wanted)}" maxlength="120" placeholder="Title, edition and condition"></label>
      <p class="terms" data-donation>Give this book away for free. The recipient will request a campus pickup.</p>
      ${field('title','Book title','As printed on the cover')}
      ${field('author','Author','Author or editor')}
      <div class="pair">${field('edition','Edition','e.g. 3rd','',40)}
      ${field('price','Asking price (₹)','e.g. 250','type="number" min="1" max="99999" step="1" inputmode="numeric"')}</div>
      <label>New-copy price (₹, optional)<input type="number" min="1" max="99999" name="newPrice" value="${esc(f.newPrice)}" placeholder="For estimated savings"></label>
      ${field('college','College','Where can you meet?','list="colleges"')}
      <datalist id="colleges">${campuses(false).map(c=>option(c,c)).join('')}</datalist>
      <div class="pair"><label>Course (optional)<input name="course" maxlength="40" list="courses" value="${esc(f.course)}" placeholder="e.g. CSE"></label>
      <label>Semester (optional)<select name="semester">${semesterOptions(f.semester,'Any semester')}</select></label></div>
      <datalist id="courses">${courseList().map(c=>option(c,c)).join('')}</datalist>
      <label>Condition<select name="condition" required>${option('','Choose the actual condition',f.condition)}${conditions.map(c=>option(c,c,f.condition)).join('')}</select></label>
      <div id="price-guide" aria-live="polite"></div>
      <label>Notes on wear (optional)<textarea name="notes" maxlength="300" rows="3" placeholder="Mention marks, creases or missing pages.">${esc(f.notes)}</textarea></label>
      <p class="help">Describe the book yourself. Leave phone numbers, handles and links out of the listing.</p>
      <button class="btn primary">Review listing ${icon('right',18)}</button>
    </form>`,'seller','return');
  updateListingType();
}
// Mirrors the server check. Valid ISBNs are removed before looking for phone numbers.
function hasContact(value,handles) {
  const text=value.normalize('NFKC').replace(/(?<![\d+])(isbn(?:-1[03])?[\s:]*)?((?:97[89][\s-]?)?(?:\d[\s-]?){9}[\dX])(?!\d)/gi,(all,label,digits)=>{
    const n=digits.replace(/[\s-]/g,'');
    if(n.length!==13&&!label) return all;
    try { isbnNumber(n); return ' x '; } catch { return all; }
  });
  return /@|(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|mailto:|tel:)|(?:\d[\s.()+-]*){9,}/i.test(text)
    ||(handles&&/\b(?:insta(?:gram)?|telegram|whats\s?app|snapchat|discord)\b\s*(?:id|handle|username|number)?\s*(?:[:=]|\bis\b)\s*\S/i.test(text));
}
const overpriced=(price,newPrice)=>Number(newPrice)>0&&Number(price)>Number(newPrice);
function reviewForm(fields) {
  const clean=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.trim()]));
  if(['title','author','college','edition','condition'].some(k=>!clean[k])) throw new Error('Fill in all required details.');
  if(Object.entries(clean).some(([k,v])=>!['price','items'].includes(k)&&hasContact(v,!['title','author'].includes(k)))||(clean.bundle&&bookLines(clean.items).some(v=>hasContact(v))))
    throw new Error('Remove phone numbers, email addresses, handles and links.');
  if(clean.listingType==='exchange'&&!clean.wanted) throw new Error('Enter the book you want in return.');
  if(clean.bundle) clean.items=cleanSet(clean.items);
  else delete clean.items;
  clean.semester=Number(clean.semester||0);
  clean.price=Number(clean.price||0);
  if(clean.newPrice) clean.newPrice=Number(clean.newPrice);
  else delete clean.newPrice;
  draft.fields=clean;
  modal('Review listing',`${steps(2)}
    <div class="review-images">${draft.photos.map((p,i)=>`<button data-do="slot" data-n="${i}"><img src="${p.data}" alt="${views[i][0]}"><small>${['Front','Back','Spine','Page / wear'][i]}</small></button>`).join('')}</div>
    <div class="row"><h3>${esc(clean.title)}</h3><strong class="price">${priceLabel(clean)}</strong></div>
    ${tags(clean)}${setList(clean)}${offerTerms(clean)}
    <p>${esc(clean.author)} · ${esc(edition(clean))}</p><p class="location">${icon('pin',17)}${esc(clean.college)}</p>
    ${clean.newPrice?`<p>New-copy price · ${money(clean.newPrice)}</p>`: ''}
    ${overpriced(clean.price,clean.newPrice)?'<p class="warning">Your asking price is higher than the new-copy price. Check both amounts before publishing.</p>':''}
    ${badge(clean)}<p class="notes">${esc(clean.notes)}</p>
    <div class="row">${btn(icon('camera',17)+' Edit photos','return','text') }${btn(icon('edit',17)+' Edit details','details','text')}</div>
    <div class="note">${mode==='aws'?'Anyone can see and copy your photos and listing. Keep personal details out.':'This copy stays on the local server.'} Confirm the photos and description accurately show the book’s condition.</div>
    ${mode==='aws'?'<label><input id="consent" type="checkbox"> I approve public sharing of these four genuine photos and the listing details.</label>':''}
    ${btn('Create listing','publish','primary full')}`,'seller','details');
}
async function sellAction(action,button,index) {
  if(action==='sell'){
    draft??={index:0,photos:[null,null,null,null],fields:{}};
    capture(); return;
  }
  if(!draft)return;
  switch(action){
    case 'slot': capture(index); break;
    case 'return': capture(); break;
    case 'camera': await openCamera(); break;
    case 'file': $('#upload').click(); break;
    case 'fallback': capture(); $('#upload').click(); break;
    case 'shutter': {
      const video=$('video');
      await receivePhoto(()=>prepare(video,video.videoWidth,video.videoHeight)); break;
    }
    case 'override': draft.photos[draft.index].reviewed=true; capture(); break;
    case 'next': capture(draft.photos.findIndex(p=>!p?.reviewed)); break;
    case 'details': showDetails(); break;
    case 'discard':
      modal('Discard this draft?',`<p>This will remove the photos and details from this draft.</p>${btn('Keep editing','return','primary full') }${btn('Discard draft','clearDraft','secondary full')}`); break;
    case 'clearDraft': draft=null; panel.close(); break;
    case 'publish': {
      const book={...draft.fields,photos:draft.photos.map(p=>p.data)};
      if(mode==='aws'){
        if(!$('#consent').checked) throw new Error('Review and approve public sharing first.');
        book.public=true;
      }
      active=book;
      await transact(button,()=>publish(book),'Book listed',
        mode==='aws'?'Verified accounts can request pickup. Check My activity for requests.':
          'Switch to '+students[1-user]+' to request this book, then switch back to accept the pickup.','selling');
      break;
    }
  }
}

const conditionGuide={'Like new':70,Good:55,Fair:40,'Well worn':25};

// Local nearest-neighbour regression on completed listings. Payments are never recorded.
function comparablePrice(items,fields) {
  const normalize=value=>searchWords(value||'').join(' ');
  const title=normalize(fields.title),author=normalize(fields.author);
  const grade=conditions.indexOf(fields.condition),amount=Number(fields.newPrice);
  if(!title||!author||grade<0||fields.bundle) return null;
  const candidates=[];
  for(const b of items) {
    if(b.demo||b.sample||b.mine||b.items||b.status!=='completed'||(b.listingType||'sale')!=='sale'
       ||!(b.price>0)||normalize(b.title)!==title||normalize(b.author)!==author) continue;
    const other=conditions.indexOf(b.condition),gap=Math.abs(grade-other);
    if(other<0||gap>1) continue;
    const edition=normalize(fields.edition)===normalize(b.edition);
    const campus=normalize(fields.college)===normalize(b.college);
    const distance=gap*2+(edition?0:3)+(campus?0:1);
    let adjusted=b.price*conditionGuide[fields.condition]/conditionGuide[b.condition];
    if(amount&&b.newPrice) {
      const ratio=amount/b.newPrice;
      if(ratio<0.5||ratio>2) continue;
      adjusted*=ratio;
    }
    if(adjusted>99999||(amount&&adjusted>amount)) continue;
    candidates.push({distance,adjusted});
  }
  if(candidates.length<3) return null;
  const nearest=candidates.sort((a,b)=>a.distance-b.distance).slice(0,5);
  const values=nearest.map(c=>c.adjusted).sort((a,b)=>a-b);
  const mid=Math.floor(values.length/2);
  const median=values.length%2?values[mid]:(values[mid-1]+values[mid])/2;
  return {price:Math.max(1,Math.round(median)),count:nearest.length};
}

function priceHint() {
  const form=$('#details'),hint=$('#price-guide');
  if(hint.hidden) return;
  const amount=form.elements.newPrice.valueAsNumber;
  const percent=conditionGuide[form.elements.condition.value];
  const estimate=comparablePrice(books,Object.fromEntries(new FormData(form)));
  if(!form.elements.newPrice.validity.valid) {
    hint.textContent='Use a whole new-copy price between 1 and 99,999 rupees.';
    return;
  }
  if(!estimate&&(!percent||!amount)) {
    hint.textContent='Enter the title, author and condition to check similar copies. Add a new-copy price for a condition estimate.';
    return;
  }
  const price=estimate?.price??Math.max(1,Math.round(amount*percent/100));
  const basis=estimate
    ?`Based on asking prices from ${estimate.count} similar completed listings, adjusted for condition. Final payments are unknown.`
    :`Too few comparable copies. Condition guide uses ${percent}% of ${money(amount)}, rounded to whole rupees.`;
  hint.innerHTML=`<span>Suggested price <strong>${money(price)}</strong><br>${basis}</span>
    ${btn('Use '+money(price),'use-price','secondary',`data-n="${price}"`)}
    ${overpriced(form.elements.price.value,amount)?'<p class="warning">Your asking price is higher than the new-copy price.</p>':''}`;
}

function updateListingType() {
  const form=$('#details'),type=form.elements.listingType.value;
  const sale=type==='sale',exchange=type==='exchange';
  for(const name of ['price','newPrice']) {
    const input=form.elements[name];
    input.disabled=!sale;
    input.closest('label').hidden=!sale;
  }
  form.elements.wanted.disabled=!exchange;
  form.elements.wanted.required=exchange;
  form.querySelector('[data-exchange]').hidden=!exchange;
  const bundle=form.elements.bundle.value==='yes';
  form.elements.items.disabled=!bundle;
  form.elements.items.required=bundle;
  form.querySelector('[data-bundle]').hidden=!bundle;
  form.querySelector('[data-donation]').hidden=type!=='donation';
  $('#price-guide').hidden=!sale;
  priceHint();
}
