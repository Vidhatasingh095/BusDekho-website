const appRender=render;
const webMenu=[['landing','Overview','होम'],['home','Journey planner','सफर प्लान'],['ai','BusDekho AI','BusDekho AI'],['smart','Smart tools','स्मार्ट टूल्स'],['directory','Route directory','रूट डायरेक्टरी'],['compare','Compare buses','बस तुलना'],['stops','Bus stops','बस स्टॉप'],['food','Food Express','फूड एक्सप्रेस'],['medicare','MediCare','मेडीकेयर'],['pass','Digital Bus Pass','डिजिटल बस पास'],['tickets','My tickets','मेरे टिकट'],['wallet','Wallet','वॉलेट'],['saved','Saved routes','सेव रूट'],['commutes','My commutes','रोज़ के सफर'],['budget','Commute budget','सफर बजट'],['history','Travel history','सफर इतिहास'],['profile','My profile','प्रोफाइल'],['settings','Settings','सेटिंग'],['help','Help & FAQ','मदद']];
let directoryQuery='',directorySort='eta';
let aiSpeechEnabled=false,aiLastReply='';
function speakAssistantText(rawText){
 if(!('speechSynthesis' in window)||!rawText)return;
 window.speechSynthesis.cancel();
 const u=new SpeechSynthesisUtterance(String(rawText).replace(/\s+/g,' ').slice(0,400));
 u.lang=language==='hi'?'hi-IN':'en-IN';
 window.speechSynthesis.speak(u);
}
async function sha256HexClient(value){
 const bytes=new TextEncoder().encode(value);
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
function directoryRows(){let entries=buses.map((b,i)=>({b,i})).filter(({b})=>(b.number+' '+b.stops.join(' ')).toLowerCase().includes(directoryQuery.toLowerCase()));entries.sort((a,b)=>directorySort==='fare'?busDetails[a.i].fare-busDetails[b.i].fare:directorySort==='duration'?busDetails[a.i].duration-busDetails[b.i].duration:a.b.eta-b.b.eta);return entries.map(({b,i})=>`<tr><td><strong class="route-pill">${b.number}</strong></td><td><b>${b.stops[0]}</b><br><span>${b.stops.at(-1)}</span></td><td>${b.eta} min</td><td>${busDetails[i].duration} min</td><td>₹${busDetails[i].fare}</td><td><button class="track" data-track="${i}">${t('Details','विवरण')}</button></td></tr>`).join('')||`<tr><td colspan="6">${t('No matching routes. Try another stop or bus number.','कोई रूट नहीं मिला। दूसरा स्टॉप या बस नंबर खोजें।')}</td></tr>`;}
render=function(){appRender();nav.hidden=true;
 document.querySelector('#web-sidebar').innerHTML=`<a class="sidebar-brand" href="website.html"><img src="assets/bus-logo.png" alt=""><strong>BusDekho</strong></a><p class="sidebar-caption">TRACK · PLAN · TRAVEL</p><div class="side-links">${webMenu.map(([id,en,hi])=>`<button data-go="${id}" class="${page===id?'current':''}" ${page===id?'aria-current="page"':''}>${t(en,hi)}</button>`).join('')}<a class="mobile-link" href="roles.html">${t('Live GPS & fleet','लाइव GPS और फ्लीट')} ↗</a></div><a class="mobile-link" href="index.html">${t('Open mobile app','मोबाइल ऐप खोलें')}</a><div class="side-note">${t('Demo workspace','डेमो वर्कस्पेस')}<small>${t('Sample routes. Open Live GPS & fleet for real Supabase tracking.','डेमो रूट। असली लाइव ट्रैकिंग के लिए लाइव GPS और फ्लीट खोलें।')}</small></div>`;
 document.querySelector('.web-signin').textContent=(window.BD?.session)?t('Live workspace','लाइव वर्कस्पेस'):t('Sign in','लॉगिन');
 document.querySelector('#web-footer').innerHTML=`<div><b>BusDekho</b><p>${t('A little planning. A better journey.','थोड़ी योजना। बेहतर सफर।')}</p></div><div><button data-go="help">${t('Help & FAQ','मदद')}</button><button data-go="privacy">${t('Privacy & demo information','प्राइवेसी और डेमो जानकारी')}</button><a href="iphone.html">${t('iPhone preview','iPhone प्रीव्यू')}</a></div>`;
 if(page==='landing')content.innerHTML=`<section class="web-hero"><div class="hero-copy"><span class="eyebrow">${t('YOUR CITY. AT YOUR PACE.','आपका शहर। आपकी रफ़्तार।')}</span><h1>${t('Less waiting.<br>More <em>living.</em>','इंतज़ार कम।<br>सफर <em>आसान।</em>')}</h1><p>${t('Your everyday journey deserves a better plan. Find a route, compare your options, and keep your commute together.','आपके रोज़ के सफर के लिए बेहतर योजना। रूट खोजें, विकल्पों की तुलना करें और सफर की जानकारी एक जगह रखें।')}</p><div class="hero-actions"><button class="primary" data-go="home">${t('Plan my journey','सफर प्लान करें')}</button><button class="subtle" data-go="directory">${t('Explore routes','रूट देखें')}</button></div><span class="hero-disclosure">${t('Interactive preview · Sample routes and fares','इंटरैक्टिव प्रीव्यू · डेमो रूट और किराए')}</span></div><div class="hero-photo"><img src="assets/city-bus.jpg" alt="Red city bus travelling through a city"><span class="image-credit">Mitchell Luo / Unsplash</span><div class="floating-route"><span class="route-pill">522</span><div><b>${t('A clearer way to commute','सफर का आसान तरीका')}</b><p>Dwarka Sec-8 · New Delhi Railway Station</p></div></div></div></section><section class="web-benefits">${[['Route discovery','रूट खोजें','Find your bus by route or destination.','रूट या मंज़िल से बस खोजें।'],['Better choices','बेहतर विकल्प','Compare sample fares and journey times.','डेमो किराए और समय की तुलना करें।'],['Your daily routine','रोज़ का सफर','Save commutes, tickets and preferences.','सफर, टिकट और अपनी पसंद सेव करें।']].map(([en,hi,p,q])=>`<article><h3>${t(en,hi)}</h3><p>${t(p,q)}</p></article>`).join('')}</section><section class="web-section"><div class="web-section-heading"><div><span class="overline">${t('EXPLORE THE NETWORK','रूट देखें')}</span><h2>${t('Where will today take you?','आज कहाँ चलेंगे?')}</h2></div><button class="subtle" data-go="directory">${t('All routes','सभी रूट')}</button></div><div class="web-route-grid">${[3,5,6].map(i=>card(buses[i],i)).join('')}</div></section><section class="budget-banner"><div><span class="overline">${t('NEW · COMMUTE BUDGET','नया · सफर बजट')}</span><h2>${t('Make room for what matters.','अपने खर्च की योजना बनाएं।')}</h2><p>${t('Estimate your monthly bus cost before the month begins.','महीना शुरू होने से पहले बस के खर्च का अनुमान लगाएं।')}</p></div><button class="primary" data-go="budget">${t('Calculate my budget','बजट निकालें')}</button></section><section class="web-section"><h2>${t('Everything for your everyday.','रोज़ के सफर की सभी सुविधाएं।')}</h2>${menuTiles()}</section>`;
 if(page==='ai'){
 content.innerHTML=`<section class="smart-page"><span class="overline">${t('BACKEND-GROUNDED ASSISTANT','बैकेंड आधारित सहायक')}</span><h2>BusDekho AI</h2><p class="muted">${t('Ask in English or Hindi by typing or speaking. Responses use the authorized Supabase AI assistant and real trip data only.','अंग्रेज़ी या हिन्दी में लिखकर या बोलकर पूछें। उत्तर केवल अधिकृत Supabase AI बैकेंड और वास्तविक ट्रिप डेटा से आएंगे।')}</p><div class="ai-suggestions">${['Meri bus kahan hai?','Bus kitni der mein aaegi?','Available routes','Route delay status'].map(q=>`<button type="button" data-ai-q="${escapeHtml(q)}">${t(q,q)}</button>`).join('')}</div><form id="ai-form" class="ai-chat-form"><label for="ai-query">${t('Your question','आपका सवाल')}</label><div class="ai-chat-row"><input class="field" id="ai-query" autocomplete="off" placeholder="${t('Try: Meri bus abhi kahan hai?','उदाहरण: मेरी बस अभी कहाँ है?')}"><button class="subtle" type="button" id="ai-voice-in" title="${t('Voice input','बोलकर पूछें')}">${t('Mic','माइक')}</button><button class="primary" type="submit">${t('Ask','पूछें')}</button></div><div class="ai-voice-bar"><button class="subtle" type="button" id="ai-voice-toggle">${aiSpeechEnabled?t('Voice output: ON','आवाज़ आउटपुट: चालू'):t('Voice output: OFF','आवाज़ आउटपुट: बंद')}</button><button class="subtle" type="button" id="ai-speak-last">${t('Speak reply','उत्तर सुनें')}</button><span id="ai-voice-status" class="muted"></span></div></form><div id="ai-answer" class="ai-answer" aria-live="polite">${t('Sign in and choose a live workspace to receive real trip data.','वास्तविक ट्रिप डेटा पाने के लिए साइन इन करें और लाइव वर्कस्पेस खोलें।')}</div><div class="web-panel eta-sim-panel"><span class="overline">${t('ETA PREDICTION SIMULATOR','ETA अनुमान सिमुलेटर')}</span><h3>${t('Rule-based ETA calculation','नियम-आधारित ETA गणना')}</h3><p class="muted">ETA = (Remaining Distance / Estimated Speed) × 60 + Expected Delay</p><div class="eta-sim-grid"><div><label for="sim-dist">${t('Remaining distance (km)','शेष दूरी (किमी)')}</label><input class="field" id="sim-dist" type="number" min="0" max="500" step="0.5" value="8"></div><div><label for="sim-speed">${t('Average bus speed (km/h)','औसत बस गति (किमी/घंटा)')}</label><input class="field" id="sim-speed" type="number" min="5" max="120" step="1" value="30"></div><div><label for="sim-delay">${t('Expected delay (min)','अपेक्षित देरी (मिनट)')}</label><input class="field" id="sim-delay" type="number" min="0" max="180" step="1" value="4"></div></div><div class="eta-sim-output" id="eta-sim-output"></div><button class="subtle" type="button" id="eta-sim-reset">${t('Reset simulation','रीसेट करें')}</button></div></section>`;
 const answer=document.querySelector('#ai-answer');
 const voiceStatus=document.querySelector('#ai-voice-status');
 const updateEtaSim=()=>{
  const d=Math.max(0,Number(document.querySelector('#sim-dist').value)||0);
  const s=Math.max(5,Math.min(120,Number(document.querySelector('#sim-speed').value)||30));
  const del=Math.max(0,Number(document.querySelector('#sim-delay').value)||0);
  const travel=(d/s)*60;
  const total=travel+del;
  document.querySelector('#eta-sim-output').innerHTML=`<strong>${total.toFixed(1)} min</strong> <span>(${t('Travel time','यात्रा समय')}: ${travel.toFixed(1)} min + ${del} min ${t('expected delay','अपेक्षित देरी')})</span>`;
 };
 ['#sim-dist','#sim-speed','#sim-delay'].forEach(sel=>document.querySelector(sel).oninput=updateEtaSim);
 document.querySelector('#eta-sim-reset').onclick=()=>{document.querySelector('#sim-dist').value='8';document.querySelector('#sim-speed').value='30';document.querySelector('#sim-delay').value='4';updateEtaSim();};
 updateEtaSim();
 document.querySelector('#ai-voice-toggle').onclick=()=>{
  aiSpeechEnabled=!aiSpeechEnabled;
  document.querySelector('#ai-voice-toggle').textContent=aiSpeechEnabled?t('Voice output: ON','आवाज़ आउटपुट: चालू'):t('Voice output: OFF','आवाज़ आउटपुट: बंद');
  if(!aiSpeechEnabled&&'speechSynthesis' in window)window.speechSynthesis.cancel();
 };
 document.querySelector('#ai-speak-last').onclick=()=>{
  if(!aiLastReply){voiceStatus.textContent=t('Ask a question first.','पहले कोई सवाल पूछें।');return;}
  if(!('speechSynthesis' in window)){voiceStatus.textContent=t('Speech output not supported in this browser.','इस ब्राउज़र में स्पीच आउटपुट उपलब्ध नहीं है।');return;}
  speakAssistantText(aiLastReply);
 };
 document.querySelector('#ai-voice-in').onclick=()=>{
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){voiceStatus.textContent=t('Voice input is not supported in this browser.','इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है।');return;}
  const rec=new SR();
  rec.lang=language==='hi'?'hi-IN':'en-IN';
  rec.interimResults=false;
  voiceStatus.textContent=t('Listening…','सुन रहे हैं…');
  rec.onresult=ev=>{
   const transcript=ev.results?.[0]?.[0]?.transcript||'';
   document.querySelector('#ai-query').value=transcript;
   voiceStatus.textContent='';
   if(transcript)ask(transcript);
  };
  rec.onerror=()=>{voiceStatus.textContent=t('Could not capture voice. Please type instead.','आवाज़ नहीं मिली। कृपया लिखकर पूछें।');};
  rec.start();
 };
 const fallbackDirectQuery=async(value)=>{
  const [buses,trips,locations]=await Promise.all([
   BD.request('/rest/v1/buses?select=id,plate,route,status,route_stops&status=eq.active'),
   BD.request('/rest/v1/trips?select=id,bus_id,next_stop,next_arrival_at,delay_minutes,status,status_updated_at&status=eq.running'),
   BD.request('/rest/v1/locations?select=trip_id,latitude,longitude,speed_kmph,updated_at,source&order=updated_at.desc')
  ]);
  const lower=value.toLowerCase();
  const running=trips||[];
  if(/fare|किराय|sasti|cheapest/.test(lower))return t('Fare information is not stored in the authorized trip response.','किराया जानकारी अधिकृत ट्रिप प्रतिक्रिया में उपलब्ध नहीं है।');
  if(/route|rout|available|route status/.test(lower)){return t('Active bus routes from the backend:','बैकेंड से सक्रिय बस रूट:')+'<br>'+((buses||[]).slice(0,8).map(b=>`<b>${escapeHtml(b.plate)}</b> — ${escapeHtml(b.route)}`).join('<br>')||t('No active bus data returned.','कोई सक्रिय बस डेटा नहीं मिला।'));}
  if(running.length===0)return t('There is no currently running trip in the authorized backend.','अधिकृत बैकेंड में कोई चलती हुई ट्रिप नहीं मिली।');
  return running.slice(0,5).map(trip=>{
   const bus=(buses||[]).find(item=>item.id===trip.bus_id);
   const loc=(locations||[]).find(item=>item.trip_id===trip.id);
   const stop=trip.next_stop?t('Next stop','अगला स्टॉप')+': '+escapeHtml(trip.next_stop):t('Next stop unavailable','अगला स्टॉप उपलब्ध नहीं');
   let eta=trip.next_arrival_at?new Date(trip.next_arrival_at).toLocaleString(language==='en'?'en-IN':'hi-IN'):t('Arrival time unavailable','आगमन समय उपलब्ध नहीं');
   if(!trip.next_arrival_at&&loc&&trip.next_stop&&Array.isArray(bus?.route_stops)){
    const st=bus.route_stops.find(s=>s&&typeof s.lat==='number'&&typeof s.lng==='number'&&String(s.name||'').toLowerCase().trim()===String(trip.next_stop).toLowerCase().trim());
    if(st){
     const r=Math.PI/180,dLat=(st.lat-loc.latitude)*r,dLon=(st.lng-loc.longitude)*r;
     const a=Math.sin(dLat/2)**2+Math.cos(loc.latitude*r)*Math.cos(st.lat*r)*Math.sin(dLon/2)**2;
     const km=6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)));
     const spd=Math.max(5,Number(loc.speed_kmph??loc.speed_kmh)||25);
     const estMin=Math.round((km/spd)*60+(Number(trip.delay_minutes)||0));
     eta=`~${estMin} min (${t('estimated','अनुमानित')})`;
    }
   }
   const position=loc&&Date.now()-new Date(loc.updated_at).getTime()<=120000?t('Live position available','लाइव लोकेशन उपलब्ध'):(loc?t('Last known position','अंतिम ज्ञात लोकेशन'):t('Position unavailable','लोकेशन उपलब्ध नहीं'));
   return `<b>${escapeHtml(bus?.plate||t('Assigned bus','निर्धारित बस'))}</b> — ${escapeHtml(bus?.route||t('Route unavailable','रूट उपलब्ध नहीं'))}<br>${stop}<br>${t('ETA','ETA')}: ${escapeHtml(eta)} · ${position}<br>${t('Backend delay','बैकेंड विलंब')}: ${Number.isFinite(trip.delay_minutes)?trip.delay_minutes:t('unavailable','उपलब्ध नहीं')}`;
  }).join('<hr>');
 };
 const ask=async(q)=>{
  const value=String(q||'').trim();
  if(!value)return;
  answer.innerHTML=`<span class="ai-loading">${t('Checking authorized trip data…','अधिकृत ट्रिप डेटा देखा जा रहा है…')}</span>`;
  if(!window.BD?.session){
   const msg=t('Live trip information requires sign-in. No location or ETA has been invented.','लाइव ट्रिप जानकारी के लिए साइन इन ज़रूरी है। कोई लोकेशन या ETA नहीं बनाया गया।');
   answer.innerHTML=msg;aiLastReply=msg;return;
  }
  try{
   const res=await fetch(BD.url+'/functions/v1/ai-assistant',{
    method:'POST',
    headers:{apikey:BD.key,Authorization:'Bearer '+BD.session.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({query:value,language})
   });
   const data=await res.json().catch(()=>null);
   if(res.ok&&data?.ok&&data.reply){
    const providerLabel=data.provider||data.powered_by||'backend';
    const toolLabel=data.tool_used||data.intent||'scoped';
    const safeReply=escapeHtml(data.reply).replace(/\n/g,'<br>');
    answer.innerHTML=`<div class="ai-meta">${escapeHtml(providerLabel)} · ${escapeHtml(toolLabel)}</div>${safeReply}`;
    aiLastReply=data.reply;
    if(aiSpeechEnabled)speakAssistantText(aiLastReply);
    return;
   }
  }catch{}
  try{
   const html=await fallbackDirectQuery(value);
   answer.innerHTML=html;
   aiLastReply=answer.textContent;
   if(aiSpeechEnabled)speakAssistantText(aiLastReply);
  }catch(err){answer.innerHTML=t('The assistant could not retrieve authorized backend data: ','अधिकृत बैकेंड डेटा प्राप्त नहीं हुआ: ')+escapeHtml(err.message);}
 };
 document.querySelector('#ai-form').onsubmit=e=>{e.preventDefault();ask(document.querySelector('#ai-query').value);};
 content.querySelectorAll('[data-ai-q]').forEach(button=>button.onclick=()=>{document.querySelector('#ai-query').value=button.dataset.aiQ;ask(button.dataset.aiQ);});
 }
 if(page==='smart'){
 const offlineCacheKey='busdekho-offline-cache';
 const alarmStorageKey='bd-destination-alarm';
 let cachedSnapshot=null;
 let savedAlarm=null;
 try{cachedSnapshot=JSON.parse(localStorage.getItem(offlineCacheKey)||'null');}catch{}
 try{savedAlarm=JSON.parse(localStorage.getItem(alarmStorageKey)||'null');}catch{}
 const shareParam=new URLSearchParams(location.search).get('share');
 content.innerHTML=`<section class="smart-page"><span class="overline">${t('PASSENGER CONVENIENCE','यात्री सुविधाएं')}</span><h2>${t('Smart travel tools','स्मार्ट यात्रा टूल्स')}</h2><p class="muted">${t('Destination alarms, expiring live journey sharing, CO2 carbon savings, nearby essential services, Lost & Found, and offline route caching.','डेस्टिनेशन अलार्म, एक्सपायर होने वाला जर्नी शेयरिंग लिंक, कार्बन बचत, नज़दीकी आवश्यक सेवाएं, खोया-पाया और ऑफ़लाइन रूट कैश।')}</p><div class="smart-tools-grid"><article class="web-panel"><h3>${t('Destination alarm','मंज़िल अलार्म')}</h3><form id="alarm-form"><label for="alarm-stop">${t('Target stop','मंज़िल स्टॉप')}</label><input class="field" id="alarm-stop" required placeholder="Central Station" value="${escapeHtml(savedAlarm?.stopName||'')}"><label for="alarm-dist">${t('Alert before (meters)','कितने मीटर पहले अलर्ट')}</label><input class="field" id="alarm-dist" type="number" min="100" max="50000" value="${savedAlarm?.remindKm?Math.round(savedAlarm.remindKm*1000):500}"><div class="ai-voice-bar"><button class="primary" type="submit">${t('Save destination alarm','अलार्म सेव करें')}</button><button class="subtle" type="button" id="alarm-clear" ${savedAlarm?.active?'':'hidden'}>${t('Clear','हटाएं')}</button></div></form><p id="alarm-status" class="status" role="status">${savedAlarm?.active?`${t('Active alarm','सक्रिय अलार्म')}: ${escapeHtml(savedAlarm.stopName)}`:''}</p></article><article class="web-panel"><h3>${t('Live journey sharing','लाइव सफर शेयरिंग')}</h3><p class="muted">${t('Creates an expiring share link for your active trip.','आपकी चलती ट्रिप के लिए समय-सीमित शेयर लिंक बनाता है।')}</p><form id="share-form"><label for="share-mins">${t('Link expiry (minutes)','लिंक वैधता (मिनट)')}</label><select class="field" id="share-mins"><option value="30">30 min</option><option value="60" selected>60 min</option><option value="180">180 min</option></select><button class="primary" type="submit">${t('Create expiring share link','शेयर लिंक बनाएं')}</button></form><p id="share-status" class="status" role="status"></p>${shareParam?`<div id="shared-trip-box" class="ai-answer">${t('Checking shared journey link…','शेयर किया गया सफर देखा जा रहा है…')}</div>`:''}</article><article class="web-panel"><h3>${t('Carbon tracker','कार्बन ट्रैकर')}</h3><form id="carbon-form"><label for="carbon-km">${t('Bus journey distance (km)','बस यात्रा दूरी (किमी)')}</label><input class="field" id="carbon-km" type="number" min="0.5" max="1000" step="0.5" value="10"><label for="carbon-mode">${t('Compared with','तुलना करें')}</label><select class="field" id="carbon-mode"><option value="car">${t('Private car','निजी कार')}</option><option value="motorbike">${t('Motorbike','बाइक')}</option></select><button class="primary" type="submit">${t('Calculate CO2 saved','CO2 बचत देखें')}</button></form><p id="carbon-result" class="status"></p></article><article class="web-panel"><h3>${t('Offline route cache','ऑफ़लाइन रूट कैश')}</h3><p class="muted">${navigator.onLine?t('Online — save routes for offline viewing.','ऑनलाइन — ऑफ़लाइन देखने के लिए रूट सेव करें।'):t('Offline mode active — showing locally cached routes.','ऑफ़लाइन मोड — सेव किए गए रूट दिखाए जा रहे हैं।')}</p><button class="primary" id="offline-save" type="button">${t('Cache routes for offline use','ऑफ़लाइन के लिए रूट सेव करें')}</button><p id="offline-status" class="status">${cachedSnapshot?`${t('Last cached','अंतिम सेव')}: ${new Date(cachedSnapshot.savedAt).toLocaleString()} (${cachedSnapshot.routes.length} ${t('routes','रूट')})`:t('No offline cache saved yet.','अभी कोई ऑफ़लाइन कैश सेव नहीं है।')}</p></article><article class="web-panel"><h3>${t('Nearby hospitals & bus stops','नज़दीकी अस्पताल और बस स्टॉप')}</h3><p class="muted">${t('Find essential services within 5 km via OpenStreetMap.','OpenStreetMap से 5 किमी के भीतर आवश्यक सेवाएं खोजें।')}</p><button class="primary" id="web-nearby-btn" type="button">${t('Find nearby services','नज़दीकी सेवाएं खोजें')}</button><div id="web-nearby-list" class="lf-list" aria-live="polite"></div></article></div><article class="web-panel lost-found-panel"><h3>${t('Lost & Found','खोया-पाया')}</h3><form id="lf-form" class="lf-grid"><div><label for="lf-type">${t('Report type','रिपोर्ट प्रकार')}</label><select class="field" id="lf-type"><option value="lost">${t('Lost item','सामान खोया')}</option><option value="found">${t('Found item','सामान मिला')}</option></select></div><div><label for="lf-item">${t('Item name','सामान का नाम')}</label><input class="field" id="lf-item" required minlength="2" placeholder="Black backpack"></div><div><label for="lf-route">${t('Bus / plate','बस नंबर / प्लेट')}</label><input class="field" id="lf-route" placeholder="Route 522"></div><div><label for="lf-desc">${t('Details (min 10 chars total)','विवरण (कम से कम 10 अक्षर)')}</label><input class="field" id="lf-desc" placeholder="${t('Seat area, color, or time','सीट, रंग या समय')}"></div><button class="primary" type="submit">${t('Submit report','रिपोर्ट सबमिट करें')}</button></form><p id="lf-status" class="status" role="status"></p><div id="lf-list" class="lf-list"></div></article></section>`;
 document.querySelector('#alarm-form').onsubmit=async e=>{
  e.preventDefault();
  const status=document.querySelector('#alarm-status');
  const stop_name=document.querySelector('#alarm-stop').value.trim();
  const remind_distance_m=Number(document.querySelector('#alarm-dist').value)||500;
  if(!stop_name)return;
  const alarmRecord={stopName:stop_name,remindKm:Math.round((remind_distance_m/1000)*100)/100,remindMin:5,active:true,triggered:false,createdAt:new Date().toISOString()};
  try{localStorage.setItem(alarmStorageKey,JSON.stringify(alarmRecord));}catch{}
  if(typeof Notification!=='undefined'&&Notification.permission==='default'){try{await Notification.requestPermission();}catch{}}
  if(window.BD?.session){BD.insert('destination_alarms',{user_id:BD.session.user.id,stop_name,remind_distance_m,active:true}).catch(()=>{});}
  document.querySelector('#alarm-clear').hidden=false;
  status.textContent=t('Destination alarm saved for ','अलार्म सेव हुआ: ')+stop_name;
 };
 document.querySelector('#alarm-clear').onclick=()=>{
  try{localStorage.removeItem(alarmStorageKey);}catch{}
  document.querySelector('#alarm-clear').hidden=true;
  document.querySelector('#alarm-status').textContent=t('Destination alarm cleared.','अलार्म हटाया गया।');
 };
 document.querySelector('#share-form').onsubmit=async e=>{
  e.preventDefault();
  const status=document.querySelector('#share-status');
  if(!window.BD?.session){status.textContent=t('Sign in to create an expiring share link for your running trip.','चलती ट्रिप का शेयर लिंक बनाने के लिए साइन इन करें।');return;}
  try{
   const trips=await BD.request('/rest/v1/trips?select=id,bus_id,next_stop&status=eq.running&limit=1');
   if(!trips?.length){status.textContent=t('No active running trip found to share.','शेयर करने के लिए कोई चलती ट्रिप नहीं मिली।');return;}
   const trip=trips[0];
   const busesRes=await BD.request('/rest/v1/buses?select=id,plate,route&id=eq.'+encodeURIComponent(trip.bus_id)+'&limit=1').catch(()=>[]);
   const bus=busesRes?.[0];
   const mins=Number(document.querySelector('#share-mins').value)||60;
   const expiresAt=new Date(Date.now()+mins*60000).toISOString();
   const rows=await BD.insert('journey_shares',{user_id:BD.session.user.id,bus_plate:bus?.plate||'Active Bus',bus_route:bus?.route||null,expires_at:expiresAt,active:true,last_known_stop:trip.next_stop||null});
   const shareId=rows?.[0]?.id;
   if(!shareId)throw new Error('Could not create share record');
   const shareUrl=location.origin+location.pathname+'?share='+encodeURIComponent(shareId);
   status.innerHTML=`${t('Share link (expires in','शेयर लिंक (वैधता')} ${mins} min): <a href="${escapeHtml(shareUrl)}">${escapeHtml(shareUrl)}</a>`;
  }catch(err){status.textContent=err.message;}
 };
 if(shareParam){
  const box=document.querySelector('#shared-trip-box');
  const isUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(shareParam);
  if(isUuid){
   BD.request('/rest/v1/journey_shares?select=id,bus_plate,bus_route,expires_at,active,last_known_stop,eta_minutes&id=eq.'+encodeURIComponent(shareParam)+'&active=eq.true&limit=1')
    .then(rows=>{
     const d=rows?.[0];
     if(!d||Date.parse(d.expires_at)<=Date.now()){box.textContent=t('Shared journey expired or invalid.','शेयर लिंक समाप्त या अमान्य है।');return;}
     box.innerHTML=`<b>${escapeHtml(d.bus_plate||'Bus')}</b> — ${escapeHtml(d.bus_route||'')}<br>${t('Next stop','अगला स्टॉप')}: ${escapeHtml(d.last_known_stop||t('unavailable','उपलब्ध नहीं'))}<br>${t('Expires','समाप्ति')}: ${new Date(d.expires_at).toLocaleString()}`;
    })
    .catch(()=>{box.textContent=t('Could not verify share link right now.','शेयर लिंक अभी सत्यापित नहीं हो सका।');});
  }else{
   fetch(BD.url+'/functions/v1/ai-assistant',{
    method:'POST',
    headers:{apikey:BD.key,'Content-Type':'application/json'},
    body:JSON.stringify({action:'resolve_share',share_token:shareParam})
   }).then(r=>r.json()).then(d=>{
    if(!d?.ok){box.textContent=d?.error||t('Shared journey expired or invalid.','शेयर लिंक समाप्त या अमान्य है।');return;}
    box.innerHTML=`<b>${escapeHtml(d.plate||'Bus')}</b> — ${escapeHtml(d.route||'')}<br>${t('Next stop','अगला स्टॉप')}: ${escapeHtml(d.next_stop||t('unavailable','उपलब्ध नहीं'))}<br>${t('Expires','समाप्ति')}: ${new Date(d.expires_at).toLocaleString()}`;
   }).catch(()=>{box.textContent=t('Could not verify share link right now.','शेयर लिंक अभी सत्यापित नहीं हो सका।');});
  }
 }
 document.querySelector('#web-nearby-btn').onclick=()=>{
  const btn=document.querySelector('#web-nearby-btn');
  const list=document.querySelector('#web-nearby-list');
  if(!navigator.geolocation){list.innerHTML=`<p class="muted">${t('Geolocation is not supported in this browser.','इस ब्राउज़र में लोकेशन सुविधा उपलब्ध नहीं है।')}</p>`;return;}
  btn.disabled=true;
  list.innerHTML=`<p class="muted">${t('Finding nearby essential services…','नज़दीकी सेवाएं खोजी जा रही हैं…')}</p>`;
  navigator.geolocation.getCurrentPosition(async pos=>{
   try{
    const {latitude:lat,longitude:lng}=pos.coords;
    const q=`[out:json][timeout:6];(node["highway"="bus_stop"](around:3000,${lat},${lng});node["amenity"~"hospital|pharmacy|police"](around:5000,${lat},${lng}););out center 8;`;
    const res=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'data='+encodeURIComponent(q)});
    if(!res.ok)throw new Error('OSM unavailable');
    const json=await res.json();
    const els=Array.isArray(json?.elements)?json.elements:[];
    list.innerHTML=els.slice(0,6).map(el=>{
     const tg=el.tags||{};
     const label=tg.name||tg.amenity||tg.highway||'Service';
     const kind=tg.highway==='bus_stop'?'Bus Stop':tg.amenity||'Facility';
     return `<div class="lf-row"><b>${escapeHtml(label)}</b> · <small>${escapeHtml(kind)}</small></div>`;
    }).join('')||`<p class="muted">${t('No nearby stops or hospitals returned within 5 km.','5 किमी में कोई सेवा नहीं मिली।')}</p>`;
   }catch{
    list.innerHTML=`<p class="muted">${t('Could not load OpenStreetMap services right now.','OpenStreetMap सेवाएं अभी लोड नहीं हो सकीं।')}</p>`;
   }finally{btn.disabled=false;}
  },()=>{
   btn.disabled=false;
   list.innerHTML=`<p class="muted">${t('Location permission is needed to find nearby services.','नज़दीकी सेवाएं खोजने के लिए लोकेशन अनुमति दें।')}</p>`;
  },{timeout:8000});
 };
 const calcCarbon=()=>{
  const km=Math.max(0,Number(document.querySelector('#carbon-km').value)||0);
  const mode=document.querySelector('#carbon-mode').value;
  const base=mode==='car'?0.171:0.103;
  const saved=Math.max(0,(base-0.055)*km);
  document.querySelector('#carbon-result').textContent=`${t('Estimated CO2 saved','अनुमानित CO2 बचत')}: ${saved.toFixed(2)} kg`;
 };
 document.querySelector('#carbon-form').onsubmit=e=>{e.preventDefault();calcCarbon();};
 calcCarbon();
 document.querySelector('#offline-save').onclick=()=>{
  const payload={savedAt:new Date().toISOString(),routes:buses.map((b,i)=>({number:b.number,stops:b.stops,fare:busDetails[i].fare,duration:busDetails[i].duration}))};
  try{localStorage.setItem(offlineCacheKey,JSON.stringify(payload));document.querySelector('#offline-status').textContent=`${t('Cached','सेव हुआ')}: ${payload.routes.length} ${t('routes saved offline.','रूट ऑफ़लाइन सेव हो गए।')}`;}
  catch{document.querySelector('#offline-status').textContent=t('Browser storage unavailable.','ब्राउज़र स्टोरेज उपलब्ध नहीं है।');}
 };
 const loadLostFound=async()=>{
  const listEl=document.querySelector('#lf-list');
  if(!window.BD?.session){listEl.innerHTML=`<p class="muted">${t('Sign in to view or submit Lost & Found reports.','खोया-पाया रिपोर्ट देखने या दर्ज करने के लिए साइन इन करें।')}</p>`;return;}
  try{
   const rows=await BD.request('/rest/v1/lost_found_reports?select=id,report_type,bus_plate,description,status,created_at&order=created_at.desc&limit=10');
   listEl.innerHTML=(rows||[]).map(r=>`<div class="lf-row"><b>[${escapeHtml(r.report_type.toUpperCase())}] ${escapeHtml(r.bus_plate||'Bus')}</b><br><small>${escapeHtml(r.description||'')} · ${escapeHtml(r.status||'submitted')}</small></div>`).join('')||`<p class="muted">${t('No submitted reports yet.','अभी कोई रिपोर्ट नहीं है।')}</p>`;
  }catch(err){listEl.innerHTML=`<p class="muted">${escapeHtml(err.message)}</p>`;}
 };
 document.querySelector('#lf-form').onsubmit=async e=>{
  e.preventDefault();
  const status=document.querySelector('#lf-status');
  if(!window.BD?.session){status.textContent=t('Sign in to submit a Lost & Found report.','रिपोर्ट दर्ज करने के लिए साइन इन करें।');return;}
  const itemName=document.querySelector('#lf-item').value.trim();
  const details=document.querySelector('#lf-desc').value.trim();
  const description=[itemName,details].filter(Boolean).join(' — ');
  if(description.length<10){status.textContent=t('Please enter at least 10 characters describing the item.','कृपया वस्तु का कम से कम 10 अक्षरों का विवरण दें।');return;}
  try{
   await BD.insert('lost_found_reports',{
    user_id:BD.session.user.id,
    report_type:document.querySelector('#lf-type').value,
    bus_plate:document.querySelector('#lf-route').value.trim()||null,
    description,
    status:'submitted'
   });
   status.textContent=t('Report submitted.','रिपोर्ट दर्ज हो गई।');
   e.target.reset();
   loadLostFound();
  }catch(err){status.textContent=err.message;}
 };
 loadLostFound();
 }
 if(['food','medicare','pass'].includes(page)){
 const configs={
  food:{key:'Food Express',hi:'फूड एक्सप्रेस',body:['Premium location-based food delivery for eligible bus journeys.','यात्रियों के लिए स्थानीय फूड डिलीवरी की भविष्य की सुविधा।'],items:['Restaurant discovery','Menu and cart','Authorized-stop delivery','Secure payment and refunds'],service:'food_express'},
  medicare:{key:'MediCare',hi:'मेडीकेयर',body:['Healthcare essentials and prescription medicine delivery architecture.','स्वास्थ्य सामग्री और पर्ची आधारित दवा डिलीवरी की भविष्य की संरचना।'],items:['Licensed pharmacy discovery','Prescription verification','10 km configurable radius','Healthcare essentials'],service:'medicare'},
  pass:{key:'Digital Bus Pass',hi:'डिजिटल बस पास',body:['Future digital pass design for authorized operator integration.','अधिकृत ऑपरेटर इंटीग्रेशन के लिए भविष्य का डिजिटल पास।'],items:['Daily, weekly and monthly passes','Student pass design','Digital QR and expiry','Operator verification'],service:'digital_bus_pass'}
 };
 const cfg=configs[page];
 let localSubs={};
 try{localSubs=JSON.parse(localStorage.getItem('bd-cs-subscriptions')||'{}');}catch{}
 const alreadySubscribed=Boolean(localSubs[cfg.service]);
 content.innerHTML=`<section class="coming-soon"><div class="coming-hero"><span class="coming-badge">${t('COMING SOON','जल्द आ रहा है')}</span><span class="coming-icon">${page==='food'?'🍴':page==='medicare'?'＋':'QR'}</span><h2>${t(cfg.key,cfg.hi)}</h2><p>${t(cfg.body[0],cfg.body[1])}</p></div><div class="coming-grid">${cfg.items.map(item=>`<article><h3>${t(item,item)}</h3><p>${t('Planned for a future release','भविष्य के रिलीज़ के लिए योजना')}</p></article>`).join('')}</div><div class="web-panel coming-controls"><h3>${t('Notify me','जानकारी दें')}</h3><p>${t('Commercial functionality is disabled. Optional notification subscription uses your authenticated account.','व्यावसायिक कार्यक्षमता बंद है। वैकल्पिक नोटिफ़िकेशन आपके साइन-इन अकाउंट से जुड़ सकता है।')}</p><button class="primary" id="coming-subscribe" ${alreadySubscribed?'disabled':''}>${alreadySubscribed?t('Subscribed for launch updates','लॉन्च अपडेट के लिए सदस्यता सक्रिय'):t('Subscribe for launch updates','लॉन्च अपडेट के लिए सदस्यता लें')}</button><p id="coming-status" class="status" role="status"></p></div></section>`;
 if(window.BD?.session&&!alreadySubscribed){
  BD.request('/rest/v1/cs_subscriptions?select=service_type&user_id=eq.'+encodeURIComponent(BD.session.user.id)+'&service_type=eq.'+encodeURIComponent(cfg.service)).then(rows=>{
   if(rows?.length){
    const btn=document.querySelector('#coming-subscribe');
    if(btn){btn.disabled=true;btn.textContent=t('Subscribed for launch updates','लॉन्च अपडेट के लिए सदस्यता सक्रिय');}
   }
  }).catch(()=>{});
 }
 document.querySelector('#coming-subscribe').onclick=async()=>{
  const status=document.querySelector('#coming-status');
  const btn=document.querySelector('#coming-subscribe');
  if(!window.BD?.session){status.textContent=t('Sign in to save a launch notification preference.','लॉन्च सूचना पसंद सेव करने के लिए साइन इन करें।');return;}
  try{
   await BD.upsert('cs_subscriptions?on_conflict=user_id,service_type',{user_id:BD.session.user.id,service_type:cfg.service});
   localSubs[cfg.service]=new Date().toISOString();
   try{localStorage.setItem('bd-cs-subscriptions',JSON.stringify(localSubs));}catch{}
   btn.disabled=true;
   btn.textContent=t('Subscribed for launch updates','लॉन्च अपडेट के लिए सदस्यता सक्रिय');
   status.textContent=t('Launch update preference saved.','लॉन्च अपडेट पसंद सेव हो गई।');
  }
  catch(err){status.textContent=t('Could not save preference: ','पसंद सेव नहीं हुई: ')+err.message;}
 };
 }
 if(page==='directory'){
 content.innerHTML=`<span class="overline">${t('BROWSE & DISCOVER','खोजें और जानें')}</span><h2>${t('One city. Many possibilities.','एक शहर। कई रास्ते।')}</h2><p class="muted">${t('Search this sample network by route number or stop. All timings and fares are illustrative.','इस डेमो नेटवर्क में बस नंबर या स्टॉप खोजें। समय और किराए उदाहरण हैं।')}</p><div class="directory-tools"><div><label for="directory-search">${t('Bus number or stop','बस नंबर या स्टॉप')}</label><input class="field" id="directory-search" placeholder="522, Saket, Airport…" value="${escapeHtml(directoryQuery)}"></div><div><label for="directory-sort">${t('Sort routes','रूट क्रम')}</label><select class="field" id="directory-sort"><option value="eta">${t('Soonest arrival','जल्दी आने वाली')}</option><option value="fare">${t('Lowest fare','कम किराया')}</option><option value="duration">${t('Shortest journey','कम समय')}</option></select></div></div><div class="web-table-wrap"><table class="web-table"><caption>${t('Sample bus network','डेमो बस नेटवर्क')}</caption><thead><tr>${['Bus','Route','Arrival','Duration','Fare',''].map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody id="directory-rows">${directoryRows()}</tbody></table></div>`;
 document.querySelector('#directory-sort').value=directorySort;document.querySelector('#directory-search').oninput=e=>{directoryQuery=e.target.value;document.querySelector('#directory-rows').innerHTML=directoryRows();};document.querySelector('#directory-sort').onchange=e=>{directorySort=e.target.value;document.querySelector('#directory-rows').innerHTML=directoryRows();};
 }
 if(page==='budget'){
 content.innerHTML=`<span class="overline">${t('PLAN AHEAD','पहले से योजना')}</span><h2>${t('Your monthly commute, calculated.','आपके मासिक सफर का खर्च।')}</h2><p class="muted">${t('Use your actual fare or choose a sample route. Estimate only; no payment is taken.','असली किराया भरें या डेमो रूट चुनें। यह अनुमान है; भुगतान नहीं लिया जाएगा।')}</p><div class="budget-layout"><form id="budget-form" class="web-panel"><label for="budget-route">${t('Sample route (optional)','डेमो रूट (वैकल्पिक)')}</label><select class="field" id="budget-route"><option value="">${t('Enter my fare','अपना किराया भरें')}</option>${buses.map((b,i)=>`<option value="${i}">${b.number} · ${text(b.name)}</option>`).join('')}</select><label for="budget-fare">${t('One-way fare (₹)','एक तरफ का किराया (₹)')}</label><input class="field" id="budget-fare" type="number" min="0" max="10000" step="0.5" value="25" required><label for="budget-days">${t('Travel days per month','महीने में यात्रा के दिन')}</label><input class="field" id="budget-days" type="number" min="1" max="31" value="22" required><label for="budget-rides">${t('Rides per day','प्रतिदिन यात्राएं')}</label><select class="field" id="budget-rides"><option value="2">${t('2 · Return commute','2 · आना-जाना')}</option><option value="1">${t('1 · One way','1 · एक तरफ')}</option><option value="4">4</option></select><button class="primary">${t('Calculate estimate','अनुमान निकालें')}</button></form><div class="budget-result" id="budget-result" aria-live="polite"></div></div>`;
 const calc=()=>{const fare=Number(document.querySelector('#budget-fare').value),days=Number(document.querySelector('#budget-days').value),rides=Number(document.querySelector('#budget-rides').value);document.querySelector('#budget-result').innerHTML=`<span>${t('ESTIMATED MONTHLY COST','अनुमानित मासिक खर्च')}</span><strong>₹${(fare*days*rides).toLocaleString('en-IN')}</strong><p>${days} ${t('days','दिन')} × ${rides} ${t('rides','यात्राएं')} × ₹${fare}</p><hr><p>${t('Daily estimate','दैनिक अनुमान')}: ₹${fare*rides}</p><p>${t('Excludes transfers, changing fares and extra journeys.','बस बदलने, किराया बदलने और अतिरिक्त यात्राओं का खर्च शामिल नहीं है।')}</p>`;};document.querySelector('#budget-form').onsubmit=e=>{e.preventDefault();calc();};document.querySelector('#budget-route').onchange=e=>{if(e.target.value!=='')document.querySelector('#budget-fare').value=busDetails[Number(e.target.value)].fare;};calc();
 }
 if(page==='tracking')content.insertAdjacentHTML('beforeend',`<section class="web-panel calendar-panel"><h3>${t('Plan a day for this route','इस रूट के लिए दिन चुनें')}</h3><p>${t('Export a calendar reminder. This does not reserve a bus or confirm a departure time.','कैलेंडर रिमाइंडर डाउनलोड करें। इससे बस बुक या प्रस्थान समय कन्फर्म नहीं होता।')}</p><form id="calendar-form"><label for="trip-date">${t('Your planned departure','आपका तय प्रस्थान')}</label><input class="field" id="trip-date" type="datetime-local" required><button class="primary">${t('Download calendar reminder','कैलेंडर रिमाइंडर डाउनलोड')}</button></form></section>`);
 if(page==='tracking')document.querySelector('#calendar-form').onsubmit=e=>{e.preventDefault();const start=new Date(document.querySelector('#trip-date').value);if(start<=new Date()){toast(t('Choose a future date and time.','आने वाले समय की तारीख चुनें।'));return;}const end=new Date(start.getTime()+busDetails[selectedBus].duration*60000);const stamp=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');const bus=buses[selectedBus];const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//BusDekho//Journey Planner//EN','BEGIN:VEVENT','UID:'+crypto.randomUUID()+'@busdekho','DTSTAMP:'+stamp(new Date()),'DTSTART:'+stamp(start),'DTEND:'+stamp(end),'SUMMARY:BusDekho planned journey - '+bus.number,'DESCRIPTION:Personal reminder only. Demo route; confirm the real operator timetable.','END:VEVENT','END:VCALENDAR'].join('\r\n');const url=URL.createObjectURL(new Blob([ics],{type:'text/calendar;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='BusDekho-journey.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(t('Calendar file downloaded','कैलेंडर फ़ाइल डाउनलोड हुई'));};
 if(page==='privacy')content.innerHTML=`<div class="web-panel"><h2>${t('Your data, explained.','आपके डेटा की जानकारी।')}</h2><p>${t('This is an interactive prototype. Profile preferences, saved routes, demo tickets and wallet activity are stored in this browser on this device. They are not synced to a server.','यह इंटरैक्टिव प्रोटोटाइप है। प्रोफाइल, सेव रूट, डेमो टिकट और वॉलेट गतिविधि इसी डिवाइस के ब्राउज़र में सेव होते हैं। सर्वर से सिंक नहीं होते।')}</p><p>${t('The mobile sign-in uses demo code 123456. It does not verify your identity or send SMS. No real money is collected. Maps and bus positions are illustrative.','मोबाइल लॉगिन का डेमो कोड 123456 है। यह पहचान वेरिफाई या SMS नहीं भेजता। असली भुगतान नहीं होता। मैप और बस लोकेशन उदाहरण हैं।')}</p><p>${t('The app and website share locally saved preferences when opened in the same browser on this domain. Different devices keep separate data.','इस डोमेन पर ऐप और वेबसाइट एक ब्राउज़र में सेव पसंद साझा करते हैं। अलग डिवाइस का डेटा अलग रहता है।')}</p></div>`;
 // Remove decorative arrow glyphs from action labels while preserving route direction text.
 content.querySelectorAll('button').forEach(b=>{for(const n of b.childNodes)if(n.nodeType===3)n.textContent=n.textContent.replace(/[↗→]/g,'').trim();});
};
const websiteShellRender=render;
const sidebarCompactQuery=window.matchMedia('(max-width:1100px)');
sidebarCompactQuery.addEventListener('change',()=>{
 const menu=document.querySelector('#web-sidebar .web-sidebar-menu');
 if(menu)menu.open=!sidebarCompactQuery.matches;
});
render=function(){
 websiteShellRender();
 const links=document.querySelector('#web-sidebar .side-links');
 if(links&&!links.closest('.web-sidebar-menu')){
  const menu=document.createElement('details');
  menu.className='web-sidebar-menu';
  menu.open=!sidebarCompactQuery.matches;
  const summary=document.createElement('summary');
  summary.textContent='Menu';
  links.before(menu);
  menu.append(summary,links);
 }
 const findBus=document.querySelector('.web-hero .hero-actions .primary');
 if(findBus){
  findBus.textContent=t('Find my bus','मेरी बस खोजें');
  findBus.dataset.go='home';
 }
};
page=new URLSearchParams(location.search).has('share')?'smart':'landing';render();
