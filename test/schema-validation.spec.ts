import { SchemaValidationService } from '../src/guardrails/schema-validation.service';

describe('SchemaValidationService — compose_ticket schema', () => {
  let svc: SchemaValidationService;

  const validBase = {
    title: 'Login fails for all users',
    category: 'bug',
    priority: 'medium',
    affectedUsers: 5,
    impact: 'none',
    summary: 'Something broke today in production',
    nextSteps: ['Check logs'],
    sources: [],
  };

  beforeEach(() => {
    svc = new SchemaValidationService();
  });

  it('TC-M5-2a: valid args → { valid: true }', () => {
    const result = svc.validate('compose_ticket', validBase);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('TC-M5-2b: title too short (<5 chars)', () => {
    const result = svc.validate('compose_ticket', { ...validBase, title: 'Hi' });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.toLowerCase().includes('title'))).toBe(true);
  });

  it('TC-M5-2c: title too long (>200 chars)', () => {
    const result = svc.validate('compose_ticket', { ...validBase, title: 'x'.repeat(201) });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.toLowerCase().includes('title'))).toBe(true);
  });

  it('TC-M5-2d: invalid category', () => {
    const result = svc.validate('compose_ticket', { ...validBase, category: 'urgent' });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.toLowerCase().includes('category'))).toBe(true);
  });

  it('TC-M5-2e: invalid priority', () => {
    const result = svc.validate('compose_ticket', { ...validBase, priority: 'blocker' });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.toLowerCase().includes('priority'))).toBe(true);
  });

  it('TC-M5-2f: affectedUsers = 0 → invalid (min 1)', () => {
    const result = svc.validate('compose_ticket', { ...validBase, affectedUsers: 0 });
    expect(result.valid).toBe(false);
  });

  it('TC-M5-2g: affectedUsers = -1 → invalid', () => {
    const result = svc.validate('compose_ticket', { ...validBase, affectedUsers: -1 });
    expect(result.valid).toBe(false);
  });

  it('TC-M5-2h: affectedUsers = 1.5 → invalid (must be integer)', () => {
    const result = svc.validate('compose_ticket', { ...validBase, affectedUsers: 1.5 });
    expect(result.valid).toBe(false);
  });

  it('TC-M5-2i: summary too short (<10 chars)', () => {
    const result = svc.validate('compose_ticket', { ...validBase, summary: 'bug' });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.toLowerCase().includes('summary'))).toBe(true);
  });

  it('TC-M5-2j: nextSteps empty array → invalid (min 1 item)', () => {
    const result = svc.validate('compose_ticket', { ...validBase, nextSteps: [] });
    expect(result.valid).toBe(false);
  });
});

describe('SchemaValidationService — other schemas', () => {
  let svc: SchemaValidationService;

  beforeEach(() => {
    svc = new SchemaValidationService();
  });

  it('TC-M5-2k: classify_intent with missing text → invalid', () => {
    const result = svc.validate('classify_intent', {});
    expect(result.valid).toBe(false);
  });

  it('TC-M5-2l: retrieve_sop with empty query → invalid', () => {
    const result = svc.validate('retrieve_sop', { query: '' });
    expect(result.valid).toBe(false);
  });
});
