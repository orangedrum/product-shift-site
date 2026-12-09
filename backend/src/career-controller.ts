import { Request, Response } from 'express';
import { supabase } from './services';
import { generateContentWithFallback } from './ai-service';
import { scrapeUrl } from './analysis-controller';
import { CAREER_ASSET_EXTRACTION_PROMPT, SIDEKICK_CHAT_PROMPT } from './prompts';

// Define a type for the ingestion item
interface IngestionItem {
  rawData?: string;
  sourceUrl?: string;
  documentTypeHint?: 'resume' | 'cover_letter' | 'linkedin_profile' | 'auto'; // Hint for AI
  label?: string; // Optional label for the item, e.g., filename
  // CTO FIX (E-assetType): the Media tab sends the user's explicit type selection but this
  // interface never declared it and the prompt never received it — the chosen type was
  // silently ignored and everything was auto-detected.
  assetType?: 'auto' | 'work_history' | 'case_study' | 'win' | 'skill' | 'talk' | 'writing_sample' | 'recommendation';
}

export const careerIngestHandler = async (req: Request, res: Response) => {
  // Expect an array of ingestion items
  const ingestionItems: IngestionItem[] = req.body.items; 
  if (!ingestionItems || !Array.isArray(ingestionItems) || ingestionItems.length === 0) {
    return res.status(400).json({ error: 'Array of ingestion items required' });
  }

  const allExtractedAssets: any[] = [];

  try {
    // Loop through each item in the array
    for (const item of ingestionItems) {
      let { rawData, sourceUrl, label, documentTypeHint, assetType } = item;
      const role = (item as any).role || (req.body as any).role; // Robust role detection

      if (!rawData && !sourceUrl) {
        console.warn('Skipping ingestion item: Data or URL required.');
        continue; 
      }

      try {
        console.log(`🚀 [CAREER INGEST] Processing item: ${label || sourceUrl || 'raw data'}`);

        // Scrape URL content if provided
        if (sourceUrl && !rawData) {
          // CTO FIX: Defensive check to skip scraping if sourceUrl is clearly raw text
          const isActualUrl = sourceUrl.trim().startsWith('http') || (sourceUrl.includes('.') && !sourceUrl.includes(' '));
          
          if (isActualUrl) {
            try {
               const scraped = await scrapeUrl(sourceUrl);
               rawData = `
                  TITLE: ${scraped.title}
                  VISUAL ASSETS FOUND: ${JSON.stringify(scraped.images)}
                  BODY CONTENT: ${scraped.bodyText}
               `;
               console.log(`✅ Scraped content for URL: ${sourceUrl}`);
            } catch (scrapeErr) {
               console.warn('Scraping failed, falling back to URL-only analysis', scrapeErr);
            }
          } else {
            console.log(`ℹ️ [CAREER INGEST] sourceUrl detected as raw text, skipping scraper.`);
          }
        }

        // Fetch existing asset titles for deduplication context
        const { data: existingAssets } = await supabase.from('career_assets').select('title, company, type');
        const libraryAssets = existingAssets || [];
        const libraryContext = libraryAssets.map(a => `- ${a.type}: ${a.title} (${a.company})`).join('\n');

        // CTO FIX: Generate a hard list of verified employers to ground the AI
        const verifiedEmployers = libraryAssets
          .filter(a => a.type === 'work_history')
          .map(a => a.company)
          .filter((v, i, self) => v && self.indexOf(v) === i)
          .join(', ');

        const prompt = CAREER_ASSET_EXTRACTION_PROMPT(
          rawData || sourceUrl || 'No content provided', 
          libraryContext, 
          role, 
          label, 
          documentTypeHint, 
          verifiedEmployers,
          assetType
        );

          const structuredData = await generateContentWithFallback(prompt);
          
          // CTO FIX (E12-class): tolerant extraction (balanced scan + truncation repair)
          // instead of greedy regex + bare JSON.parse, which silently skipped the item.
          const parsed = extractJsonObject(structuredData);
          if (!parsed) {
            console.error('AI failed to produce valid JSON structure for item:', item);
            continue; // Skip to the next item if AI fails for this one
          }
          
          const { assets } = parsed || { assets: [] };

          // Data Normalization
          const forcedType = assetType && assetType !== 'auto' ? assetType : null; // CTO FIX: honor Jean's explicit Media-tab selection even if the model auto-detects differently
          const normalizedAssets = (assets || []).map((a: any) => ({
            ...a,
            type: forcedType || a.type,
            description: (Array.isArray(a.description) ? (a.description as any[]) : [a.description]).filter((d: string) => typeof d === 'string' && d.length > 0),
            roi_metrics: Array.isArray(a.roi_metrics) ? a.roi_metrics : [],
            skills_demonstrated: Array.isArray(a.skills_demonstrated) ? a.skills_demonstrated : (a.story?.results?.metrics || []),
            story: a.type === 'case_study' || a.type === 'talk' || a.type === 'writing_sample' ? a.story : null, // Only store story for specific types
            is_foundational: !!a.is_foundational,
            start_date: a.start_date || null,
            end_date: a.end_date || null,
            // Ensure visuals is always an array if it exists
            ...(a.story && { 
              story: { ...a.story, visuals: Array.isArray(a.story.visuals) ? a.story.visuals : [] } 
            }),
            source_url: sourceUrl || 'direct_upload'
          }));
          allExtractedAssets.push(...normalizedAssets);

        } catch (e: any) {
          console.error('❌ [CAREER INGEST ERROR] for item:', item, e);
          // Continue processing other items even if one fails
        }
      }

      if (allExtractedAssets.length === 0) {
        return res.status(500).json({ error: 'Ingestion failed for all provided items.', details: 'No assets could be extracted.' });
      }

      res.json({ success: true, assets: allExtractedAssets });
  } catch (e: any) {
    console.error('❌ [CAREER INGEST ERROR]:', e);
    res.status(500).json({ error: 'Ingestion failed', details: e.message });
  }
};

