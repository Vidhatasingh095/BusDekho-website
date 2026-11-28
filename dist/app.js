const content = document.querySelector('#content');
const nav = document.querySelector('#nav');
let language = localStorage.getItem('bus-language') || 'en';
let page = 'welcome';
let mode = 'routes';
let selectedBus = 0;
let search = '';
let from = '';
let destination = '';
function readSaved(key, fallback) {
 try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
 catch { return fallback; }
}
let favourites = readSaved('bus-favourites', []).filter(i => Number.isInteger(i) && i >= 0 && i < 10);
let recent = readSaved('bus-recent', []).filter(item => typeof item.from === 'string' && typeof item.to === 'string').slice(0, 4);
let reminders = readSaved('bus-reminders', {});
let profile = readSaved('bus-profile', {name:'',home:'',work:'',preference:'all'});
let history = readSaved('bus-history', []);
let phoneDraft = '';
let journey = null;
let filter = 'all';
let sort = 'eta';
let resendAt = 0;
let toastTimer;
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const buses = [
 {number:'24A',name:['Central Station → City Park','सेंट्रल स्टेशन → सिटी पार्क'],detail:['Via Market Road · 8 stops','मार्केट रोड से · 8 स्टॉप'],eta:4,stops:['Central Station','Market Road','Museum Square','City Park']},
 {number:'12B',name:['University → Central Station','यूनिवर्सिटी → सेंट्रल स्टेशन'],detail:['Via Lake Avenue · 6 stops','लेक एवेन्यू से · 6 स्टॉप'],eta:9,stops:['University','Lake Avenue','Market Road','Central Station']},
 {number:'07',name:['City Park → Airport','सिटी पार्क → एयरपोर्ट'],detail:['Via Business District · 12 stops','बिजनेस डिस्ट्रिक्ट से · 12 स्टॉप'],eta:15,stops:['City Park','Business District','Airport Road','Airport']}
];
const t = (en,hi) => language === 'en' ? en : hi;
const text = values => values[language === 'en' ? 0 : 1];
const art = '<div class="photo-hero"><img src="assets/city-bus.jpg" alt="Red city bus on a tree-lined street"><span class="photo-credit">Photo · Mitchell Luo / Unsplash</span></div>';
const busDetails = [
 {fare:25, duration:28, ac:true, accessible:true, frequency:12, distance:'6.4'},
 {fare:15, duration:22, ac:false, accessible:true, frequency:15, distance:'4.8'},
 {fare:45, duration:48, ac:true, accessible:false, frequency:20, distance:'18.2'}
];
const stopTranslations = {
 'Central Station':'सेंट्रल स्टेशन', 'Market Road':'मार्केट रोड', 'Museum Square':'म्यूज़ियम स्क्वायर',
 'City Park':'सिटी पार्क', 'University':'यूनिवर्सिटी', 'Lake Avenue':'लेक एवेन्यू',
 'Business District':'बिजनेस डिस्ट्रिक्ट', 'Airport Road':'एयरपोर्ट रोड', 'Airport':'एयरपोर्ट'
};
const stopName = name => t(name, stopTranslations[name] || name);
function toast(message) {
 const box = document.querySelector('#toast');
 clearTimeout(toastTimer);
 box.textContent = message;
 box.style.display = 'block';
 toastTimer = setTimeout(() => box.style.display = 'none', 3200);
}
function go(next){page=next;render();window.scrollTo(0,0);}
function demo(){return '<span class="demo">'+t('DEMO EXPERIENCE','डेमो अनुभव')+'</span>';}
function card(bus, index) {
 const details = busDetails[index];
 return `<article class="bus-card">
  <div class="card-top"><div class="route-number">${bus.number}</div>
   <div class="route-heading"><h3>${text(bus.name)}</h3><p>${text(bus.detail)}</p></div>
   <div class="eta">${bus.eta} <small>${t('min · sample','मिनट · डेमो')}</small></div>
  </div>
  <div class="amenities"><span>${details.ac ? t('AC bus','AC बस') : t('Standard','साधारण')}</span>
   <span>${details.duration} ${t('min ride','मिनट का सफर')}</span>
   ${details.accessible ? `<span>${t('Step-free entry','सीढ़ी-रहित प्रवेश')}</span>` : ''}</div>
  <div class="card-bottom"><div><strong>₹${details.fare}</strong><small> ${t('sample fare','डेमो किराया')}</small></div>
   <div class="card-actions"><button class="save ${favourites.includes(index)?'saved':''}" data-save="${index}" aria-label="${t('Save route','रूट सेव करें')}" aria-pressed="${favourites.includes(index)}">${favourites.includes(index)?'♥':'♡'}</button>
   <button class="track" data-track="${index}">${t('View journey','सफर देखें')} ↗</button></div>
  </div></article>`;
}
function render(){
 document.documentElement.lang=language==='en'?'en':'hi';
 document.querySelector('#lang').textContent=t('हिन्दी','English');
 document.body.dataset.page = page;
 const signed=['home','saved','profile','tracking','alerts','help','edit-profile','history'].includes(page);
 nav.hidden=!signed;
 nav.innerHTML=[['home','⌂',t('Explore','खोजें')],['saved','♡',t('Saved','सेव किए')],['alerts','♧',t('Alerts','अलर्ट')],['profile','◎',t('Profile','प्रोफाइल')]].map(([id,icon,label])=>`<button data-go="${id}" class="${page===id?'selected':''}"><span>${icon}</span>${label}</button>`).join('');
 if(page==='welcome') content.innerHTML=`<section class="intro">${art}<h2>${t('Your journey.<br>One step ahead.','आपका सफर।<br>हमेशा एक कदम आगे।')}</h2><p class="muted">${t('Find your bus. Know your stop.<br>Make more time for what matters.','अपनी बस खोजें। अपना स्टॉप जानें।<br>ज़रूरी कामों के लिए समय बचाएं।')}</p><button class="primary" data-go="login">${t('Let’s get moving','सफर शुरू करें')} &nbsp; →</button><p class="note">${t('Interactive design preview · Sample routes and locations','इंटरैक्टिव डिज़ाइन प्रीव्यू · नमूना रूट और लोकेशन')}</p></section>`;
 if(page==='login') content.innerHTML = `<section class="auth-scene"><button class="back" data-go="welcome">← ${t('Back','वापस')}</button><div class="auth-art"><img src="assets/bus-logo.png" alt="BusDekho"><span class="orbit orbit-one"></span><span class="orbit orbit-two"></span><div class="auth-ticket"><span>24A</span><div>${t('Your next ride','आपकी अगली बस')}<b>${t('A simpler way to travel','सफर का आसान तरीका')}</b></div><span>↗</span></div></div><div class="auth-copy"><span class="overline">${t('WELCOME TO BusDekho','BusDekho में स्वागत है')}</span><h2>${t('Good journeys<br>begin here.','अच्छे सफर की<br>शुरुआत यहाँ।')}</h2><p>${t('One number. All your journeys in one place.','एक नंबर। आपके सभी सफर, एक जगह।')}</p></div><form id="login" class="form auth-form"><label for="phone">${t('Mobile number','मोबाइल नंबर')}</label><div class="phone-control"><span>🇮🇳 <b>+91</b></span><input id="phone" type="tel" inputmode="tel" maxlength="14" autocomplete="tel-national" placeholder="98765 43210" value="${escapeHtml(phoneDraft)}" required aria-describedby="error"></div><p class="error" id="error" role="alert"></p><button class="primary">${t('Continue with mobile','मोबाइल से आगे बढ़ें')} <span>→</span></button><div class="auth-divider"><span>${t('or','या')}</span></div><button type="button" class="guest-button" data-go="home">${t('Explore as a guest','अतिथि के रूप में देखें')} ↗</button></form><p class="auth-disclosure">${t('Demo sign-in · No SMS is sent. Your number stays in this session only.','डेमो लॉगिन · SMS नहीं भेजा जाता। नंबर सिर्फ इस सेशन में रहता है।')}</p></section>`;
 if(page==='otp') content.innerHTML = `<section class="auth-scene"><button class="back" data-go="login">← ${t('Change number','नंबर बदलें')}</button><div class="verification-icon">✉</div><span class="overline">${t('ONE MORE STEP','बस एक और कदम')}</span><h2>${t('Make yourself<br>at home.','आपका सफर,<br>आपकी पसंद।')}</h2><p class="muted">${t('Verify the demo number ending in','इन अंतिम अंकों वाले डेमो नंबर को वेरिफाई करें')} <b>${escapeHtml(phoneDraft.replace(/\s/g,'').slice(-4))}</b></p><form id="otp" class="form auth-form"><label for="code">${t('Enter verification code','वेरिफिकेशन कोड डालें')}</label><input id="code" class="field otp-input" inputmode="numeric" maxlength="6" autocomplete="one-time-code" pattern="[0-9]{6}" required><p class="error" id="error" role="alert"></p><button class="primary">${t('Verify & start exploring','वेरिफाई करें और सफर शुरू करें')} →</button></form><div class="demo-code">${t('Preview code','प्रीव्यू कोड')} <b>123456</b></div></section>`;
 if(page==='home'){
 content.innerHTML=`<div class="welcome"><div><span class="overline">${t('HELLO, TRAVELLER','नमस्ते, यात्री')}</span><h2>${profile.name?escapeHtml(profile.name)+', ':''}${t('where to?','कहाँ चलें?')}</h2></div><button class="avatar" data-go="profile" aria-label="${t('Open profile','प्रोफाइल खोलें')}">S</button></div>${demo()}${activeJourney()}<section class="journey"><h3>${t('Let’s plan your ride','अपना सफर प्लान करें')}</h3><p>${t('Your next ride is just a search away.','आपकी अगली बस, बस एक खोज दूर।')}</p><form id="route-search"><div class="search-box"><input id="from" list="stop-list" aria-label="${t('Starting point','कहाँ से')}" placeholder="○  ${t('Starting point','कहाँ से')}"><input id="to" list="stop-list" aria-label="${t('Destination','कहाँ तक')}" placeholder="⌖  ${t('Where are you going?','कहाँ जाना है?')}"></div><button type="button" class="swap" id="swap" aria-label="${t('Swap starting point and destination','शुरुआत और मंज़िल बदलें')}">⇅</button><button>${t('Find buses','बस खोजें')} &nbsp; →</button></form><datalist id="stop-list">${Object.keys(stopTranslations).map(name=>`<option value="${stopName(name)}"></option>`).join('')}</datalist></section>${recentSearches()}<div class="tabs"><button data-mode="routes" class="${mode==='routes'?'active':''}">${t('Routes','रूट')}</button><button data-mode="number" class="${mode==='number'?'active':''}">${t('Bus number','बस नंबर')}</button><button data-mode="nearby" class="${mode==='nearby'?'active':''}">${t('Nearby stops','पास के स्टॉप')}</button></div><div id="results"></div><div class="city-story"><img src="assets/city-bus.jpg" alt="Red city bus"><div><span>${t('EVERYDAY, MADE EASIER','हर दिन, थोड़ा आसान')}</span><h3>${t('A little planning.<br>A better journey.','थोड़ी योजना।<br>बेहतर सफर।')}</h3><button data-go="help">${t('Explore the app','ऐप जानें')} →</button></div></div>`;
 document.querySelector('#from').value=from;document.querySelector('#to').value=destination;
 renderResults();
 }
 if(page==='saved') content.innerHTML=`<span class="overline">${t('YOUR EVERYDAY ROUTES','आपके रोज़ के रूट')}</span><h2>${t('Saved for later.','आपके सेव किए रूट।')}</h2>${favourites.length?favourites.map(i=>card(buses[i],i)).join(''):`<div class="empty">♡<p>${t('Tap the heart on a bus to save your route.','रूट सेव करने के लिए बस कार्ड पर दिल दबाएं।')}</p><button class="subtle" data-go="home">${t('Explore routes','रूट देखें')}</button></div>`}`;
 if(page==='profile') content.innerHTML = `<div class="profile-banner"><div class="profile-avatar">${escapeHtml((profile.name || 'S').slice(0,1).toUpperCase())}</div><h2>${escapeHtml(profile.name || t('Your profile','आपकी प्रोफाइल'))}</h2><p>${t('Your everyday travel companion','आपके रोज़ के सफर का साथी')}</p><button class="subtle" data-go="edit-profile">${t('Edit profile','प्रोफाइल बदलें')} →</button></div><div class="profile-menu"><button data-go="saved">♡ ${t('Saved routes','सेव किए रूट')} <b>${favourites.length} →</b></button><button data-go="edit-profile">⌂ ${t('Home & work stops','घर और ऑफिस स्टॉप')} <b>→</b></button><button id="switch-language">◎ ${t('Language · English','भाषा · हिन्दी')} <b>⇄</b></button><button data-go="edit-profile">☷ ${t('Travel preferences','सफर की पसंद')} <b>→</b></button><button data-go="history">◷ ${t('Journey history','सफर का इतिहास')} <b>→</b></button><button data-go="welcome">← ${t('Return to welcome','स्वागत स्क्रीन पर जाएं')}</button></div><p class="note">${t('Profile preferences are saved on this device. This is a demo account.','प्रोफाइल की पसंद इस डिवाइस पर सेव होती है। यह डेमो अकाउंट है।')}</p>`;
 if(page==='edit-profile') content.innerHTML = `<button class="back" data-go="profile">← ${t('Profile','प्रोफाइल')}</button><h2>${t('Make it yours.','अपनी पसंद के अनुसार।')}</h2><form id="profile-form" class="form"><label for="display-name">${t('Your name','आपका नाम')}</label><input class="field" id="display-name" maxlength="50" value="${escapeHtml(profile.name)}" placeholder="${t('Enter your name','अपना नाम लिखें')}"><label for="home-stop">${t('Home stop','घर का स्टॉप')}</label><select class="field" id="home-stop">${stopOptions(profile.home)}</select><label for="work-stop">${t('Work / college stop','ऑफिस / कॉलेज का स्टॉप')}</label><select class="field" id="work-stop">${stopOptions(profile.work)}</select><label for="preference">${t('Preferred buses','पसंदीदा बसें')}</label><select class="field" id="preference"><option value="all">${t('All buses','सभी बसें')}</option><option value="ac">AC</option><option value="accessible">${t('Accessible buses','सुलभ बसें')}</option></select><button class="primary">${t('Save changes','बदलाव सेव करें')}</button></form>`;
 if(page==='tracking') content.innerHTML = trackingView();
 if(page==='alerts') content.innerHTML = alertsView();
 if(page==='help') content.innerHTML = helpView();
 if(page==='history') content.innerHTML = `<button class="back" data-go="profile">← ${t('Profile','प्रोफाइल')}</button><span class="overline">${t('YOUR TRAVEL DIARY','आपके सफर की डायरी')}</span><h2>${t('Past journeys.','पिछले सफर।')}</h2><p class="muted">${t('Completed practice journeys on this device.','इस डिवाइस पर पूरे किए गए अभ्यास सफर।')}</p>${history.length?history.map(item=>`<article class="bus-card"><div class="card-top"><div class="route-number">${buses[item.index].number}</div><div><h3>${text(buses[item.index].name)}</h3><p>${new Date(item.date).toLocaleDateString(language==='en'?'en-IN':'hi-IN')}</p></div></div><button class="track" data-track="${item.index}">${t('Travel again','फिर सफर करें')} ↗</button></article>`).join(''):`<div class="empty"><h3>${t('Your next chapter starts with a ride','आपका अगला सफर यहाँ से शुरू होगा')}</h3><p>${t('Finish a practice journey to see it here.','अभ्यास सफर पूरा करें और यहाँ देखें।')}</p><button class="primary" data-go="home">${t('Find a bus','बस खोजें')}</button></div>`}`;
 if(page==='profile') content.insertAdjacentHTML('beforeend', `
  <div class="settings-row"><span>${t('Travel reminders','सफर रिमाइंडर')}</span><button class="subtle" data-go="alerts">${t('Manage','मैनेज करें')} →</button></div>
  <div class="settings-row"><span>${t('Help & app information','मदद और ऐप की जानकारी')}</span><button class="subtle" data-go="help">${t('Open','खोलें')} →</button></div>`);
 if(page==='otp') {
  content.insertAdjacentHTML('beforeend', '<button id="resend" class="subtle"></button>');
  updateResend();
 }
 if(page==='edit-profile') document.querySelector('#preference').value=profile.preference;
 if(page==='home') {
  document.querySelector('.city-story').remove();
  document.querySelector('.welcome').insertAdjacentHTML('afterend', `<div class="dashboard-status"><span class="status-light"></span>${t('City explorer · Sample network','शहर की सैर · डेमो नेटवर्क')}<button data-go="alerts">${t('Alerts','अलर्ट')} ♧</button></div>`);
  document.querySelector('.avatar').textContent=(profile.name||'S').slice(0,1).toUpperCase();
  document.querySelector('.journey').insertAdjacentHTML('beforebegin', `<div class="commute-shortcuts"><button data-commute="home">⌂ ${t('Go home','घर जाएं')}</button><button data-commute="work">▣ ${t('Work / college','ऑफिस / कॉलेज')}</button></div>`);
 }
 if(page==='otp') document.querySelector('#code').classList.add('otp-input');
 bind();
}
function normalizeStop(value) {
 const query = value.trim().toLowerCase();
 return Object.keys(stopTranslations).find(name => name.toLowerCase() === query || stopTranslations[name] === query) || query;
}
function matchingBuses() {
 let list = buses.map((bus, index) => ({bus, index}));
 if(mode === 'routes') {
  const start = normalizeStop(from).toLowerCase();
  const end = normalizeStop(destination).toLowerCase();
  list = list.filter(({bus}) => {
   const a = bus.stops.findIndex(name => name.toLowerCase().includes(start));
   const b = bus.stops.findIndex(name => name.toLowerCase().includes(end));
   return (!start || a >= 0) && (!end || b >= 0) && (!start || !end || a < b);
  });
 } else {
  list = list.filter(({bus}) => (bus.number + ' ' + bus.name.join(' ')).toLowerCase().includes(search.trim().toLowerCase()));
 }
 list = list.filter(({index}) => filter === 'all' || busDetails[index][filter]);
 return list.sort((a,b) => sort === 'fare' ? busDetails[a.index].fare - busDetails[b.index].fare : sort === 'duration' ? busDetails[a.index].duration-busDetails[b.index].duration : a.bus.eta - b.bus.eta);
}
function renderResults() {
 const results = document.querySelector('#results');
 if(mode === 'nearby') {
  results.innerHTML = `<h3>${t('Stops around the city','शहर के स्टॉप')}</h3><p class="note">${t('Sample stops · Location discovery is not connected yet. Select a stop to find its routes.','नमूना स्टॉप · लोकेशन सेवा अभी कनेक्ट नहीं है। रूट देखने के लिए स्टॉप चुनें।')}</p>
   ${Object.keys(stopTranslations).map(name=>`<button class="nearby stop-button" data-stop="${name}"><span class="stop-symbol">⌖</span><span><b>${stopName(name)}</b><small>${buses.filter(bus=>bus.stops.includes(name)).map(bus=>bus.number).join(' · ')}</small></span><span class="arrow">→</span></button>`).join('')}`;
  return;
 }
 results.innerHTML = `${mode === 'number' ? `<input id="bus-query" class="field" aria-label="${t('Search bus or route','बस या रूट खोजें')}" placeholder="${t('Search 24A, Airport, Central…','24A, Airport, Central खोजें…')}">` : ''}
  <div class="filter-bar"><div class="filter-options" role="group" aria-label="${t('Bus filters','बस फ़िल्टर')}">
   ${[['all',t('All buses','सभी बसें')],['ac','AC'],['accessible',t('Accessible','सुलभ')]].map(([key,label])=>`<button data-filter="${key}" aria-pressed="${filter===key}" class="${filter===key?'chosen':''}">${label}</button>`).join('')}</div>
   <select id="sort" aria-label="${t('Sort routes','रूट क्रम')}" class="sort"><option value="eta">${t('Soonest','जल्दी आने वाली')}</option><option value="duration">${t('Fastest journey','कम समय')}</option><option value="fare">${t('Lowest fare','कम किराया')}</option></select></div>
  <div class="section-title"><h3>${t('Your next ride','आपकी अगली बस')}</h3><small id="route-count"></small></div><div id="bus-list" aria-live="polite"></div>`;
 document.querySelector('#sort').value = sort;
 document.querySelector('#sort').onchange = event => {sort=event.target.value;renderBusList();};
 const input = document.querySelector('#bus-query');
 if(input) {input.value=search;input.oninput=()=>{search=input.value;renderBusList();};}
 renderBusList();
}
function renderBusList() {
 const list = matchingBuses();
 document.querySelector('#route-count').textContent = `${list.length} ${t('available in demo','डेमो में उपलब्ध')}`;
 document.querySelector('#bus-list').innerHTML = list.map(({bus,index})=>card(bus,index)).join('') || `<div class="empty"><span>⌕</span><h3>${t('No routes found','कोई रूट नहीं मिला')}</h3><p>${t('Try Central Station to City Park, or clear your filters.','Central Station से City Park आज़माएं या फ़िल्टर हटाएं।')}</p><button class="subtle" id="clear-search">${t('Show all buses','सभी बसें दिखाएं')}</button></div>`;
}
function recentSearches() {
 if(!recent.length) return '';
 return `<div class="recent"><div class="section-title"><h3>${t('Recent searches','हाल की खोज')}</h3><button id="clear-recent">${t('Clear','हटाएं')}</button></div><div class="recent-items">${recent.map((item,index)=>`<button data-recent="${index}">↺ ${escapeHtml(stopName(item.from))} → ${escapeHtml(stopName(item.to))}</button>`).join('')}</div></div>`;
}
function activeJourney() {
 if(!journey) return '';
 return `<button class="active-trip" data-track="${journey.index}"><span class="trip-dot"></span><span><b>${t('Your practice journey','आपका अभ्यास सफर')} · ${buses[journey.index].number}</b><small>${t('Continue where you left off','जहाँ रुके थे वहाँ से शुरू करें')}</small></span><span>→</span></button>`;
}
function trackingView() {
 const bus = buses[selectedBus];
 const detail = busDetails[selectedBus];
 const active = journey?.index === selectedBus;
 const progress = active ? journey.stop : 0;
 const arrived = active && progress === bus.stops.length-1;
 const mapVehicles = [selectedBus, ...buses.map((_, index) => index).filter(index => index !== selectedBus)]
  .slice(0, 3)
  .map((index, position) => {
   const routeBus = buses[index];
   const routeProgress = index === selectedBus ? progress / Math.max(routeBus.stops.length - 1, 1) : 0;
   const coordinates = index === selectedBus
    ? {x: 16 + routeProgress * 61, y: 76 - routeProgress * 57}
    : [{x: 48, y: 54}, {x: 74, y: 32}][position - 1];
   return `<div class="map-vehicle" style="--vehicle-x:${coordinates.x}%;--vehicle-y:${coordinates.y}%">
    <span class="map-bus-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3h9A2.5 2.5 0 0 1 19 5.5v11a2 2 0 0 1-2 2h-1v1.25a1.25 1.25 0 0 1-2.5 0V18.5h-3v1.25a1.25 1.25 0 0 1-2.5 0V18.5H7a2 2 0 0 1-2-2zM7 6v5h10V6zm1 8.25a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5m8 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5" fill="currentColor"/></svg></span>
    <span class="map-vehicle-label"><b>${t('Bus','बस')} ${routeBus.number}</b><strong>${routeBus.eta} ${t('min','मिन')}</strong><small>${t('Demo bus','डेमो बस')}</small></span>
   </div>`;
  }).join('');
 return `<button class="back" data-go="home">← ${t('All routes','सभी रूट')}</button>
  <div class="detail-heading"><div class="route-number">${bus.number}</div><div><span class="overline">${t('ROUTE DETAILS','रूट विवरण')}</span><h2>${stopName(bus.stops.at(-1))}</h2></div><button class="save ${favourites.includes(selectedBus)?'saved':''}" data-save="${selectedBus}" aria-label="${t('Save route','रूट सेव करें')}">${favourites.includes(selectedBus)?'♥':'♡'}</button></div>
  <p class="muted">${text(bus.name)}</p>${demo()}
  <section class="route-map-card" aria-label="${t('Illustrative route map','सांकेतिक रूट मैप')}">
   <div class="route-map-header">
    <div class="route-map-brand"><img src="assets/bus-logo.png" alt=""><b>BusDekho</b></div>
    <span class="map-demo-count">${t('3 demo buses','3 डेमो बसें')}</span>
   </div>
   <div class="route-map-stops">
    <div class="route-map-stop"><span class="route-origin-dot"></span><span><small>${t('FROM','कहाँ से')}</small><b>${stopName(bus.stops[0])}</b></span></div>
    <div class="route-map-stop"><span class="route-destination-dot"></span><span><small>${t('TO','कहाँ तक')}</small><b>${stopName(bus.stops.at(-1))}</b></span></div>
   </div>
   <div class="map detailed-map" role="group" aria-label="${t('Illustrative street map with sample bus locations','नमूना बस लोकेशन वाला सांकेतिक सड़क मैप')}">
    <span class="map-park map-park-one" aria-hidden="true"></span>
    <span class="map-park map-park-two" aria-hidden="true"></span>
    <span class="street-label street-label-one">${t('MARKET ROAD','मार्केट रोड')}</span>
    <span class="street-label street-label-two">${t('CITY GARDENS','सिटी गार्डन')}</span>
    <svg class="map-route" viewBox="0 0 400 480" preserveAspectRatio="none" aria-hidden="true">
     <path class="map-route-shadow" d="M 28 420 C 75 366, 110 378, 145 326 S 198 296, 211 254 S 246 216, 282 208 S 322 183, 344 126 L 372 72"/>
     <path class="map-route-line" d="M 28 420 C 75 366, 110 378, 145 326 S 198 296, 211 254 S 246 216, 282 208 S 322 183, 344 126 L 372 72"/>
    </svg>
    <span class="map-endpoint map-endpoint-start"><i></i><b>${stopName(bus.stops[0])}</b></span>
    <span class="map-endpoint map-endpoint-finish"><i></i><b>${stopName(bus.stops.at(-1))}</b></span>
    ${mapVehicles}
    <span class="map-caption">${t('Demo route · Simulated locations','डेमो रूट · सांकेतिक लोकेशन')}</span>
   </div>
  </section>
  <div class="detail-stats"><div><b>${bus.eta} <small>${t('min','मिनट')}</small></b><span>${t('Sample arrival','डेमो आगमन')}</span></div><div><b>₹${detail.fare}</b><span>${t('Sample fare','डेमो किराया')}</span></div><div><b>${detail.duration} <small>${t('min','मिनट')}</small></b><span>${t('Full route','पूरा रूट')}</span></div></div>
  <div class="amenities detail-amenities"><span>${detail.ac?t('Air conditioned','वातानुकूलित'):t('Standard bus','साधारण बस')}</span><span>${detail.accessible?t('Step-free access','सीढ़ी-रहित प्रवेश'):t('Regular boarding','साधारण प्रवेश')}</span><span>${detail.distance} km</span></div>
  <div class="detail-tabs"><span>${t('Stops & journey','स्टॉप और सफर')}</span><span>${bus.stops.length} ${t('preview stops','प्रीव्यू स्टॉप')}</span></div>
  ${bus.stops.map((stop,index)=>`<div class="stop ${index<=progress?'passed':''}"><b>${stopName(stop)}</b><p>${index===progress? t('Current demo stop','अभी का डेमो स्टॉप'):index===bus.stops.length-1?t('Destination','मंज़िल'):t('Along your route','आपके रूट पर')}</p></div>`).join('')}
  <div class="schedule"><h3>${t('Sample timetable','डेमो समय-सारणी')}</h3><p>${t('Every','हर')} ${detail.frequency} ${t('minutes · 06:00–22:00','मिनट · 06:00–22:00')}</p><div><span>09:00</span><span>09:${detail.frequency}</span><span>09:${detail.frequency*2}</span></div></div>
  <section class="reminder-card"><div><h3>${t('A heads-up before your stop','स्टॉप से पहले याद दिलाएं')}</h3><p>${t('In-app reminder during the practice journey.','अभ्यास सफर के दौरान ऐप में रिमाइंडर।')}</p></div><button class="toggle ${reminders[selectedBus]?'on':''}" role="switch" aria-checked="${!!reminders[selectedBus]}" aria-label="${t('Arrival reminder','आगमन रिमाइंडर')}" data-reminder="${selectedBus}"><span></span></button></section>
  <div class="trip-controls">${active?`<div class="trip-status" role="status">${arrived?t('You have arrived. Practice complete.','आप पहुँच गए। अभ्यास पूरा हुआ।'):t('Practice journey in progress','अभ्यास सफर जारी है')}</div>${arrived?'':`<button class="primary" id="advance-trip">${t('Simulate next stop','अगला स्टॉप दिखाएं')} →</button>`}<button class="subtle" id="end-trip">${t('End practice journey','अभ्यास सफर समाप्त करें')}</button>`:`<button class="primary" id="start-trip">${t('Try a practice journey','सफर का अभ्यास करें')} →</button>`}</div>
  <button class="share-route" id="share-route">${t('Copy route details','रूट विवरण कॉपी करें')} ↗</button>`;
}
function alertsView() {
 const enabled = Object.keys(reminders).filter(key=>reminders[key] && buses[key]);
 return `<span class="overline">${t('STAY ONE STEP AHEAD','एक कदम आगे रहें')}</span><h2>${t('Your travel alerts.','आपके सफर के अलर्ट।')}</h2><p class="muted">${t('Manage reminders for your practice journeys.','अपने अभ्यास सफर के रिमाइंडर मैनेज करें।')}</p>${demo()}
  ${enabled.length?enabled.map(key=>`<article class="alert-item"><span class="alert-icon">♧</span><div><h3>${t('Stop reminder','स्टॉप रिमाइंडर')} · ${buses[key].number}</h3><p>${text(buses[key].name)}</p><button class="track" data-track="${key}">${t('View journey','सफर देखें')} →</button></div><button class="toggle on" role="switch" aria-checked="true" aria-label="${t('Disable reminder','रिमाइंडर बंद करें')} ${buses[key].number}" data-reminder="${key}"><span></span></button></article>`).join(''):`<div class="empty"><span>♧</span><h3>${t('A quieter commute starts here','सुकून भरा सफर यहाँ से शुरू होता है')}</h3><p>${t('Open a route and turn on a stop reminder to try it.','रूट खोलें और स्टॉप रिमाइंडर चालू करके आज़माएं।')}</p><button class="primary" data-go="home">${t('Find a route','रूट खोजें')}</button></div>`}
  <div class="info-panel">${t('Reminders appear while this app is open during a simulated journey. Live delay alerts and background notifications need a connected bus service.','डेमो सफर में ऐप खुला रहने पर रिमाइंडर दिखते हैं। लाइव देरी अलर्ट और बैकग्राउंड नोटिफिकेशन के लिए बस सेवा कनेक्ट करनी होगी।')}</div>`;
}
function helpView() {
 return `<button class="back" data-go="profile">← ${t('Profile','प्रोफाइल')}</button><span class="overline">${t('A SMOOTHER START','आसान शुरुआत')}</span><h2>${t('How can we help?','हम कैसे मदद करें?')}</h2>
  ${[[t('How do I find my bus?','बस कैसे खोजें?'),t('Search by your starting point and destination, or use a bus number. Select a suggested stop, then compare arrival times and sample fares.','शुरुआत और मंज़िल या बस नंबर से खोजें। स्टॉप चुनें, फिर डेमो आगमन समय और किराए की तुलना करें।')],
  [t('Is the tracking live?','क्या ट्रैकिंग लाइव है?'),t('This version is an interactive preview with sample routes. The practice journey lets you move between stops. A vehicle GPS feed is required for live tracking.','यह नमूना रूट वाला प्रीव्यू है। अभ्यास सफर में स्टॉप बदल सकते हैं। लाइव ट्रैकिंग के लिए वाहन GPS फीड चाहिए।')],
  [t('Where are my favourites saved?','मेरे पसंदीदा रूट कहाँ सेव हैं?'),t('Your saved routes, recent searches and reminder preferences stay in this browser on this device.','सेव रूट, हाल की खोज और रिमाइंडर की पसंद इसी डिवाइस के ब्राउज़र में रहती है।')],
  [t('Can I use this on my phone?','क्या इसे फोन पर चला सकते हैं?'),t('Open this link in your Android or iPhone browser. This is a responsive web app preview.','यह लिंक Android या iPhone के ब्राउज़र में खोलें। यह मोबाइल के अनुसार ढलने वाला वेब प्रीव्यू है।')]].map(([question,answer])=>`<details class="faq"><summary>${question}</summary><p>${answer}</p></details>`).join('')}
  <p class="note">${t('Bus photography','बस की फोटो')} · <a href="https://unsplash.com/pt-br/fotografias/onibus-vermelho-e-preto-77ugsFE-1a0" target="_blank" rel="noopener">Mitchell Luo / Unsplash ↗</a></p>`;
}
function updateResend() {
 const button = document.querySelector('#resend');
 if(!button) return;
 const remaining = Math.max(0, Math.ceil((resendAt-Date.now())/1000));
 button.disabled = remaining > 0;
 button.textContent = remaining ? `${t('Resend in','दोबारा भेजें')} ${remaining}s` : t('Reset demo code','डेमो कोड रीसेट करें');
}
setInterval(updateResend,1000);
function stopOptions(selected) {
 return `<option value="">${t('Choose a stop','स्टॉप चुनें')}</option>` + Object.keys(stopTranslations).map(stop=>`<option value="${stop}" ${stop===selected?'selected':''}>${stopName(stop)}</option>`).join('');
}
function bind() {
 const profileForm=document.querySelector('#profile-form');
 if(profileForm) profileForm.onsubmit=event=>{
  event.preventDefault();
  profile={name:document.querySelector('#display-name').value.trim(),home:document.querySelector('#home-stop').value,work:document.querySelector('#work-stop').value,preference:document.querySelector('#preference').value};
  localStorage.setItem('bus-profile',JSON.stringify(profile));filter=profile.preference;
  go('profile');toast(t('Profile updated','प्रोफाइल अपडेट हुई'));
 };

 const login = document.querySelector('#login');
 if(login) login.onsubmit = event => {
  event.preventDefault();
  if(!/^[6-9]\d{9}$/.test(document.querySelector('#phone').value.replace(/\s/g,''))) {
   document.querySelector('#error').textContent=t('Enter a valid 10-digit Indian mobile number.','सही 10 अंकों का भारतीय मोबाइल नंबर डालें।');
   return;
  }
  phoneDraft=document.querySelector('#phone').value;
  resendAt=Date.now()+60000;
  go('otp');
 };
 const otp = document.querySelector('#otp');
 if(otp) otp.onsubmit = event => {
  event.preventDefault();
  if(document.querySelector('#code').value==='123456') go('home');
  else document.querySelector('#error').textContent=t('Use the demo code 123456.','डेमो कोड 123456 डालें।');
 };
 const form = document.querySelector('#route-search');
 if(form) form.onsubmit = event => {
  event.preventDefault();
  from=document.querySelector('#from').value.trim();
  destination=document.querySelector('#to').value.trim();
  if(from && destination) {
   const item={from:normalizeStop(from),to:normalizeStop(destination)};
   recent=[item,...recent.filter(previous=>previous.from!==item.from||previous.to!==item.to)].slice(0,4);
   localStorage.setItem('bus-recent',JSON.stringify(recent));
  }
  mode='routes';render();
 };
}
function switchLanguage(){language=language==='en'?'hi':'en';localStorage.setItem('bus-language',language);render();}
document.addEventListener('click',e=>{const button=e.target.closest('button');if(!button)return;if(button.id==='lang'||button.id==='switch-language')switchLanguage();if(button.dataset.go)go(button.dataset.go);if(button.dataset.mode){mode=button.dataset.mode;render();}if(button.dataset.track!==undefined){selectedBus=Number(button.dataset.track);go('tracking');}if(button.dataset.save!==undefined){const i=Number(button.dataset.save);favourites=favourites.includes(i)?favourites.filter(v=>v!==i):[...favourites,i];localStorage.setItem('bus-favourites',JSON.stringify(favourites));render();toast(t('Saved routes updated','सेव रूट अपडेट हुए'));}});
document.addEventListener('click', async event => {
 const button = event.target.closest('button');
 if(!button) return;
 if(button.dataset.commute) {const stop=profile[button.dataset.commute];if(stop){destination=stop;from='';mode='routes';filter=profile.preference;go('home');}else go('edit-profile');}
 if(button.dataset.filter) {filter=button.dataset.filter;renderResults();}
 if(button.dataset.stop) {from=button.dataset.stop;destination='';mode='routes';render();}
 if(button.dataset.recent !== undefined) {
  const item=recent[Number(button.dataset.recent)];from=item.from;destination=item.to;mode='routes';render();
 }
 if(button.dataset.reminder !== undefined) {
  const key=button.dataset.reminder;reminders[key]=!reminders[key];
  localStorage.setItem('bus-reminders',JSON.stringify(reminders));render();
 }
 if(button.id==='swap') {
  const start=document.querySelector('#from');const end=document.querySelector('#to');
  [start.value,end.value]=[end.value,start.value];
  from=start.value;destination=end.value;
 }
 if(button.id==='clear-search') {from='';destination='';search='';filter='all';render();}
 if(button.id==='clear-recent') {recent=[];localStorage.removeItem('bus-recent');render();}
 if(button.id==='start-trip') {journey={index:selectedBus,stop:0};render();}
 if(button.id==='end-trip') {journey=null;render();}
 if(button.id==='advance-trip' && journey) {
  const wasComplete=journey.stop===buses[journey.index].stops.length-1;
  journey.stop=Math.min(journey.stop+1,buses[journey.index].stops.length-1);
  if(!wasComplete && journey.stop===buses[journey.index].stops.length-1){history=[{index:journey.index,date:new Date().toISOString()},...history].slice(0,30);localStorage.setItem('bus-history',JSON.stringify(history));}
  render();
  if(reminders[journey.index] && journey.stop>=buses[journey.index].stops.length-2) {
   const atDestination = journey.stop === buses[journey.index].stops.length - 1;
   toast(atDestination ? t('You have reached your destination.','आप अपनी मंज़िल पर पहुँच गए हैं।') : t('Stop reminder · Your destination is approaching.','स्टॉप रिमाइंडर · आपकी मंज़िल आने वाली है।'));
  }
 }
 if(button.id==='resend' && Date.now()>=resendAt) {
  resendAt=Date.now()+60000;updateResend();toast(t('Demo code is 123456. No SMS sent.','डेमो कोड 123456 है। SMS नहीं भेजा गया।'));
 }
 if(button.id==='share-route') {
  const bus=buses[selectedBus];
  const summary=`BusDekho · ${bus.number} · ${text(bus.name)} · ${t('Demo route','डेमो रूट')} · ${location.origin}`;
  try {await navigator.clipboard.writeText(summary);toast(t('Route details copied','रूट विवरण कॉपी हुआ'));}
  catch {toast(t('Copy is unavailable in this browser. You can copy the page link.','इस ब्राउज़र में कॉपी उपलब्ध नहीं है। पेज लिंक कॉपी कर सकते हैं।'));}
 }
});
// Public BusDekho route examples; all operational values remain demonstration data.
const network=[
 ['522','Dwarka Sec-8','New Delhi Railway Station',3,25,48,22,'Low'],
 ['764','Anand Vihar ISBT','Kashmere Gate',6,20,44,8,'High'],
 ['902','Noida City Centre','Connaught Place',9,35,55,34,'Low'],
 ['341','Saket','India Gate',4,22,32,15,'Medium'],
 ['620','Rohini','Chandni Chowk',12,30,65,4,'High'],
 ['181','Gurgaon Cyber City','IIT Delhi',7,40,51,27,'Medium'],
 ['234','IGI Airport T3','Karol Bagh',15,55,38,40,'Low']
];
network.forEach(([number,a,b,eta,fare,duration,seats,crowd])=>{
 buses.push({number,name:[`${a} → ${b}`,`${a} → ${b}`],detail:['Delhi NCR · Website example','दिल्ली NCR · वेबसाइट उदाहरण'],eta,stops:[a,b]});
 busDetails.push({fare,duration,seats,crowd,ac:false,accessible:false,frequency:15,distance:'—'});
 stopTranslations[a]=a;stopTranslations[b]=b;
});
let ledger=readSaved('busdekho-demo-ledger',{balance:200,tickets:[],transactions:[]});
const originalRender=render;
const links=[['home','⌕','Journey planner','सफर प्लान'],['network','▤','Routes & buses','रूट और बसें'],['stops','⌖','Bus stops','बस स्टॉप'],['tickets','▣','My tickets','मेरे टिकट'],['wallet','▱','Wallet','वॉलेट'],['saved','♡','Favorites','पसंदीदा'],['history','◷','Travel history','सफर इतिहास'],['settings','⚙','Settings','सेटिंग'],['help','?','FAQ & help','मदद']];
function menuTiles(){return `<div class="quick-grid">${links.map(([id,icon,en,hi])=>`<button data-go="${id}"><span>${icon}</span>${t(en,hi)}<b>↗</b></button>`).join('')}</div>`;}
function persistLedger(next){try{localStorage.setItem('busdekho-demo-ledger',JSON.stringify(next));ledger=next;return true;}catch{toast(t('Storage unavailable. Nothing was changed.','स्टोरेज उपलब्ध नहीं है। बदलाव नहीं हुआ।'));return false;}}
render=function(){
 originalRender();
 document.documentElement.dataset.theme=localStorage.getItem('busdekho-theme')||'light';
 if(!['welcome','login','otp'].includes(page)){nav.hidden=false;nav.innerHTML+=`<button data-go="more" class="${page==='more'?'selected':''}"><span>☷</span>${t('More','और')}</button>`;}
 if(page==='home') document.querySelector('.journey').insertAdjacentHTML('afterend',`<div class="section-title"><h3>${t('Your city, one tap away','आपका शहर, एक टैप दूर')}</h3><button class="subtle" data-go="more">${t('View all','सब देखें')} →</button></div><div class="quick-grid compact">${links.slice(1,5).map(([id,icon,en,hi])=>`<button data-go="${id}"><span>${icon}</span>${t(en,hi)}</button>`).join('')}</div>`);
 if(page==='more')content.innerHTML=`<span class="overline">TRACK · PLAN · TRAVEL</span><h2>${t('Everything for your ride.','सफर की हर सुविधा।')}</h2>${menuTiles()}`;
 if(page==='network')content.innerHTML=`<span class="overline">DELHI · NOIDA · GURGAON</span><h2>${t('Find your next bus.','अपनी अगली बस खोजें।')}</h2><p class="muted">${t('Website route examples. Fares, arrival times and seat counts are sample values, not live availability.','वेबसाइट के उदाहरण रूट। किराया, समय और सीटें डेमो हैं, लाइव नहीं।')}</p>${network.map((_,n)=>card(buses[n+3],n+3)).join('')}`;
 if(page==='stops')content.innerHTML=`<h2>${t('Your stop, your route.','आपका स्टॉप, आपका रूट।')}</h2><label for="stop-find">${t('Search stops','स्टॉप खोजें')}</label><input class="field" id="stop-find" placeholder="Delhi, Saket, Airport…"><p class="note">${t('Browse sample stops. Distances and device location are not connected.','डेमो स्टॉप देखें। दूरी और डिवाइस लोकेशन कनेक्ट नहीं हैं।')}</p><div id="stop-matches"></div>`;
 if(page==='stops') {const draw=()=>{const q=document.querySelector('#stop-find').value.toLowerCase();document.querySelector('#stop-matches').innerHTML=Object.keys(stopTranslations).filter(x=>x.toLowerCase().includes(q)).map(x=>`<button class="nearby stop-button" data-network-stop="${escapeHtml(x)}"><span>⌖</span><b>${stopName(x)}</b><span>→</span></button>`).join('')||'<p>No matching stops.</p>';};document.querySelector('#stop-find').oninput=draw;draw();}
 if(page==='tracking')content.insertAdjacentHTML('beforeend',`<div class="info-panel">${t('Seat availability','सीट उपलब्धता')}: ${busDetails[selectedBus].seats??'—'} / 50 · ${t('Crowd','भीड़')}: ${busDetails[selectedBus].crowd??'—'} <small>(${t('sample','डेमो')})</small></div><button class="primary" data-book="${selectedBus}">${t('Try ticket booking','टिकट बुकिंग आज़माएं')} →</button>`);
 if(page==='booking')content.innerHTML=`<button class="back" data-go="tracking">← ${t('Route','रूट')}</button><span class="overline">DEMO BOOKING</span><h2>${t('Your ride, reserved.','अपना सफर चुनें।')}</h2>${card(buses[selectedBus],selectedBus)}<form id="booking-form" class="form"><label for="passengers">${t('Passengers','यात्री')}</label><select class="field" id="passengers">${[1,2,3,4].map(n=>`<option>${n}</option>`).join('')}</select><p id="ticket-total"></p><p class="note">${t('Demo wallet only. No payment is collected and this is not a valid travel ticket.','सिर्फ डेमो वॉलेट। कोई भुगतान नहीं लिया जाएगा। यह यात्रा के लिए मान्य टिकट नहीं है।')}</p><button class="primary">${t('Confirm demo booking','डेमो बुकिंग कन्फर्म करें')}</button></form>`;
 if(page==='booking'){
 const total=()=>document.querySelector('#ticket-total').textContent=`₹${busDetails[selectedBus].fare*Number(document.querySelector('#passengers').value)} · ${t('Demo wallet balance','डेमो बैलेंस')} ₹${ledger.balance}`;
 document.querySelector('#passengers').onchange=total;total();
 document.querySelector('#booking-form').onsubmit=e=>{e.preventDefault();const count=Number(document.querySelector('#passengers').value),cost=count*busDetails[selectedBus].fare;if(cost>ledger.balance){toast(t('Add demo funds in Wallet first.','पहले वॉलेट में डेमो राशि जोड़ें।'));return;}
 const ticket={id:crypto.randomUUID(),index:selectedBus,count,cost,date:new Date().toISOString(),cancelled:false};
 if(persistLedger({balance:ledger.balance-cost,tickets:[ticket,...ledger.tickets],transactions:[{label:'Demo booking',amount:-cost},...ledger.transactions]})){go('tickets');toast(t('Demo ticket created','डेमो टिकट बना'));}};
 }
 if(page==='tickets')content.innerHTML=`<span class="overline">YOUR JOURNEYS</span><h2>${t('Tickets, together.','आपके सभी टिकट।')}</h2><p class="note">${t('Demo only · Not valid for travel','सिर्फ डेमो · यात्रा के लिए मान्य नहीं')}</p>${ledger.tickets.length?ledger.tickets.map(x=>`<article class="bus-card ticket"><span class="overline">${x.cancelled?'CANCELLED':'DEMO TICKET'} · ${x.id.slice(0,8)}</span><h3>${text(buses[x.index].name)}</h3><p>${x.count} ${t('passenger(s)','यात्री')} · ₹${x.cost}</p><p>${new Date(x.date).toLocaleString()}</p>${x.cancelled?'':`<button class="subtle" data-cancel="${x.id}">${t('Cancel & refund demo funds','रद्द करें और डेमो राशि लौटाएं')}</button>`}</article>`).join(''):`<div class="empty">${t('No tickets yet. Open a route to try booking.','कोई टिकट नहीं। बुकिंग के लिए रूट खोलें।')}<button class="primary" data-go="network">${t('Browse routes','रूट देखें')}</button></div>`}`;
 if(page==='wallet')content.innerHTML=`<span class="overline">BUSDEKHO WALLET · DEMO</span><h2>${t('Ready for the ride.','सफर के लिए तैयार।')}</h2><div class="wallet-card"><p>${t('Demo balance','डेमो बैलेंस')}</p><strong>₹${ledger.balance}</strong><p>${t('No real money or payment connection','असली पैसे या भुगतान से कनेक्ट नहीं')}</p><button class="subtle" id="add-demo">+ ₹100 ${t('demo funds','डेमो राशि')}</button></div><h3>${t('Activity','लेन-देन')}</h3>${ledger.transactions.slice(0,20).map(x=>`<div class="settings-row"><span>${x.label}</span><b>${x.amount>0?'+':''}₹${x.amount}</b></div>`).join('')||`<p>${t('No transactions yet','अभी कोई लेन-देन नहीं')}</p>`}`;
 if(page==='settings')content.innerHTML=`<h2>${t('Make BusDekho yours.','BusDekho, आपकी पसंद।')}</h2><div class="profile-menu"><button data-go="edit-profile">${t('Profile & travel preferences','प्रोफाइल और सफर की पसंद')} →</button><button id="switch-language">${t('Language: English','भाषा: हिन्दी')} ⇄</button><button id="theme-toggle">${t('Switch light / dark theme','लाइट / डार्क थीम बदलें')} ◐</button><button data-go="alerts">${t('Travel reminders','सफर रिमाइंडर')} →</button><button data-go="report">${t('Report an issue','समस्या बताएं')} →</button><button data-go="help">FAQ →</button></div><p class="note">${t('Preferences are stored on this device.','पसंद इसी डिवाइस पर सेव होती है।')}</p>`;
 if(page==='report')content.innerHTML=`<h2>${t('Help improve your ride.','सफर बेहतर बनाने में मदद करें।')}</h2><form id="report-form" class="form"><label for="issue">${t('Issue details','समस्या का विवरण')}</label><textarea id="issue" class="field" required maxlength="1500"></textarea><p class="note">${t('Saved as a local draft only; not sent to support.','केवल इस डिवाइस पर ड्राफ्ट सेव होगा; सपोर्ट को नहीं भेजा जाएगा।')}</p><button class="primary">${t('Save draft','ड्राफ्ट सेव करें')}</button></form><a href="https://bus-dekho.vercel.app/" target="_blank" rel="noopener">${t('Open BusDekho website','BusDekho वेबसाइट खोलें')} ↗</a>`;
 if(page==='report'){document.querySelector('#issue').value=localStorage.getItem('busdekho-report')||'';document.querySelector('#report-form').onsubmit=e=>{e.preventDefault();localStorage.setItem('busdekho-report',document.querySelector('#issue').value);toast(t('Draft saved on this device','ड्राफ्ट इस डिवाइस पर सेव हुआ'));};}
};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.book!==undefined){selectedBus=Number(b.dataset.book);go('booking');}
 if(b.dataset.networkStop){from=b.dataset.networkStop;destination='';mode='routes';go('home');}
 if(b.id==='theme-toggle'){localStorage.setItem('busdekho-theme',document.documentElement.dataset.theme==='dark'?'light':'dark');render();}
 if(b.id==='add-demo' && persistLedger({...ledger,balance:ledger.balance+100,transactions:[{label:'Demo top-up',amount:100},...ledger.transactions]}))render();
 if(b.dataset.cancel){const ticket=ledger.tickets.find(x=>x.id===b.dataset.cancel);if(ticket&&!ticket.cancelled&&persistLedger({balance:ledger.balance+ticket.cost,tickets:ledger.tickets.map(x=>x.id===ticket.id?{...x,cancelled:true}:x),transactions:[{label:'Demo refund',amount:ticket.cost},...ledger.transactions]}))render();}
});
let compareRoutes=[];
let ticketView='active';
let commutes=readSaved('busdekho-commutes',[]);
const enhancedRender=render;
function saveCommutes(){localStorage.setItem('busdekho-commutes',JSON.stringify(commutes));}
render=function(){
 enhancedRender();
 if(page==='home')document.querySelector('.welcome').insertAdjacentHTML('afterend',`<section class="commute-hero"><span class="overline">YOUR EVERYDAY, SIMPLIFIED</span><h3>${t('Less searching. More moving.','खोज कम। सफर ज़्यादा।')}</h3><p>${t('Save your everyday journeys and compare your next ride.','रोज़ के सफर सेव करें और अगली बस की तुलना करें।')}</p><button class="subtle" data-go="commutes">${t('My commutes','मेरे रोज़ के सफर')} →</button><button class="subtle" data-go="compare">${t('Compare buses','बसों की तुलना')} ⇄</button></section>`);
 if(page==='more')content.insertAdjacentHTML('afterbegin',`<div class="quick-grid"><button data-go="commutes">⌂ ${t('My commutes','रोज़ के सफर')}</button><button data-go="compare">⇄ ${t('Compare buses','बस तुलना')}</button><button data-go="insights">◷ ${t('Travel insights','सफर के आँकड़े')}</button><button data-go="checklist">✓ ${t('Before you travel','सफर की तैयारी')}</button></div>`);
 if(page==='network'||page==='saved')document.querySelectorAll('.bus-card').forEach(el=>{const btn=el.querySelector('[data-track]');if(btn)el.insertAdjacentHTML('beforeend',`<button class="compare-choice" data-compare="${btn.dataset.track}">${compareRoutes.includes(Number(btn.dataset.track))?'✓':'+'} ${t('Compare','तुलना करें')}</button>`);});
 if(page==='compare')content.innerHTML=`<span class="overline">MAKE A BETTER CHOICE</span><h2>${t('Find your kind of ride.','अपनी पसंद का सफर।')}</h2><p class="muted">${t('Select up to three routes. These are sample whole-route figures; different destinations are not interchangeable.','अधिकतम तीन रूट चुनें। ये पूरे रूट के डेमो आँकड़े हैं; अलग मंज़िलें एक जैसी यात्रा नहीं हैं।')}</p><div class="compare-picker">${buses.map((b,i)=>`<button class="subtle ${compareRoutes.includes(i)?'chosen':''}" aria-pressed="${compareRoutes.includes(i)}" data-compare="${i}">${compareRoutes.includes(i)?'✓ ':''}${b.number} · ${b.stops.at(-1)}</button>`).join('')}</div>${compareRoutes.length?`<div class="comparison-scroll"><table class="comparison"><caption>${t('Sample route comparison','डेमो रूट तुलना')}</caption><thead><tr><th>${t('Route','रूट')}</th>${compareRoutes.map(i=>`<th>${buses[i].number}</th>`).join('')}</tr></thead><tbody>${[['Destination','मंज़िल',i=>buses[i].stops.at(-1)],['Fare','किराया',i=>'₹'+busDetails[i].fare],['Ride time','सफर समय',i=>busDetails[i].duration+' min'],['Arrival','आगमन',i=>buses[i].eta+' min'],['Seats (sample)','सीटें (डेमो)',i=>busDetails[i].seats??'—']].map(([en,hi,value])=>`<tr><th>${t(en,hi)}</th>${compareRoutes.map(i=>`<td>${value(i)}</td>`).join('')}</tr>`).join('')}<tr><th>${t('Details','विवरण')}</th>${compareRoutes.map(i=>`<td><button class="track" data-track="${i}">${t('View','देखें')} →</button></td>`).join('')}</tr></tbody></table></div>`:`<div class="empty">${t('Choose routes above to start comparing.','तुलना के लिए ऊपर रूट चुनें।')}</div>`}`;
 if(page==='commutes'){
 content.innerHTML=`<h2>${t('Your daily rhythm.','आपके रोज़ के सफर।')}</h2><p class="muted">${t('Keep your regular journeys one tap away. Saved on this device.','रोज़ के सफर एक टैप पर। इसी डिवाइस पर सेव होंगे।')}</p><form id="commute-form" class="form"><label for="commute-name">${t('Journey name','सफर का नाम')}</label><input id="commute-name" class="field" required maxlength="35" placeholder="Office, College…"><label for="commute-route">${t('Route','रूट')}</label><select id="commute-route" class="field">${buses.map((b,i)=>`<option value="${i}">${b.number} · ${text(b.name)}</option>`).join('')}</select><button class="primary">${t('Save commute','सफर सेव करें')} +</button></form>${commutes.map(c=>`<article class="bus-card"><h3>${escapeHtml(c.name)}</h3><p>${text(buses[c.route].name)}</p><div class="card-bottom"><button class="track" data-track="${c.route}">${t('Open route','रूट खोलें')} →</button><button class="subtle" data-remove-commute="${c.id}">${t('Remove','हटाएं')}</button></div></article>`).join('')}`;
 document.querySelector('#commute-form').onsubmit=e=>{e.preventDefault();const name=document.querySelector('#commute-name').value.trim();if(!name)return;if(commutes.length>=12){toast(t('You can save up to 12 commutes.','अधिकतम 12 सफर सेव कर सकते हैं।'));return;}commutes.push({id:crypto.randomUUID(),name,route:Number(document.querySelector('#commute-route').value)});saveCommutes();render();};
 }
 if(page==='tickets'){
 content.insertAdjacentHTML('afterbegin',`<div class="tabs">${['active','cancelled','all'].map(v=>`<button data-ticket-view="${v}" class="${ticketView===v?'active':''}">${v==='active'?t('Active','सक्रिय'):v==='cancelled'?t('Cancelled','रद्द'):t('All','सभी')}</button>`).join('')}</div>`);
 let visible=0;document.querySelectorAll('.ticket').forEach((el,i)=>{const ticket=ledger.tickets[i];const show=ticketView==='all'||(ticketView==='cancelled')===ticket.cancelled;el.hidden=!show;if(show)visible++;if(show)el.insertAdjacentHTML('beforeend',`<button class="track" data-receipt="${ticket.id}">${t('Download demo receipt','डेमो रसीद डाउनलोड करें')} ↓</button>`);});
 if(ledger.tickets.length&&!visible)content.insertAdjacentHTML('beforeend',`<div class="empty">${t('No tickets in this category.','इस श्रेणी में कोई टिकट नहीं है।')}</div>`);
 }
 if(page==='insights'){
 const active=ledger.tickets.filter(x=>!x.cancelled);const total=active.reduce((sum,x)=>sum+x.cost,0);
 content.innerHTML=`<span class="overline">YOUR TRAVEL SNAPSHOT</span><h2>${t('Small journeys. A bigger picture.','आपके सफर, एक नज़र में।')}</h2><p class="note">${t('Device-local demo activity only. These are not real travel or spending records.','इस डिवाइस की डेमो गतिविधि। ये असली यात्रा या खर्च के रिकॉर्ड नहीं हैं।')}</p><div class="insight-grid">${[[history.length,t('Practice journeys','अभ्यास सफर')],[active.length,t('Active demo tickets','सक्रिय डेमो टिकट')],['₹'+total,t('Demo ticket value','डेमो टिकट राशि')],[favourites.length,t('Saved routes','सेव रूट')]].map(([v,l])=>`<article><strong>${v}</strong><p>${l}</p></article>`).join('')}</div><button class="primary" data-go="history">${t('Open travel history','सफर का इतिहास खोलें')} →</button>`;
 }
 if(page==='checklist'){
 const checks=readSaved('busdekho-checklist',[]);const items=[[t('Confirm your route and direction','रूट और दिशा देख लें')],[t('Check the actual operator timetable','ऑपरेटर की असली समय-सारणी देखें')],[t('Keep a valid ticket or fare ready','मान्य टिकट या किराया तैयार रखें')],[t('Keep your phone charged','फोन चार्ज रखें')],[t('Check your belongings before leaving','उतरने से पहले सामान जाँचें')]];
 content.innerHTML=`<h2>${t('Ready, set, travel.','सफर की तैयारी।')}</h2><p class="muted">${t('A simple checklist for a smoother commute.','आसान सफर के लिए छोटी तैयारी।')}</p><div class="travel-checks">${items.map(([label],i)=>`<label><input type="checkbox" data-check="${i}" ${checks.includes(i)?'checked':''}>${label}</label>`).join('')}</div><button class="subtle" id="reset-checklist">${t('Reset checklist','सूची रीसेट करें')}</button>`;
 }
};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.compare!==undefined){const i=Number(b.dataset.compare);if(compareRoutes.includes(i))compareRoutes=compareRoutes.filter(x=>x!==i);else if(compareRoutes.length<3)compareRoutes.push(i);else{toast(t('Compare up to three routes at a time.','एक बार में तीन रूट की तुलना करें।'));return;}go('compare');}
 if(b.dataset.removeCommute){commutes=commutes.filter(c=>c.id!==b.dataset.removeCommute);saveCommutes();render();}
 if(b.dataset.ticketView){ticketView=b.dataset.ticketView;render();}
 if(b.id==='reset-checklist'){localStorage.removeItem('busdekho-checklist');render();}
 if(b.dataset.receipt){const x=ledger.tickets.find(x=>x.id===b.dataset.receipt);if(!x)return;const data=`BusDekho — DEMO RECEIPT\nNOT VALID FOR TRAVEL — NO REAL PAYMENT\nReference: ${x.id}\nRoute: ${text(buses[x.index].name)}\nPassengers: ${x.count}\nDemo value: INR ${x.cost}\nStatus: ${x.cancelled?'Cancelled':'Demo active'}\nCreated: ${x.date}`;const url=URL.createObjectURL(new Blob([data],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='BusDekho-demo-'+x.id.slice(0,8)+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
});
document.addEventListener('change',e=>{if(e.target.dataset.check!==undefined){const id=Number(e.target.dataset.check);let checks=readSaved('busdekho-checklist',[]).filter(x=>x!==id);if(e.target.checked)checks.push(id);localStorage.setItem('busdekho-checklist',JSON.stringify(checks));}});
let inbox=readSaved('busdekho-inbox',[]);
let inboxFilter='all';
let pinned=readSaved('busdekho-pinned',null);
function addNotice(title,body,target){inbox=[{id:crypto.randomUUID(),title,body,target,read:false,date:new Date().toISOString()},...inbox].slice(0,40);localStorage.setItem('busdekho-inbox',JSON.stringify(inbox));updateBell();}
function updateBell(){const badge=document.querySelector('#notification-count');if(!badge)return;const count=inbox.filter(x=>!x.read).length;badge.hidden=!count;badge.textContent=count>9?'9+':count;document.querySelector('#notification-bell').setAttribute('aria-label',t('Notifications','सूचनाएं')+(count?`, ${count} ${t('unread','अपठित')}`:''));}
const previousLedger=persistLedger;
persistLedger=function(next){const previous=ledger;const ok=previousLedger(next);if(ok){const change=next.transactions[0];if(change&&next.transactions.length>previous.transactions.length)addNotice(t('Wallet & tickets','वॉलेट और टिकट'),`${change.label} · ${change.amount>0?'+':''}₹${change.amount} · ${t('demo only','सिर्फ डेमो')}`,change.label.includes('top-up')?'wallet':'tickets');}return ok;};
const phoneRender=render;
render=function(){phoneRender();document.querySelector('#lang').textContent=t('हि','EN');document.querySelector('#lang').setAttribute('aria-label',t('Switch to Hindi','Switch to English'));updateBell();
 if(page==='notifications')content.innerHTML=`<span class="overline">YOUR TRAVEL INBOX</span><h2>${t('In the loop.','हर अपडेट, एक जगह।')}</h2><p class="muted">${t('Your demo bookings, refunds and practice-journey reminders. No live service alerts or push notifications yet.','डेमो बुकिंग, रिफंड और अभ्यास सफर के रिमाइंडर। लाइव सेवा अलर्ट या पुश नोटिफिकेशन अभी नहीं।')}</p><div class="inbox-tools"><button class="subtle" id="inbox-filter">${inboxFilter==='all'?t('Show unread','अपठित देखें'):t('Show all','सब देखें')}</button><button class="subtle" id="read-all">${t('Mark all read','सब पढ़ा हुआ करें')}</button></div>${inbox.filter(x=>inboxFilter==='all'||!x.read).map(x=>`<button class="notice ${x.read?'':'unread'}" data-notice="${x.id}"><span class="notice-dot"></span><span><b>${escapeHtml(x.title)}</b><p>${escapeHtml(x.body)}</p><small>${new Date(x.date).toLocaleString(language==='en'?'en-IN':'hi-IN')}</small></span><span>→</span></button>`).join('')||`<div class="empty"><h3>${t('All caught up','सभी अपडेट देख लिए')}</h3><p>${t('Book a demo ticket or complete a practice journey to see updates here.','डेमो टिकट बुक करें या अभ्यास सफर पूरा करें; अपडेट यहाँ दिखेंगे।')}</p><button class="primary" data-go="network">${t('Explore routes','रूट देखें')}</button></div>`}`;
 if(page==='tracking')content.insertAdjacentHTML('beforeend',`<button class="share-route" id="pin-home">${pinned===selectedBus?'✓ ':''}${t('Pin this route to home','इस रूट को होम पर रखें')}</button>`);
 if(page==='home'&&Number.isInteger(pinned)&&buses[pinned])document.querySelector('.journey').insertAdjacentHTML('beforebegin',`<section class="pinned-ride"><div><span class="overline">${t('YOUR PINNED ROUTE','आपका पिन किया रूट')}</span><h3>${buses[pinned].number} · ${buses[pinned].stops.at(-1)}</h3><small>${t('Sample arrival','डेमो आगमन')} ${buses[pinned].eta} min</small></div><button class="track" data-track="${pinned}">${t('Open','खोलें')} →</button></section>`);
 if(page==='settings')content.insertAdjacentHTML('beforeend',`<div class="settings-row"><label for="larger-text">${t('Larger text','बड़ा टेक्स्ट')}</label><input type="checkbox" id="larger-text" ${localStorage.getItem('busdekho-large-text')==='true'?'checked':''}></div><button class="subtle" data-go="notifications">${t('Notification inbox','सूचनाएं देखें')} →</button>`);
 document.documentElement.classList.toggle('large-text',localStorage.getItem('busdekho-large-text')==='true');
};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.id==='inbox-filter'){inboxFilter=inboxFilter==='all'?'unread':'all';render();}
 if(b.id==='read-all'){inbox=inbox.map(x=>({...x,read:true}));localStorage.setItem('busdekho-inbox',JSON.stringify(inbox));render();}
 if(b.dataset.notice){const notice=inbox.find(x=>x.id===b.dataset.notice);if(notice){notice.read=true;localStorage.setItem('busdekho-inbox',JSON.stringify(inbox));go(notice.target);}}
 if(b.id==='pin-home'){pinned=pinned===selectedBus?null:selectedBus;localStorage.setItem('busdekho-pinned',JSON.stringify(pinned));render();toast(t('Home shortcut updated','होम शॉर्टकट अपडेट हुआ'));}
 if(b.id==='advance-trip'&&journey&&reminders[journey.index]&&journey.stop>=buses[journey.index].stops.length-2)addNotice(t('Practice journey reminder','अभ्यास सफर रिमाइंडर'),`${buses[journey.index].number} · ${t('Demo stop','डेमो स्टॉप')}: ${buses[journey.index].stops[journey.stop]}`,'alerts');
});
document.addEventListener('change',e=>{if(e.target.id==='larger-text'){localStorage.setItem('busdekho-large-text',String(e.target.checked));render();}});
if(new URLSearchParams(location.search).get('preview')==='iphone')page='home';
let onboardingStep='phone';
let welcomeCode='';
const completeRender=render;
render=function(){
 if(page==='login'||page==='otp')page='welcome';
 completeRender();
 if(page!=='welcome')return;
 content.innerHTML=`<section class="welcome-flow"><div class="welcome-top"><span>TRACK · PLAN · TRAVEL</span><button class="subtle" id="switch-language">${t('हिन्दी','English')}</button></div><div class="welcome-visual"><div class="route-orbit orbit-a"></div><div class="route-orbit orbit-b"></div><span class="route-dot dot-a"></span><span class="route-dot dot-b"></span><div class="welcome-brand"><img src="assets/bus-logo.png" alt="BusDekho bus logo"><strong>BusDekho</strong></div><span class="welcome-tag">${t('Your everyday travel companion','आपके रोज़ के सफर का साथी')}</span></div><div class="welcome-message"><span class="overline">${t('LESS WAITING. MORE LIVING.','इंतज़ार कम। सफर आसान।')}</span><h2>${t('Your next stop.<br>A better journey.','आपका अगला स्टॉप।<br>एक बेहतर सफर।')}</h2><p>${t('Find your bus. Save your daily routes.<br>Keep every journey in one place.','अपनी बस खोजें। रोज़ के रूट सेव करें।<br>हर सफर की जानकारी, एक जगह।')}</p></div><section class="welcome-auth" aria-label="${t('Mobile sign in','मोबाइल लॉगिन')}">${onboardingStep==='phone'?`<h3>${t('Let’s get you moving','सफर की शुरुआत करें')}</h3><form id="welcome-phone" novalidate><label for="welcome-number">${t('Mobile number','मोबाइल नंबर')}</label><div class="phone-control"><span>🇮🇳 <b>+91</b></span><input id="welcome-number" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14" placeholder="98765 43210" value="${escapeHtml(phoneDraft)}" aria-describedby="welcome-error"></div><p id="welcome-error" class="error" role="alert"></p><button class="primary">${t('Continue','आगे बढ़ें')} →</button></form>`:`<div class="verify-heading"><h3>${t('Enter verification code','वेरिफिकेशन कोड डालें')}</h3><button class="subtle" id="edit-welcome-number">${t('Edit','बदलें')}</button></div><p class="verify-number">${t('Demo verification for','डेमो वेरिफिकेशन')} +91 ••••••${escapeHtml(phoneDraft.slice(-4))}</p><form id="welcome-otp" novalidate><label for="welcome-code">${t('6-digit code','6 अंकों का कोड')}</label><input id="welcome-code" class="field welcome-otp-input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-describedby="welcome-error demo-hint" value="${escapeHtml(welcomeCode)}" placeholder="— — — — — —"><p id="welcome-error" class="error" role="alert"></p><button class="primary">${t('Verify & continue','वेरिफाई करें और आगे बढ़ें')} →</button></form><div class="otp-tools"><span id="demo-hint">${t('Demo code','डेमो कोड')}: <b>123456</b></span><button class="subtle" id="resend"></button></div>`}<button class="welcome-guest" data-go="home">${t('Explore as a guest','अतिथि के रूप में देखें')} ↗</button><p class="onboarding-note">${t('Interactive demo · No SMS is sent.<br>Your number stays in this session only.','इंटरैक्टिव डेमो · SMS नहीं भेजा जाता।<br>नंबर केवल इस सेशन में रहता है।')}</p></section></section>`;
 const phone=document.querySelector('#welcome-phone');
 if(phone)phone.onsubmit=e=>{e.preventDefault();const number=document.querySelector('#welcome-number').value.replace(/\s/g,'');if(!/^[6-9]\d{9}$/.test(number)){document.querySelector('#welcome-error').textContent=t('Enter a valid 10-digit Indian mobile number.','सही 10 अंकों का भारतीय मोबाइल नंबर डालें।');document.querySelector('#welcome-number').setAttribute('aria-invalid','true');return;}phoneDraft=number;welcomeCode='';onboardingStep='otp';resendAt=Date.now()+60000;render();document.querySelector('#welcome-code').focus();};
 const otp=document.querySelector('#welcome-otp');
 if(otp){updateResend();document.querySelector('#welcome-code').oninput=e=>{e.target.value=e.target.value.replace(/\D/g,'');welcomeCode=e.target.value;};otp.onsubmit=e=>{e.preventDefault();if(welcomeCode!=='123456'){document.querySelector('#welcome-error').textContent=t('Use demo code 123456. No SMS was sent.','डेमो कोड 123456 डालें। SMS नहीं भेजा गया।');document.querySelector('#welcome-code').setAttribute('aria-invalid','true');return;}phoneDraft='';welcomeCode='';onboardingStep='phone';go('home');toast(t('Welcome to BusDekho','BusDekho में आपका स्वागत है'));};}
};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(b?.id==='edit-welcome-number'){onboardingStep='phone';welcomeCode='';render();document.querySelector('#welcome-number').focus();}});
render();
// A brief branded launch transition, with a reduced-motion alternative.
if(!new URLSearchParams(location.search).has('preview')){
 const launch=document.createElement('div');launch.className='launch-screen';launch.setAttribute('aria-hidden','true');launch.innerHTML='<div class="launch-logo"><img src="assets/bus-logo.png" alt=""><strong>BusDekho</strong><span>TRACK · PLAN · TRAVEL</span></div>';document.body.append(launch);setTimeout(()=>launch.remove(),1500);
}

function syncThemeButton(){
 const dark=document.documentElement.dataset.theme==='dark';
 document.querySelectorAll('[data-theme-control],#header-theme').forEach(button=>{
 button.innerHTML=dark?'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>':'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/></svg>';
 button.setAttribute('aria-label',dark?t('Enable light mode','लाइट मोड चालू करें'):t('Enable dark mode','डार्क मोड चालू करें'));
 button.setAttribute('aria-pressed',String(dark));
 });
}
const typographyRender=render;
render=function(){typographyRender();const top=document.querySelector('.welcome-top');if(top)top.insertAdjacentHTML('beforeend','<button class="bell" data-theme-control aria-label="Enable dark mode"></button>');syncThemeButton();};
document.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.id==='header-theme'||button.hasAttribute('data-theme-control')){localStorage.setItem('busdekho-theme',document.documentElement.dataset.theme==='dark'?'light':'dark');render();}else if(button.id==='theme-toggle')syncThemeButton();});
render();

