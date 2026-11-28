const websiteRender=render;
const demoLoginPresets={
 user:{email:'passenger.demo@busdekho.example',password:'BusDekho-Passenger-Demo',label:'Passenger'},
 driver:{email:'driver.demo@busdekho.example',password:'BusDekho-Driver-Demo',label:'Driver'},
 owner:{email:'owner.demo@busdekho.example',password:'BusDekho-Owner-Demo',label:'Bus owner'},
 admin:{email:'admin.demo@busdekho.example',password:'BusDekho-Admin-Demo',label:'Admin'}
};
let providerObserver=null;
function syncGoogleOption(root){
 const button=root.querySelector('#google-login');
 if(!button||!root.classList.contains('provider-checked'))return;
 const status=root.querySelector('#google-status');
 if(root.classList.contains('google-enabled')){
  button.disabled=false;
  const enabledLabel='<span class="google-g" aria-hidden="true">G</span>Continue with Google';
  if(button.innerHTML!==enabledLabel)button.innerHTML=enabledLabel;
  button.removeAttribute('aria-describedby');
  return;
 }
 button.disabled=true;
 if(root.classList.contains('provider-error')){
  const errorLabel='<span class="google-g" aria-hidden="true">G</span>Google sign-in unavailable';
  if(button.innerHTML!==errorLabel)button.innerHTML=errorLabel;
  button.setAttribute('aria-describedby','google-status');
  if(status&&status.textContent!==root.dataset.googleErrorMessage)status.textContent=root.dataset.googleErrorMessage;
  return;
 }
 const disabledLabel='<span class="google-g" aria-hidden="true">G</span>Google sign-in not configured';
 if(button.innerHTML!==disabledLabel)button.innerHTML=disabledLabel;
 button.setAttribute('aria-describedby','google-status');
 if(status&&status.textContent!=='Enable Google in Supabase Auth to use this option.')status.textContent='Enable Google in Supabase Auth to use this option.';
}
async function syncRequestedRoleIfNeeded(){
 const wanted=sessionStorage.getItem('bd-requested-role');
 if(!window.BD?.session?.user?.id||!['driver','owner'].includes(wanted)){sessionStorage.removeItem('bd-requested-role');return;}
 try{
  const uid=BD.session.user.id;
  const grants=await BD.table('role_grants?user_id=eq.'+uid);
  const role=BD.session.user.app_metadata?.role==='admin'?'admin':grants[0]?.role||'user';
  if(role==='user'){
   const reqs=await BD.table('role_requests?user_id=eq.'+uid);
   if(!reqs.length)await BD.insert('role_requests',{user_id:uid,requested_role:wanted});
  }
 }catch{}
 finally{sessionStorage.removeItem('bd-requested-role');}
}
render=function(){
 if(page==='welcome'&&window.BD?.session){page='landing';}
 websiteRender();
 const authPage=page==='welcome';
 content.classList.toggle('auth-page',authPage);
 document.body.classList.toggle('auth-view',authPage);
 if(window.BD?.session){syncRequestedRoleIfNeeded();}
 if(!authPage){providerObserver?.disconnect();providerObserver=null;return;}
 content.innerHTML=`<section class="web-auth-screen">
  <div class="web-auth-intro">
   <h2>Your next stop. A better journey.</h2>
   <p>Find buses, save routes, and keep your daily commute organized.</p>
  </div>
  <div class="web-login-layout">
   <div class="web-auth-card-heading">
    <h2>Welcome to BusDekho</h2>
    <p>Sign in to find buses and save your routes.</p>
   </div>
   <div id="live-auth"><p role="status">Loading secure sign in…</p></div>
   <details class="demo-presets">
    <summary>Temporary demo IDs &amp; passwords</summary>
    <p>Fictional values only: they fill the form but are not Supabase accounts. Submitting them will not sign you in or grant a role.</p>
    <div class="demo-presets-grid">
     <button type="button" data-demo-role="user">Passenger</button>
     <button type="button" data-demo-role="driver">Driver</button>
     <button type="button" data-demo-role="owner">Bus owner</button>
     <button type="button" data-demo-role="admin">Admin</button>
    </div>
   </details>
  </div>
 </section>`;
 const authRoot=document.getElementById('live-auth');
  providerObserver?.disconnect();
  providerObserver=new MutationObserver(()=>syncGoogleOption(authRoot));
  providerObserver.observe(authRoot,{childList:true,subtree:true});
 mountAuth(authRoot).then(async()=>{
  const settings=await BD.request('/auth/v1/settings','GET',null,false);
  if(!authRoot.isConnected)return;
   authRoot.classList.add('provider-checked');
   if(settings?.external?.google===true)authRoot.classList.add('google-enabled');
   else authRoot.classList.add('google-disabled');
   syncGoogleOption(authRoot);
  }).catch(error=>{
  if(!authRoot.isConnected)return;
   authRoot.classList.add('provider-checked','provider-error','google-disabled');
  const detail=error instanceof Error?error.message:String(error);
   const message=`Google sign-in availability could not be checked: ${detail}`;
   authRoot.dataset.googleErrorMessage=message;
   syncGoogleOption(authRoot);
   const status=authRoot.querySelector('#google-status')||authRoot.querySelector('#web-auth-status');
   if(status){
    if(status.id!=='google-status')status.textContent=message;
   }else authRoot.innerHTML=`<p class="status compact" role="alert">Unable to load sign in: ${detail}</p>`;
 });
};
document.addEventListener('click',event=>{
  const button=event.target.closest('#google-login');
  const authRoot=button?.closest('#live-auth');
  if(!button||!authRoot?.classList.contains('google-disabled'))return;
  event.preventDefault();
  event.stopImmediatePropagation();
  syncGoogleOption(authRoot);
},true);
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-demo-role]');
  if(!button)return;
  event.preventDefault();
  const preset=demoLoginPresets[button.dataset.demoRole];
  const authRoot=document.getElementById('live-auth');
  if(!preset||!authRoot)return;
  if(!authRoot.querySelector('#web-password'))authRoot.querySelector('#web-method')?.click();
  const roleSelect=authRoot.querySelector('#web-role');
  if(roleSelect&&roleSelect.value!==button.dataset.demoRole){
   roleSelect.value=button.dataset.demoRole;
   roleSelect.dispatchEvent(new Event('change',{bubbles:true}));
  }
  if(authRoot.querySelector('.auth-primary')?.textContent.trim()==='Create account')authRoot.querySelector('#web-switch')?.click();
  const email=authRoot.querySelector('#web-identity');
  const password=authRoot.querySelector('#web-password');
  if(!email||!password){
   const status=authRoot.querySelector('#web-auth-status');
   if(status)status.textContent='Demo presets require email/password sign-in.';
   return;
  }
  email.value=preset.email;
  password.value=preset.password;
  email.dispatchEvent(new Event('input',{bubbles:true}));
  password.dispatchEvent(new Event('input',{bubbles:true}));
  const status=authRoot.querySelector('#web-auth-status');
  if(status)status.textContent=`${preset.label} demo credentials filled. These fictional values cannot sign you in.`;
  email.focus();
});
document.addEventListener('submit',event=>{
  if(event.target.id!=='web-auth-form')return;
  const email=event.target.querySelector('#web-identity')?.value;
  const password=event.target.querySelector('#web-password')?.value;
  const preset=Object.values(demoLoginPresets).find(account=>account.email===email&&account.password===password);
  if(!preset)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const status=event.target.querySelector('#web-auth-status');
  if(status)status.textContent=`${preset.label} demo placeholders are not provisioned accounts. Use a real Supabase account to sign in.`;
},true);
document.addEventListener('click',e=>{
 const button=e.target.closest('.web-signin');
 if(button&&window.BD?.session){
  e.preventDefault();
  e.stopImmediatePropagation();
  location.href='roles.html';
 }
},true);
render();