export const generatePitchHandler = async (req: Request, res: Response) => {
  const { jdUrl, jdText, currentResume } = req.body;
  console.log(`🎯 [PITCH GEN] Request — url: ${jdUrl || 'none'}, pastedText: ${!!jdText}, currentAssets: ${currentResume?.assets?.length || 0}`);
  if (!jdUrl && !jdText) return res.status(400).json({ error: 'Provide a JD URL or paste the JD text.' });

  // Stage tracker: if anything throws, we report exactly which stage failed (also logged for Vercel)
  let stage = 'validate-input';
  try {
    // 1. Obtain the Job Description (URL scrape OR direct paste — paste bypasses fragile job-board JS)
    let jdFull = '';
    let scrapedTitle = '';
    if (jdText && jdText.trim()) {
      stage = 'accept-pasted-jd';
      jdFull = `Title: (pasted directly by user)\n\nDescription: ${jdText.trim()}`;
    } else {
      stage = 'scrape-jd';
      const jdData = await scrapeUrl(jdUrl);
      scrapedTitle = (jdData.title || '').trim();
      const body = (jdData.bodyText || '').trim();
      // CTO FIX: Validate scrape quality before letting the AI map against garbage.
      // LOG IT: this path used to fail silently (no Vercel evidence at all).
      if (body.length < 300) {
        const blocked = /403 Forbidden|Access Denied|Just a moment|captcha/i.test(body);
        console.warn(`⚠️ [PITCH GEN] Weak JD scrape at stage=${stage} — ${body.length} chars${blocked ? ' (site blocked the scraper: 403/bot-wall)' : ''}. jdUrl=${jdUrl}. Body preview: ${JSON.stringify(body.slice(0, 120))}`);
        return res.status(422).json({
          error: 'JD_PARSE_WEAK',
          details: blocked
            ? 'This job board blocks automated scraping (403 Forbidden) — no job board can pull it. Copy the full job description text from the page and paste it into the field instead of the URL; it works every time.'
            : 'This page did not yield a readable job description (too little text — many job boards are JavaScript-only). Copy the JD text and paste it into the field instead of the URL.'
        });
      }
      console.log(`✅ [PITCH GEN] JD scraped — ${body.length} chars, title: ${scrapedTitle || 'none'}`);
      jdFull = `Title: ${jdData.title}\n\nDescription: ${body}`;
    }

    // 2. Fetch all Career Assets
    stage = 'fetch-library';
    const { data: assets } = await supabase.from('career_assets').select('*');
    if (!assets || assets.length === 0) {
      return res.status(404).json({ error: 'Library is empty. Please ingest assets first.' });
    }

    // 3. AI Selection Logic (Exhaustive Correlation)
    const prompt = `
      You are a World-Class Executive Recruiter and Strategy Consultant. Jean Kaluza (she/her) is the candidate. 
      Jean is a 'Full-Circle Growth Product Designer'—a rare hybrid who bridges UX Research, High-Velocity Engineering, and Media Buying ROI.

      OBJECTIVE: Analyze the JD and provide a strategic recommendation for Jean's resume.
      
      JOB DESCRIPTION:
      "${jdFull}"

      STRATEGIC MAPPING LOGIC:
      - **THE UNFAIR ADVANTAGE:** Highlight Jean's cross-over skills: UX Research + Production Engineering (Docker, GitHub, Terminal, VS Code). She speaks "developer" better than any UX researcher in the field.
      - **GROWTH FLYWHEEL:** Prioritize assets that prove she implements 'Product-Flywheels' and uses research to trigger psychological levers in media buying.
      - **HEADLINE SCULPTING:** Create a high-authority "Mapped Title" (e.g., "Director of Growth Engineering") that mirrors the JD's level of seniority and function.
      - **FUNCTIONAL TRANSLATION:** Translate legacy titles into JD-optimized power roles. If she acted as a 'GM' at ProductShift, use that title.
      - Do NOT map emerging roles (e.g., 'AI Agent Lead') to time periods before those roles existed (pre-2023).

      AVAILABLE ASSETS:
      ${assets.map(a => {
        const desc = (Array.isArray(a.description) ? a.description.join(' ') : (a.description || '')).substring(0, 400);
        return `
        ID: ${a.id} 
        Type: ${a.type} 
        Title: ${a.title} 
        Company: ${a.company} 
        Foundational: ${!!a.is_foundational}
        Metrics: ${(a.roi_metrics || []).slice(0, 5).join(', ')}
        Description: ${desc}`;
      }).join('\n')}

      TASK:
      1. EDITOR'S CUT — CONCISENESS IS THE MISSION: You are a ruthless editor, not an archivist. Jean's raw library entries are verbose and repetitive; your job is to MERGE overlapping bullets (two bullets saying the same thing become one — keep the version with the harder metric) and CUT anything that doesn't directly serve this JD. Every line must earn its place.
      2. SELECTION CAPS (HARD LIMITS — the server enforces these too):
         - "strategicWorkHistoryIds": AT MOST 5 roles — the 5 BEST matched to this JD, ranked most→least relevant. (Relevant-but-lesser roles stay in the Vault; Jean can re-add them.)
         - "otherSelectedIds", ranked most→least relevant, capped per type: skills ≤ 8, ROI wins ≤ 6, recommendations ≤ 4, case studies ≤ 4, talks ≤ 4, writing samples ≤ 4, tooling ≤ 8.
      3. PROOF OF AUTHORITY: Inside the caps, prioritize hard metrics (%, $) and recognizable industry brands.
      4. TWO-TIERED ARCHITECTURE (STRICT SEPARATION): 
         - TIER 1 (STRATEGIC): senior 'work_history' roles (post-2012) → "strategicWorkHistoryIds".
         - TIER 2 (FOUNDATIONAL): ALL 'work_history' roles marked "Foundational: true" → "foundationalWorkHistoryIds" (no bullet cap; they render with 0 bullets).
         - OTHER ASSETS: all non-work_history assets → "otherSelectedIds".
      5. TOOLING ORIENTATION: Select individual tools (Cursor, Docker, Figma, Make.com) based on whether the JD leans TECHNICAL, DESIGN, or RESEARCH oriented.
      6. RELEVANCE RANKING: Order EVERY ID array most→least relevant to this specific JD — position signals priority to Jean when she prunes.
      7. STRATEGIC REASONING: Provide a 3-sentence justification of how Jean's specific Logic Architecture (including foundational baseline) solves the core threats of this JD.
      8. GAP ANALYSIS: List JD requirements that Jean has NO library assets to prove.
      9. BULLET ENHANCEMENT: For each TIER 1 role: first combine that role's raw description bullets into distinct themes (killing duplicates), then keep the 5 BEST (absolute max 6) most relevant to the JD — one tight line each, metric-first, no repeats across different roles. For TIER 2, provide an empty array [].
      10. DATE PURGE: Strictly exclude years/dates from all generated text to focus on velocity and seniority.
      11. JD PARSE: Extract from the JD text itself: "jdTitle" = the EXACT job title being hired for (not the page title), "jdCompany" = the hiring company/department name. If pasted text lacks them, use null.

      Return a JSON object with: 
      "jdTitle" (STRING or null),
      "jdCompany" (STRING or null),
      "strategicWorkHistoryIds": [ARRAY of UUIDs, max 5, ranked], 
      "foundationalWorkHistoryIds": [ARRAY of UUIDs],
      "otherSelectedIds": [ARRAY of UUIDs, ranked, within the per-type caps],
      "trimmedDescriptions" (OBJECT mapping TIER 1 ID to its merged/capped ARRAY of ≤5 bullet strings),
      "mappedTitle" (STRING), 
      "strategicReasoning" (STRING), 
      "gapAnalysis" (ARRAY of strings).
      - CRITICAL: Do NOT hallucinate assets. If a type (like case_study) is not in the list, DO NOT include it.
      - DIVERSITY: Represent Jean's strongest 4-5 categories within the caps (experience + skills + proof + thought leadership) — no need to force every single category if the JD doesn't call for it.
      - EVIDENCE FIRST: Prioritize assets with hard metrics (ROI) or recognizable industry brands (Disney, Pluralsight, StackPath, UX Cabin).
      - Omit all dates/years from titles/descriptions to prevent bias.
    `;

    stage = 'ai-selection';
    const aiResponse = await generateContentWithFallback(prompt);
    const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('AI returned no JSON — model output was empty or unparseable');
    
    stage = 'parse-selection-json';
    const { strategicWorkHistoryIds, foundationalWorkHistoryIds, otherSelectedIds, trimmedDescriptions, mappedTitle, strategicReasoning, gapAnalysis, jdTitle, jdCompany } = JSON.parse(jsonMatch[0]);
    
    // CTO FIX: HARD CAPS ENFORCED IN CODE — the prompt asks nicely; this guarantees it.
    // Jean prunes from a tight, ranked draft instead of archiving the whole library.
    const assetById = new Map((assets || []).map((a: any) => [a.id, a]));
    const OTHER_CAPS: Record<string, number> = {
      skill: 8, win: 6, recommendation: 4, case_study: 4,
      talk: 4, writing_sample: 4, tooling: 8, narrative_theme: 3,
    };

    const sIds = (strategicWorkHistoryIds || []).slice(0, 5); // top-5 matched roles, ranked
    const fIds = foundationalWorkHistoryIds || [];
    const otherCounts: Record<string, number> = {};
    const oIds = (otherSelectedIds || []).filter((id: string) => {
      const type = (assetById.get(id) as any)?.type || 'other';
      const cap = OTHER_CAPS[type] ?? 6;
      otherCounts[type] = (otherCounts[type] || 0) + 1;
      return otherCounts[type] <= cap;
    });

    // Bullets: max 6 per role even if the model ignored the editorial instruction
    const cappedDescriptions: Record<string, string[]> = {};
    for (const [id, desc] of Object.entries(trimmedDescriptions || {})) {
      cappedDescriptions[id] = Array.isArray(desc) ? (desc as string[]).slice(0, 6) : [];
    }
    console.log(`✂️ [PITCH GEN] Caps applied — strategic roles: ${sIds.length}/5, other assets: ${oIds.length}, bullets/role: ≤6`);
    
    // Filter and merge AI-selected and enhanced data (order = AI's relevance ranking)
    const orderedIds = [...sIds, ...oIds, ...fIds];
    const seen = new Set<string>();
    const curatedPitch = orderedIds
      .filter(id => {
        if (!id || !assetById.has(id) || seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .map(id => assetById.get(id) as any)
      .map(a => {
        const isFoundational = fIds.includes(a.id);
        return {
        ...a,
        is_foundational: isFoundational, // CTO FIX: Force flag based on strategic selection bucket
        // Fallback capped too: raw library entries can hold 30+ bullets
        description: !isFoundational ? (cappedDescriptions[a.id] || (Array.isArray(a.description) ? a.description : []).slice(0, 6)) : []
      }});

    // CTO FIX: PRESERVE MANUAL PICKS — the AI is building on the user's current draft,
    // never replacing it. Any hand-picked asset the AI didn't re-select stays in the draft.
    const selectedIds = new Set(curatedPitch.map((a: any) => a.id));
    const manualPicks = ((currentResume?.assets || []) as any[])
      .filter(a => a && a.id && !selectedIds.has(a.id));
    const finalPitch = [...manualPicks, ...curatedPitch];
    if (manualPicks.length > 0) {
      console.log(`🛡️ [PITCH GEN] Preserved ${manualPicks.length} manual pick(s) the AI did not select.`);
    }

    // Generate strings of the actual data to ground the summary and cover letter
    const curatedAssetContext = finalPitch
      .map(a => `[${a.type.toUpperCase()}] ${a.title} @ ${a.company}: ${(Array.isArray(a.description) ? a.description.join(' ') : (a.description || '')).substring(0, 350)} (Metrics: ${(a.roi_metrics || []).slice(0, 4).join(', ') || 'N/A'})`)
      .join('\n');

    // 4. Generate AI Professional Summary
    stage = 'ai-summary';
    const summaryPrompt = `
      USER IDENTITY: Jean Kaluza (she/her)
      TARGET JD: ${jdFull}
      SPECIFIC SELECTED PROOFS:
      ${curatedAssetContext}

      Write a high-authority, dense 3-4 sentence Professional Summary.
      - **Identity Anchor:** Lead with "Applied AI Strategist & Logic Architect" or "Staff Product Strategist."
      - **The Hook:** Explicitly mention her specialty in building "Functional Test-Mules" for rapid engineering handoff.
      - **The Evidence:** Pivot immediately to her most impressive ROI metrics (e.g., the $1M win at ViewPost or Disney-scale deployments).
      - **Handoff Logic:** Close by stating her fluency in VS Code/Cursor and her ability to bridge the gap between user intent and production hardening.
      - **AGEISM GUARD:** Never use "seasoned" or "veteran." Focus on 15+ years of *execution track record* and modern *velocity*.
      STRICT OUTPUT: Return ONLY the text. Maximum 100 words. No labels, no quotes.`;
    const strategicHook = await generateContentWithFallback(summaryPrompt);

    // 5. Generate AI Cover Letter
    stage = 'ai-cover-letter';
    const clPrompt = `
      USER IDENTITY: Jean Kaluza (she/her)
      TARGET JD: ${jdFull}
      SPECIFIC SELECTED PROOFS:
      ${curatedAssetContext}

      Write a high-stakes, authoritative strategic cover letter. 
      - Reference her background building 'User Mirror' as a "Functional Test-Mule" for productized research.
      - Use at least 3 specific ROI metrics and 2 specific skills from the SELECTED PROOFS provided above.
      - Explain why her "Logic Architect" approach is the specific antidote to the business friction mentioned in the JD.
      - Length: 5-6 substantial, dense paragraphs. Be direct, aggressive, and executive-level. No address blocks or sign-offs.`;
    const coverLetter = await generateContentWithFallback(clPrompt);

    res.json({ 
      success: true, 
      data: {
        assets: finalPitch,
        strategicHook,
        coverLetter,
        targetTitle: jdTitle || scrapedTitle || 'Bespoke Role',
        jdCompany: jdCompany || null,
        mappedTitle: mappedTitle || "Product Strategist & Growth Lead",
        strategicReasoning,
        gapAnalysis
      }
    });
  } catch (e: any) {
    // Stage label tells us exactly where it died (also lands in Vercel function logs)
    console.error(`❌ [PITCH GENERATION ERROR] stage=${stage}:`, e?.message, e?.stack || '');
    res.status(500).json({ error: `Pitch generation failed at stage: ${stage}`, details: `[${stage}] ${e.message}` });
  }
};

// CTO FIX (E12, 2026-12-09): greedy `match(/\{[\s\S]*\}/)` + bare JSON.parse turned ANY
// truncated or prose-wrapped AI reply into a 500 ("Sidekick failed to respond") — and
// truncation is common: free models hit max_tokens mid-JSON on big drafts. This extracts
// the first string-aware balanced object, then attempts truncation repair by closing the
// containers that were left open.
const extractJsonObject = (text: string): any | null => {
  const tryParse = (s: string): any | null => {
    try {
      const v = JSON.parse(s);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    } catch { return null; }
  };

  const start = (text || '').indexOf('{');
  if (start === -1) return null;

  // Pass 1: string-aware balanced scan → the complete object, if the JSON finished.
  let inStr = false, esc = false, depth = 0, end = -1;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { end = i; break; } }
  }
  if (end !== -1) {
    const v = tryParse(text.slice(start, end + 1));
    if (v) return v;
  }

  // Pass 2: truncated output — rebuild the open-container stack and close it.
  const raw = text.slice(start).trimEnd();
  const open: string[] = [];
  inStr = false; esc = false;
  for (const c of raw) {
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (c === '{') open.push('}');
    else if (c === '[') open.push(']');
    else if (c === '}' || c === ']') open.pop();
  }
  const closers = open.slice().reverse().join('');
  const candidates = [
    raw + closers,
    // dangling `"key":` or trailing comma left by the cut
    raw.replace(/"(?:[^"\\]|\\.)*"\s*:\s*$/, '').replace(/,\s*$/, '') + closers,
    // cut landed mid-string → close the string first, then the containers
    (inStr ? raw + '"' : raw.replace(/[:,]\s*$/, '')) + closers,
  ];
  for (const c of candidates) {
    const v = tryParse(c);
    if (v) return v;
  }

  // Last resort: the old greedy match (works when the object is complete but wrapped).
  const m = text.match(/\{[\s\S]*\}/);
  return m ? tryParse(m[0]) : null;
};

