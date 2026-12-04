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

For thirty years, we had a comfortable arrangement with software. You clicked a button, the button did the thing. If it didn't do the thing, it was bad UX and we took it back, adjusted according to user expectations, and kept iterating until the user experience was perfected.

Then we shipped software that didn't need manuals, training, or prior knowledge. Just intuitive, easy-to-use, don't-make-me-think, designed-for-humans software.

But AI products don't *do* things — they *attempt* things. They summarize your contract, draft your email, answer your customer's question about refund policy. And sometimes they do it brilliantly. Sometimes they confidently tell your customer we offer a 200% money-back guarantee, which is not a policy, it's a gift. And then if they do get it correct, we're expected to sift through months of prompts to find the 1 nugget in a lengthy response that we actually need this very second.

Traditional UX has no framework for this. Nielsen's heuristics assume the system does what it says. It was designed against a predictable input/output relationship whereas AI output is a slot machine. "Error prevention"? The error *is* the output sometimes. Conversational UX gets closer, but doesn't necessarily consider the actual UI the user's still forced to navigate.

We need a new name for this challenge. Some are calling it **AX — AI Experience**.

## So what is AI experience design, exactly?

AX is the practice of designing, iterating against human (or synthesized) user testing, and optimizing the human side of AI products. Not the model. Not the pipeline. The *experience* — what it feels like for a human to rely on something that is brilliant, wrong, and wildly confident about both, often within the same conversation.

If UX asks "is this usable?", AX asks harder questions:

- **Is it trustworthy?** Not "does it work" — does the user know *when* it works?
- **What happens when it's wrong?** Can the user recover, or do they just... believe it?
- **Does the user know what to say?** A blank prompt box is a form with no labels.
- **When should the AI shut up?** Handing off to a human is a design feature, not a failure.

That last one comes with a thread tied to much more daunting and haunting questions, especially when considered to more agentic workflows when humans aren't always in the loop; the Hugging Face incident as our most infamous example.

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

The short version: UX designs for a system that blindly obeys. AX designs for a dynamic atonomous system that *thinks* and *guesses*.

## The five domains of AI Experience

I've personally found a lot of value and respect the direction of Shape of AI. They define 6 AI experiences as follows:

- **Wayfinders** - queues on how to use the AI or that it can be used at all
- **Inputs** - the different ways to input your prompt in the appropriate context of the interface
- **Turners** - turns the resulting data into something slightly different through filters, sources, voice, or other parameters
- **Governors** - gives the user governance to have more transparency in the source of information
- **Trust Indicators** - the tiny smidge of hope you can give users that AI is “ethical”, accurate, & trustworthy
- **Dark Matter** - actually addresses the “fucked up-ness” that is AI through either a data ownership indicator (we wouldn’t actually give u the option of NOT storing your data), caveat in shortcomings of the model, or a rating system for gaps & errors in the model
- **Identifiers** - similar to wayfinders, these give the user more queues to specify what is AI vs what isn’t, also includes what you’re calling your AI… ya know like “Diablo” or “Hitler” or whatever you want to call it

What I'd add, if I may, are the following:

- **Hallucination recovery** — When the AI is wrong (not if), can the user *tell*? Citations, confidence indicators, and a path to correction are design work, not model work.
- **Human-AI handoff** — The moment the AI should step aside. Best-designed chat in the world fails if it can't say "this one needs a person" and mean it.
- **Onboarding & expectation setting** — What can this thing actually do? Most AI products leave this for "user discovery" by way of allowing user to fail multiple times
- **Historical Record Navigation** - Aparatus and means a user can navigate that results in accessible historical responses, definitions, agents, contracts, or specific points in time throughout the human to AI conversation.

I believe there's are several large missing experiences in today's AI experiences in that, both the very limited UI and actual behavior still corresponds to an antiquanted experience of the point-and-click experiences from the past. We need an almost additional deminsion not currently considered which is this dynamic, conversation and historic construct we are building throughout any AI to human interation. Today's current solution, at best, is a list of all prior "chats and tasks" we as the human are expected to thumb through and dig to find any of our most meaningful gems. How many of us are doing this? How many humans were asked this question during user testing of this software? 

If human-in-the-loop is considered during agentic tasking, why are human's still put into the designing phase loop and we iterate until the human's can use the greatest technology of our lifetime far more intuitively?

## Why AX is a necessity, not a feature

Two reasons I'm standing on a soapbox instead of just writing "AI UX tips" blog posts:

**Reason 1: The people designing AI products are mostly winging it.** They're brilliant engineers and very good visual designers, but the playbook for "software that guesses" doesn't exist yet. Everyone's copying everyone else's chat UI, and everyone else's chat UI is a text box.

**Reason 2: For now, the user experience expectations of AI are exceeded through novelty, not of actual good experiences.** Receiving responses, homework answers, code, and entire company strategy plans back from an artificial intelligent computer is something humans currently still find novel and rewarding. According to the Hedonic Adaptation pheonomenon, we all have the tendency to quickly return to a relatively stable level of happiness despite major positive changes. Which here means that today I may be thrilled I got my Q1 report done for me, but doing Q4 feels completely ordinary, and trying to dig up Q1's report without success will completely reset my baseline expectations.

This means, so long as humans ARE and stay within the AI loop, it is inevitable that how they experience it will eventually matter very much. That in turn means, there will be 1 company that invests back into developing and iterating with humans on the UX of AI and that that company, will win. 

This is why, here at ProductShift, in spite of a rather cold winter where UX Research and human-center design seems a forgotten science, we are holding our ground, waiting for the return of what will be a resurgence of the human experience in all human-in-the-loop technology experiences.

## Basic Synthesized UX, Demoncratized

Shameless plug, but it's literally what we built User Mirror to do:

Currently User Mirror can take any public website, any selected synthesized user list, and give back instantly generate a report full of suggestions and adjustments to improve engagement, understanding, and human stickiness to your website. This service was expensive and was once reserved to those with the budgets to manually run user testing, but now, can be done a "good enough" job through synthesized users, especially for boutique sites, small businesses, or ecommerce sites where human engagement tweaks can mean big shifts against fierce competition.

But eventually User Mirror will run AI Experience audits. These will also run your website or product through simulated real-user sessions, scores it across the five domains above, and hands you a report with specific, prioritized fixes — not "improve conversational flow" consultant-speak, but "your AI states wrong refund policy with 94% confidence and offers no correction path."

We are currently live, so if you want to see what your own site or AI product looks like through that lens, [run a free audit](/ai-powered-ux). It takes about two minutes, and unlike a human research study, it doesn't require recruiting anyone or paying incentives.

## FAQ: AI Experience (AX), quickly

**Is AX just another name for chatbot UX?**
No. Chatbot UX is one dimension. AX covers every way humans interact with non-deterministic systems — recommendation engines, copilots, search, agents, generative tools. Chat is just where it's most visible.

**Who invented the term AX?**
Nobody "owns" it — several practitioners have used "AI Experience" — but ProductShift is active in the discussion helping to build the category: frameworks, audits, teardowns, and a public vocabulary for the work.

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
