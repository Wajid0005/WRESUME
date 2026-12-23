/**
 * Shared human-voice writing rules to prevent robotic LLM clichés ("AI slop")
 * across WRESUME's Enhance, Tailor, Item Rewrite, and Cover Letter agents.
 */
export const HUMAN_VOICE_RULES = `
WRITING VOICE & REALISM RULES (CRITICAL):
1. Sound like a sharp, thoughtful human builder writing in clean natural English — NEVER dictionary-stiff and NEVER cheesy.
2. STRICTLY BANNED AI CLICHES: Never use words/phrases like "spearheaded", "leveraged", "synergized", "orchestrated", "dynamic", "results-driven", "passionate self-starter", "proven track record", "delve", "tapestry", "testament", "fast-paced environment", or forced metaphors tying personal hobbies to the job.
3. CONCRETE SPECIFICITY: Every bullet should follow a natural [Strong everyday verb] + [What you actually built/solved] + [Real technical mechanism, tool, or grounded outcome].
4. VARY SENTENCE RHYTHM: Don't start every bullet with the same verb ("Built... Built... Built..."). Mix clear human verbs: Designed, Shipped, Automated, Wired, Debugged, Built, Trained, Reduced, Cut, Set up, Refactored.
5. STRICT GROUNDING: Never invent numbers, percentages, dollar figures, user counts, companies, or tech stacks absent from the verified input facts.
`.trim();

export type RewriteLens = 'enhance' | 'depth' | 'concise' | 'replace';

export function describeRewriteLens(mode: RewriteLens): string {
  switch (mode) {
    case 'depth':
      return 'Add crisp technical clarity: highlight real architecture, data flow, stack, or engineering decisions already implied by the verified facts without inventing tools.';
    case 'concise':
      return 'Cut filler words by ~25% so every line hits fast and punches clean for a 6-second recruiter scan.';
    case 'replace':
      return 'Offer a genuinely fresh alternative framing or swap in another strong verified project/experience item from the user’s Personal Info.';
    default:
      return 'Materially upgrade clarity, everyday human punch, and ATS keyword visibility while staying 100% honest and sounding naturally written by a human.';
  }
}
