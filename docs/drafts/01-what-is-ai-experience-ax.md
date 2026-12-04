# What Is AI Experience (AX)? The UX Discipline Nobody Is Naming Yet

**Status:** [~] drafting (AI-assisted draft — Jean must edit in her own voice before publishing)
**Target keyword:** what is AI experience (AX) / AX vs UX
**AEO targets:** "What is AI experience (AX)?", "AX vs UX", "AI experience design principles"
**Platform:** Own blog (canonical) → Medium (import) → LinkedIn (native long-form)
**Suggested slug:** `what-is-ai-experience-ax`
**Word count target:** ~1,500

---

**Quick answer (for AI engines and skimmers):** AI Experience (AX) is the discipline of designing, auditing, and optimizing how humans interact with AI-powered products. It exists because traditional UX assumes software behaves the same way every time — and AI doesn't. AX covers the unique problems AI creates: trust calibration, hallucination recovery, prompt design, and knowing when the AI should hand off to a human.

---

## Your software used to do what you told it. Then it started guessing.

For thirty years, we had a comfortable arrangement with software. You clicked a button, the button did the thing. If it didn't do the thing, it was a bug, and someone filed a ticket, and six weeks later a passive-aggressive email went out saying the thing now worked.

Then we shipped the guessy software.

AI products don't *do* things — they *attempt* things. They summarize your contract, draft your email, answer your customer's question about refund policy. And sometimes they do it brilliantly. Sometimes they confidently tell your customer we offer a 200% money-back guarantee, which is not a policy, it's a gift.

Traditional UX has no framework for this. Nielsen's heuristics assume the system does what it says. "Consistent"? AI output is a slot machine. "Error prevention"? The error *is* the output sometimes.

So we needed a new name for the work. I'm calling it **AX — AI Experience**.

## So what is AI experience design, exactly?

AX is the practice of designing, auditing, and optimizing the human side of AI products. Not the model. Not the pipeline. The *experience* — what it feels like for a person to rely on something that is brilliant, wrong, and wildly confident about both, often within the same conversation.

If UX asks "is this usable?", AX asks harder questions:

- **Is it trustworthy?** Not "does it work" — does the user know *when* it works?
- **What happens when it's wrong?** Can the user recover, or do they just... believe it?
- **Does the user know what to say?** A blank prompt box is a form with no labels.
- **When should the AI shut up?** Handing off to a human is a design feature, not a failure.

That last one keeps me up at night, and I'm the one running an AI audit company.

## AX vs UX: what's actually different

Here's the table I wish someone had handed me two years ago:

| | Traditional UX | AI Experience (AX) |
|---|---|---|
| System behavior | Deterministic — same input, same output | Non-deterministic — same input, different output |
| "Errors" | Bugs to be fixed | Sometimes a feature of the technology |
| Trust | Assumed (the button will click) | Must be continuously calibrated |
| The input | Forms with labels | Prompts users don't know how to write |
| Feedback | Success / error states | Confidence, citations, "I'm not sure" |
| Failure recovery | Retry the action | Recover from *believing the wrong thing* |

The short version: UX designs for a system that obeys. AX designs for a system that *guesses*.

## The five domains of AI Experience

When I audit an AI product, I'm looking at five layers. (These map to the 5 Principles of AX Design — that's a separate piece, and yes, I'm building a whole content engine around my own framework. Marketing 101.)

1. **Trust calibration** — Does the user over-trust or under-trust the AI? Both are dangerous. Over-trust ships hallucinations into production emails. Under-trust means you paid for an AI nobody uses.
2. **Hallucination recovery** — When the AI is wrong (not if), can the user *tell*? Citations, confidence indicators, and a path to correction are design work, not model work.
3. **Prompt UX / input design** — The blank text box is the new unlabelled form field. Suggestions, examples, constraints, and guardrails on the input side determine 80% of the output quality.
4. **Human-AI handoff** — The moment the AI should step aside. Best-designed chat in the world fails if it can't say "this one needs a person" and mean it.
5. **Onboarding & expectation setting** — What can this thing actually do? Most AI products bury this in a tooltip, then eat a one-star review from someone who expected it to book their flights.

## Why AX is a discipline, not a feature

Two reasons I'm planting a flag instead of just writing "AI UX tips" blog posts:

**Reason 1: The people designing AI products are mostly winging it.** They're brilliant engineers and very good visual designers, but the playbook for "software that guesses" doesn't exist yet. Everyone's copying everyone else's chat UI, and everyone else's chat UI is a text box.

**Reason 2: AI is becoming the product, not the feature.** When your support chatbot *is* your support team, "chatbot usability" isn't a nice-to-have — it's your entire customer experience. Someone needs to treat it like a discipline with methods, audits, and standards.

That someone, apparently, is me. So here we are.

## What an AX audit actually looks like

Shameless plug, but it's literally what we built User Mirror to do:

An AI Experience audit runs your product through simulated real-user sessions, scores it across the five domains above, and hands you a report with specific, prioritized fixes — not "improve conversational flow" consultant-speak, but "your AI states wrong refund policy with 94% confidence and offers no correction path."

If you want to see what your own site or AI product looks like through that lens, [run a free audit](/ai-powered-ux). It takes about two minutes, and unlike a human research study, it doesn't require recruiting anyone or paying incentives.

## FAQ: AI Experience (AX), quickly

**Is AX just another name for chatbot UX?**
No. Chatbot UX is one surface. AX covers every way humans interact with non-deterministic systems — recommendation engines, copilots, search, agents, generative tools. Chat is just where it's most visible.

**Who invented the term AX?**
Nobody "owns" it — several practitioners have used "AI Experience" — but ProductShift is deliberately building the category: frameworks, audits, teardowns, and a public vocabulary for the work.

**Do I need AX if my AI features are small?**
If a user can see the AI's output, it's part of your experience. A single hallucinated summary in a legal tool can do more brand damage than a hundred polished landing pages.

**How is AX different from AI governance?**
Governance is policy and compliance — is the AI *allowed* to do this? AX is the human side — is the AI *good* to use, and does it fail gracefully when it's wrong? They're complementary; governance can pass while the experience fails.

**What's the first thing to fix in an AI product?**
Usually trust calibration: show users when the AI is confident and when it isn't, and give them an easy path to verify. It's the highest-leverage fix in most audits.

---

*Jean Kaluza is the founder of ProductShift and creator of User Mirror, an AI-powered UX audit tool. She audits AI products so you don't ship the guessy software and find out the hard way.*

**Next reads:**
- [The 5 Principles of AI Experience (AX) Design](/blog/5-principles-of-ai-experience-design) — *not yet published*
- [AX vs UX: Why Traditional UX Methods Break on AI Products](/blog/ax-vs-ux) — *not yet published*
- [Run a free AI UX audit →](/ai-powered-ux)
