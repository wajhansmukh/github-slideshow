import { describe, expect, it } from 'vitest';
import { MockApiClient } from './mock';
import { ApiError } from './client';
import type { ParentWsMessage } from './schemas';
import { ActivitySchema, ChildSchema, DeviceSchema, PolicySchema } from './schemas';

const make = () => {
  const m = new MockApiClient({ latencyMs: 0, simulateRealtime: false });
  m.setToken('mock-token');
  return m;
};

describe('MockApiClient', () => {
  it('requires auth', async () => {
    const m = new MockApiClient({ latencyMs: 0, simulateRealtime: false });
    await expect(m.listChildren()).rejects.toBeInstanceOf(ApiError);
  });

  it('seed data conforms to the contract schemas', async () => {
    const m = make();
    const kids = await m.listChildren();
    expect(kids.map((k) => k.ageBand).sort()).toEqual(['13to17', '8to12', 'under8']);
    for (const k of kids) {
      expect(ChildSchema.safeParse(k).success).toBe(true);
      expect(PolicySchema.safeParse(await m.getPolicy(k.id)).success).toBe(true);
      for (const d of await m.listDevices(k.id)) expect(DeviceSchema.safeParse(d).success).toBe(true);
      const a = await m.getActivity(k.id, { from: '2000-01-01T00:00:00Z', to: '2100-01-01T00:00:00Z' });
      expect(ActivitySchema.safeParse(a).success).toBe(true);
    }
  });

  it('bumps the policy version on every change and lock sets paused', async () => {
    const m = make();
    const [k] = await m.listChildren();
    const p0 = await m.getPolicy(k.id);
    const p1 = await m.putPolicy(k.id, { ...p0, dailyBudgetMinutes: 45 });
    expect(p1.version).toBe(p0.version + 1);
    expect(p1.dailyBudgetMinutes).toBe(45);
    await m.lock(k.id);
    const p2 = await m.getPolicy(k.id);
    expect(p2.paused).toBe(true);
    expect(p2.version).toBe(p1.version + 1);
    await m.unlock(k.id);
    expect((await m.getPolicy(k.id)).paused).toBe(false);
  });

  it('approving more_time adds bonus minutes and removes from pending', async () => {
    const m = make();
    const [req] = (await m.listRequests({ status: 'pending' })).filter((r) => r.kind === 'more_time');
    const before = await m.getPolicy(req.childId);
    await m.answerRequest(req.id, { approved: true, minutes: 20 });
    expect((await m.getPolicy(req.childId)).bonusMinutesToday).toBe(before.bonusMinutesToday + 20);
    expect((await m.listRequests({ status: 'pending' })).find((r) => r.id === req.id)).toBeUndefined();
    await expect(m.answerRequest(req.id, { approved: true })).rejects.toMatchObject({ status: 409 });
  });

  it('failNext makes the next mutation fail (for rollback demos)', async () => {
    const m = make();
    const [k] = await m.listChildren();
    m.failNext();
    await expect(m.lock(k.id)).rejects.toMatchObject({ status: 503 });
    expect((await m.getPolicy(k.id)).paused).toBe(false);
  });

  it('createChild applies ageBand and returns an 8-char pairing code', async () => {
    const m = make();
    const c = await m.createChild({ displayName: 'Ava', birthYear: new Date().getFullYear() - 5 });
    expect(c.ageBand).toBe('under8');
    expect(c.timeZone).toBe('Asia/Dubai');
    const code = await m.createPairingCode(c.id);
    expect(code.code).toMatch(/^[A-Z2-9]{8}$/);
  });

  it('emits realtime messages to subscribers', async () => {
    const m = make();
    const got: ParentWsMessage[] = [];
    const unsub = m.subscribe({ onMessage: (x) => got.push(x) });
    m.simulate(1);
    m.simulate(2);
    unsub();
    expect(got.map((g) => g.kind)).toEqual(['device_status', 'request', 'alert']);
  });
});
