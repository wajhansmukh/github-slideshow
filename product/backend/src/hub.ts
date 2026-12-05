import type { WebSocket } from 'ws';

export interface Command {
  id: string;
  type: 'policy_update' | 'lock_now' | 'unlock' | 'locate_now' | 'request_answer' | 'release';
  issuedAt: string;
  data: Record<string, unknown>;
}
export interface ParentPush {
  kind: 'alert' | 'device_status' | 'request';
  payload: unknown;
}

/** In-memory registry of live WebSocket connections (single-instance MVP; see CONTRACT-NOTES for scale-out). */
export class Hub {
  private devices = new Map<string, { ws: WebSocket; childId: string }>();
  private parents = new Map<string, Set<WebSocket>>();
  private ackWaiters = new Map<string, () => void>();

  /** Resolves true when the device acks `commandId`, false after `timeoutMs`. */
  waitForAck(commandId: string, timeoutMs: number): Promise<boolean> {
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.ackWaiters.delete(commandId); resolve(false); }, timeoutMs);
      this.ackWaiters.set(commandId, () => { clearTimeout(t); this.ackWaiters.delete(commandId); resolve(true); });
    });
  }
  resolveAck(commandId: string) {
    this.ackWaiters.get(commandId)?.();
  }
  disconnectDevice(deviceId: string, code: number, reason: string) {
    const conn = this.devices.get(deviceId);
    if (conn) { this.devices.delete(deviceId); conn.ws.close(code, reason); }
  }

  addDevice(deviceId: string, childId: string, ws: WebSocket) {
    const prev = this.devices.get(deviceId);
    if (prev && prev.ws !== ws) prev.ws.close(4000, 'replaced by newer connection');
    this.devices.set(deviceId, { ws, childId });
  }
  removeDevice(deviceId: string, ws: WebSocket): boolean {
    const cur = this.devices.get(deviceId);
    if (cur?.ws === ws) {
      this.devices.delete(deviceId);
      return true;
    }
    return false;
  }
  isDeviceConnected(deviceId: string) {
    return this.devices.has(deviceId);
  }
  sendToDevice(deviceId: string, cmd: Command): boolean {
    const conn = this.devices.get(deviceId);
    if (!conn || conn.ws.readyState !== conn.ws.OPEN) return false;
    conn.ws.send(JSON.stringify(cmd));
    return true;
  }

  addParent(familyId: string, ws: WebSocket) {
    let set = this.parents.get(familyId);
    if (!set) this.parents.set(familyId, (set = new Set()));
    set.add(ws);
  }
  removeParent(familyId: string, ws: WebSocket) {
    const set = this.parents.get(familyId);
    set?.delete(ws);
    if (set && set.size === 0) this.parents.delete(familyId);
  }
  pushToFamily(familyId: string, msg: ParentPush) {
    const set = this.parents.get(familyId);
    if (!set) return;
    const data = JSON.stringify(msg);
    for (const ws of set) if (ws.readyState === ws.OPEN) ws.send(data);
  }

  closeAll() {
    for (const { ws } of this.devices.values()) ws.terminate();
    for (const set of this.parents.values()) for (const ws of set) ws.terminate();
    this.devices.clear();
    this.parents.clear();
  }
}
