import { runAction } from './actionRun.js';

const outcome = runAction(process.env);
process.stdout.write(outcome.stdout);
process.exitCode = outcome.exitCode;
