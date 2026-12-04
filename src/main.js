import './styles/tokens.css';
import './styles/app.css';
import './styles/shell.css';
import {startApp} from './app/index.js';
import {installErrorReporting} from './errors/reporter.js';
import {onMac} from './app/mac.js';

// Uncaught errors → the dev server's /__errors (error-log/plugin.js); not on a static site.
if (onMac()) installErrorReporting({endpoint: (import.meta.env.BASE_URL || '/') + '__errors'});

startApp();
