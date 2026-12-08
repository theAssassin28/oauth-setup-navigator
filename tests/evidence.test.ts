import { test } from "node:test";
import assert from "node:assert/strict";
import { evidenceFor } from "../lib/structure";
import { classifySources } from "../lib/pipeline";
import type { GuideSource } from "../lib/types";

const src = (id: string, type: GuideSource["type"]): GuideSource => ({ id, label: id, url: `https://example.com/${id}`, type, status: "unchecked" });
const composioOnly = [src("s1", "composio")];
const mixed = [src("s1", "composio"), src("s2", "official"), src("s3", "community")];

test("a provider step backed only by Composio's page is unverified, with no ids", () => {
  assert.deepEqual(evidenceFor("official_docs", ["s1"], "Sign in to the Calendly developer portal", composioOnly), { confidence: "unverified" });
});

test("a Composio step may cite Composio's page", () => {
  assert.deepEqual(evidenceFor("official_docs", ["s1"], "Copy the Redirect URI from the Composio Auth Config form", composioOnly), {
    confidence: "official_docs",
    source_ids: ["s1"],
  });
});

test("Composio ids are dropped from provider claims but official ids are kept", () => {
  assert.deepEqual(evidenceFor("official_docs", ["s1", "s2"], "Approval takes one week", mixed), { confidence: "official_docs", source_ids: ["s2"] });
});

test("official_docs backed only by community sources is capped at community", () => {
  assert.deepEqual(evidenceFor("official_docs", ["s3"], "Review takes 2 weeks", mixed), { confidence: "community", source_ids: ["s3"] });
});

test("unknown ids and no ids give unverified", () => {
  assert.deepEqual(evidenceFor("official_docs", ["s9"], "x", mixed), { confidence: "unverified" });
  assert.deepEqual(evidenceFor("community", [], "x", mixed), { confidence: "unverified" });
});

test("a pinned discovery document keeps its stated official type on another domain", () => {
  const out = classifySources([], "gmail", "https://mail.google.com", [
    { url: "https://docs.composio.dev/toolkits/gmail", title: "Composio", type: "composio" },
    { url: "https://accounts.google.com/.well-known/openid-configuration", title: "discovery", type: "official" },
  ]);
  const typeOf = (u: string) => out.find((s) => s.url.includes(u))?.type;
  assert.equal(typeOf("accounts.google.com"), "official");
  assert.equal(typeOf("composio.dev"), "composio");
});

test("uncited official claims need a researched official page, not just the discovery document", async () => {
  const { uncitedConfidence } = await import("../lib/structure");
  const discoveryOnly: GuideSource[] = [{ ...src("s1", "official"), url: "https://api.gusto.com/.well-known/openid-configuration" }, src("s2", "composio")];
  assert.equal(uncitedConfidence("official_docs", "Production access needs a security review", discoveryOnly), "unverified");
  assert.equal(uncitedConfidence("official_docs", "Production access needs a security review", mixed), "official_docs");
  assert.equal(uncitedConfidence("community", "anything", discoveryOnly), "community");
});
