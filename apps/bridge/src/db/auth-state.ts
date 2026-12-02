import {
  AuthenticationCreds,
  AuthenticationState,
  BufferJSON,
  initAuthCreds,
  proto,
  SignalDataTypeMap,
} from '@whiskeysockets/baileys';
import { query } from './pool';

function cloneWithBufferJson<T>(value: T): T {
  if (value === null || value === undefined) return value;
  return JSON.parse(JSON.stringify(value, BufferJSON.replacer), BufferJSON.reviver);
}

export async function usePostgresAuthState(sessionId: string = 'default'): Promise<{
  state: AuthenticationState;
  saveCreds: () => Promise<void>;
  clearCreds: () => Promise<void>;
}> {
  // Fast In-Memory Cache storing deep-cloned Signal entries so concurrent mutations never corrupt cache
  const localCache = new Map<string, any>();

  // Sequential write queue prevents out-of-order PgBouncer writes on Double Ratchet keys
  let writeQueue: Promise<void> = Promise.resolve();
  const enqueueWrite = (fn: () => Promise<void>): Promise<void> => {
    const next = writeQueue.then(fn, fn);
    writeQueue = next.catch(() => {});
    return next;
  };

  // Helper to read a key from localCache or fallback to wa_auth_keys
  const readData = async (keyId: string): Promise<any> => {
    if (localCache.has(keyId)) {
      return cloneWithBufferJson(localCache.get(keyId));
    }
    try {
      const res = await query(
        'SELECT value FROM public.wa_auth_keys WHERE session_id = $1 AND key_id = $2',
        [sessionId, keyId]
      );
      if (res.rows.length === 0) return null;
      const raw = res.rows[0].value;
      const jsonStr = typeof raw === 'string' ? raw : JSON.stringify(raw);
      const parsed = JSON.parse(jsonStr, BufferJSON.reviver);
      localCache.set(keyId, cloneWithBufferJson(parsed));
      return parsed;
    } catch (err) {
      console.error(`[AuthState] Error reading key ${keyId}:`, err);
      return null;
    }
  };

  // Helper to write a key into localCache and serialize persistence to wa_auth_keys
  const writeData = async (keyId: string, data: any): Promise<void> => {
    const cloned = cloneWithBufferJson(data);
    localCache.set(keyId, cloned);
    return enqueueWrite(async () => {
      const jsonStr = JSON.stringify(cloned, BufferJSON.replacer);
      let lastErr: any;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await query(
            `INSERT INTO public.wa_auth_keys (session_id, key_id, value, updated_at)
             VALUES ($1, $2, $3::jsonb, NOW())
             ON CONFLICT (session_id, key_id)
             DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
            [sessionId, keyId, jsonStr]
          );
          return;
        } catch (err) {
          lastErr = err;
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 150));
          }
        }
      }
      console.error(`[AuthState] Error writing key ${keyId} after retries:`, lastErr);
      throw lastErr;
    });
  };

  // Helper to remove a key from localCache and wa_auth_keys
  const removeData = async (keyId: string): Promise<void> => {
    localCache.delete(keyId);
    return enqueueWrite(async () => {
      try {
        await query(
          'DELETE FROM public.wa_auth_keys WHERE session_id = $1 AND key_id = $2',
          [sessionId, keyId]
        );
      } catch (err) {
        console.error(`[AuthState] Error removing key ${keyId}:`, err);
        throw err;
      }
    });
  };

  // Helper to clear all session credentials on logout
  const clearCreds = async (): Promise<void> => {
    localCache.clear();
    return enqueueWrite(async () => {
      try {
        await query('DELETE FROM public.wa_auth_keys WHERE session_id = $1', [sessionId]);
        console.log(`[AuthState] Cleared all auth keys for session ${sessionId}`);
      } catch (err) {
        console.error(`[AuthState] Error clearing creds for session ${sessionId}:`, err);
      }
    });
  };

  // 1. Load or initialize credentials
  const existingCreds = await readData('creds');
  const creds: AuthenticationCreds = existingCreds || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const data: { [key: string]: any } = {};
          await Promise.all(
            ids.map(async (id) => {
              let value = await readData(`${type}-${id}`);
              if (type === 'app-state-sync-key' && value) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value);
              }
              data[id] = value;
            })
          );
          return data;
        },
        set: async (data) => {
          const tasks: Promise<void>[] = [];
          for (const category of Object.keys(data)) {
            const cat = category as keyof SignalDataTypeMap;
            const items = data[cat];
            if (!items) continue;
            for (const id of Object.keys(items)) {
              const value = items[id];
              const keyId = `${cat}-${id}`;
              if (value) {
                tasks.push(writeData(keyId, value));
              } else {
                tasks.push(removeData(keyId));
              }
            }
          }
          await Promise.all(tasks);
        },
      },
    },
    saveCreds: () => writeData('creds', creds),
    clearCreds,
  };
}
