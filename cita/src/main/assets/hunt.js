(function(cfg){try{
  var T=(document.body&&document.body.innerText)||'';
  var vis=function(e){var s=getComputedStyle(e);return s.display!=='none'&&s.visibility!=='hidden'&&(e.offsetParent!==null||s.position==='fixed')&&!e.disabled;};
  var lab=function(e){return ((e.value&&e.tagName==='INPUT')?e.value:(e.innerText||e.textContent||e.title||'')).replace(/\s+/g,' ').trim();};
  var btns=function(){return [].slice.call(document.querySelectorAll('input[type=button],input[type=submit],button,a')).filter(vis);};
  var INFO=/m[aá]s informaci|qu[eé] es|c[oó]mo (funciona|registrar)|ayuda|descarg/i;
  var click=function(re,not){var c=btns().filter(function(e){var l=lab(e);return re.test(l)&&!(not&&not.test(l))&&!INFO.test(l)&&!/clave_Home|clave\.gob\.es\/clave(\.html)?$/i.test(e.href||'');});
    c.sort(function(a,b){return (a.tagName==='A')-(b.tagName==='A');});var b=c[0];if(b){b.click();return lab(b)+(b.tagName==='A'?' [link]':'')||'ok';}return null;};
  var opt=function(re,selFilter){var ss=[].slice.call(document.querySelectorAll('select')).filter(function(s){return !selFilter||selFilter(s);});
    for(var i=0;i<ss.length;i++){var o=[].slice.call(ss[i].options).find(function(o){return o.value&&re.test(o.text);});
      if(o){ss[i].value=o.value;ss[i].dispatchEvent(new Event('change',{bubbles:true}));return o.text.trim();}}return null;};
  var q=function(sel){var e=document.querySelector(sel);return e&&vis(e)?e:null;};
  var set=function(e,v){if(!e)return false;e.focus();e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));e.blur();return true;};
  var R=function(act,msg){return {act:act,msg:msg||'',url:location.href,title:document.title,rs:document.readyState,text:T.slice(0,700)};};
  window.confirm=function(){return true;};window.alert=function(){};
  if(/requested url was rejected|too many requests|demasiadas (peticiones|solicitudes)|access denied|acceso denegado/i.test(T))return R('blocked');
  if(/redirigiendo|redireccionando|espere,? por favor|cargando\.\.\.|procesando/i.test(T)&&T.length<400)return R('wait',T.trim().slice(0,80));   /* transitional page that moves on by itself */
  var cap=[].slice.call(document.querySelectorAll('iframe')).find(function(f){var s=f.src||'';return vis(f)&&(/recaptcha\/api2\/bframe|hcaptcha/.test(s)||(/recaptcha\/api2\/anchor/.test(s)&&!/size=invisible/.test(s)&&f.offsetHeight>40));})
    ||q('img[src*="captcha" i]')||q('input[name*="captcha" i]');
  if(cap)return R('captcha');
  /* the data form (acEntrada) shows "no hay citas" as a generic notice: ignore it there and go on; trust it only on later pages */
  if(/no hay citas disponibles|en este momento no hay citas/i.test(T)&&!document.querySelector('#txtIdCitado,#citadoForm'))return R('none');
  if(/cita (ha sido )?confirmada|justificante de (la )?cita|n[uú]mero de justificante|su cita ha sido/i.test(T)&&!q('#btnConfirmar'))return R('success',T.slice(0,1500));
  if(/sesi[oó]n (ha )?caducad|tiempo m[aá]ximo de|su sesi[oó]n ha expirado/i.test(T))return R('expired');
  var code=q('input[id*="odigo" i]')||q('input[name*="odigo" i]')||q('input[id*="verifica" i]')||q('input[name*="sms" i]');
  if(code&&/c[oó]digo|sms|verificaci/i.test(T)){if(cfg.code){set(code,cfg.code);return R('code_sent',click(/confirmar|aceptar|enviar|siguiente/i));}return R('code');}
  if(/(^|\.)clave\.gob\.es$/.test(location.hostname)&&!/pasarela|se-|idp|login/i.test(location.hostname+location.pathname)&&!document.querySelector('form [type=submit],button[id*="cert" i],a[id*="cert" i]'))return R('wrong','Cl@ve information page');
  if(/clave\.gob\.es/.test(location.hostname)){var c1=click(/dnie|certificado electr/i);if(c1)return R('clave',c1);var c2=click(/^acceder$|continuar/i);if(c2)return R('clave',c2);return R('unknown','clave');}
  var radios=[].slice.call(document.querySelectorAll('input[type=radio]')).filter(function(r){return vis(r)&&(/cita/i.test(r.name+r.id));});
  if(radios.length){if(!cfg.auto)return R('found',radios.map(function(r){return (r.closest('tr,div,label')||r).innerText.replace(/\s+/g,' ').trim();}).slice(0,6).join(' | '));
    radios[0].click();radios[0].checked=true;var lbl=(radios[0].closest('tr,div,label')||radios[0]).innerText.replace(/\s+/g,' ').trim();
    return R('slot',lbl+' → '+(click(/siguiente|aceptar|confirmar/i)||'?'));}
  var conf=q('#btnConfirmar')||btns().find(function(e){return /^confirmar$/i.test(lab(e));});
  if(conf){[].slice.call(document.querySelectorAll('input[type=checkbox]')).filter(vis).forEach(function(c){if(!c.checked)c.click();});conf.click();return R('confirm');}
  var tel=q('#txtTelefonoCitado')||q('input[name*="telefono" i]')||q('input[type=tel]');
  if(tel){set(tel,cfg.phone);var ems=[q('#emailUNO'),q('#emailDOS')].filter(Boolean);
    if(!ems.length)ems=[].slice.call(document.querySelectorAll('input[type=email],input[name*="mail" i]')).filter(vis);
    ems.forEach(function(e){set(e,cfg.email);});return R('contact',click(/siguiente|aceptar|enviar/i));}
  var tgs=[].slice.call(document.querySelectorAll('select[id^="tramiteGrupo"],select[name^="tramiteGrupo"]'));
  if(tgs.length){   /* procedure page (it also has an office list #sede: changing that reloads the page, so leave it on any office) */
    var tre=new RegExp(cfg.tramite,'i'),hit=null,hs=null;
    tgs.forEach(function(s){if(hit)return;var o=[].slice.call(s.options).find(function(o){return o.value&&o.value!=='-1'&&tre.test(o.text);});if(o){hit=o;hs=s;}});
    if(!hit)return R('tramite_none',tgs.map(function(s){return [].slice.call(s.options).map(function(o){return o.text.trim();}).join(' | ');}).join(' || ').slice(0,600));
    if(hs.value!==hit.value){hs.value=hit.value;hs.dispatchEvent(new Event('change',{bubbles:true}));return R('tramite_sel',hit.text.trim());}
    var ac=q('#btnAceptar')||btns().find(function(e){return /^aceptar$/i.test(lab(e));});
    if(ac){ac.click();return R('tramite',hit.text.trim()+' → Aceptar');}
    if(typeof window.envia==='function'){window.envia();return R('tramite',hit.text.trim()+' → envia()');}
    return R('tramite_sel',hit.text.trim()+' (waiting for Aceptar)');}
  var sede=q('#idSede')||[].slice.call(document.querySelectorAll('select')).filter(vis).find(function(s){return /oficina|sede/i.test(s.id+s.name+((s.labels&&s.labels[0]&&s.labels[0].innerText)||''));});
  if(sede){var os=[].slice.call(sede.options).filter(function(o){return o.value&&o.value!=='0'&&!/seleccion/i.test(o.text);});
    var pref=(cfg.offices||'').split(',').map(function(x){return x.trim().toLowerCase();}).filter(Boolean);
    var pick=pref.length?os.find(function(o){return pref.some(function(p){return o.text.toLowerCase().indexOf(p)>=0;});}):os[0];
    if(!pick)return R('office_none',os.map(function(o){return o.text.trim();}).join(' | '));
    sede.value=pick.value;sede.dispatchEvent(new Event('change',{bubbles:true}));return R('office',pick.text.trim()+' → '+(click(/siguiente|aceptar/i)||'?'));}
  var sol=click(/solicitar cita/i);if(sol)return R('request',sol);
  var nie=q('#txtIdCitado')||q('input[name="txtIdCitado"]');
  if(nie){var rn=q('#rdbTipoDocNie');if(rn&&!rn.checked)rn.click();
    var cp=q('#btnCopiar');if(cp&&!nie.value){try{cp.click();}catch(e){}}   /* Cl@ve: copy NIE and name from the certificate holder */
    if(cfg.nie&&!nie.value)set(nie,cfg.nie);var dn=q('#txtDesCitado');if(dn&&cfg.name&&!dn.value)set(dn,cfg.name);
    var y=q('#txtAnnoCitado');if(y)set(y,cfg.year);
    var pais=q('#txtPaisNac');if(pais&&cfg.country){var o=[].slice.call(pais.options).find(function(o){return o.text.trim().toUpperCase()===cfg.country.toUpperCase();})||[].slice.call(pais.options).find(function(o){return o.text.toUpperCase().indexOf(cfg.country.toUpperCase())>=0;});
      if(o){pais.value=o.value;pais.dispatchEvent(new Event('change',{bubbles:true}));try{window.jQuery(pais).selectpicker('refresh');}catch(e){}}}
    /* like a person: fill first, submit a few seconds later, once the site's hidden anti-bot fields are filled */
    if(!cfg.filled)return R('form_fill',(nie.value?'NIE ✓ ':'NIE ✗ ')+(pais&&pais.value!=='0'?'país ✓':'país ✗'));
    var fm=nie.form||document.querySelector('#citadoForm');
    var tok=fm?[].slice.call(fm.querySelectorAll('input[type=hidden]')).filter(function(h){return /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(h.name)&&!h.value;}).length:0;
    if(tok&&(cfg.tokwait||0)<4)return R('form_wait',tok+' hidden field(s) still empty');
    return R('form',click(/aceptar|enviar|siguiente/i)+(tok?' (hidden fields still empty)':''));}
  var tr=opt(new RegExp(cfg.tramite,'i'));if(tr)return R('tramite',tr+' → '+(click(/aceptar/i)||'?'));
  var pv=opt(new RegExp('^\\s*'+cfg.prov+'\\s*$','i'));if(pv)return R('province',pv+' → '+(click(/aceptar/i)||'?'));
  var bClave=document.querySelector('#btnAccesoClave'),bSin=document.querySelector('#btnEntrar');   /* info page (acInfo): the choices are clickable boxes */
  if(cfg.cert?bClave:(bSin||bClave)){var pickB=cfg.cert?bClave:(bSin||bClave);
    if(pickB===bClave&&window.jQuery){window.jQuery(bClave).trigger('click');}else{pickB.click();}
    return R('enter',(pickB===bClave?'Presentación con Cl@ve':'Presentación sin Cl@ve'));}
  if(cfg.cert){var cc=click(/acceder con cl@ve|acceso con cl@ve|con cl@ve|identificarse|certificado/i,/sin cl@ve|sin clave/i)||click(/cl@ve|clave/i,/sin cl@ve|sin clave/i);if(cc)return R('enter',cc);}
  var en=click(/^entrar$|acceder al procedimiento|presentaci[oó]n sin cl@ve|sin cl@ve/i);if(en)return R('enter',en);
  return R('unknown');
}catch(e){return {act:'error',msg:String(e),url:location.href,text:''};}})(__CFG__)