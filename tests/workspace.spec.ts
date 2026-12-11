import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const size = "North America | Renewal period | 30 days.";
const password = "e2e-only-password";
const textFile = (name: string, text: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(text) });

// Place the evidence on the final page, with columns positioned independently.
function tablePdf(pageCount = 2) {
  const stream = (text: string) => "<< /Length " + Buffer.byteLength(text) + " >>\nstream\n" + text + "\nendstream";
  const pages = Array.from({ length: pageCount }, (_, index) => 4 + 2 * index);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [" + pages.map(page => page + " 0 R").join(" ") + "] /Count " + pageCount + " >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...pages.flatMap((page, index) => [
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents " + (page + 1) + " 0 R >>",
      stream(index === pageCount - 1
        ? "BT /F1 12 Tf 40 700 Td (North America) Tj 160 0 Td (Renewal period) Tj 160 0 Td (30 days.) Tj ET"
        : "BT /F1 12 Tf 40 700 Td (Renewal policy introduction) Tj ET"),
    ]),
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(pdf);
    pdf += (index + 1) + " 0 obj\n" + object + "\nendobj\n";
    return offset;
  });
  const xref = Buffer.byteLength(pdf);
  const count = objects.length + 1;
  pdf += "xref\n0 " + count + "\n0000000000 65535 f \n" + offsets.map(offset => String(offset).padStart(10, "0") + " 00000 n \n").join("");
  return Buffer.from(pdf + "trailer\n<< /Size " + count + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
}

test("register, upload a two-page PDF, inspect evidence, replace, delete, and sign back in", async ({ page }) => {
  const email = randomUUID() + "@example.test";
  await page.goto("/");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Ask your documents" })).toBeVisible();

  await page.getByLabel("Choose document").setInputFiles({ name: "renewal.pdf", mimeType: "application/pdf", buffer: tablePdf() });
  await expect(page.getByText("v1 · 2 pages")).toBeVisible();
  const ask = async (question: string) => {
    await page.getByRole("textbox", { name: "Ask a question" }).fill(question);
    await page.getByRole("button", { name: "Send question" }).click();
  };
  await ask("What is the North America renewal period?");
  await expect(page.getByText(size + " [1]", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /renewal\.pdf · p\. 2/ }).click();
  await expect(page.getByRole("dialog")).toContainText(size);
  await page.getByRole("button", { name: "Close source" }).click();
  for (const prompt of ["hi", "Hello there!"]) {
    await ask(prompt);
    const greeting = page.locator(".turn").last();
    await expect(greeting.locator(".reply p")).toHaveText(/^Hi! Ask me a question/);
    await expect(greeting.locator(".source-pill")).toHaveCount(0);
  }
  for (const prompt of ["why", "could u tell about current context u have", "What is the North America cancellation period?"]) {
    await ask(prompt);
    await expect(page.locator(".turn").last().locator(".reply p")).toHaveText(/couldn’t find enough evidence/);
  }

  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Replace renewal.pdf" }).click();
  await (await chooser).setFiles(textFile("renewal-v2.txt", "North America renewal period is 60 days."));
  await expect(page.getByText("v2 · 1 page")).toBeVisible();
  await ask("What is the North America renewal period?");
  await expect(page.getByText("North America renewal period is 60 days. [1]", { exact: true })).toBeVisible();
  await expect(page.getByText(/30 days/)).toHaveCount(0);

  await page.getByRole("button", { name: "Delete renewal-v2.txt" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete document" }).click();
  await expect(page.getByText("renewal-v2.txt")).toHaveCount(0);
  await ask("What is the North America renewal period?");
  await expect(page.getByText(/couldn’t find enough evidence/)).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Ask your documents" })).toBeVisible();
});

test("private evidence, unauthorized changes, invalid uploads, and failed replacement", async ({ playwright, baseURL }) => {
  const owner = await playwright.request.newContext({ baseURL });
  const stranger = await playwright.request.newContext({ baseURL });
  try {
    expect((await stranger.get("/api/documents")).status()).toBe(401);
    for (const client of [owner, stranger]) {
      expect((await client.post("/api/register", { data: { email: randomUUID() + "@example.test", password } })).status()).toBe(201);
    }
    const fake = textFile("invalid.pdf", "invalid bytes");
    expect((await owner.post("/api/documents", { multipart: { file: fake } })).status()).toBe(422);
    expect((await owner.post("/api/documents", { multipart: { file: textFile("blank.txt", "  ") } })).status()).toBe(422);
    const uploaded = await owner.post("/api/documents", { multipart: {
      file: textFile("internal.txt", "Project Orchid renewal amount is 90210 dollars."),
    } });
    expect(uploaded.status()).toBe(201);
    const { id } = await uploaded.json();
    expect(await (await stranger.get("/api/documents")).json()).toEqual([]);
    expect((await stranger.delete("/api/documents/" + id)).status()).toBe(404);
    expect((await stranger.put("/api/documents/" + id, { multipart: { file: fake } })).status()).toBe(404);
    expect((await owner.put("/api/documents/" + id, { multipart: { file: fake } })).status()).toBe(422);
    const ask = { data: { question: "What is the Project Orchid renewal amount?" } };
    expect(await (await stranger.post("/api/chat", ask)).json()).toMatchObject({ sources: [] });
    const reply = await (await owner.post("/api/chat", ask)).json();
    expect(reply.answer).toContain("90210");
    expect(reply.sources).toMatchObject([{ document: id, version: 1 }]);
    expect(await (await owner.post("/api/chat", { data: { question: "Who won the soccer championship?" } })).json()).toMatchObject({ sources: [] });
    expect(await (await stranger.post("/api/chat", { data: { question: "Good morning 👋" } })).json()).toMatchObject({ answer: expect.stringMatching(/^Hi!/), sources: [] });
    expect((await owner.post("/api/chat", { ...ask, headers: { Origin: "https://elsewhere.example" } })).status()).toBe(403);
  } finally {
    await owner.dispose();
    await stranger.dispose();
  }
});

test("retrieves table evidence from page 80 of a PDF", async ({ request }) => {
  expect((await request.post("/api/register", { data: { email: randomUUID() + "@example.test", password } })).status()).toBe(201);
  const response = await request.post("/api/documents", { multipart: {
    file: { name: "long-policy.pdf", mimeType: "application/pdf", buffer: tablePdf(80) },
  } });
  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({ pages: 80 });
  const reply = await request.post("/api/chat", { data: { question: "What is the North America renewal period?" } });
  expect(reply.status()).toBe(200);
  expect(await reply.json()).toMatchObject({
    answer: size + " [1]",
    sources: [{ name: "long-policy.pdf", page: 80, version: 1 }],
  });
});
