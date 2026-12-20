const students = ['Student 1','Student 2'];
const places = ['Library entrance','Student centre','Main gate'];
const slots = ['10:00','13:00','16:00'];
const conditions = ['Like new','Good','Fair','Well worn'];

let mode, user, memory = new Map(), persistent = true;
function read(key,fallback) {
  try { return JSON.parse(localStorage.getItem('bl:'+key) ?? 'null') ?? fallback; }
  catch { persistent=false; return memory.get(key) ?? fallback; }
}
function write(key,value) {
  memory.set(key,value);
  try { localStorage.setItem('bl:'+key,JSON.stringify(value)); }
  catch { persistent=false; }
}
function uid() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), n=>n.toString(16).padStart(2,'0')).join('');
}
let clientId, token='';
let accountInfo=null, mailAvailable=false;
function identity() { return mode==='aws'?'public-browser':students[user]; }
function headers() {
  if(mode==='aws') return token?{Authorization:'Bearer '+token}:{};
  const id='key:'+identity();
  let key=read(id);
  if(!key){ key=uid(); write(id,key); }
  if(!persistent) throw new Error('Enable browser storage to keep your private device key.');
  const h={'X-BookLoop-Key':key};
  return h;
}
async function send(path, data, image=false) {
  const options = {headers:path==='/api/config'?{}:headers(), cache:'no-store', redirect:'error'};
  if(data) {
    options.method='POST';
    options.headers['Content-Type']='application/json';
    options.body=JSON.stringify(data);
  }
  let res;
  try { res=await fetch(path,options); }
  catch { throw new Error('Could not reach BookLoop. Check the connection and refresh before trying again.'); }
  if(res.ok && image) return res.blob();
  const out=await res.json().catch(()=>({}));
  if(res.status===401&&mode==='aws'){
    practice.clear();
    sessionStorage.removeItem('bookloop-token');
    token='';
    throw Object.assign(new Error('Session expired. Reload and sign in.'),{code:401});
  }
  if(!res.ok) throw Object.assign(new Error(out.error||'Something went wrong. Please refresh and try again.'),{code:res.status});
  return out;
}
// Use tab-only practice when no server-side demo seller is configured.
let sharedDemo = false;
let demoCatalog = [];
const practice = new Map();
function practiceKey(book) { return identity()+':'+book.id; }
function withDemos(real,inbox) {
  return real.concat(demoCatalog.map(book=>({
    ...book, demo:true, mine:!!inbox?.mine, college:'Demo campus', status:'available',
    requests:sharedDemo ? (inbox?.requests[book.id] || []) : practice.has(practiceKey(book)) ? [practice.get(practiceKey(book))] : []
  })));
}
async function simulatePickup(book,details) {
  if (!demoCatalog.some(item=>item.id===book.id)) throw new Error('Unknown demo book.');
  if (mode==='aws') {
    if (!token) throw new Error('Sign in to practice a pickup.');
    if (sharedDemo) return send('/api/demo/'+book.id+'/requests',details);
    // Browser-only practice still needs an authenticated session.
    await send('/api/me');
  }
  if (!places.includes(details.place) || !slots.includes(details.time) ||
      !future(details) || details.date>today(30)) throw new Error('Select a future slot within 30 days.');
  practice.set(practiceKey(book),{...details,status:'simulated'});
}
async function configure() {
  const config=await send('/api/config');
  mode=config.mode;
  mailAvailable=config.email===true;
  sharedDemo=mode==='aws' && config.demoInbox===true;
  if (config.demoCatalog) {
    try {
      const items=await send('/catalog.json');
      demoCatalog=items.filter(b=>/^demo-[a-f0-9]{12}$/.test(b.id) &&
        b.cover.startsWith('https://open.umn.edu/rails/') &&
        b.source.startsWith('https://open.umn.edu/opentextbooks/'));
    } catch { demoCatalog=[]; } // Keep the real marketplace available.
  }
  if(mode==='aws'){
    clientId=config.clientId;
    token=sessionStorage.getItem('bookloop-token')||'';
  }
  if(!['local','aws'].includes(mode)) throw new Error('The BookLoop server did not respond correctly.');
  user=mode==='aws'?0:read('student',0);
}

async function loadBooks() {
  const {books,demoInbox,alerts=[],account=null}=await send(mode==='aws'&&token?'/api/me':'/api/books');
  accountInfo=account;
  return {books:withDemos(books,demoInbox),alerts};
}
async function publish(book) {
  return send('/api/books',book);
}
async function requestBook(book,details) {
  if (book.demo) return simulatePickup(book,details);
  return send('/api/books/'+book.id+'/requests',details);
}
// The server refuses if the time changed after the seller opened this request.
function agreedSlot(book,id) {
  const {place,date,time}=book.requests.find(r=>r.id===id);
  return {place,date,time};
}
async function acceptRequest(book,id) {
  if(book.demo && sharedDemo) return send(`/api/demo/${book.id}/requests/${id}/accept`,{});
  return send(`/api/books/${book.id}/requests/${id}/accept`,agreedSlot(book,id));
}
async function cancelRequest(book,id) {
  return send(`/api/books/${book.id}/requests/${id}/cancel`,{});
}
function today(offset=0) {
  return new Date(Date.now()+19800000+offset*86400000).toISOString().slice(0,10);
}
function future(r) { return new Date(r.date+'T'+r.time+':00+05:30').getTime()>Date.now(); }
function money(n) { return '₹'+Number(n).toLocaleString('en-IN'); }
function when(r) {
  const date=new Date(r.date+'T'+r.time+':00+05:30');
  return date.toLocaleString('en-IN',{timeZone:'Asia/Kolkata',weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',hour12:true})+' IST';
}
