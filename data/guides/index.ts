// Static imports so curated guides are bundled (no fs access needed on serverless).
import github from "./github.json";
import slack from "./slack.json";
import gmail from "./gmail.json";
import xero from "./xero.json";
import x from "./x.json";

export const curatedGuidesRaw: unknown[] = [github, slack, gmail, xero, x];
