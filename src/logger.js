const LEVELS = {
  silent: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4
};

function getCurrentLevel() {
  const envLevel = (process.env.LOG_LEVEL || '').trim().toLowerCase();
  if (envLevel && envLevel in LEVELS) {
    return LEVELS[envLevel];
  }
  if (process.env.NODE_ENV === 'test') return LEVELS.warn;
  if (process.env.NODE_ENV === 'production') return LEVELS.info;
  return LEVELS.debug;
}

const isProduction = () => process.env.NODE_ENV === 'production';

function formatData(meta) {
  if (!meta || typeof meta !== 'object') return undefined;
  const clean = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v !== undefined) clean[k] = v;
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

function writeLog(levelName, scope, message, meta) {
  const threshold = getCurrentLevel();
  if (LEVELS[levelName] > threshold) return;

  const cleanMeta = formatData(meta);

  if (isProduction()) {
    const entry = {
      ts: new Date().toISOString(),
      level: levelName,
      scope,
      msg: message,
      ...(cleanMeta ? { meta: cleanMeta } : {})
    };
    const line = JSON.stringify(entry);
    if (levelName === 'error') console.error(line);
    else if (levelName === 'warn') console.warn(line);
    else console.log(line);
    return;
  }

  const prefix = `[${levelName.toUpperCase()}] [${scope}]`;
  const suffix = cleanMeta ? ` ${JSON.stringify(cleanMeta)}` : '';
  if (levelName === 'error') console.error(`${prefix} ${message}${suffix}`);
  else if (levelName === 'warn') console.warn(`${prefix} ${message}${suffix}`);
  else console.log(`${prefix} ${message}${suffix}`);
}

export function createLogger(scope = 'app') {
  return {
    error: (message, meta) => writeLog('error', scope, message, meta),
    warn: (message, meta) => writeLog('warn', scope, message, meta),
    info: (message, meta) => writeLog('info', scope, message, meta),
    debug: (message, meta) => writeLog('debug', scope, message, meta)
  };
}

export const logger = createLogger('server');
