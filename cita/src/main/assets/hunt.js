(function(cfg){try{
  var T=(document.body&&document.body.innerText)||'';
  var vis=function(e){var s=getComputedStyle(e);return s.display!=='none'&&s.visibility!=='hidden'&&(e.offsetParent!==null||s.position==='fixed')&&!e.disabled;};
  var lab=function(e){return ((e.value&&e.tagName==='INPUT')?e.value:(e.innerText||e.textContent||e.title||'')).replace(/\s+/g,' ').trim();};
  var btns=function(){return [].slice.call(document.querySelectorAll('input[type=button],input[type=submit],button,a')).filter(vis);};
  var click=function(re,not){var b=btns().find(function(e){var l=lab(e);return re.test(l)&&!(not&&not.test(l));});if(b){b.click();return lab(b)||'ok';}return null;};
  var opt=function(re,selFilter){var ss=[].slice.call(document.querySelectorAll('select')).filter(function(s){return !selFilter||selFilter(s);});
    for(var i=0;i<ss.length;i++){var o=[].slice.call(ss[i].options).find(function(o){return o.value&&re.test(o.text);});
      if(o){ss[i].value=o.value;ss[i].dispatchEvent(new Event('change',{bubbles:true}));return o.text.trim();}}return null;};
  var q=function(sel){var e=document.querySelector(sel);return e&&vis(e)?e:null;};
  var set=function(e,v){if(!e)return false;e.focus();e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));e.blur();return true;};
  var R=function(act,msg){return {act:act,msg:msg||'',url:location.href,title:document.title,text:T.slice(0,700)};};
  window.confirm=function(){return true;};window.alert=function(){};
  if(/requested url was rejected|too many requests|demasiadas (peticiones|solicitudes)|access denied|acceso denegado/i.test(T))return R('blocked');
  var cap=[].slice.call(document.querySelectorAll('iframe')).find(function(f){var s=f.src||'';return vis(f)&&(/recaptcha\/api2\/bframe|hcaptcha/.test(s)||(/recaptcha\/api2\/anchor/.test(s)&&!/size=invisible/.test(s)&&f.offsetHeight>40));})
    ||q('img[src*="captcha" i]')||q('input[name*="captcha" i]');
  if(cap)return R('captcha');
  if(/no hay citas disponibles|en este momento no hay citas/i.test(T))return R('none');
  if(/cita (ha sido )?confirmada|justificante de (la )?cita|n[uú]mero de justificante|su cita ha sido/i.test(T)&&!q('#btnConfirmar'))return R('success',T.slice(0,1500));
  if(/sesi[oó]n (ha )?caducad|tiempo m[aá]ximo de|su sesi[oó]n ha expirado/i.test(T))return R('expired');
  var code=q('input[id*="odigo" i]')||q('input[name*="odigo" i]')||q('input[id*="verifica" i]')||q('input[name*="sms" i]');
  if(code&&/c[oó]digo|sms|verificaci/i.test(T)){if(cfg.code){set(code,cfg.code);return R('code_sent',click(/confirmar|aceptar|enviar|siguiente/i));}return R('code');}
  if(/clave\.gob\.es/.test(location.hostname)){var c1=click(/dnie|certificado electr/i);if(c1)return R('clave',c1);var c2=click(/^acceder$|continuar/i);if(c2)return R('clave',c2);return R('unknown','clave');}
  var radios=[].slice.call(document.querySelectorAll('input[type=radio]')).filter(function(r){return vis(r)&&(/cita/i.test(r.name+r.id));});
  if(radios.length){
    var rows=radios.map(function(r){return {r:r,l:(r.closest('tr,div,label')||r).innerText.replace(/\s+/g,' ').trim()};});
    if(!cfg.autoBook)return R('found',rows.map(function(x){return x.l;}).slice(0,6).join(' | '));
    var maxDays=parseInt(cfg.maxDays||'0',10)||0;
    if(maxDays>0){
      var now=new Date();
      rows=rows.filter(function(x){var m=x.l.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/); if(!m)return true; var y=+m[3]; if(y<100)y+=2000; var d=new Date(y,m[2]-1,m[1]); return (d-now)/(24*3600*1000)<=maxDays;});
      if(!rows.length)return R('none','لا يوجد موعد ضمن الحد الزمني');
    }
    rows[0].r.click();rows[0].r.checked=true;
    return R('slot',rows[0].l+' → '+(click(/siguiente|aceptar|confirmar/i)||'?'));}
  var conf=q('#btnConfirmar')||btns().find(function(e){return /^confirmar$/i.test(lab(e));});
  if(conf){[].slice.call(document.querySelectorAll('input[type=checkbox]')).filter(vis).forEach(function(c){if(!c.checked)c.click();});conf.click();return R('confirm');}
  var tel=q('#txtTelefonoCitado')||q('input[name*="telefono" i]')||q('input[type=tel]');
  if(tel){set(tel,cfg.phone);var ems=[q('#emailUNO'),q('#emailDOS')].filter(Boolean);
    if(!ems.length)ems=[].slice.call(document.querySelectorAll('input[type=email],input[name*="mail" i]')).filter(vis);
    ems.forEach(function(e){set(e,cfg.email);});return R('contact',click(/siguiente|aceptar|enviar/i));}
  var sede=q('#idSede')||[].slice.call(document.querySelectorAll('select')).filter(vis).find(function(s){return /oficina|sede/i.test(s.id+s.name+((s.labels&&s.labels[0]&&s.labels[0].innerText)||''));});
  if(sede){var os=[].slice.call(sede.options).filter(function(o){return o.value&&o.value!=='0'&&!/seleccion/i.test(o.text);});
    var pref=(cfg.offices||'').split(',').map(function(x){return x.trim().toLowerCase();}).filter(Boolean);
    var pick=pref.length?os.find(function(o){return pref.some(function(p){return o.text.toLowerCase().indexOf(p)>=0;});}):os[0];
    if(!pick)return R('office_none',os.map(function(o){return o.text.trim();}).join(' | '));
    sede.value=pick.value;sede.dispatchEvent(new Event('change',{bubbles:true}));return R('office',pick.text.trim()+' → '+(click(/siguiente|aceptar/i)||'?'));}
  var sol=click(/solicitar cita/i);if(sol)return R('request',sol);
  var nie=q('#txtIdCitado')||q('input[name="txtIdCitado"]');
  if(nie){
    var dt=(cfg.docType||'NIE').toUpperCase();
    if(dt==='NIE'){var rn=q('#rdbTipoDocNie');if(rn&&!rn.checked)rn.click();}
    else if(dt==='DNI'){var rd=q('#rdbTipoDocDni')||q('input[id*="Dni" i]');if(rd&&!rd.checked)rd.click();}
    else {var rp=q('#rdbTipoDocPas')||q('input[id*="Pas" i]')||q('input[id*="Pass" i]');if(rp&&!rp.checked)rp.click();}
    set(nie,cfg.idNumber||cfg.nie);set(q('#txtDesCitado'),cfg.fullName||cfg.name);
    var y=q('#txtAnnoCitado');if(y)set(y,cfg.year);
    var pais=q('#txtPaisNac');if(pais&&cfg.nationality){var o=[].slice.call(pais.options).find(function(o){return o.text.trim().toUpperCase()===cfg.nationality.toUpperCase();})||[].slice.call(pais.options).find(function(o){return o.text.toUpperCase().indexOf(cfg.nationality.toUpperCase())>=0;});
      if(o){pais.value=o.value;pais.dispatchEvent(new Event('change',{bubbles:true}));}}
    return R('form',click(/aceptar|enviar|siguiente/i));}
  var tr=opt(new RegExp(cfg.tramite,'i'));if(tr)return R('tramite',tr+' → '+(click(/aceptar/i)||'?'));
  var pv=opt(new RegExp('^\\s*'+cfg.prov+'\\s*$','i'));if(pv)return R('province',pv+' → '+(click(/aceptar/i)||'?'));
  if(cfg.cert){var cc=click(/cl@ve|clave|certificado/i,/sin cl@ve|sin clave/i);if(cc)return R('enter',cc);}
  var en=click(/^entrar$|acceder al procedimiento|presentaci[oó]n sin cl@ve|sin cl@ve/i);if(en)return R('enter',en);
  return R('unknown');
}catch(e){return {act:'error',msg:String(e),url:location.href,text:''};}})(__CFG__)