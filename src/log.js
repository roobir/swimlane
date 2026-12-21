// Structured JSON logging to stdout/stderr. By design this logger only ever receives
// operational facts (method, path, status, duration, error messages) — never tokens,
// cookies, request bodies, card titles or summaries. createLogger({quiet}) silences tests.

export function createLogger({ quiet = false } = {}) {
  const write = (stream, level, msg, fields) => {
    if (quiet) return;
    stream.write(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields }) + '\n');
  };
  return {
    info: (msg, fields = {}) => write(process.stdout, 'info', msg, fields),
    warn: (msg, fields = {}) => write(process.stderr, 'warn', msg, fields),
    error: (msg, fields = {}) => write(process.stderr, 'error', msg, fields),
  };
}

// Access log line: path without the query string (queries can carry state/code values).
export function accessLog(log, req, res, startedAt) {
  log.info('request', {
    method: req.method,
    path: String(req.url ?? '').split('?')[0],
    status: res.statusCode,
    ms: Math.round(performance.now() - startedAt),
  });
}
