import { Bm25Service, Chunk } from './bm25.service';

describe('Bm25Service', () => {
  let service: Bm25Service;

  const chunkA: Chunk = {
    id: 'login-issues/password-reset/0',
    docId: 'login-issues',
    heading: 'Password Reset',
    text: 'password reset password reset password reset help users reset their password',
    wordCount: 12,
  };
  const chunkB: Chunk = {
    id: 'billing/invoices/0',
    docId: 'billing',
    heading: 'Invoices',
    text: 'billing invoice billing invoice payment charges',
    wordCount: 6,
  };
  const chunkC: Chunk = {
    id: 'service-outage/outage-down/0',
    docId: 'service-outage',
    heading: 'Outage Detection',
    text: 'outage down service unavailable monitoring',
    wordCount: 5,
  };

  beforeEach(() => {
    service = new Bm25Service();
    service.buildIndex([chunkA, chunkB, chunkC]);
  });

  // TC-M3-4
  it('returns chunk A with highest score for "password reset" query', () => {
    const results = service.score('password reset', 5);
    expect(results.length).toBeGreaterThan(0);
    const topId = results[0].id;
    expect(topId).toBe(chunkA.id);
    const scoreA = results.find((r) => r.id === chunkA.id)!.score;
    const scoreB = results.find((r) => r.id === chunkB.id)?.score ?? 0;
    const scoreC = results.find((r) => r.id === chunkC.id)?.score ?? 0;
    expect(scoreA).toBeGreaterThan(scoreB);
    expect(scoreA).toBeGreaterThan(scoreC);
  });

  it('returns at most topK results', () => {
    const results = service.score('password reset billing', 2);
    expect(results.length).toBeLessThanOrEqual(2);
  });

  it('returns empty array for query with no matching terms', () => {
    const results = service.score('quantum photon', 5);
    expect(results.every((r) => r.score === 0)).toBe(true);
  });

  it('snippet is at most 250 characters', () => {
    const results = service.score('password', 5);
    for (const r of results) {
      expect(r.snippet.length).toBeLessThanOrEqual(250);
    }
  });

  it('returns empty array when index is empty', () => {
    const empty = new Bm25Service();
    empty.buildIndex([]);
    const results = empty.score('anything', 5);
    expect(results).toEqual([]);
  });
});
