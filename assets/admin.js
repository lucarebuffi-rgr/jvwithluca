/* JV Deals — Admin CRM (Luca-only) */
'use strict';

const firebaseConfig = {
  apiKey: "AIzaSyDNpa-2O0RduvXa5qmmIfFoioKG4gyoCOs",
  authDomain: "rgr-crm-941ab.firebaseapp.com",
  projectId: "rgr-crm-941ab",
  storageBucket: "rgr-crm-941ab.firebasestorage.app",
  messagingSenderId: "970218702810",
  appId: "1:970218702810:web:03409e8b0e971bb0b6e2e3"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();

/* ---------------- Auth: Google sign-in, Luca-only data ----------------
   Firestore rules allow READS and WRITES on jv_deals only from Luca's
   Google account. This mirrors the GA Stacked/Zombies CRM pattern verbatim:
   login_hint steers sign-in to his RGR account, the wrong-account banner
   blocks silent re-auth as the Athena mailbox, and requireAuth() guards
   every write. */
const LUCA_EMAILS = ['luca.rebuffi@royalgroupsrealty.com', 'rebuffilu@gmail.com'];
let currentUser = null;
// The Firestore rules allow reads AND writes ONLY as one of LUCA_EMAILS. A Google
// sign-in as any other account (e.g. the Athena mailbox, which a silent
// re-auth can pick as the browser's default session) gets every read and
// write denied — so the app must treat "signed in as someone else" as
// effectively signed out, and say so loudly.
function isLucaSignedIn() {
  return !!(currentUser && LUCA_EMAILS.includes(currentUser.email));
}
auth.onAuthStateChanged(u => {
  currentUser = u;
  const btn = document.getElementById('auth-btn');
  const chip = document.getElementById('user-chip');
  const banner = document.getElementById('acct-banner');
  const gate = document.getElementById('gate');
  const app = document.getElementById('app');
  const exp = document.getElementById('export-btn');
  const wrongAccount = !!(u && !LUCA_EMAILS.includes(u.email));
  if (wrongAccount) {
    btn.style.display = 'none';
    chip.style.display = 'inline';
    chip.textContent = '👤 ' + (u.email || 'signed in');
    banner.style.display = 'block';
    banner.querySelector('.acct-banner-msg').textContent =
      '⚠️ Signed in as ' + u.email + ' — this CRM only works as luca.rebuffi@royalgroupsrealty.com or rebuffilu@gmail.com. Nothing will load until you switch accounts.';
    gate.style.display = 'block';
    app.style.display = 'none';
    exp.style.display = 'none';
    stopListening();
  } else if (u) {
    btn.style.display = 'none';
    chip.style.display = 'inline';
    chip.textContent = '👤 ' + (u.email || 'signed in');
    banner.style.display = 'none';
    gate.style.display = 'none';
    app.style.display = 'block';
    exp.style.display = 'inline-block';
    startListening();
  } else {
    btn.style.display = 'inline-block';
    chip.style.display = 'none';
    banner.style.display = 'none';
    gate.style.display = 'block';
    app.style.display = 'none';
    exp.style.display = 'none';
    stopListening();
  }
});
function requireAuth() {
  if (isLucaSignedIn()) return true;
  if (currentUser) {
    // Signed in, but as the wrong Google account — the Firestore rules would
    // deny the write, so block here with guidance instead of failing silently.
    showToast('Wrong Google account — use "Switch Google account" above to sign in as luca.rebuffi@royalgroupsrealty.com or rebuffilu@gmail.com', 'error');
  } else {
    showToast('Sign in with Google to save changes', 'error');
    const btn = document.getElementById('auth-btn');
    if (btn) btn.click();
  }
  return false;
}
// keep the console clean when a write is blocked for sign-in
window.addEventListener('unhandledrejection', e => {
  if (e && e.reason && e.reason.message === 'not-signed-in') e.preventDefault();
});
function signInWithGoogle(selectAccount) {
  const provider = new firebase.auth.GoogleAuthProvider();
  // Steer Google toward Luca's account: without login_hint, a sign-in (or a
  // silent re-auth after the session lapses) can land on the browser's default
  // Google session — e.g. the Athena mailbox — and the Firestore rules then
  // deny every read and write. The switch flow forces the account chooser.
  const params = {};
  if (selectAccount) params.prompt = 'select_account';
  provider.setCustomParameters(params);
  return auth.signInWithPopup(provider).catch(e => {
    console.error(e);
    showToast('Google sign-in failed', 'error');
  });
}
document.getElementById('auth-btn').addEventListener('click', () => signInWithGoogle(false));
document.getElementById('gate-signin').addEventListener('click', () => signInWithGoogle(false));
document.getElementById('acct-switch-btn').addEventListener('click', async () => {
  try { await auth.signOut(); } catch (e) { console.error(e); }
  signInWithGoogle(true);
});

/* ---------------- helpers ---------------- */
const $ = id => document.getElementById(id);
function escapeHtml(s) {
  return (s == null ? '' : String(s)).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function fmtDate(ts) {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function fmtMoney(n) {
  if (n == null || isNaN(Number(n))) return '—';
  return '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
}
function showToast(text, kind) {
  const t = $('toast');
  t.className = kind;
  t.textContent = text;
  clearTimeout(showToast._h);
  showToast._h = setTimeout(() => { t.className = ''; t.textContent = ''; }, 4200);
}


/* ---- pretty note rendering (underwrite cards shared with wholesalers) ---- */
function inlineMd(t){return escapeHtml(t).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');}
function isTableRow(l){return /^\s*\|.*\|\s*$/.test(l);}
function tableCells(l){return l.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim());}
function isTableSep(l){return isTableRow(l)&&tableCells(l).every(c=>/^:?-{2,}:?$/.test(c));}
function renderNote(text){
  const lines=String(text||'').split(/\r?\n/);
  const isUw=/Verdict:/.test(text)||/^\*\*JV\b/m.test(text);
  let html='',i=0,verdictDone=false;
  while(i<lines.length){
    const line=lines[i].trim();
    if(!line){i++;continue;}
    // title
    if(/^\*\*JV\b/.test(line)){html+='<div class="uw-title">🏠 '+inlineMd(line.replace(/^\*\*|\*\*$/g,''))+'</div>';i++;continue;}
    // verdict callout
    if(/^Verdict:/i.test(line)&&!verdictDone){
      const v=line.replace(/^Verdict:\s*/i,'');
      const bad=/\b(pass|no deal|walk|reject)/i.test(v), good=/\b(buy|go|accept|strong|yes)\b/i.test(v)&&!bad;
      html+='<div class="uw-verdict '+(bad?'bad':good?'good':'warn')+'"><span class="uw-verdict-tag">VERDICT</span><div>'+inlineMd(v)+'</div></div>';
      verdictDone=true;i++;continue;
    }
    // tables: first KPI table -> tiles, later tables -> styled table
    if(isTableRow(line)&&i+1<lines.length&&isTableSep(lines[i+1])){
      const head=tableCells(line);i+=2;const rows=[];
      while(i<lines.length&&isTableRow(lines[i].trim())){rows.push(tableCells(lines[i].trim()));i++;}
      const kpi=head.some(h=>/ARV|As-Is|Contract Target|Investor Max/i.test(h));
      if(kpi&&rows.length===1){
        html+='<div class="uw-kpis">'+head.map((h,j)=>{
          const hot=/Contract Target/i.test(h), max=/^Max$/i.test(h);
          return '<div class="uw-kpi'+(hot?' hot':max?' max':'')+'"><div class="uw-kpi-k">'+escapeHtml(h)+'</div><div class="uw-kpi-v">'+inlineMd(rows[0][j]||'—')+'</div></div>';
        }).join('')+'</div>';
      }else{
        html+='<div class="uw-tablewrap"><table class="uw-table"><thead><tr>'+head.map(h=>'<th>'+inlineMd(h)+'</th>').join('')+'</tr></thead><tbody>'+
          rows.map(r=>'<tr>'+head.map((_,j)=>'<td>'+inlineMd(r[j]||'')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
      }
      continue;
    }
    // section label e.g. Comp trail ...: / Watch:
    if(/^(Comp trail|Watch|Notes?|Risks?|Next steps?)\b.*:$/i.test(line)){
      html+='<div class="uw-sec">'+inlineMd(line.replace(/:$/,''))+'</div>';i++;continue;
    }
    // bullets
    if(/^[-•]\s+/.test(line)){
      html+='<ul class="uw-list">';
      while(i<lines.length&&/^[-•]\s+/.test(lines[i].trim())){html+='<li>'+inlineMd(lines[i].trim().replace(/^[-•]\s+/,''))+'</li>';i++;}
      html+='</ul>';continue;
    }
    html+='<p class="uw-p">'+inlineMd(line)+'</p>';i++;
  }
  return isUw?'<div class="uw-card">'+html+'</div>':html;
}
function cleanNoteText(text){
  return String(text||'').replace(/\*\*/g,'').replace(/^\|[\s|:-]+\|$/gm,'').trim();
}

const STATUSES = [
  { id: 'new', label: 'New' },
  { id: 'reviewing', label: 'Reviewing' },
  { id: 'vetted', label: 'Vetted' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'closed', label: 'Closed' }
];
const STATUS_LABEL = Object.fromEntries(STATUSES.map(s => [s.id, s.label]));

/* ---------------- list + filters ---------------- */
let allDeals = [];
let activeFilter = 'all';
let selectedId = null;
let unsub = null;

function renderFilters() {
  const f = $('filters');
  f.innerHTML = '';
  const mk = (id, label, count) => {
    const b = document.createElement('button');
    b.className = 'fchip' + (activeFilter === id ? ' active' : '');
    b.textContent = label + (count != null ? ' (' + count + ')' : '');
    b.addEventListener('click', () => { activeFilter = id; renderFilters(); renderList(); });
    f.appendChild(b);
  };
  mk('all', 'All', allDeals.length);
  STATUSES.forEach(s => {
    const n = allDeals.filter(d => d.status === s.id).length;
    mk(s.id, STATUS_LABEL[s.id], n);
  });
}

function visibleDeals() {
  const list = activeFilter === 'all' ? allDeals : allDeals.filter(d => d.status === activeFilter);
  return list.slice().sort((a, b) => {
    const ta = a.submittedAt && a.submittedAt.toMillis ? a.submittedAt.toMillis() : 0;
    const tb = b.submittedAt && b.submittedAt.toMillis ? b.submittedAt.toMillis() : 0;
    return tb - ta;
  });
}

function renderList() {
  const list = $('deal-list');
  list.innerHTML = '';
  const deals = visibleDeals();
  if (!deals.length) {
    list.innerHTML = '<div style="color:var(--muted);text-align:center;padding:30px 10px;">No deals in this view yet.</div>';
    return;
  }
  deals.forEach(d => {
    const b = document.createElement('button');
    b.className = 'deal-card' + (d.id === selectedId ? ' selected' : '');
    b.innerHTML =
      '<div class="nm">' + escapeHtml(d.firstName + ' ' + d.lastName) + '</div>' +
      '<div class="ad">' + escapeHtml(d.street) + '<br>' + escapeHtml(d.city + ', ' + d.state + ' ' + d.zip) + '</div>' +
      '<div class="meta"><span class="badge st-' + escapeHtml(d.status || 'new') + '">' +
      escapeHtml((STATUS_LABEL[d.status] || d.status || 'new').toUpperCase()) + '</span>' +
      '<span class="when">' + escapeHtml(fmtDate(d.submittedAt)) + '</span></div>';
    b.addEventListener('click', () => { selectedId = d.id; renderList(); renderDetail(); });
    list.appendChild(b);
  });
}

function startListening() {
  stopListening();
  unsub = db.collection('jv_deals').onSnapshot(snap => {
    allDeals = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    renderFilters();
    renderList();
    if (selectedId) renderDetail();
  }, err => {
    console.error(err);
    showToast('Could not load deals: ' + err.message, 'error');
  });
}
function stopListening() {
  if (unsub) { unsub(); unsub = null; }
  allDeals = [];
  selectedId = null;
}

/* ---------------- detail ---------------- */
function field(k, v, raw) {
  return '<div class="d-field"><div class="k">' + escapeHtml(k) + '</div><div class="v">' + (raw ? v : escapeHtml(v)) + '</div></div>';
}

function renderDetail() {
  const det = $('detail');
  const d = allDeals.find(x => x.id === selectedId);
  if (!d) { det.innerHTML = '<div class="empty">Select a deal to view details.</div>'; return; }

  const pics = d.picturesLink
    ? '<a href="' + escapeHtml(d.picturesLink) + '" target="_blank" rel="noopener">Open pictures folder</a>'
    : '—';
  const contract = d.contractFile
    ? '<button class="btn sm" id="dl-contract">Download contract (' + escapeHtml(d.contractFile.name || 'file') + ')</button>'
    : '—';

  det.innerHTML =
    '<h2 style="color:var(--gold-bright);letter-spacing:.06em;">' + escapeHtml(d.firstName + ' ' + d.lastName) + '</h2>' +
    '<div style="color:var(--muted);font-size:13px;margin-top:6px;">Submitted ' + escapeHtml(fmtDate(d.submittedAt)) + ' · via ' + escapeHtml(d.source || 'web') + '</div>' +
    '<h3 class="sec">Contact</h3><div class="d-grid">' +
    field('Phone', d.phone ? '<a href="tel:' + String(d.phone).replace(/\D/g, '') + '">' + escapeHtml(d.phone) + '</a>' : '', true) + field('Email', d.email) + '</div>' +
    '<h3 class="sec">Property</h3><div class="d-grid">' +
    field('Street', d.street) + field('City', d.city) +
    field('State', d.state) + field('Postal code', d.zip) +
    field('Pictures', pics, true) + field('Contract file', contract, true) + '</div>' +
    '<h3 class="sec">Numbers</h3><div class="d-grid">' +
    field('Repairs', fmtMoney(d.repairsEstimate)) + field('Zestimate', fmtMoney(d.zestimate)) +
    field('Contract close date', d.closeDate) + field('Locked up for', fmtMoney(d.contractAmount)) + '</div>' +
    (d.status === 'accepted'
      ? '<h3 class="sec">Disposition</h3>' +
        '<div style="color:var(--muted);font-size:13px;margin:6px 0;">' +
        (d.dispoDealId ? 'In Dispo Hub — buyer search queued.' : 'Accepted. Send this deal to Dispo Hub and start the buyer search.') +
        '</div>' +
        '<div class="rowbtns"><button class="btn" id="sfb-open"' + (d.dispoDealId ? ' disabled' : '') + '>' +
        (d.dispoDealId ? 'IN DISPO HUB ✓' : 'SEARCH FOR BUYERS') + '</button></div>'
      : d.status === 'reviewing' ? '<h3 class="sec">Underwrite</h3>' +
    '<div id="uw-state" style="color:var(--muted);font-size:13px;margin:6px 0;">' +
    (d.underwriterPushStatus === 'requested'
      ? 'Sent to underwriter — pickup pending.'
      : d.underwriterPushStatus === 'sent'
        ? 'Pushed to underwriter ' + escapeHtml(fmtDate(d.underwriterSentAt)) + '.'
        : 'Not sent to underwriter yet.') +
    (d.underwriterNote ? '<div style="margin-top:4px;">Last note: ' + escapeHtml(d.underwriterNote) + '</div>' : '') +
    '</div>' +
    '<div class="rowbtns"><button class="btn" id="uw-open">UNDERWRITE</button></div>' +
    '<div id="uw-composer" style="display:none;margin-top:10px;">' +
    '<textarea id="uw-note" rows="3" placeholder="Note to underwriter (optional)…" style="width:100%;box-sizing:border-box;background:rgba(255,255,255,.06);border:1px solid rgba(212,175,55,.35);border-radius:10px;padding:10px 12px;color:#f5efe3;font:inherit;font-size:14px;line-height:1.45;resize:vertical;outline:none"></textarea>' +
    '<div class="rowbtns"><button class="btn sm" id="uw-send">Send to Underwriter</button>' +
    '<button class="btn sm ghost" id="uw-cancel">Cancel</button></div></div>'
      : d.status === 'new'
        ? '<h3 class="sec">Next step</h3>' +
          '<div style="color:var(--muted);font-size:13px;margin:6px 0;">New deal. Move it to Reviewing when you are ready to underwrite it.</div>' +
          '<div class="rowbtns"><button class="btn" id="move-reviewing">MOVE TO REVIEWING</button></div>'
        : d.status === 'vetted'
          ? '<h3 class="sec">Next step</h3>' +
            '<div style="color:var(--muted);font-size:13px;margin:6px 0;">Underwrite complete — the card is in the notes below. Accept the deal to move forward.</div>' +
            '<div class="rowbtns"><button class="btn" id="accept-deal">ACCEPT DEAL</button></div>'
          : '') +
    '<h3 class="sec">Pipeline</h3><div class="pipeline" id="pipeline"></div>' +
    '<h3 class="sec">Notes</h3><div id="notes"></div>' +
    '<textarea id="note-input" placeholder="Add a note…"></textarea>' +
    '<div class="rowbtns"><button class="btn sm" id="add-note">Add note</button></div>' +
    '<h3 class="sec">Activity</h3><div id="activity"></div>' +
    '<h3 class="sec">Danger zone</h3><div class="rowbtns"><button class="btn sm danger" id="del-deal">Delete this deal</button></div>';

  // pipeline buttons
  const pl = $('pipeline');
  STATUSES.forEach(s => {
    const b = document.createElement('button');
    b.className = 'pbtn' + (d.status === s.id ? ' cur' : '');
    b.textContent = s.label;
    b.addEventListener('click', () => setStatus(d, s.id));
    pl.appendChild(b);
  });

  // underwrite push
  const uwOpen = $('uw-open');
  const uwComposer = $('uw-composer');
  if (uwOpen) uwOpen.addEventListener('click', () => {
    if (!requireAuth()) return;
    uwComposer.style.display = uwComposer.style.display === 'none' ? 'block' : 'none';
    if (uwComposer.style.display === 'block') $('uw-note').focus();
  });
  const uwCancel = $('uw-cancel');
  if (uwCancel) uwCancel.addEventListener('click', () => { uwComposer.style.display = 'none'; });
  const uwSend = $('uw-send');
  if (uwSend) uwSend.addEventListener('click', () => sendToUnderwriter(d));
  const sfbOpen = $('sfb-open');
  if (sfbOpen) sfbOpen.addEventListener('click', () => searchForBuyers(d));
  const moveReviewing = $('move-reviewing');
  if (moveReviewing) moveReviewing.addEventListener('click', () => setStatus(d, 'reviewing'));
  const acceptDeal = $('accept-deal');
  if (acceptDeal) acceptDeal.addEventListener('click', () => setStatus(d, 'accepted'));

  // notes
  const notes = $('notes');
  const noteList = d.notes || [];
  notes.innerHTML = noteList.length
    ? noteList.slice().reverse().map((n,idx) =>
        '<div class="note">' + renderNote(n.text) +
        '<div class="note-foot"><span class="t">' + escapeHtml(fmtDate(n.at)) + '</span>' +
        '<button class="btn sm ghost copy-note" data-idx="' + idx + '">📋 Copy for wholesaler</button></div></div>').join('')
    : '<div style="color:var(--muted);font-size:13px;">No notes yet.</div>';
  notes.querySelectorAll('.copy-note').forEach(b=>b.addEventListener('click',async()=>{
    const n=noteList.slice().reverse()[Number(b.dataset.idx)];
    try{await navigator.clipboard.writeText(cleanNoteText(n.text));showToast('Copied — paste it to the wholesaler','ok');}
    catch(e){showToast('Copy failed — select the text manually','error');}
  }));

  notes.querySelectorAll('.copy-img').forEach(b=>b.addEventListener('click',async()=>{
    const card=b.closest('.note'); const foot=card.querySelector('.note-foot');
    b.disabled=true; const old=b.textContent; b.textContent='Making image…';
    try{
      foot.style.visibility='hidden';
      const canvas=await html2canvas(card,{backgroundColor:'#0e1e35',scale:2,useCORS:true});
      foot.style.visibility='';
      const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
      try{
        await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
        showToast('Image copied — paste it anywhere','ok');
      }catch(e){
        const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='jv-underwrite.png';a.click();
        showToast('Clipboard blocked — image downloaded instead','ok');
      }
    }catch(e){foot.style.visibility='';showToast('Image failed — screenshot the card instead','error');}
    b.disabled=false;b.textContent=old;
  }));
  $('add-note').addEventListener('click', () => addNote(d));

  // activity
  const act = $('activity');
  const acts = d.activity || [];
  act.innerHTML = acts.length
    ? acts.slice().reverse().map(a =>
        '<div class="act">' + escapeHtml(a.text) + ' <span class="t">· ' + escapeHtml(fmtDate(a.at)) + '</span></div>').join('')
    : '<div style="color:var(--muted);font-size:13px;">No activity yet.</div>';

  const dl = $('dl-contract');
  if (dl) dl.addEventListener('click', () => {
    if (!requireAuth()) return;
    const link = d.contractFile && d.contractFile.driveLink;
    if (link) window.open(link, '_blank', 'noopener');
    else showToast('No contract link on this deal.', 'error');
  });

  const del = $('del-deal');
  if (del) del.addEventListener('click', async () => {
    if (!requireAuth()) return;
    if (!confirm('Delete this deal permanently from the CRM? This cannot be undone. (Its contract file stays in your Drive\'s JV Contracts folder — trash it there if you want it gone.)')) return;
    del.disabled = true;
    try {
      await db.collection('jv_deals').doc(d.id).delete();
      selectedId = null;
      allDeals = allDeals.filter(x => x.id !== d.id);
      renderList();
      renderDetail();
      showToast('Deal deleted.', 'ok');
    } catch (e) {
      console.error(e);
      showToast('Could not delete the deal.', 'error');
      del.disabled = false;
    }
  });
}

async function setStatus(d, statusId) {
  if (!requireAuth()) return;
  if (d.status === statusId) return;
  const now = new Date().toISOString();
  try {
    await db.collection('jv_deals').doc(d.id).update({
      status: statusId,
      activity: firebase.firestore.FieldValue.arrayUnion({
        type: 'status',
        text: 'Status changed to ' + STATUS_LABEL[statusId],
        at: now
      })
    });
    showToast('Status updated.', 'ok');
  } catch (e) {
    console.error(e);
    showToast('Could not update status: ' + e.message, 'error');
  }
}

async function sendToUnderwriter(d) {
  if (!requireAuth()) return;
  const btn = $('uw-send');
  const note = (($('uw-note') || {}).value || '').trim();
  const now = new Date().toISOString();
  btn.disabled = true;
  try {
    const update = {
      status: 'reviewing',
      underwriterNote: note,
      underwriterPushStatus: 'requested',
      underwriterRequestedAt: now,
      underwriterSentAt: firebase.firestore.FieldValue.delete(),
      activity: firebase.firestore.FieldValue.arrayUnion({
        type: 'underwrite',
        text: 'Sent to underwriter' + (note ? ' — note: ' + note : ''),
        at: now
      })
    };
    if (note) {
      update.notes = firebase.firestore.FieldValue.arrayUnion({ text: 'To underwriter: ' + note, at: now });
    }
    await db.collection('jv_deals').doc(d.id).update(update);
    showToast('Sent to underwriter — deal moved to Reviewing.', 'ok');
  } catch (e) {
    console.error(e);
    showToast('Could not send to underwriter: ' + e.message, 'error');
    btn.disabled = false;
  }
}


async function searchForBuyers(d) {
  if (!requireAuth()) return;
  if (d.dispoDealId) { showToast('Already in Dispo Hub.', 'ok'); return; }
  const btn = $('sfb-open');
  btn.disabled = true;
  const now = new Date().toISOString();
  try {
    const fresh = await db.collection('jv_deals').doc(d.id).get();
    if (fresh.exists && fresh.data().dispoDealId) {
      showToast('Already in Dispo Hub.', 'ok');
      return;
    }
    const notesText = (d.notes || []).map(n => n.text).join('\n\n');
    const isLand = /\b(lot|land|vacant)\b/i.test(notesText + ' ' + (d.underwriterNote || ''));
    const propertyType = isLand ? 'Land' : 'Single Family';
    const address = [d.street, d.city, d.state, d.zip].filter(Boolean).join(', ');
    const dealRef = await db.collection('dispoDeals').add({
      address: d.street || '', city: d.city || '', state: d.state || '', zip: d.zip || '', county: '',
      propertyType, beds: '', baths: '', sqft: '', yearBuilt: '', lotSize: '',
      contractPrice: d.contractAmount || '', arv: '', rehabFlip: d.repairsEstimate || '', rehabRentReady: '',
      rentLow: '', rentHigh: '', askPrice: '', assignmentFee: '', closeByDate: d.closeDate || '',
      sellerName: ((d.firstName || '') + ' ' + (d.lastName || '')).trim(), sellerPhone: d.phone || '',
      notes: notesText, driveFolderUrl: d.picturesLink || '',
      headline: 'JV deal — ' + ((d.firstName || '') + ' ' + (d.lastName || '')).trim(),
      slug: (d.street || '').replace(/[^a-zA-Z0-9]/g, ''),
      stage: 'under_contract', source: 'JV CRM', jvDealId: d.id,
      createdAt: now, updatedAt: now
    });
    const searchRef = await db.collection('dispoBuyerSearches').add({
      address, propertyTypes: [propertyType], radiusMiles: 0.5, monthsBack: 12,
      notes: 'JV deal from JV CRM (accepted). Underwriter card is in the deal notes.',
      status: 'queued', lat: '', lng: '', dealId: dealRef.id, createdAt: now
    });
    await db.collection('jv_deals').doc(d.id).update({
      dispoDealId: dealRef.id,
      dispoSearchId: searchRef.id,
      activity: firebase.firestore.FieldValue.arrayUnion({
        type: 'dispo', text: 'Added to Dispo Hub — buyer search queued', at: now
      })
    });
    showToast('In Dispo Hub — buyer search queued.', 'ok');
  } catch (e) {
    console.error(e);
    showToast('Could not send to Dispo Hub: ' + e.message, 'error');
    btn.disabled = false;
  }
}

async function addNote(d) {
  if (!requireAuth()) return;
  const ta = $('note-input');
  const text = (ta.value || '').trim();
  if (!text) { showToast('Write a note first.', 'error'); return; }
  const now = new Date().toISOString();
  try {
    await db.collection('jv_deals').doc(d.id).update({
      notes: firebase.firestore.FieldValue.arrayUnion({ text, at: now }),
      activity: firebase.firestore.FieldValue.arrayUnion({ type: 'note', text: 'Note added', at: now })
    });
    showToast('Note added.', 'ok');
  } catch (e) {
    console.error(e);
    showToast('Could not add note: ' + e.message, 'error');
  }
}

/* ---------------- CSV export ---------------- */
function csvCell(v) {
  const s = v == null ? '' : String(v);
  return '"' + s.replace(/"/g, '""') + '"';
}
$('export-btn').addEventListener('click', () => {
  if (!requireAuth()) return;
  const rows = [
    ['submittedAt', 'firstName', 'lastName', 'phone', 'email', 'street', 'city', 'state', 'zip',
     'picturesLink', 'repairsEstimate', 'zestimate', 'closeDate', 'contractAmount', 'status',
     'contractFileName', 'contractDriveLink']
  ];
  visibleDeals().forEach(d => {
    rows.push([
      fmtDate(d.submittedAt), d.firstName, d.lastName, d.phone, d.email, d.street, d.city, d.state, d.zip,
      d.picturesLink, d.repairsEstimate, d.zestimate, d.closeDate, d.contractAmount, d.status,
      d.contractFile ? d.contractFile.name : '', d.contractFile ? d.contractFile.driveLink : ''
    ]);
  });
  const csv = rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'jv-deals-' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
});
