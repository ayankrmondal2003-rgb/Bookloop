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
  modal('Sell a book',`${steps(0)}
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
    <p class="help">Use your own photos. Keep names and contact details out of view. We check light and focus on this device and remove location metadata.</p>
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
      ${field('title','Book title','As printed on the cover')}
      ${field('author','Author','Author or editor')}
      <div class="pair">${field('edition','Edition','e.g. 3rd','',40)}
      ${field('price','Asking price (₹)','e.g. 250','type="number" min="1" max="99999" step="1" inputmode="numeric"')}</div>
      <label>New-copy price (₹, optional)<input type="number" min="1" max="99999" name="newPrice" value="${esc(f.newPrice)}" placeholder="For estimated savings"></label>
      ${field('college','College','Where can you meet?','list="colleges"')}
      <datalist id="colleges">${campuses(false).map(c=>option(c,c)).join('')}</datalist>
      <label>Condition<select name="condition" required>${option('','Choose the actual condition',f.condition)}${conditions.map(c=>option(c,c,f.condition)).join('')}</select></label>
      <label>Notes on wear (optional)<textarea name="notes" maxlength="300" rows="3" placeholder="Mention marks, creases or missing pages.">${esc(f.notes)}</textarea></label>
      <p class="help">Describe the book yourself. Leave phone numbers, handles and links out of the listing.</p>
      <button class="btn primary">Review listing ${icon('right',18)}</button>
    </form>`,'seller','return');
}
function reviewForm(fields) {
  const clean=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.trim()]));
  if(['title','author','college','edition','condition'].some(k=>!clean[k])) throw new Error('Fill in all required details.');
  if(Object.entries(clean).some(([k,v])=>k!=='price'&&/@|(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|mailto:|tel:)|(?:\d[\s.()+-]*){9,}/i.test(v.normalize('NFKC'))))
    throw new Error('Remove phone numbers, email addresses, handles and links.');
  clean.price=Number(clean.price);
  if(clean.newPrice) clean.newPrice=Number(clean.newPrice);
  else delete clean.newPrice;
  draft.fields=clean;
  modal('Review listing',`${steps(2)}
    <div class="review-images">${draft.photos.map((p,i)=>`<button data-do="slot" data-n="${i}"><img src="${p.data}" alt="${views[i][0]}"><small>${['Front','Back','Spine','Page / wear'][i]}</small></button>`).join('')}</div>
    <div class="row"><h3>${esc(clean.title)}</h3><strong class="price">${money(clean.price)}</strong></div>
    <p>${esc(clean.author)} · ${esc(edition(clean))}</p><p class="location">${icon('pin',17)}${esc(clean.college)}</p>
    ${clean.newPrice?`<p>New-copy price · ${money(clean.newPrice)}</p>`: ''}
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