export const sidekickChatHandler = async (req: Request, res: Response) => {
  const { message, currentResume } = req.body;
  if (!message) return res.status(400).json({ error: 'Message required' });

  try {
    console.log(`💬 [SIDEKICK CHAT] User message: ${message}`);
    // 1. Fetch library context (FULL rows — we hydrate AI selections from DB truth below)
    // CTO FIX (E11): the error was never checked — a Supabase failure silently produced an
    // EMPTY library, the prompt then told the AI "Library is currently empty", the AI
    // invented asset bodies/IDs, hydration no-oped, and the draft filled with hallucinated
    // content. All with a "successful" response. Fail loudly instead.
    const { data: existingAssets, error: libraryError } = await supabase.from('career_assets').select('*');
    if (libraryError) {
      throw new Error(`Could not load your asset library (${libraryError.message}) — try again in a moment.`);
    }
    const libraryRows = existingAssets || [];
    const libraryById = new Map(libraryRows.map(a => [a.id, a]));
    const libraryContext = libraryRows
      .map(a => `- [ID: ${a.id}] ${a.type}: ${a.title} @ ${a.company} ${a.is_foundational ? '(FOUNDATIONAL)' : ''}`)
      .join('\n');

    const aiResponse = await generateContentWithFallback(SIDEKICK_CHAT_PROMPT(message, libraryContext, currentResume));
    // CTO FIX (E12): use the tolerant extractor (balanced scan + truncation repair) —
    // a bare JSON.parse here was the #1 source of intermittent 500s.
    const data = extractJsonObject(aiResponse);
    if (!data) throw new Error('The Sidekick returned an unreadable strategy (likely truncated). Send the message again — shorter drafts parse more reliably.');
    console.log('🤖 [SIDEKICK RESPONSE]:', JSON.stringify(data, null, 2));

    // CTO FIX (E16): set when this request writes to career_assets, so the frontend knows
    // to refresh the Vault (otherwise it shows ghost/duplicate cards after sidekick edits).
    let libraryChanged = false;

    let reply = data.reply || "I'm not sure how to handle that request, but I'm always learning!";
    let suggestedAssets = data.suggestedAssets || [];

    // CTO FIX: HYDRATE DRAFT FROM DB TRUTH — the AI only decides WHICH assets are in the
    // draft; the server re-hydrates every known asset body (bullets, ROI, tier flag) from
    // the database. This stops hallucinated/dropped bullets and the lost is_foundational
    // flag (see .ai-rules.md §12) that made the three entry points fight each other.
    if (data.updatedResume && Array.isArray(data.updatedResume.assets)) {
      data.updatedResume.assets = data.updatedResume.assets.map((a: any) => {
        // CTO FIX (E13): models sometimes emit bare id strings (or {asset_id}) instead of
        // full objects — those passed through unhydrated, the section filter matched
        // nothing, and the Brag Engine preview rendered ZERO cards while assets.length > 0
        // (so the wipe-guard below never fired). Resolve every known id to DB truth.
        const id = typeof a === 'string' ? a : (a && (a.id || a.asset_id));
        const dbAsset = id ? libraryById.get(id) : null;
        if (dbAsset) {
          return {
            ...dbAsset,
            is_foundational: !!dbAsset.is_foundational, // library tag is ground truth for tiering
            description: Array.isArray(dbAsset.description) ? dbAsset.description : []
          };
        }
        if (typeof a === 'string') return null; // unresolved id → drop; never render blank cards
        return a; // brand-new asset not yet in the library (goes through the Review Queue)
      }).filter(Boolean);

      // CTO FIX: WIPE GUARD — never let an empty AI rewrite destroy a non-empty draft.
      // Runs AFTER hydration: an array of unresolvable ids also ends up empty here.
      const prevCount = currentResume?.assets?.length || 0;
      if (data.updatedResume.assets.length === 0 && prevCount > 0) {
        console.warn(`🛡️ [SIDEKICK] AI returned an EMPTY asset list for a draft with ${prevCount} assets — discarding the rewrite, keeping the reply.`);
        delete data.updatedResume;
      } else {
        console.log(`🛡️ [SIDEKICK] Hydrated ${data.updatedResume.assets.length} draft assets from DB truth.`);
      }
    }

    // CTO Helper: Ensure AI output matches our DB schema (Arrays must be Arrays)
    const normalizeAsset = (a: any) => ({
      ...a,
      description: Array.isArray(a.description) 
        ? a.description 
        : (typeof a.description === 'string' ? a.description.split('\n').map((s: string) => s.trim().replace(/^[•\-\*]\s*/, '')).filter(Boolean) : []),
      roi_metrics: Array.isArray(a.roi_metrics) ? a.roi_metrics : [],
      skills_demonstrated: Array.isArray(a.skills_demonstrated) ? a.skills_demonstrated : [],
      is_foundational: !!a.is_foundational,
      start_date: a.start_date || null,
      end_date: a.end_date || null
    });

    // CTO FIX: Support for Batch Merging/Consolidation
    if (data.action === 'merge' && data.master_asset && data.remove_ids) {
      console.log(`🔄 [MERGE OPERATION] Keeping ${data.master_asset.id}, Removing: ${data.remove_ids.join(', ')}`);
      const normalizedMaster = normalizeAsset(data.master_asset);

      // 1. Update the Master
      const { data: updatedMaster, error: updateError } = await supabase
        .from('career_assets')
        .update(normalizedMaster)
        .eq('id', normalizedMaster.id)
        .select()
        .single();
      
      if (updateError) throw updateError;

      // 2. Purge the Duplicates
      const { error: removeError } = await supabase
        .from('career_assets')
        .delete()
        .in('id', data.remove_ids);
      
      if (removeError) throw removeError;
      libraryChanged = true;

      return res.json({ success: true, reply: `Successfully merged assets into "${updatedMaster.title}".`, suggestedAssets: [updatedMaster], libraryChanged: true });
    }

    // Handle CRUD operations
    if (data.action) {
      switch (data.action) {
        case 'add':
          if (data.asset) {
            const normalizedAsset = normalizeAsset(data.asset);
            const { data: newAsset, error: addError } = await supabase.from('career_assets').insert([normalizedAsset]).select().single();
            if (addError) throw addError;
            libraryChanged = true;
            reply = `Successfully added "${newAsset.title}" (${newAsset.type}) to your library.`;
            // Ensure the new asset includes the ID for potential immediate updates
            data.asset.id = newAsset.id; 
            suggestedAssets = [newAsset]; // Return the newly added asset for immediate display
          } else {
            reply = "I understood you wanted to add an asset, but couldn't find the details. Can you be more specific?";
          }
          break;
        case 'update':
          if (data.asset && data.asset.id) {
            const normalizedAsset = normalizeAsset(data.asset);
            const { data: updatedAsset, error: updateError } = await supabase.from('career_assets').update(normalizedAsset).eq('id', normalizedAsset.id).select().single();
            if (updateError) throw updateError;
            libraryChanged = true;
            reply = `Successfully updated "${updatedAsset.title}" (${updatedAsset.type}) in your library.`;
            suggestedAssets = [updatedAsset];
          } else {
            reply = "I understood you wanted to update an asset, but couldn't find the ID or details. Can you be more specific?";
          }
          break;
        case 'remove':
          // CTO FIX (E15): delete() with a title+type criteria can match MULTIPLE rows and
          // PostgREST wipes them all — silently. Resolve the matches first and delete ONE,
          // telling the user exactly which row went.
          if (data.remove_criteria && data.remove_criteria.id) {
            const { error: removeError } = await supabase.from('career_assets').delete().eq('id', data.remove_criteria.id);
            if (removeError) throw removeError;
            libraryChanged = true;
            reply = `Removed that asset from your library.`;
          } else if (data.remove_criteria && data.remove_criteria.title && data.remove_criteria.type) {
            const { data: matches, error: matchError } = await supabase
              .from('career_assets')
              .select('id, title')
              .eq('title', data.remove_criteria.title)
              .eq('type', data.remove_criteria.type)
              .limit(2);
            if (matchError) throw matchError;
            if (!matches || matches.length === 0) {
              reply = `I couldn't find "${data.remove_criteria.title}" (${data.remove_criteria.type}) in your library — nothing was removed.`;
            } else {
              const { error: oneError } = await supabase.from('career_assets').delete().eq('id', matches[0].id);
              if (oneError) throw oneError;
              libraryChanged = true;
              reply = `Removed "${matches[0].title}" from your library.${matches.length > 1 ? ` ⚠️ ${matches.length} entries matched that title — I removed only one; tell me which company/dates if you meant a different one.` : ''}`;
            }
          } else {
            reply = "I understood you wanted to remove an asset, but couldn't find enough details (ID, or Title and Type). Can you be more specific?";
          }
          break;
        case 'chat':
        default:
          // Regular chat, reply and suggestedAssets are already set
          break;
      }
    }

    res.json({ success: true, reply, suggestedAssets, updatedResume: data.updatedResume, libraryChanged });

  } catch (e: any) {
    console.error('❌ [SIDEKICK CHAT ERROR]:', e);
    res.status(500).json({ error: 'Sidekick failed to respond', details: e.message });
  }
};

