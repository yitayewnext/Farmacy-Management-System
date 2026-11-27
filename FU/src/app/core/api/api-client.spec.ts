import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { ApiProblem } from './api-problem';
import { fileNameFrom, toHttpParams, unwrapEnvelope } from './api-client';

describe('unwrapEnvelope', () => {
  it('returns the data of a successful envelope', () => {
    expect(
      unwrapEnvelope({
        success: true,
        data: { id: '1', name: 'Panadol' },
        message: null,
        errors: null,
        traceId: null
      })
    ).toEqual({ id: '1', name: 'Panadol' });
  });

  it('raises an ApiProblem with field errors for a failed envelope', () => {
    try {
      unwrapEnvelope({
        success: false,
        data: null,
        message: 'Please correct the highlighted fields.',
        errors: [{ field: 'email', message: 'Enter a valid email address.' }],
        traceId: 'trace-9'
      });
      expect.unreachable('expected a thrown ApiProblem');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiProblem);
      const problem = error as ApiProblem;
      expect(problem.status).toBe(400);
      expect(problem.traceId).toBe('trace-9');
      expect(problem.fieldMessage('email')).toBe('Enter a valid email address.');
    }
  });

  it('raises a server problem when the body is not an envelope', () => {
    try {
      unwrapEnvelope(null);
      expect.unreachable('expected a thrown ApiProblem');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiProblem);
      expect((error as ApiProblem).status).toBe(502);
    }
  });
});

describe('toHttpParams', () => {
  it('skips blank values and stringifies the rest', () => {
    const params = toHttpParams({
      page: 2,
      pageSize: 50,
      search: 'amox',
      active: true,
      missing: null,
      absent: undefined
    });

    expect(params.get('page')).toBe('2');
    expect(params.get('pageSize')).toBe('50');
    expect(params.get('search')).toBe('amox');
    expect(params.get('active')).toBe('true');
    expect(params.has('missing')).toBe(false);
    expect(params.has('absent')).toBe(false);
  });
});

describe('fileNameFrom', () => {
  it('reads the encoded filename from the content-disposition header', () => {
    const response = new HttpResponse<Blob>({
      body: new Blob(),
      headers: new HttpHeaders({
        'content-disposition': "attachment; filename*=UTF-8''daily%20sales.csv"
      })
    });

    expect(fileNameFrom(response, 'download')).toBe('daily sales.csv');
  });

  it('falls back to the quoted filename and then the caller default', () => {
    const quoted = new HttpResponse<Blob>({
      body: new Blob(),
      headers: new HttpHeaders({ 'content-disposition': 'attachment; filename="report.csv"' })
    });
    const empty = new HttpResponse<Blob>({ body: new Blob() });

    expect(fileNameFrom(quoted, 'download')).toBe('report.csv');
    expect(fileNameFrom(empty, 'backup.json')).toBe('backup.json');
  });
});
