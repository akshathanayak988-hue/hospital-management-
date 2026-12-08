/** Throw this anywhere in a route or service; app.js turns it into the standard error JSON. */
export class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** Lets async route handlers throw (Express 4 doesn't catch rejected promises by itself). */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
