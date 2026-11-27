import { ApiProblem, problemFromEnvelope } from './api-problem';
import { ERROR_COPY, copyForStatus, localized } from './error-copy';

const STATUSES = [null, 0, 400, 401, 403, 404, 409, 413, 415, 422, 429, 500, 503, 418];

describe('api error copy', () => {
  it('provides English and Amharic copy for every status bucket', () => {
    for (const status of STATUSES) {
      const copy = copyForStatus(status);
      expect(copy.en.length).toBeGreaterThan(0);
      expect(copy.am.length).toBeGreaterThan(0);
    }
  });

  it('never leaks transport or HTTP library wording', () => {
    const all = Object.values(ERROR_COPY).flatMap((copy) => [copy.en, copy.am]);
    for (const message of all) {
      expect(message).not.toMatch(/http failure|unknown error|httperrorresponse|status code/i);
      expect(message).not.toMatch(/https?:\/\//i);
    }
  });

  it('maps the important statuses to actionable copy', () => {
    expect(copyForStatus(0)).toBe(ERROR_COPY.network);
    expect(copyForStatus(null)).toBe(ERROR_COPY.network);
    expect(copyForStatus(401)).toBe(ERROR_COPY.unauthorized);
    expect(copyForStatus(403)).toBe(ERROR_COPY.forbidden);
    expect(copyForStatus(409)).toBe(ERROR_COPY.conflict);
    expect(copyForStatus(500)).toBe(ERROR_COPY.server);
  });

  it('returns the requested language', () => {
    expect(localized(ERROR_COPY.unauthorized)).toBe(ERROR_COPY.unauthorized.en);
    expect(localized(ERROR_COPY.unauthorized, 'am')).toBe(ERROR_COPY.unauthorized.am);
  });
});

describe('ApiProblem', () => {
  it('uses the server message for English and the status copy for Amharic', () => {
    const problem = problemFromEnvelope(
      ' Only 3 units are available. ',
      [{ field: 'quantity', message: 'Too many units.' }],
      'trace-1',
      400
    );

    expect(problem).toBeInstanceOf(Error);
    expect(problem.name).toBe('ApiProblem');
    expect(problem.status).toBe(400);
    expect(problem.copy.en).toBe('Only 3 units are available.');
    expect(problem.copy.am).toBe(ERROR_COPY.validation.am);
    expect(problem.traceId).toBe('trace-1');
    expect(problem.fieldMessage('quantity')).toBe('Too many units.');
    expect(problem.fieldMessage('missing')).toBeNull();
    expect(problem.text('am')).toBe(ERROR_COPY.validation.am);
  });

  it('falls back to the status copy when the server sends no message', () => {
    const problem = problemFromEnvelope('   ', null, null, 403);

    expect(problem.copy).toEqual(ERROR_COPY.forbidden);
    expect(problem.isForbidden).toBe(true);
    expect(problem.isUnauthorized).toBe(false);
  });

  it('normalizes a transport failure to the network copy', () => {
    const problem = new ApiProblem(null);

    expect(problem.copy).toEqual(ERROR_COPY.network);
    expect(problem.status).toBeNull();
  });
});