export const deleteAssetHandler = async (req: Request, res: Response) => {
  const { id } = req.params;
  try {
    const { error } = await supabase.from('career_assets').delete().eq('id', id);
    if (error) throw error;
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: 'Delete failed', details: e.message });
  }
};

export const publishResumeHandler = async (req: Request, res: Response) => {
  const { resumeData } = req.body;
  if (!resumeData) return res.status(400).json({ error: 'Resume data required' });

  try {
    const payload = {
      target_role: resumeData.targetTitle,
      mapped_title: resumeData.mappedTitle,
      professional_summary: resumeData.strategicHook,
      cover_letter: resumeData.coverLetter,
      selected_assets: resumeData.assets, // Store IDs or objects
      is_live: true
    };

    // CTO FIX: Support for editing already published resumes
    if (resumeData.id) {
      console.log(`♻️ [PUBLISH] Updating existing resume ID: ${resumeData.id}`);
      const { data, error } = await supabase
        .from('career_resumes')
        .update(payload)
        .eq('id', resumeData.id)
        .select()
        .single();
      if (error) throw error;
      return res.json({ success: true, url: `/resume/${data.slug}`, data });
    }

    // Otherwise, create a new one
    const safeTitle = (resumeData.targetTitle || 'bespoke-resume').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
    const slug = `${safeTitle}-${Date.now().toString().slice(-4)}`;
    
    const { data, error } = await supabase.from('career_resumes').insert({
      ...payload,
      slug,
      is_live: true
    }).select().single();

    if (error) throw error;

    res.json({ success: true, url: `/resume/${slug}`, data });
  } catch (e: any) {
    console.error('❌ [PUBLISH ERROR]:', e);
    res.status(500).json({ error: 'Publish failed', details: e.message });
  }
};

