import { config } from './config.js';
import { createApp, startScheduler } from './server.js';

const app = createApp();
app.listen(config.port, () => {
  console.log(`hacksgiving-scout listening on :${config.port} (scan every ${config.scanIntervalMinutes} min)`);
  startScheduler();
});
