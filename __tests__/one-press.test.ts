import { beginWrite, isOwnWrite, watchPresses, watchRequests } from "@/lib/one-press";

/** One press, one request (28 Dec 2026, #3342): the rule every button of these sites has. */
let off: () => void;
beforeEach(() => { document.body.innerHTML = ""; off = watchPresses(); });
afterEach(() => off());

function button(label = "Start Practice") {
  const element = document.createElement("button");
  element.textContent = label;
  document.body.append(element);
  return element;
}

test("a second press while the first is being answered does nothing; afterwards the button works again", () => {
  const start = button();
  const answers: Array<() => void> = [];
  let sent = 0;
  start.addEventListener("click", () => { sent += 1; answers.push(beginWrite()); });
  start.click(); start.click(); start.click();
  expect(sent).toBe(1);
  expect(start.getAttribute("aria-busy")).toBe("true");
  answers[0]();
  expect(start.hasAttribute("aria-busy")).toBe(false);
  start.click();
  expect(sent).toBe(2);
});

test("another button works meanwhile", () => {
  const first = button("Remove Sara"), second = button("Remove Omar");
  let sent = 0;
  for (const element of [first, second]) element.addEventListener("click", () => { sent += 1; beginWrite(); });
  first.click(); second.click();
  expect(sent).toBe(2);
});

test("Enter pressed twice in a field, and a form sent twice, send once", () => {
  document.body.innerHTML = '<form><input name="domain"><button>Add</button></form>';
  const form = document.querySelector("form")!, field = document.querySelector("input")!;
  let fromField = 0, fromForm = 0;
  field.addEventListener("keydown", () => { fromField += 1; beginWrite(); });
  const enter = () => field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  enter(); enter();
  expect(fromField).toBe(1);
  form.addEventListener("submit", (event) => { event.preventDefault(); fromForm += 1; beginWrite(); });
  const send = () => form.dispatchEvent(Object.assign(new Event("submit", { bubbles: true, cancelable: true }), { submitter: document.querySelector("button") }));
  send(); send();
  expect(fromForm).toBe(1);
});

test("a button that became another action (Send, then Stop) still works", () => {
  const send = button("Send");
  const did: string[] = [];
  send.addEventListener("click", () => { did.push(send.textContent!); if (send.textContent === "Send") { beginWrite(); send.textContent = "Stop"; } });
  send.click(); send.click();
  expect(did).toEqual(["Send", "Stop"]);
});

test("a press that only reads or opens something never locks the button", () => {
  const refresh = button("Refresh");
  let pressed = 0;
  refresh.addEventListener("click", () => { pressed += 1; });
  refresh.click(); refresh.click();
  expect(pressed).toBe(2);
});

test("a change on this site holds the button until it is answered, also when it fails", async () => {
  const original = window.fetch;
  let answer: { ok: () => void; fail: () => void };
  const network = jest.fn(() => new Promise<Response>((resolve, reject) => { answer = { ok: () => resolve({ ok: true } as Response), fail: () => reject(new Error("offline")) }; }));
  window.fetch = network as unknown as typeof fetch;
  const stop = watchRequests();
  const remove = button("Remove");
  let last: Promise<unknown> = Promise.resolve();
  remove.addEventListener("click", () => { last = window.fetch("/api/admin/discounts/1", { method: "DELETE" }).catch(() => undefined); });
  for (const end of ["ok", "fail"] as const) {
    network.mockClear();
    remove.click(); remove.click(); remove.click();
    expect(network).toHaveBeenCalledTimes(1);
    answer![end]();
    await last;
    expect(remove.hasAttribute("aria-busy")).toBe(false);
  }
  stop();
  window.fetch = original;
});

test("only a change on this site counts, not a search, a price question or another address", () => {
  const here = "https://dahabexcursions.com";
  expect(isOwnWrite("/api/contact", "POST", here)).toBe(true);
  expect(isOwnWrite("/api/checkout/create-payment-intent", "POST", here)).toBe(true);
  expect(isOwnWrite(`${here}/api/admin/reviews/1`, "PATCH", here)).toBe(true);
  expect(isOwnWrite("/api/contact", undefined, here)).toBe(false);
  expect(isOwnWrite("/api/offers/batch", "POST", here)).toBe(false);
  expect(isOwnWrite("/api/admin/stop-sale-logs", "POST", here)).toBe(false);
  expect(isOwnWrite("https://example-dsn.algolia.net/1/indexes/*/queries", "POST", here)).toBe(false);
  expect(isOwnWrite("http://[", "POST", here)).toBe(false);
});

describe("a chat box, while the first message is being answered", () => {
  function chat() {
    document.body.innerHTML = '<div><input placeholder="Message"><button>Send</button></div>';
    const field = document.querySelector("input")!, send = document.querySelector("button")!;
    const sent: string[] = [];
    // As the screens do it: empty is ignored, the box is emptied, then the request leaves.
    const go = () => { if (!field.value.trim()) return; sent.push(field.value); field.value = ""; beginWrite(); };
    field.addEventListener("keydown", (event) => { if (event.key === "Enter") go(); });
    send.addEventListener("click", go);
    const enter = () => field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    return { field, send, sent, enter };
  }

  test("a second message is sent, by Enter and by the button", () => {
    const { field, send, sent, enter } = chat();
    field.value = "Hello"; enter(); enter();
    field.value = "One more thing"; enter(); enter();
    expect(sent).toEqual(["Hello", "One more thing"]);
    field.value = "And a third"; send.click(); send.click();
    field.value = "And a fourth"; send.click();
    expect(sent).toEqual(["Hello", "One more thing", "And a third", "And a fourth"]);
  });

  test("the same text again, still in the box, is the same press", () => {
    document.body.innerHTML = '<input value="example.com">';
    const field = document.querySelector("input")!;
    let sent = 0;
    field.addEventListener("keydown", () => { sent += 1; beginWrite(); });
    const enter = () => field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    enter(); enter();
    expect(sent).toBe(1);
    field.value = "example.org"; enter(); enter();
    expect(sent).toBe(2);
  });
});
