// dialogue.js — dialogue engine + NPC memory.
// One job: queue lines, advance them, and pick which lines an NPC says
// based on what the player has already done (flags = memory).
import { DIALOGUE, DIALOGUE_COUNT, pipLineIds, maraLineIds } from "./world.js";

export function createDialogue(state) {
  return {
    state,
    queue: [], // line ids waiting to be shown
    current: null, // {id, who, text} on screen, or null
    active: false,
  };
}

// Start a sequence of lines (ids). Records each as "found" for ending stats.
export function startDialogue(dlg, ids) {
  const list = ids.filter((id) => DIALOGUE[id]);
  if (!list.length) return false;
  dlg.queue = [...list];
  advanceDialogue(dlg);
  return true;
}

export function advanceDialogue(dlg) {
  if (!dlg.queue.length) {
    dlg.current = null;
    dlg.active = false;
    return null;
  }
  const id = dlg.queue.shift();
  const line = DIALOGUE[id];
  dlg.current = { id, who: line.who, text: line.text };
  dlg.active = true;
  const st = dlg.state;
  if (!st.dialoguesFound.includes(id)) st.dialoguesFound.push(id);
  st.log.push({ who: line.who, text: line.text });
  if (st.log.length > 60) st.log.shift();
  return dlg.current;
}

export function dialogueActive(dlg) {
  return dlg.active;
}

export function currentLine(dlg) {
  return dlg.current;
}

// Talk to Pip: first meeting is a 2-line intro; afterwards he remembers.
export function talkToPip(dlg) {
  const st = dlg.state;
  const ids = pipLineIds(st);
  st.flags.metPip = true;
  st.flags.pipTalks = (st.flags.pipTalks || 0) + 1;
  return startDialogue(dlg, ids);
}

// Talk to Mara: she remembers the logbook, the tea and the crank.
export function talkToMara(dlg) {
  const st = dlg.state;
  const ids = maraLineIds(st);
  st.flags.metMara = true;
  return startDialogue(dlg, ids);
}

export { DIALOGUE_COUNT };
