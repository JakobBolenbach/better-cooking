// Saving or removing a secret: what follows (`after`, e.g. the binding of the AI key) happens only if it worked.
export interface SecretWriter {
  setSecret: (id: string, value: string) => void;
}

/** True if the secret was written; on a failure nothing else runs. */
export function trySetSecret(st: SecretWriter, id: string, value: string, after?: (value: string) => void): boolean {
  try {
    st.setSecret(id, value);
  } catch {
    return false;
  }
  after?.(value);
  return true;
}
