// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-ines-producer-messages
// Trace hash: sha256:c55d1f86061b21319939824e8bc82c9290f25819021af937601d72854ca51081
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_INES_EMAIL=... WAT_PROFILE_INES_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.use({
  ...devices["Desktop Firefox"],
  locale: "es-ES",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

/** A bug written as a test: reported while it is there, without stopping the path; reported again once fixed. */
async function knownBug(id: string, check: () => Promise<void>): Promise<void> {
  try {
    await check();
  } catch {
    test.info().annotations.push({ type: "known bug", description: `${id} is still there` });
    return;
  }
  test.info().annotations.push({ type: "bug fixed", description: `${id} now holds: record it as held in the trace` });
}

/** The problems an accessibility measure finds on an element now: none when its check holds. */
async function problems(element: Locator, measure: (el: Element) => Measure): Promise<string[]> {
  // Said as a problem rather than waited for, so that expect.poll measures again until the element is there
  if ((await element.count()) === 0) return ["the element is not on the page"];
  return (await element.evaluate(measure)).problems;
}

test("ines: Do the main action end to end, and report anything that looks broken or does not respond in Firefox.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/login");
  });
  await test.step("s2", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_INES_EMAIL"));
  });
  await test.step("s3", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_INES_PASSWORD"));
  });
  await test.step("s4", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s4-visible-1
  });
  await test.step("s5: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s6: Abrir Dashboard para ir a Messages", async () => {
    await page.getByRole("button").nth(3).click();
  });
  await test.step("s7: Abrir Inbox", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s8: Ver la pestana de mensajes", async () => {
    await page.getByRole("button", { name: "Messages 3", exact: true }).click();
  });
  await test.step("s9: Abrir conversacion con Cleo Hart", async () => {
    await page.getByRole("button", { name: "CH wx_cleo 40m This one fits my tape perfectly. 1", exact: true }).click();
  });
  await test.step("s10: Ver el cuadro de mensaje", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11: Escribir respuesta a Cleo", async () => {
    await page.getByRole("textbox", { name: "Write a message", exact: true }).fill("Hola Cleo, ¿sigue disponible el beat?");
  });
  await test.step("s12: Enviar mensaje con Enter", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s13: Probar Shift+Enter para salto de linea", async () => {
    await page.getByRole("textbox", { name: "Write a message", exact: true }).fill("Borrador");
  });
  await test.step("s14", async () => {
    await page.keyboard.press("Shift+Enter");
  });
  await test.step("s15", async () => {
    await page.keyboard.press("x");
  });
  await test.step("s16", async () => {
    await page.getByRole("textbox", { name: "Write a message", exact: true }).fill("Perfecto, te mando el enlace.");
  });
  await test.step("s17: Enviar segundo mensaje con el boton", async () => {
    await page.getByRole("button", { name: "Send message", exact: true }).click();
  });
  await test.step("s18: Abrir la tarjeta del beat adjunto", async () => {
    await page.getByRole("button", { name: "ines owner Beat 1 Ines Profile Owner $25", exact: true }).click();
  });
  await test.step("s19: Volver a la conversacion tras abrir el beat", async () => {
    await page.goBack();
    // Known bug s19-visible-1: this check was false when the path was recorded.
    await knownBug("s19-visible-1", async () => {
      await expect(page.getByText("Back to conversations", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s20", async () => {
    await page.getByRole("button", { name: "Dashboard 2", exact: true }).click();
  });
  await test.step("s21", async () => {
    await page.getByRole("button", { name: "Inbox 2", exact: true }).click();
  });
  await test.step("s22: Volver a Messages", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s23: Abrir Inbox", async () => {
    await page.getByRole("button", { name: "Inbox 2", exact: true }).click();
  });
  await test.step("s24: Abrir Nuevo mensaje", async () => {
    await page.getByRole("button", { name: "New message", exact: true }).click();
    // Known bug s24-accessibleName-1: this check was false when the path was recorded.
    await knownBug("s24-accessibleName-1", async () => {
      await expect.poll(() => problems(page.getByRole("textbox", { name: "Search producers and artists", exact: true }), accessibleName), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s25: Buscar a Aria Stone", async () => {
    await page.getByPlaceholder("Search producers and artists", { exact: true }).fill("Aria");
  });
  await test.step("s26: Abrir conversacion con Aria Stone", async () => {
    await page.getByRole("button", { name: "AS wx_aria Aria Stone Artist", exact: true }).click();
  });
  await test.step("s27: Ver el cuadro de mensaje de Aria", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s28: Abrir perfil de Aria desde la cabecera del mensaje", async () => {
    await page.getByRole("button", { name: "AS wx_aria Aria Stone", exact: true }).click();
  });
  await test.step("s29: Volver del perfil a la conversacion", async () => {
    await page.goBack();
  });
  await test.step("s30: Volver a Inbox tras el perfil", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s31", async () => {
    await page.getByRole("button", { name: "Inbox", exact: true }).click();
  });
  await test.step("s32: Abrir conversacion con Benji Cole", async () => {
    await page.getByRole("button", { name: "BC wx_benji 2h You: Sounds good, send it over.", exact: true }).click();
  });
  await test.step("s33: Abrir opciones de la conversacion", async () => {
    await page.getByRole("button", { name: "Conversation options", exact: true }).click();
  });
  await test.step("s34: Probar bloquear a Benji Cole", async () => {
    await page.getByRole("button", { name: "Block", exact: true }).click();
  });
  await test.step("s35: Confirmar bloqueo de Benji", async () => {
    await page.getByRole("button", { name: "BLOCK", exact: true }).click();
  });
  await test.step("s36: Ver el estado del compositor tras bloquear", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s37: Ver opciones tras bloquear", async () => {
    await page.getByRole("button", { name: "Conversation options", exact: true }).click();
  });
  await test.step("s38: Comprobar si se puede desbloquear desde el menu", async () => {
    await page.getByRole("button", { name: "Block", exact: true }).click();
  });
  await test.step("s39: Cancelar el segundo bloqueo", async () => {
    await page.getByRole("button", { name: "CANCEL", exact: true }).click();
  });
  await test.step("s40: Probar eliminar la conversacion con Benji", async () => {
    await page.getByRole("button", { name: "Delete conversation", exact: true }).click();
  });
  await test.step("s41: Abrir conversacion de Cleo para probar el boton volver", async () => {
    await page.getByRole("button", { name: "CH wx_cleo 4m You: Perfecto, te mando el enlace.", exact: true }).click();
  });
  await test.step("s42: Usar el boton Back to conversations", async () => {
    await page.getByRole("button", { name: "Back to conversations", exact: true }).click();
  });
  await test.step("s43: Ir a Discover para probar compartir un beat en un mensaje", async () => {
    await page.getByRole("button", { name: "Upload beat", exact: true }).click();
  });
  await test.step("s44: Salir de la pantalla de subida sin crear nada", async () => {
    await page.goBack();
  });
  await test.step("s45: Salir de Upload sin crear beat", async () => {
    await page.getByRole("button", { name: "Discover", exact: true }).click();
  });
  await test.step("s46: Probar compartir beat desde el feed", async () => {
    await page.getByRole("button", { name: "Share beat, 0", exact: true }).nth(0).click();
  });
  await test.step("s47: Compartir beat en un mensaje", async () => {
    await page.getByRole("button", { name: "Send in a message", exact: true }).click();
  });
  await test.step("s48: Enviar el beat a la conversacion con Cleo", async () => {
    await page.getByRole("button", { name: "CH wx_cleo", exact: true }).click();
  });
  await test.step("s49", async () => {
    await page.getByRole("textbox", { name: "Note (optional)", exact: true }).fill("¿Te sirve este beat?");
  });
  await test.step("s50: Enviar beat con nota a Cleo", async () => {
    await page.getByRole("button", { name: "SEND", exact: true }).click();
  });
  await test.step("s51: Ir a Inbox a verificar el beat compartido", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s52", async () => {
    await page.getByRole("button", { name: "Inbox", exact: true }).click();
  });
  await test.step("s53: Verificar el beat compartido en la conversacion", async () => {
    await page.getByRole("button", { name: "CH wx_cleo now You: ¿Te sirve este beat?", exact: true }).click();
  });
  await test.step("s54: Ver el final de la conversacion con el beat compartido", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("¿Te sirve este beat?", { exact: true })).toBeVisible(); // s54-visible-1
    await expect(page.getByText("Hola Cleo, ¿sigue disponible el beat?", { exact: true })).toBeVisible(); // s54-visible-2
  });
});

