// Nobody sees this page. The phone was woken while Zaker was closed, and this looks at the account for a moment.
import { CLOUD } from './web/js/cloud/config.js';
import { createConnection } from './web/js/cloud/connection.js';
import { createStore } from './web/js/core/store.js';
import { invoke, openStorage } from './program.js';

const store = createStore(await openStorage());
if (CLOUD) createConnection({ config: CLOUD, store, platform: 'android', onChange() {}, push: () => invoke('push') }).start().catch(() => {});
