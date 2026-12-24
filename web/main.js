// Web entry point: plug the browser adapters into the shared core and start the web shell.
import { LEARN_CARDS, createRehabCore } from '../core/index.js';
import { LocalStorageStore } from './adapters/LocalStorageStore.js';
import { WebBluetoothTransport } from './adapters/WebBluetoothTransport.js';
import { AccountView } from './components/AccountView.js';
import { BarsView } from './components/BarsView.js';
import { ExerciseView } from './components/ExerciseView.js';
import { GloveView } from './components/GloveView.js';
import { HandView } from './components/HandView.js';
import { HeaderView } from './components/HeaderView.js';
import { LearnView } from './components/LearnView.js';
import { LoginView } from './components/LoginView.js';
import { ProgressView } from './components/ProgressView.js';
import { TabsView } from './components/TabsView.js';
import { Toast } from './components/Toast.js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config/cloudConfig.js';
import { WebApp } from './WebApp.js';

const core = createRehabCore({
  store: new LocalStorageStore(),
  bleTransport: new WebBluetoothTransport(),
  cloud: {
    url: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY,
    createClient: globalThis.supabase?.createClient,   // from the CDN script in index.html
    emailRedirectTo: location.origin + location.pathname,
  },
});

new LearnView(LEARN_CARDS);

const webApp = new WebApp({
  core,
  views: {
    tabs: new TabsView(['live', 'progress', 'learn', 'glove', 'account']),
    header: new HeaderView(),
    hand: new HandView(),
    bars: new BarsView(),
    exercise: new ExerciseView(),
    progress: new ProgressView(),
    glove: new GloveView(),
    account: new AccountView(),
    login: new LoginView(),
    toast: new Toast(),
  },
});

webApp.start();

// Handy for debugging in the browser console.
globalThis.rehabGlove = core;
