// Keep unfinished work in the current tab only. Never cache credentials.
const prefix = "interviewiq.draft.";
export function readDraft(key: string) {
  try {
    return sessionStorage.getItem(prefix + key);
  } catch {
    return null;
  }
}
export function writeDraft(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(prefix + key);
    else sessionStorage.setItem(prefix + key, value);
    return true;
  } catch {
    return false;
  }
}
export function clearDrafts() {
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(prefix)) sessionStorage.removeItem(key);
  } catch {
    // Storage may be disabled.
  }
}
