/**
 * One press, one request.
 *
 * An impatient double click sent the same change up to three times: a webhook deleted, a website
 * verified, and some twenty other buttons did not switch themselves off while they worked
 * (28 Dec 2026, #3342). The rule lives in one place: the button (or field, or form) whose press is
 * still being answered does not react to another press, and shows that it is working. It comes
 * from the request itself (`watchRequests`), so a new screen has it without doing anything.
 *
 * A button that has changed its name meanwhile (Send became Stop) is a different action and works.
 * So is new text: a second chat message typed while the first is being answered is sent.
 */
type Press = { name: string; text: string };
const working = new Map<Element, Press & { count: number }>();
let lastPressed: { presses: Map<Element, Press>; at: number } | null = null;
/** After this long, a request is no longer taken for the answer to the last press. */
const PRESS_MS = 10_000;

const TEXT = "textarea, input:not([type=password]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=submit]):not([type=button]):not([type=hidden])";
const nameOf = (element: Element) => `${element.getAttribute("aria-label") ?? ""}|${element.textContent ?? ""}`;

/** The text this press would send: the field's own, or that of the form or box around the button. */
function textOf(element: Element): string {
  if (element.matches("input, textarea")) return (element as HTMLInputElement).value;
  let around: Element | null = element.closest("form");
  for (let up = element.parentElement, step = 0; !around && up && step < 3; up = up.parentElement, step += 1) if (up.querySelector(TEXT)) around = up;
  return around ? [...around.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(TEXT)].map((field) => field.value).join("\n") : "";
}

/** The same press once more: same button, and no new text since. A field emptied by sending has none. */
function isRepeat(element: Element): boolean {
  const answering = working.get(element);
  if (!answering) return false;
  const text = textOf(element);
  if (text.trim() && text !== answering.text) return false;
  return element instanceof HTMLFormElement || answering.name === nameOf(element);
}

function pressedElements(event: Event): Element[] {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return [];
  if (event.type === "submit") {
    const submitter = (event as SubmitEvent).submitter;
    return submitter ? [target, submitter] : [target];
  }
  if (event.type === "keydown") {
    const { key, isComposing } = event as KeyboardEvent;
    return key === "Enter" && !isComposing && target.matches("input, textarea") ? [target] : [];
  }
  const button = target.closest("button, [role=button], [role=switch], input[type=submit]");
  return button ? [button] : [];
}

function onPress(event: Event) {
  const elements = pressedElements(event);
  if (!elements.length) return;
  if (elements.some(isRepeat)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  // Read now: many forms empty their fields before the request leaves.
  lastPressed = { presses: new Map(elements.map((element) => [element, { name: nameOf(element), text: textOf(element) }])), at: Date.now() };
}

/** Called once by the page's providers. Returns the way to take it off again. */
export function watchPresses(): () => void {
  const kinds = ["click", "submit", "keydown"] as const;
  for (const kind of kinds) document.addEventListener(kind, onPress, true);
  return () => { for (const kind of kinds) document.removeEventListener(kind, onPress, true); };
}

/** A request that changes something is on its way. Call the result when it is answered. */
export function beginWrite(): () => void {
  if (!lastPressed || Date.now() - lastPressed.at > PRESS_MS) return () => {};
  const { presses } = lastPressed;
  for (const [element, press] of presses) {
    working.set(element, { ...press, count: (working.get(element)?.count ?? 0) + 1 });
    if (!(element instanceof HTMLFormElement)) element.setAttribute("aria-busy", "true");
  }
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    for (const element of presses.keys()) {
      const current = working.get(element);
      if (current && current.count > 1) working.set(element, { ...current, count: current.count - 1 });
      else { working.delete(element); element.removeAttribute("aria-busy"); }
    }
  };
}

const changes = (method?: string) => !/^(GET|HEAD|OPTIONS)$/i.test(method ?? "GET");

/** Asks for something although it is a POST: the button that was pressed last did not send it. */
const ONLY_ASKS = /^\/api\/(offers\/batch|admin\/stop-sale-logs|client-errors?|search|chat)\b/;

/** A change on this site. Search engines, chat bubbles and analytics have their own addresses. */
export function isOwnWrite(url: string, method: string | undefined, origin: string): boolean {
  if (!changes(method)) return false;
  let address: URL;
  try { address = new URL(url, origin); } catch { return false; }
  return address.origin === origin && address.pathname.startsWith("/api/") && !ONLY_ASKS.test(address.pathname);
}

/** Every request of the site that changes something counts. Returns the way to take it off again. */
export function watchRequests(): () => void {
  const original = window.fetch;
  const watched: typeof window.fetch = async (input, init) => {
    const asked = typeof Request !== "undefined" && input instanceof Request ? input : null;
    if (!isOwnWrite(asked ? asked.url : String(input), init?.method ?? asked?.method, window.location.origin)) return original.call(window, input, init);
    const end = beginWrite();
    try { return await original.call(window, input, init); } finally { end(); }
  };
  window.fetch = watched;
  return () => { if (window.fetch === watched) window.fetch = original; };
}