// The measures of the accessibility checks above, run in the page. They are copied from
// web-agent-testers (scripts/a11y.ts), so that this test needs nothing but Playwright.

/** What a measure found: the values in words, and the problems (none when the check holds). */
interface Measure {
  /** What was measured, in words: sizes, colours, ratios. */
  measured: string;
  /** Why the check does not hold, one sentence each; empty when it holds. */
  problems: string[];
  /** Where the measured elements are, in CSS px in their document's viewport, to ring them on a screenshot. */
  boxes: { x: number; y: number; w: number; h: number }[];
  /** Why the measure cannot decide, such as a text on a photo: then a check is neither true nor false. */
  unmeasured?: string;
}

/**
 * The accessible name of a control (WCAG 4.1.2, and 3.3.2 for a field): what a screen reader
 * says for it. The check fails when it has no name, or when a field's only name is its
 * placeholder, which disappears as soon as the person types.
 */
function accessibleName(el: Element): Measure {
  const doc = el.ownerDocument;
  const view = doc.defaultView as Window;
  const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();
  const r = el.getBoundingClientRect();
  const boxes = [{ x: r.left, y: r.top, w: r.width, h: r.height }];
  const hidden = (e: Element): boolean => {
    if (e.getAttribute("aria-hidden") === "true") return true;
    const s = view.getComputedStyle(e);
    return s.display === "none" || s.visibility === "hidden";
  };
  // The name a control takes from what is inside it: its texts, the alt of its images, the names of its parts
  const content = (node: Node): string => {
    if (node.nodeType === 3) return node.textContent ?? "";
    if (node.nodeType !== 1) return "";
    const e = node as Element;
    if (hidden(e)) return "";
    const label = clean(e.getAttribute("aria-label"));
    if (label) return ` ${label} `;
    if (e.tagName === "IMG") return ` ${clean(e.getAttribute("alt"))} `;
    if (e.localName === "svg") return ` ${clean(e.querySelector("title")?.textContent)} `;
    return Array.from(e.childNodes).map(content).join("");
  };
  const input = el as HTMLInputElement;
  const field = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || (el as HTMLElement).isContentEditable;
  const button = el.tagName === "INPUT" && /^(button|submit|reset|image)$/.test(input.type);
  const sources: [string, string][] = [];
  const by = clean(el.getAttribute("aria-labelledby"));
  if (by) sources.push(["aria-labelledby", by.split(" ").map((id) => clean(doc.getElementById(id)?.textContent)).join(" ")]);
  sources.push(["aria-label", el.getAttribute("aria-label") ?? ""]);
  if (el.tagName === "IMG" || (button && input.type === "image")) sources.push(["alt", el.getAttribute("alt") ?? ""]);
  if (button) sources.push(["value", input.value || ({ submit: "Submit", reset: "Reset", image: "Submit" } as Record<string, string>)[input.type] || ""]);
  if ("labels" in el && (el as HTMLInputElement).labels) {
    sources.push(["label", Array.from((el as HTMLInputElement).labels ?? []).map((l) => (l as HTMLElement).innerText).join(" ")]);
  }
  if (!field && !button) sources.push(["text", content(el)]);
  sources.push(["title", el.getAttribute("title") ?? ""]);
  const found = sources.map(([from, name]) => [from, clean(name)]).find(([, name]) => name);
  const placeholder = field ? clean(el.getAttribute("placeholder") ?? el.getAttribute("aria-placeholder")) : "";
  if (found) {
    // A title is a name, but a field with a placeholder and no label shows the person no name either
    if (field && placeholder && !["aria-labelledby", "aria-label", "label"].includes(found[0] as string)) {
      return {
        measured: `name "${found[1]}" from its ${found[0]}, and the placeholder "${placeholder}": no label`,
        problems: [`the field has no label, only the placeholder "${placeholder}", which disappears when the person types`],
        boxes,
      };
    }
    return { measured: `name "${found[1]}" (from its ${found[0]})`, problems: [], boxes };
  }
  if (placeholder) {
    return {
      measured: `no name but the placeholder "${placeholder}"`,
      problems: [`the field has no label, only the placeholder "${placeholder}", which disappears when the person types`],
      boxes,
    };
  }
  return { measured: "no name", problems: ["it has no name: no text, label, aria-label or title, so a screen reader says only what it is, not what it is for"], boxes };
}
