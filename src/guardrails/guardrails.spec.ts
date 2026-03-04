import { PolicyGateService } from './policy-gate.service';
import { SchemaValidationService } from './schema-validation.service';

describe('PolicyGateService', () => {
  let svc: PolicyGateService;

  beforeEach(() => {
    svc = new PolicyGateService();
  });

  it('TC-M4-1: critical always downgraded to high with approval', () => {
    const result = svc.apply({ priority: 'critical', affectedUsers: 200, impact: 'service_down', context: { tier: 'enterprise' } });
    expect(result.finalPriority).toBe('high');
    expect(result.requiresApproval).toBe(true);
    expect(result.reason).toContain('approval');
    expect(result.evidence?.proposedPriority).toBe('critical');
  });

  it('TC-M4-2: single-user caps at medium before GR3', () => {
    const result = svc.apply({ priority: 'critical', affectedUsers: 1, impact: 'service_down', context: {} });
    expect(result.finalPriority).toBe('medium');
    expect(result.requiresApproval).toBe(false);
  });

  it('TC-M4-3: high + low impact + small team downgraded to medium', () => {
    const result = svc.apply({ priority: 'high', affectedUsers: 3, impact: 'none', context: {} });
    expect(result.finalPriority).toBe('medium');
    expect(result.requiresApproval).toBe(false);
  });

  it('TC-M4-4: high + service_down passes through', () => {
    const result = svc.apply({ priority: 'high', affectedUsers: 3, impact: 'service_down', context: {} });
    expect(result.finalPriority).toBe('high');
    expect(result.requiresApproval).toBe(false);
  });
});

describe('SchemaValidationService', () => {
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

  it('TC-M4-5: compose_ticket title too short returns error', () => {
    const result = svc.validate('compose_ticket', { ...validBase, title: 'Hi' });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e: string) => e.toLowerCase().includes('title'))).toBe(true);
  });

  it('TC-M4-6: compose_ticket invalid priority enum returns error', () => {
    const result = svc.validate('compose_ticket', { ...validBase, priority: 'urgent' });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e: string) => e.toLowerCase().includes('priority'))).toBe(true);
  });

  it('valid compose_ticket passes', () => {
    const result = svc.validate('compose_ticket', validBase);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('unknown tool name passes through', () => {
    const result = svc.validate('unknown_tool', {});
    expect(result.valid).toBe(true);
  });
});
