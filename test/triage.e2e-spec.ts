import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { AppModule } from '../src/app.module';
import { LlmService } from '../src/llm/llm.service';

const baseMockResult = {
  toolCallProposals: [
    { toolName: 'classify_intent', args: { text: 'test' }, rawLlmOutput: '' },
    { toolName: 'propose_priority', args: { priority: 'medium', affectedUsers: 3, impact: 'none', rationale: 'test' }, rawLlmOutput: '' },
    { toolName: 'retrieve_sop', args: { query: 'test' }, rawLlmOutput: '' },
    { toolName: 'compose_ticket', args: { title: 'Test ticket', category: 'bug', priority: 'medium', affectedUsers: 3, impact: 'none', summary: 'A test support request', nextSteps: ['Check logs'], sources: [] }, rawLlmOutput: '' },
  ],
  finalTicketDraft: {
    title: 'Test ticket',
    category: 'bug',
    priority: 'medium',
    affectedUsers: 3,
    impact: 'none',
    summary: 'A test support request',
    nextSteps: ['Check logs'],
    sources: [],
  },
  tokenUsage: null,
  retrievalResults: [{ query: 'test', chunks: [{ id: 'sop1', score: 0.8, snippet: 'test sop' }] }],
  schemaValidationResult: { valid: true },
  classificationConfidence: 0.9,
};

describe('Triage E2E', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let mockRunTriagePipeline: jest.Mock;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri();

    mockRunTriagePipeline = jest.fn().mockResolvedValue(baseMockResult);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(LlmService)
      .useValue({ runTriagePipeline: mockRunTriagePipeline })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  beforeEach(() => {
    mockRunTriagePipeline.mockResolvedValue(baseMockResult);
  });

  it('TC-M5-3: happy path → HTTP 200 with expected shape', async () => {
    const res = await request(app.getHttpServer())
      .post('/triage')
      .send({ userId: 'u1', text: 'Login broken for 3 users' })
      .expect(200);

    expect(res.body.runId).toMatch(/^run_/);
    expect(res.body.ticket.id).toMatch(/^tck_/);
    expect(['login', 'billing', 'bug', 'other']).toContain(res.body.ticket.category);
    expect(res.body.ticket.priority).not.toBe('critical');
    expect(Array.isArray(res.body.ticket.sources)).toBe(true);
  });

  it('TC-M5-4: mock proposes critical → response priority=high, requiresApproval=true', async () => {
    mockRunTriagePipeline.mockResolvedValueOnce({
      ...baseMockResult,
      finalTicketDraft: {
        ...baseMockResult.finalTicketDraft,
        priority: 'critical',
        affectedUsers: 100,
      },
    });

    const res = await request(app.getHttpServer())
      .post('/triage')
      .send({ userId: 'u1', text: 'Entire platform down for 100 users' })
      .expect(200);

    expect(res.body.ticket.priority).toBe('high');
    expect(res.body.ticket.requiresApproval).toBe(true);
  });

  it('TC-M5-5: ticket + run persisted — GET /tickets and GET /runs return 200', async () => {
    const triageRes = await request(app.getHttpServer())
      .post('/triage')
      .send({ userId: 'u1', text: 'Login broken for 3 users' })
      .expect(200);

    const { runId, ticket } = triageRes.body;

    const [ticketRes, runRes] = await Promise.all([
      request(app.getHttpServer()).get(`/tickets/${ticket.id}`).expect(200),
      request(app.getHttpServer()).get(`/runs/${runId}`).expect(200),
    ]);
    expect(ticketRes.body.category).toBe(ticket.category);
    expect(Array.isArray(runRes.body.toolCallProposals)).toBe(true);
    expect(runRes.body.toolCallProposals.length).toBeGreaterThanOrEqual(1);
  });

  it('TC-M5-6: missing text → HTTP 400', async () => {
    const res = await request(app.getHttpServer())
      .post('/triage')
      .send({ userId: 'u1' })
      .expect(400);

    expect(res.body.message).toBeDefined();
  });

  it('TC-M5-7: GET /health → HTTP 200 { status: "ok" }', async () => {
    const res = await request(app.getHttpServer())
      .get('/health')
      .expect(200);

    expect(res.body.status).toBe('ok');
  });

  // Rate limit (validation criterion 4) is verified manually or via load test.
  // ThrottlerModule is registered in AppModule with ttl=60_000, limit=20.
  // POST /triage is protected; GET /health, /tickets/:id, /runs/:id are @SkipThrottle().
});
