import { createApp } from './app';
import { latencyFromEnv } from './latency';

createApp(latencyFromEnv(process.env)).listen(3001, () => console.log('API on http://localhost:3001'));
