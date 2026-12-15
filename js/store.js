// Saving a plan and coming back to it.
// The plan is saved in this browser as you work (it never leaves the device),
// and can be downloaded as a plan file to keep, move to another computer or share.

// The storage key keeps the old name on purpose, so plans saved before the rename still load.
const KEY = "circular-planner-plan-v2";
const FILE_APP = "Circular Business Check";
// Plan files saved before the rename (9 Dec 2026) carry the old name. They still open.
const FILE_APPS = [FILE_APP, "Circular Business Case Planner"];
const NOT_A_PLAN_FILE = "That file isn't a Circular Business Check plan file.";

// Browser storage can be switched off (private windows, blocked site data), so every
// read and write is wrapped: the page works the same without it, it just can't remember.
export function saveToBrowser(state) {
  try {
    const savedAt = new Date().toISOString();
    localStorage.setItem(KEY, JSON.stringify({ savedAt, plan: state }));
    return savedAt;
  } catch (error) {
    return null;
  }
}

export function loadFromBrowser() {
  try {
    const text = localStorage.getItem(KEY);
    return text ? JSON.parse(text) : null;
  } catch (error) {
    return null;
  }
}

export function clearBrowser() {
  try {
    localStorage.removeItem(KEY);
  } catch (error) {
    // nothing to clear
  }
}

// The plan file: plain JSON, so anyone can see what's in it.
export function planFile(state) {
  return JSON.stringify({ app: FILE_APP, version: 2, savedAt: new Date().toISOString(), plan: state }, null, 2);
}

// Reads a plan file. Gives back the plan, or throws an Error with a message to show.
export function readPlanFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(NOT_A_PLAN_FILE);
  }
  if (!data || !FILE_APPS.includes(data.app) || typeof data.plan !== "object" || data.plan === null) {
    throw new Error(NOT_A_PLAN_FILE);
  }
  return data;
}

// "Fri 20 Nov, 15:04"
export function savedWhen(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "earlier";
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) + ", " +
    date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}