export const consolidateWorkHistoryHandler = async (req: Request, res: Response) => {
  try {
    // 1. Fetch all work history assets
    const { data: assets, error: fetchError } = await supabase
      .from('career_assets')
      .select('*')
      .eq('type', 'work_history');
    
    if (fetchError) throw fetchError;
    if (!assets || assets.length === 0) return res.json({ success: true, message: 'No work history found.' });

    // 2. Group by normalized Company (Consolidate multiple roles into one card)
    const groups: Record<string, any[]> = {};
    assets.forEach(a => {
      const key = (a.company || 'Unknown').toLowerCase().trim();
      if (!groups[key]) groups[key] = [];
      groups[key].push(a);
    });

    let consolidatedCount = 0;
    for (const key in groups) {
      const group = groups[key];
      if (group.length > 1) {
        // Pick the first one as the Master Asset
        const master = group[0];
        const others = group.slice(1);

        const allDescriptions = new Set<string>();
        const allRoi = new Set<string>();
        const allSkills = new Set<string>();

        // Collect all data from the group
        group.forEach(asset => {
          (asset.description || []).forEach((d: string) => d && allDescriptions.add(d));
          (asset.roi_metrics || []).forEach((r: string) => r && allRoi.add(r));
          (asset.skills_demonstrated || []).forEach((s: string) => s && allSkills.add(s));
        });

        // Robust case-insensitive deduplication
        const deduplicate = (set: Set<string>) => {
           const unique: string[] = [];
           const seen = new Set<string>();
           set.forEach(val => {
             const normalized = val.toLowerCase().trim();
             if (normalized && !seen.has(normalized)) {
               seen.add(normalized);
               unique.push(val.trim());
             }
           });
           return unique;
        };

        const updatePayload = {
          description: deduplicate(allDescriptions),
          roi_metrics: deduplicate(allRoi),
          skills_demonstrated: deduplicate(allSkills)
        };

        // 3. Persist the giant representation and remove fragments
        await supabase.from('career_assets').update(updatePayload).eq('id', master.id);
        await supabase.from('career_assets').delete().in('id', others.map(o => o.id));
        consolidatedCount += others.length;
      }
    }

    res.json({ success: true, consolidatedCount });
  } catch (e: any) {
    console.error('❌ [CONSOLIDATE ERROR]:', e);
    res.status(500).json({ error: 'Consolidation failed', details: e.message });
  }
};