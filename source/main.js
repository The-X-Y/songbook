import { initializeApp } from 'firebase/app';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, setDoc, deleteDoc, onSnapshot, disableNetwork, enableNetwork, waitForPendingWrites } from 'firebase/firestore';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { startApp } from './app.js';

const $ = s => document.querySelector(s);
const cfg = window.FIREBASE_CONFIG;

function show(id){ ['#setup','#login','#app'].forEach(s=>$(s).classList.toggle('hidden', s!==id)); }

if (!cfg || !cfg.apiKey || String(cfg.apiKey).startsWith('PASTE')) {
  show('#setup');
} else {
  const app = initializeApp(cfg);
  const fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });

  // Small adapter so the app code talks to Firestore through a simple doc/collection API
  const opts = { includeMetadataChanges: true };
  const wrapDoc = ref => ({
    id: ref.id,
    set: d => setDoc(ref, d),
    delete: () => deleteDoc(ref),
    onSnapshot: (next, err) => onSnapshot(ref, opts, s => next({ id: s.id, exists: s.exists(), data: () => s.data(), metadata: s.metadata }), err),
  });
  const wrapCol = path => {
    const c = collection(fs, path);
    return {
      doc: id => wrapDoc(id ? doc(fs, path, id) : doc(c)),
      onSnapshot: (next, err) => onSnapshot(c, opts, s => next({
        docs: s.docs.map(d => ({ id: d.id, exists: true, data: () => d.data(), metadata: d.metadata })),
        metadata: s.metadata,
      }), err),
    };
  };
  // Force a fresh connection (iPadOS can leave it asleep after the app has been in the background)
  let resyncing = null;
  const resync = () => resyncing || (resyncing = (async () => {
    try { await disableNetwork(fs); await enableNetwork(fs); } finally { resyncing = null; }
  })());
  const adapter = { collection: wrapCol, doc: p => wrapDoc(doc(fs, p)), resync, waitForPendingWrites: () => waitForPendingWrites(fs) };

  let started = false;
  onAuthStateChanged(auth, user => {
    if (user) {
      show('#app');
      if (!started) { started = true; startApp(adapter, user.email); }
    } else {
      if (started) { location.reload(); return; }
      show('#login');
    }
  });

  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#login-btn'), msg = $('#login-msg');
    btn.disabled = true; msg.textContent = 'Signing in…';
    try {
      await signInWithEmailAndPassword(auth, $('#login-email').value.trim(), $('#login-pass').value);
      msg.textContent = '';
    } catch (err) {
      const c = err && err.code || '';
      msg.textContent = c.includes('network') ? 'No connection. Signing in the first time needs signal.'
        : (c.includes('invalid') || c.includes('wrong') || c.includes('user-not-found')) ? 'Email or password not recognised.'
        : 'Couldn\'t sign in (' + c + ')';
    }
    btn.disabled = false;
  });

  window.addEventListener('sb-signout', () => signOut(auth));
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
