import { Test, TestingModule } from '@nestjs/testing';
import * as fs from 'fs';
import { RagService } from './rag.service';
import { Bm25Service } from './bm25.service';

describe('RagService', () => {
  let service: RagService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [RagService, Bm25Service],
    }).compile();
    service = module.get<RagService>(RagService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // TC-M3-1: startup indexing — real data/sop/ files
  it('indexes documents and retrieve returns without error', async () => {
    await service.onModuleInit();
    const result = await service.retrieve('any query', 5);
    expect(result).toBeDefined();
    expect(Array.isArray(result.docs)).toBe(true);
    expect(typeof result.maxScore).toBe('number');
  });

  // TC-M3-2: relevant query returns matching chunk
  it('returns login-issues chunk with score > 1.0 for "2FA login problem" query', async () => {
    await service.onModuleInit();
    const result = await service.retrieve('2FA login problem', 5);
    const loginChunk = result.docs.find((d) => d.id.includes('login-issues'));
    expect(loginChunk).toBeDefined();
    expect(loginChunk!.score).toBeGreaterThan(1.0);
  });

  // TC-M3-3: unrelated query returns low scores
  it('returns all scores < 0.5 for unrelated "quantum photon entanglement" query', async () => {
    await service.onModuleInit();
    const result = await service.retrieve('quantum photon entanglement', 5);
    for (const doc of result.docs) {
      expect(doc.score).toBeLessThan(0.5);
    }
  });

  // TC-M3-6: empty SOP directory
  it('handles empty data/sop/ directory without crashing', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    jest.spyOn(fs.promises, 'readdir').mockResolvedValue([] as any);
    await service.onModuleInit();
    const result = await service.retrieve('anything', 5);
    expect(result.docs).toEqual([]);
    expect(result.maxScore).toBe(0);
  });

  it('maxScore reflects the highest scoring chunk', async () => {
    await service.onModuleInit();
    const result = await service.retrieve('password reset login', 5);
    const expectedMax = result.docs.reduce((max, d) => Math.max(max, d.score), 0);
    expect(result.maxScore).toBeCloseTo(expectedMax, 5);
  });
});
