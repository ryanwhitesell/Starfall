// Credentials live only for the lifetime of this menu.
screens.admin = {
  html: () => `
    <h2>Server admin</h2>
    <form id="adminLogin">
      <div class="row"><label>Server password <input type="password" id="adminPassword" required autocomplete="off" maxlength="256"></label>
      <button type="submit">Sign in</button></div>
    </form>
    <form id="adminConfig" hidden>
      <p id="adminActive" class="dim"></p>
      <div class="row">
        <label>Bind address <input id="adminHost" required placeholder="0.0.0.0"></label>
        <label>Port <input type="number" id="adminPort" required min="1" max="65535"></label>
      </div>
      <div class="row"><label>External address <input id="adminExternal" size="36" placeholder="https://play.example.org"></label></div>
      <p class="dim">Use the public address players visit. A hostname defaults to HTTPS. Leave blank to use the current site for invites.</p>
      <p class="dim">Changes apply on restart. If the listener changes, update your proxy target too.</p>
      <div class="row">
        <button value="save">Save settings</button>
        <button value="restart">Restart</button>
        <button value="update">Update and restart</button>
      </div>
    </form>
    <p id="adminStatus" role="status"></p>
    <section id="adminLogs" hidden>
      <h3>Log</h3>
      <div class="row">
        <label>Show <select id="logFilter"><option value="problems">Problems</option><option value="all">Everything</option></select></label>
        <button type="button" id="logRefresh">Refresh</button>
        <button type="button" id="logSave">Download</button>
        <button type="button" id="profileSave">Download performance data</button>
      </div>
      <div class="row">
        <button type="button" id="keyMake">Create read-only key</button>
        <input id="keyText" readonly hidden size="46" aria-label="Read-only key">
      </div>
      <p class="dim" id="keyNote">Lets a script fetch the log and performance data, and nothing else.</p>
      <p id="logCount" class="dim"></p>
      <div id="logList" class="adminLog"></div>
    </section>
    <button id="adminBack" data-go="main">Back</button>`,
  wire() {
    const login=$('adminLogin'), form=$('adminConfig'), status=$('adminStatus'), back=$('adminBack');
    const password=$('adminPassword'), host=$('adminHost'), port=$('adminPort'), external=$('adminExternal');
    let token='', busy=false, entries=[], hasKey=false;
    function message(text, error=false) {
      status.className=error?'error':'dim';
      status.textContent=text;
    }
    function lock(value) {
      busy=value;
      for (const el of [...login.elements,...form.elements,back]) el.disabled=value;
    }
    async function request(action, data={}) {
      const res=await fetch('/api/admin',{
        method:'POST', headers:{'Content-Type':'application/json','X-Starfall-Admin':token},
        body:JSON.stringify({action,...data}), signal:AbortSignal.timeout(action==='update'?380000:15000)
      });
      const result=await res.json();
      if (!res.ok) throw Error(result.error || 'Server admin unavailable.');
      return result;
    }
    function populate(data) {
      hasKey=data.reader;
      host.value=data.saved.host;
      port.value=data.saved.port;
      external.value=data.saved.external;
      $('adminActive').textContent='Running on '+data.active.host+':'+data.active.port+' · '+data.rooms+' room(s) · '+(data.active.external || 'Local invites');
    }
    // Reports come from players' browsers: shown as text, never as markup.
    function showLogs() {
      const shown=entries.filter(e=>$('logFilter').value==='all' || e.level!=='info');
      $('logCount').textContent=shown.length?shown.length+' entries, newest first':entries.length?'No problems logged.':'Nothing logged yet.';
      $('logList').replaceChildren(...shown.map(({time,level,event,stack,trail,...rest})=>{
        const row=document.createElement('details'), head=document.createElement('summary'), body=document.createElement('pre');
        row.className=level;
        head.textContent=new Date(time).toLocaleString()+'  '+event+(rest.message||rest.reason?': '+(rest.message||rest.reason):'');
        body.textContent=[JSON.stringify(rest,null,2),stack,Array.isArray(trail)&&trail.length?'Leading up to it:\n'+trail.join('\n'):''].filter(Boolean).join('\n\n');
        row.append(head,body);
        return row;
      }));
    }
    async function loadLogs() {
      try {
        ({entries}=await request('logs'));
        if ($('adminLogs')) { $('adminLogs').hidden=false; showLogs(); }
      } catch (err) { message(err.message,true); }
    }
    $('logFilter').onchange=showLogs;
    $('logRefresh').onclick=loadLogs;
    function download(name,text) {
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([text],{type:'text/plain'}));
      link.download=name;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),10000);
    }
    $('logSave').onclick=()=>download('starfall-log.txt',entries.slice().reverse().map(e=>JSON.stringify(e)).join('\n')+'\n');
    $('profileSave').onclick=async()=>{
      try {
        const {text}=await request('profile');
        if (text) download('starfall-profile.txt',text); else message('No performance data yet.');
      } catch (err) { message(err.message,true); }
    };
    $('keyMake').onclick=async()=>{
      if (hasKey && !confirm('Replace the read-only key? The old one stops working at once.')) return;
      try {
        const {key}=await request('key');
        hasKey=true;
        $('keyText').value=key;
        $('keyText').hidden=false;
        $('keyText').select();
        $('keyNote').textContent='Copy it now: it is not shown again.';
      } catch (err) { message(err.message,true); }
    };
    back.onclick=()=>{
      if (token) request('logout').catch(()=>{});
      token='';
    };
    if (!window.isSecureContext) {
      lock(true);
      back.disabled=false;
      message('Open this page over HTTPS or localhost to sign in.',true);
      return;
    }
    password.focus();
    login.onsubmit=async e=>{
      e.preventDefault();
      if (busy) return;
      lock(true);
      try {
        const pending=request('login',{password:password.value});
        password.value='';
        const data=await pending;
        if (!login.isConnected) return;
        token=data.token;
        login.hidden=true;
        form.hidden=false;
        back.textContent='Sign out';
        populate(data);
        message('Signed in for ten minutes.');
        await loadLogs();
      } catch (err) { message(err.message,true); }
      finally { lock(false); }
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if (busy) return;
      const action=e.submitter?.value || 'save';
      if (action!=='save' && !confirm((action==='update'?'Pull the latest Git changes, build and restart?':'Save and restart?')+' All rooms will close and active matches will end.')) return;
      lock(true);
      message(action==='update'?'Pulling changes and building…':'Saving settings…');
      try {
        const data=await request(action,{config:{host:host.value.trim(),port:port.valueAsNumber,external:external.value.trim()}});
        if (!form.isConnected) return;
        populate(data);
        if (action==='save') {
          message('Saved to server.yaml. Restart to apply.');
          lock(false);
          return;
        }
        token='';
        message('Restarting… Checking this address for the new server.');
        for (let i=0;i<15 && form.isConnected;i++) {
          await new Promise(resolve=>setTimeout(resolve,1000));
          try {
            const res=await fetch('/health',{cache:'no-store',signal:AbortSignal.timeout(2000)});
            const health=await res.json();
            if (res.ok && health.instance && health.instance!==data.instance) {
              location.reload();
              return;
            }
          } catch { /* Listener is restarting. */ }
        }
        back.disabled=false;
        back.textContent='Back';
        message('This address is no longer responding. Check the listener at '+data.saved.host+':'+data.saved.port+' and the proxy target.',true);
      } catch (err) { message(err.message,true); lock(false); }
    };
  },
};
