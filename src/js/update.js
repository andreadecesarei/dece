// Origami Diagrammer - aggiornamento dall'app.
// Ogni build della CI è pubblicata come release su GitHub (tag "android-N" e "windows-N"):
// l'app confronta il proprio numero di build, scarica il file e avvia l'installazione.
(function () {
  'use strict';
  const N = window.native;
  if (!N || !N.updateInfo) return;
  const A = OD.app, X = OD.X;
  const esc = X.esc;
  const RELEASES = 'https://api.github.com/repos/andreadecesarei/dece/releases?per_page=30';
  const LAST_CHECK = 'od-update-check';
  const btn = document.getElementById('btn-update');

  let info = null, busy = false;
  const mb = (n) => (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
  const fmtDate = (s) => { try { return new Date(s).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return s; } };

  async function latest() {
    const list = JSON.parse(await N.httpGetText(RELEASES));
    const re = new RegExp('^' + info.channel + '-(\\d+)$');
    let best = null;
    for (const r of list) {
      const m = re.exec(r.tag_name || '');
      if (!m || r.draft) continue;
      const want = info.channel === 'android' ? /\.apk$/i : (info.portable ? /portable.*\.exe$/i : /setup.*\.exe$/i);
      const asset = (r.assets || []).find(a => want.test(a.name));
      if (!asset) continue;
      const b = Number(m[1]);
      if (!best || b > best.build) best = { build: b, notes: r.body || r.name || '', date: r.published_at, asset, page: r.html_url };
    }
    return best;
  }

  function progressModal(text) {
    X.openModal(`<h2>Aggiornamento</h2><p id="upd-text">${esc(text)}</p>
      <div class="upd-bar"><div id="upd-fill"></div></div>
      <p class="hint" id="upd-sub"></p>`, () => {});
  }
  const setProgress = (loaded, total) => {
    const f = document.getElementById('upd-fill'), sub = document.getElementById('upd-sub');
    if (f && total) f.style.width = Math.min(100, loaded / total * 100).toFixed(1) + '%';
    if (sub) sub.textContent = total ? `${mb(loaded)} di ${mb(total)}` : mb(loaded);
  };
  N.onUpdateProgress((p) => setProgress(p.loaded, p.total));

  async function install(rel) {
    if (A.isDirty() && !(await A.confirmDialog(info.channel === 'android'
      ? 'Ci sono modifiche non salvate. Verranno conservate e riproposte alla riapertura, ma è meglio salvarle prima. Aggiornare ora?'
      : 'Ci sono modifiche non salvate che andranno perse. Aggiornare comunque?', 'Aggiorna'))) return;
    busy = true;
    try {
      progressModal(`Scaricamento della build ${rel.build}…`);
      setProgress(0, rel.asset.size);
      const name = info.channel === 'android' ? `OrigamiDiagrammer-${rel.build}.apk`
        : info.portable ? `Origami Diagrammer (build ${rel.build}).exe` : `OrigamiDiagrammer-Setup-${rel.build}.exe`;
      const file = await N.downloadUpdate({ url: rel.asset.browser_download_url, name });
      await applyLoop(file, rel);
    } catch (err) {
      X.closeModal(false);
      A.toast('Aggiornamento non riuscito: ' + (err && err.message ? err.message : err));
    } finally { busy = false; }
  }

  async function applyLoop(file, rel) {
    if (info.channel === 'android') {
      // il lavoro aperto resta nel salvataggio automatico durante l'installazione
      window.dispatchEvent(new Event('pagehide'));
    }
    const r = await N.applyUpdate({ file });
    if (r && r.needsPermission) {
      X.openModal(`<h2>Consenti l'installazione</h2>
        <p>Android ha aperto le impostazioni: attiva <b>Consenti da questa origine</b> (o <b>Installa app sconosciute</b>) per Origami Diagrammer, poi torna qui e premi <b>Installa</b>.</p>
        <p class="hint">Serve solo la prima volta.</p>
        <div class="actions"><button data-modal="cancel">Annulla</button><button class="accent" data-modal="ok">Installa</button></div>`,
      (ok) => { if (ok) applyLoop(file, rel).catch(err => A.toast('Installazione non avviata: ' + err.message)); });
      return;
    }
    X.closeModal(false);
    A.toast(info.channel === 'android' ? 'Conferma l\'aggiornamento nella finestra di Android' : 'Avvio dell\'installazione…');
  }

  async function check(manual) {
    if (busy) return;
    info = info || await N.updateInfo();
    if (info.supported === false) {
      if (manual) A.toast('L\'aggiornamento automatico è disponibile solo nella versione installata per Windows o Android');
      return;
    }
    if (manual) A.toast('Ricerca di aggiornamenti…');
    let rel;
    try { rel = await latest(); } catch (err) {
      if (manual) A.toast('Impossibile contattare GitHub: ' + (err && err.message ? err.message : err));
      return;
    }
    try { localStorage.setItem(LAST_CHECK, String(Date.now())); } catch (e) { /* ignora */ }
    const cur = info.build || 0;
    if (!rel || rel.build <= cur) {
      if (manual) A.toast(cur ? `Hai già l'ultima versione (build ${cur})` : 'Nessuna versione pubblicata trovata');
      return;
    }
    btn.classList.add('accent');
    btn.textContent = 'Aggiorna ●';
    if (!manual) { A.toast(`È disponibile la build ${rel.build}: ${document.documentElement.classList.contains('mobile') ? 'menu ☰ → Aggiorna' : 'pulsante Aggiorna'}`); return; }
    const notes = String(rel.notes).trim().split('\n').slice(0, 8).map(esc).join('<br>');
    X.openModal(`<h2>Aggiornamento disponibile</h2>
      <table><tr><td>Installata</td><td>${cur ? 'build ' + cur : 'versione di sviluppo'}</td></tr>
      <tr><td>Disponibile</td><td>build ${rel.build} · ${esc(fmtDate(rel.date))} · ${mb(rel.asset.size)}</td></tr>
      ${notes ? `<tr><td>Novità</td><td>${notes}</td></tr>` : ''}</table>
      <p class="hint">${info.channel === 'android'
        ? 'Il file viene scaricato da GitHub e si apre l\'installazione di Android: i progetti e le impostazioni restano.'
        : info.portable ? 'La nuova versione portable viene salvata accanto a quella attuale e avviata.'
          : 'Il programma di installazione viene scaricato da GitHub e avviato; l\'app si chiude.'}</p>
      <div class="actions"><button data-modal="cancel">Più tardi</button><button class="accent" data-modal="ok">Scarica e installa</button></div>`,
    (ok) => { if (ok) install(rel); });
  }

  btn.classList.remove('hidden');
  btn.addEventListener('click', () => check(true));
  // controllo silenzioso all'avvio, al massimo ogni 12 ore
  let last = 0;
  try { last = Number(localStorage.getItem(LAST_CHECK)) || 0; } catch (e) { /* ignora */ }
  if (Date.now() - last > 12 * 3600 * 1000) setTimeout(() => check(false).catch(() => {}), 6000);
  OD.update = { check };
})();
