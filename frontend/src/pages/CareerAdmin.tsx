import React, { useState, useEffect, useRef } from 'react';
import { Database, Link as LinkIcon, FileText, Send, Loader2, Trophy, MessageSquare, Sparkles, Trash2, Upload, ExternalLink, Check, Eye, Layout, Wand2, FileSearch, Zap, Globe, Copy, PenTool, AlertCircle, ListChecks, RefreshCcw, X, Edit, ShieldCheck } from 'lucide-react';
import { MarketingCard } from '../components/MarketingCard';
import AdminHeader from '../components/AdminHeader';
import { NeoButton } from '../components/NeoButton';
import { NeoCard } from '../components/NeoCard';
import { AssetCard } from '../components/AssetCard';
import { supabase } from '../lib/supabase';

const CareerAdmin: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [secretKey, setSecretKey] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'pdf' | 'media' | 'library' | 'builder' | 'published'>('builder');
  const [chatInput, setChatInput] = useState('');
  const [sidekickInput, setSidekickInput] = useState('');
  const [librarySearch, setLibrarySearch] = useState('');
  const [libraryFilter, setLibraryFilter] = useState('all');
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Media State
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaLabel, setMediaLabel] = useState('Article');
  const [jdLink, setJdLink] = useState('');

  // Sidebar Chat State
  const [sidekickMessages, setSidekickMessages] = useState<any[]>([
    { sender: 'bot', text: "Ready to assist. Upload a PDF or add a link, and I'll help you refine the results." }
  ]);

  const [results, setResults] = useState<any[]>([]);
  const [pitchReasoning, setPitchReasoning] = useState<string>('');
  const [pitchGaps, setPitchGaps] = useState<string[]>([]);

  const [publishedResumes, setPublishedResumes] = useState<any[]>([]);
  const [pitchPreview, setPitchPreview] = useState<{
    id?: string,
    assets: any[],
    strategicHook: string,
    targetTitle: string,
    mappedTitle: string,
    coverLetter?: string,
    jdCompany?: string | null
  } | null>(null);
  const [previewMode, setPreviewMode] = useState<'resume' | 'cover'>('resume');
  const [documentTypeHint, setDocumentTypeHint] = useState<'auto' | 'resume' | 'cover_letter' | 'linkedin_profile'>('auto'); // For PDF tab
  const [mediaAssetType, setMediaAssetType] = useState<'auto' | 'work_history' | 'case_study' | 'win' | 'skill' | 'talk' | 'writing_sample' | 'recommendation'>('auto'); // For Media tab
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [reviewQueue, setReviewQueue] = useState<any[]>([]);
  const [duplicateGroups, setDuplicateGroups] = useState<any[][]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // CTO Diagnostic: Log state to help identify why layout might be missing
  useEffect(() => {
    if (activeTab === 'builder') {
      console.log('🛠️ [DRAFTING ROOM] Rendered', { 
        hasResults: results.length > 0, 
        hasDraft: !!pitchPreview 
      });
    }
  }, [activeTab, results.length, pitchPreview]);

  // CTO FIX (E21, 2026-12-09): chatEndRef was mounted but never scrolled — in the 300px
  // Builder chat box replies landed below the fold and read as "it didn't answer".
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [sidekickMessages]);

  // CTO FIX (E20, 2026-12-09): the draft lived only in React state — a refresh or route
  // change silently wiped hours of curation. Persist/restore it locally (admin machine).
  useEffect(() => {
    try {
      if (pitchPreview) localStorage.setItem('productShiftDraft', JSON.stringify(pitchPreview));
      else localStorage.removeItem('productShiftDraft');
    } catch { /* storage full/blocked — non-fatal */ }
  }, [pitchPreview]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('productShiftDraft');
      if (!raw) return;
      const draft = JSON.parse(raw);
      if (draft && Array.isArray(draft.assets) && draft.assets.length > 0) {
        setPitchPreview(draft);
        setSidekickMessages(prev => [...prev, { sender: 'bot', text: `📂 Restored your unsaved draft (${draft.assets.length} assets) from your last session.` }]);
      }
    } catch { /* corrupt draft — ignore */ }
  }, []);

  // Filtering logic for the Content Vault
  const filteredResults = (results || []).filter(asset => {
    if (!asset) return false;

    // LEAD ENGINEER UX FIX: Exclude if already present in the active draft
    if (pitchPreview?.assets?.some((a: any) => a?.id === asset.id)) return false;

    const searchLower = (librarySearch || '').toLowerCase();
    
    const titleMatch = (asset.title || '').toLowerCase().includes(searchLower);
    const companyMatch = (asset.company || '').toLowerCase().includes(searchLower);
    const descriptionMatch = Array.isArray(asset.description) 
      ? asset.description.some((d: any) => typeof d === 'string' && d.toLowerCase().includes(searchLower))
      : (typeof asset.description === 'string' && asset.description.toLowerCase().includes(searchLower));
    const skillMatch = (asset.skills_demonstrated || []).some((s: any) => typeof s === 'string' && s.toLowerCase().includes(searchLower));
    const metricMatch = (asset.roi_metrics || []).some((m: any) => typeof m === 'string' && m.toLowerCase().includes(searchLower));
    const storyMatch = asset.story ? JSON.stringify(asset.story).toLowerCase().includes(searchLower) : false;

    const matchesSearch = titleMatch || companyMatch || descriptionMatch || skillMatch || metricMatch || storyMatch;
    
    const matchesFilter = libraryFilter === 'all' || asset.type === libraryFilter;
    
    return matchesSearch && matchesFilter;
  });

  // CTO Helper: Enable live editing of assets within the review queue before approval
  const updateReviewAsset = (index: number, field: string, value: any) => {
    const updatedQueue = [...reviewQueue];
    const asset = { ...updatedQueue[index] };
    if (field.includes('.')) {
      const [obj, sub] = field.split('.');
      asset[obj] = { ...asset[obj], [sub]: value };
    } else {
      asset[field] = value;
    }
    updatedQueue[index] = asset;
    setReviewQueue(updatedQueue);
  };

  // CTO GATEKEEPER: Verify the key against the backend
  const verifyAdminKey = async (key: string) => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/verify', {
        headers: { 'Authorization': `Bearer ${key}` }
      });
      
      if (res.ok) {
        setIsAuthenticated(true);
        localStorage.setItem('productShiftAdminKey', key);
        setAuthError(null);
      } else {
        const data = await res.json();
        throw new Error(data.details || 'Invalid Admin Key');
      }
    } catch (e: any) {
      setIsAuthenticated(false);
      setAuthError(e.message || 'Verification failed');
      localStorage.removeItem('productShiftAdminKey');
    } finally {
      setLoading(false);
    }
  };

  // CTO Helper: Enable live editing of assets within the pitch preview
  const updatePitchAsset = (id: string, field: string, value: any) => {
    if (!pitchPreview) return;
    const updatedAssets = pitchPreview.assets.map(a => {
      if (a.id === id) {
        if (field.includes('.')) {
          const [obj, sub] = field.split('.');
          return { ...a, [obj]: { ...a[obj], [sub]: value } };
        }
        return { ...a, [field]: value };
      }
      return a;
    });
    setPitchPreview({ ...pitchPreview, assets: updatedAssets });
  };

  // CTO FIX: Fetch existing library assets on mount to prevent "data loss" on refresh
  useEffect(() => {
    const storedKey = localStorage.getItem('productShiftAdminKey');
    if (storedKey) {
      setSecretKey(storedKey);
      verifyAdminKey(storedKey);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;

    const fetchLibrary = async () => {
      const { data, error } = await supabase
        .from('career_assets')
        .select('*')
        .order('created_at', { ascending: false });
      
      if (error) {
        console.error('❌ [SUPABASE ERROR] Vault fetch failed:', error.message, error.details);
        return;
      }

      console.log(`📚 [LIBRARY DATA] Successfully fetched ${data?.length || 0} assets.`);
      if (data && data.length > 0) {
        console.log('Sample Asset Data:', { id: data[0].id, title: data[0].title });
      }
      setResults(data || []);
    };
    fetchLibrary();

    // CTO FIX: Consolidated duplicate declarations to a single instance
    const fetchResumes = async () => {
      console.log('📡 [PUBLISHED FETCH] Querying career_resumes...');
      const { data, error } = await supabase.from('career_resumes').select('*').order('created_at', { ascending: false });
      if (error) {
        console.error('❌ [PUBLISHED FETCH ERROR]', error);
      } else if (data) {
        console.log('✅ [PUBLISHED FETCH SUCCESS] Records found:', data.length);
        setPublishedResumes(data);
      }
    };
    fetchResumes();
  }, [isAuthenticated]);

  const handleAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (secretKey.trim()) verifyAdminKey(secretKey.trim());
  };

  const roles = ['Product Management', 'UX Research', 'Design', 'Development', 'Media Buying'];

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    
    setSelectedFiles(files);
    setSidekickMessages(prev => [...prev, { sender: 'bot', text: `${files.length} file(s) loaded. Select document type and click 'Extract' to analyze.` }]);
  };

  const handleBulkIngest = async () => {
    setLoading(true);
    setSidekickMessages(prev => [...prev, { sender: 'user', text: `Ingesting documents and/or media links.` }]);

    // CTO FIX (type-only): widen to match the `documentTypeHint` state (which includes
    // 'linkedin_profile') and declare `assetType`, which the Media tab has always sent —
    // tsc flagged both, and vite build (no typecheck) shipped them silently.
    const ingestionItems: { rawData?: string; sourceUrl?: string; documentTypeHint?: 'resume' | 'cover_letter' | 'linkedin_profile' | 'auto'; assetType?: string; label?: string; }[] = [];

    // 1. Process multiple uploaded files
    for (const file of selectedFiles) {
      try {
        const text = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (e) => resolve(e.target?.result as string);
          reader.onerror = reject;
          reader.readAsText(file);
        });
        ingestionItems.push({ rawData: text, documentTypeHint, label: file.name });
      } catch (err) {
        console.error(`Error reading file ${file.name}:`, err);
      }
    }

    if (chatInput.trim()) {
      ingestionItems.push({ rawData: chatInput, documentTypeHint: documentTypeHint, label: 'Pasted Text' });
    }
    if (mediaUrl.trim()) {
      ingestionItems.push({ sourceUrl: mediaUrl, documentTypeHint: 'auto', label: mediaLabel, assetType: mediaAssetType });
    }

    if (ingestionItems.length === 0) {
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/admin/career/ingest', { // Changed to accept array
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          // CTO FIX (2026-12-09): `storedKey` was OUT OF SCOPE here (it only exists inside
          // verifyAdminKey / handleSidekickSend) → ReferenceError → both ingest buttons
          // ALWAYS failed with "⚠️ Error: storedKey is not defined". Read it directly,
          // like every other handler in this file does.
          'Authorization': `Bearer ${localStorage.getItem('productShiftAdminKey')}` 
        },
        body: JSON.stringify({ items: ingestionItems }) // Send array of items
      });
      
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401) {
          setIsAuthenticated(false);
          setAuthError('Session expired or invalid key. Please re-authenticate.');
          localStorage.removeItem('productShiftAdminKey');
        }
        throw new Error(data.error || data.details || 'Server error');
      }

      setReviewQueue(prev => [...data.assets, ...prev]);
      setChatInput(''); 
      setMediaUrl('');
      setSelectedFiles([]); // Clear queue after successful ingest
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `I found ${data.assets.length} strategic assets! Review them in the queue below.` }]);
    } catch (e: any) {
      console.error(e);
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `⚠️ Error: ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const approveAsset = async (index: number) => {
    const asset = reviewQueue[index];
    
    const payload = {
      title: asset.title,
      company: asset.company || null,
      type: asset.type,
      description: asset.description,
      roi_metrics: asset.roi_metrics,
      role_tag: asset.role_tag || null,
      industry: asset.industry || null,
      is_published: !!asset.is_published,
      skills_demonstrated: asset.skills_demonstrated,
      source_url: asset.source_url,
      story: asset.story || null,
      is_foundational: !!asset.is_foundational,
      start_date: asset.start_date || null,
      end_date: asset.end_date || null
    };

    console.log('💾 [SUPABASE SAVE PAYLOAD]', payload); // CTO DIAGNOSTIC: Log the payload

    const { data, error } = await supabase.from('career_assets').insert([payload]).select().single();
    
    if (error) {
      console.error('❌ Supabase Save Error:', error);
      setSidekickMessages(prev => [...prev, { 
        sender: 'bot', 
        text: `⚠️ Database Error: ${error.message}. Please ensure the 'career_assets' table has columns for: company, role_tag, industry, is_published, and story (JSONB).` 
      }]);
    } else {
      setResults(prev => [data, ...prev]);
      setReviewQueue(prev => prev.filter((_, i) => i !== index));
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `"${asset.title}" approved and saved to database.` }]);
    }
  };

  const discardAsset = (index: number) => {
    setReviewQueue(reviewQueue.filter((_, i) => i !== index));
  };

  const deleteAsset = async (id: string) => {
    if (!window.confirm("Are you sure you want to remove this from your library?")) return;
    try {
      const res = await fetch(`/api/admin/career/assets/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('productShiftAdminKey')}` }
      });
      if (!res.ok) throw new Error('Delete failed');
      setResults(prev => prev.filter(a => a.id !== id));
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: "Asset deleted from the registry." }]);
    } catch (e: any) {
      console.error(e);
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `⚠️ Delete failed: ${e.message}` }]);
    }
  };

  const handlePublishResume = async () => {
    if (!pitchPreview) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/career/publish-resume', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('productShiftAdminKey')}` 
        },
        body: JSON.stringify({ resumeData: pitchPreview })
      });
      const data = await res.json();
      if (data.success) {
        if (pitchPreview.id) {
          // Update existing entry in the list
          setPublishedResumes(prev => prev.map(r => r.id === pitchPreview.id ? data.data : r));
        } else {
          setPublishedResumes(prev => [data.data, ...prev]);
        }
        setActiveTab('published'); // Provide immediate feedback by switching tabs
        setSidekickMessages(prev => [...prev, { sender: 'bot', text: `🚀 RESUME LIVE! Link: ${window.location.origin}${data.url}` }]);
        window.open(data.url, '_blank');
      } else {
        throw new Error(data.error);
      }
    } catch (e: any) {
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `⚠️ Publish Error: ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const deleteResume = async (id: string) => {
    if (!window.confirm("Permanently delete this published resume?")) return;
    const { error } = await supabase.from('career_resumes').delete().eq('id', id);
    if (!error) {
      setPublishedResumes(prev => prev.filter(r => r.id !== id));
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: "Bespoke resume removed from live status." }]);
    }
  };

  const handleEditPublishedResume = (resume: any) => {
    setPitchPreview({
      id: resume.id,
      assets: resume.selected_assets,
      strategicHook: resume.professional_summary,
      targetTitle: resume.target_role,
      mappedTitle: resume.mapped_title,
      coverLetter: resume.cover_letter
    });
    setActiveTab('builder');
    setSidekickMessages(prev => [...prev, { sender: 'bot', text: `I've loaded your published resume for "${resume.target_role}". What tweaks should we make?` }]);
  };

  const handleAddAssetToPitch = (asset: any) => {
    console.log('➕ [DRAFTING ROOM] "Add to Draft" triggered for:', asset.title);
    
    setPitchPreview(prev => {
      if (!prev) {
        console.log('🆕 Initializing new draft with first asset');
        return {
          assets: [asset],
          strategicHook: "Manually curated resume draft.",
          targetTitle: "Bespoke Role",
          mappedTitle: "Product Strategist & Growth Lead",
          coverLetter: "Bespoke cover letter draft."
        };
      }
      if (prev.assets.some(a => a.id === asset.id)) {
        console.warn('⚠️ Asset already exists in draft, skipping.');
        return prev;
      }
      console.log('✅ Appending asset to existing draft. New count:', prev.assets.length + 1);
      return { ...prev, assets: [asset, ...prev.assets] };
    });
  };

  const handleSyncNarrative = async () => {
    if (!pitchPreview) return;
    if (loading) return; // CTO FIX: block overlapping requests (out-of-order responses clobber state)
    setLoading(true);
    setSidekickMessages(prev => [...prev, { sender: 'user', text: "Syncing narrative with my curated selection..." }]);
    
    try {
      const res = await fetch('/api/admin/career/sidekick-chat', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('productShiftAdminKey')}` 
        },
        body: JSON.stringify({ 
          message: "Please re-sculpt my professional summary and cover letter based ONLY on the assets I have hand-picked for this draft.",
          currentResume: pitchPreview
        })
      });
      // CTO FIX (2026-12-09): this handler had NO catch (unhandled rejection = spinner
      // stops, zero feedback) and did a wholesale setPitchPreview() replace that dropped
      // pitchPreview.id (→ next Publish created a DUPLICATE resume), jdCompany, and any
      // field the AI didn't echo. Now: safe parse, real errors shown, MERGE like the
      // main Sidekick path does.
      let data: any = null;
      try { data = await res.json(); } catch { data = null; }
      if (!res.ok || !data?.success) {
        throw new Error(data?.details || data?.error || `Server error (HTTP ${res.status})`);
      }
      if (data.updatedResume && Array.isArray(data.updatedResume.assets) && data.updatedResume.assets.length > 0) {
        setPitchPreview(prev => prev ? {
          ...data.updatedResume,
          strategicHook: data.updatedResume.strategicHook || prev.strategicHook,
          targetTitle: data.updatedResume.targetTitle || prev.targetTitle,
          mappedTitle: data.updatedResume.mappedTitle || prev.mappedTitle,
          coverLetter: data.updatedResume.coverLetter || prev.coverLetter,
          jdCompany: data.updatedResume.jdCompany ?? prev.jdCompany,
          id: prev.id // preserve — losing this made "Publish Live" insert a duplicate row
        } : data.updatedResume);
        setSidekickMessages(prev => [...prev, { sender: 'bot', text: "Narrative synced! I've updated your summary and cover letter to bridge your selected proof points." }]);
      } else {
        setSidekickMessages(prev => [...prev, { sender: 'bot', text: data?.reply || "I couldn't re-sculpt the narrative this time — your draft is untouched. Try again in a moment." }]);
      }
    } catch (e: any) {
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `⚠️ Narrative sync failed: ${e.message}. Your draft is untouched.` }]);
    } finally {
      setLoading(false);
    }
  };

  const findDuplicates = async () => {
    setLoading(true);
    try {
      const { data: assets, error } = await supabase
        .from('career_assets')
        .select('*')
        .eq('type', 'work_history');
      
      if (error || !assets) return;

      // Group by normalized Company + Title
      const groups: Record<string, any[]> = {};
      assets.forEach(a => {
        const key = `${(a.company || 'Unknown').toLowerCase().trim()}|${(a.title || 'Unknown').toLowerCase().trim()}`;
        if (!groups[key]) groups[key] = [];
        groups[key].push(a);
      });

      // Filter to only groups with duplicates
      const dupGroups = Object.values(groups).filter(g => g.length > 1);
      setDuplicateGroups(dupGroups);
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `🔍 Found ${dupGroups.length} duplicate groups in your library. Review them below.` }]);
    } finally {
      setLoading(false);
    }
  };

  const consolidateGroup = async (groupIndex: number) => {
    const group = duplicateGroups[groupIndex];
    if (!group || group.length < 2) return;

    setLoading(true);
    try {
      // Pick the first one as the Master Asset
      const master = group[0];
      const others = group.slice(1);

      const allDescriptions = new Set<string>();
      const allRoi = new Set<string>();
      const allSkills = new Set<string>();

      // Helper to normalize description to array
      const normalizeDescription = (desc: any): string[] => {
        if (Array.isArray(desc)) return desc.filter(d => d);
        if (typeof desc === 'string') {
          return desc.split('\n')
            .map(s => s.trim().replace(/^[•\-\*]\s*/, ''))
            .filter(Boolean);
        }
        return [];
      };

      // Collect all data from the group
      group.forEach(asset => {
        normalizeDescription(asset.description).forEach((d: string) => d && allDescriptions.add(d));
        (asset.roi_metrics || []).forEach((r: string) => r && allRoi.add(r));
        (asset.skills_demonstrated || []).forEach((s: string) => s && allSkills.add(s));
      });

      // Deduplicate (case-insensitive)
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

      // Update the Master
      const { error: updateError } = await supabase.from('career_assets').update(updatePayload).eq('id', master.id);
      if (updateError) throw updateError;

      // Delete the duplicates
      const { error: removeError } = await supabase.from('career_assets').delete().in('id', others.map(o => o.id));
      if (removeError) throw removeError;

      // Remove from duplicate groups
      setDuplicateGroups(prev => prev.filter((_, i) => i !== groupIndex));
      
      // Refresh library
      const { data: updatedAssets } = await supabase.from('career_assets').select('*').order('created_at', { ascending: false });
      if (updatedAssets) setResults(updatedAssets);

      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `✅ Consolidated ${others.length} duplicates into "${master.title}" at ${master.company}.` }]);
    } catch (e: any) {
      console.error(e);
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `⚠️ Consolidation failed: ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const handleConsolidateWorkHistory = async () => {
    if (!window.confirm("This will combine all duplicate work history entries into single 'Master Cards' with unique bullet points. Continue?")) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/career/consolidate-work-history', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('productShiftAdminKey')}` 
        }
      });
      const data = await res.json();
      if (data.success) {
        const { data: updatedAssets } = await supabase.from('career_assets').select('*').order('created_at', { ascending: false });
        if (updatedAssets) setResults(updatedAssets);
        setDuplicateGroups([]);
        setSidekickMessages(prev => [...prev, { sender: 'bot', text: `✨ Library Cleaned! Consolidated ${data.consolidatedCount} duplicate entries into giant work history Master Cards.` }]);
      }
    } catch (e: any) {
      console.error(e);
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `⚠️ Clean failed: ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const handleGeneratePitch = async () => {
    const trimmed = (jdLink || '').trim();
    if (!trimmed) {
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: "⚠️ Paste a JD URL first — or paste the JD text directly if the job board won't render." }]);
      return;
    }
    if (loading) return; // CTO FIX: block overlapping requests (out-of-order responses clobber state)
    setLoading(true);
    setSidekickMessages(prev => [...prev, { sender: 'user', text: `Building pitch for: ${trimmed.length > 60 ? trimmed.slice(0, 60) + '…' : trimmed}` }]);

    // CTO FIX: Accept EITHER a URL or pasted raw JD text (many job boards are JS-only and don't scrape)
    const isUrl = /^https?:\/\//i.test(trimmed) || (trimmed.includes('.') && !trimmed.includes(' '));
    try {
      const res = await fetch('/api/admin/career/generate-pitch', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('productShiftAdminKey')}` 
        },
        body: JSON.stringify({ 
          jdUrl: isUrl ? trimmed : null,
          jdText: isUrl ? null : trimmed,
          currentResume: pitchPreview 
        })
      });
      // CTO FIX: never assume a JSON body (HTML error pages → SyntaxError masked the cause)
      let data: any = null;
      try { data = await res.json(); } catch { data = null; }
      if (!res.ok || !data) throw new Error(`Server error (HTTP ${res.status})`);
      if (data.success) {
        // Backend preserves manual picks and returns the merged draft — safe to set.
        // CTO FIX (E24): keep the draft's id when iterating on a loaded published resume,
        // otherwise the next "Publish Live" silently INSERTS a duplicate row.
        setPitchPreview((prev: any) => (prev?.id && data.data ? { ...data.data, id: prev.id } : data.data));
        setPitchReasoning(data.data.strategicReasoning || '');
        setPitchGaps(data.data.gapAnalysis || []);
        const parsed = `${data.data.targetTitle || 'Role'}${data.data.jdCompany ? ` @ ${data.data.jdCompany}` : ''}`;
        setSidekickMessages(prev => [...prev, { sender: 'bot', text: `Analysis complete! Parsed JD: ${parsed}. I've exhaustively mapped your assets to every requirement and preserved any hand-picked items from your current draft. Review your curated draft below.` }]);
      } else if (data.error === 'JD_PARSE_WEAK') {
        // CTO: this is the #1 real-world failure (job boards block scrapers) — make the
        // fallback unmissable and actionable instead of a generic error string.
        setSidekickMessages(prev => [...prev, { sender: 'bot', text: `⚠️ I couldn't read that job board — it blocks automated scraping.\n\nDo this (10 seconds): select the job description text on the page → copy → paste it into this same field. I'll build your pitch from the pasted text — same result, no scraping needed.` }]);
      } else {
        throw new Error(data.details || data.error);
      }
    } catch (e: any) {
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `⚠️ Pitch Error: ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const handleSidekickSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!sidekickInput.trim()) return;

    // CTO FIX (2026-12-09): never fire two Sidekick requests at once — overlapping
    // responses resolve in arbitrary order and silently clobber each other's draft merges.
    if (loading) return;

    const userMsg = sidekickInput;
    setSidekickInput('');
    setSidekickMessages(prev => [...prev, { sender: 'user', text: userMsg }]);
    setLoading(true);

    const storedKey = localStorage.getItem('productShiftAdminKey');
    if (!storedKey) {
      setLoading(false); // CTO FIX: this early-return used to leave `loading` true forever → every button disabled ("it just stops working")
      setIsAuthenticated(false);
      return;
    }

    try {
      const res = await fetch('/api/admin/career/sidekick-chat', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${storedKey}` 
        },
        body: JSON.stringify({ 
          message: userMsg,
          currentResume: pitchPreview
        })
      });
      
      // CTO FIX: never assume a JSON body — Vercel/nginx error pages are HTML, and
      // res.json() on those threw a SyntaxError that masked the real failure.
      let data: any = null;
      try { data = await res.json(); } catch { data = null; }

      if (!res.ok) {
        console.error(`❌ [SIDEKICK ERROR] ${res.status}:`, data);
        const errorMsg = res.status === 401 
          ? `Authentication Failed. Your key length is ${storedKey?.length}, but the server expects ${data?.debug?.serverLength}. Check console.`
          : (data?.error || `Server error (HTTP ${res.status})`);
        // CTO FIX: surface data.details — the real cause (model chain exhausted, JSON
        // parse failure, Supabase error) used to be dropped, leaving only a generic string.
        const detail = data?.details ? ` — ${data.details}` : '';
        setSidekickMessages(prev => [...prev, { sender: 'bot', text: `⚠️ ${errorMsg}${detail}` }]);
        return;
      }

      // CTO FIX: a 200 with success:false used to render NOTHING at all (silent no-op).
      if (!data?.success) {
        setSidekickMessages(prev => [...prev, {
          sender: 'bot',
          text: `⚠️ ${data?.error || 'The Sidekick could not complete that request.'}${data?.details ? ` — ${data.details}` : ''}`
        }]);
        return;
      }

      // CTO FIX: Defensive structure check to prevent state corruption and work loss
      if (data.updatedResume && !Array.isArray(data.updatedResume.assets)) {
        console.warn('AI returned updatedResume without assets array. Protecting state.', data.updatedResume);
        setSidekickMessages(prev => [...prev, { sender: 'bot', text: "⚠️ I tried to update your draft, but I encountered a structure error. I've kept your current work safe." }]);
      } else {
        setSidekickMessages(prev => [...prev, { sender: 'bot', text: data.reply }]);
      }

      if (data.suggestedAssets && data.suggestedAssets.length > 0) {
         // CTO FIX: dedupe — repeat requests used to stack identical cards in the queue.
         setReviewQueue(prev => {
           const seen = new Set(prev.map((a: any) => `${a.type}|${(a.title || '').toLowerCase().trim()}`));
           const fresh = data.suggestedAssets.filter((a: any) => !seen.has(`${a.type}|${(a.title || '').toLowerCase().trim()}`));
           return [...fresh, ...prev];
         });
         // CTO FIX: the Review Queue only renders on the Extract/Media tabs — pointing at
         // it from the Builder tab read as "nothing happened".
         setSidekickMessages(prev => [...prev, { sender: 'bot', text: `💡 I've sculpted new strategic points based on User Mirror to fill your gaps. Open the Extract or Media tab to review them in the Review Queue.` }]);
      }
      if (data.updatedResume && Array.isArray(data.updatedResume.assets)) {
        // CTO FIX: MERGE, never blank — an empty/partial AI rewrite must not destroy the draft
        setPitchPreview(prev => {
          if (!prev) {
            return data.updatedResume.assets.length > 0 ? data.updatedResume : null;
          }
          return {
            ...data.updatedResume,
            assets: data.updatedResume.assets.length > 0 ? data.updatedResume.assets : prev.assets,
            strategicHook: data.updatedResume.strategicHook || prev.strategicHook,
            targetTitle: data.updatedResume.targetTitle || prev.targetTitle,
            mappedTitle: data.updatedResume.mappedTitle || prev.mappedTitle,
            coverLetter: data.updatedResume.coverLetter || prev.coverLetter,
            jdCompany: data.updatedResume.jdCompany || prev.jdCompany,
            id: prev.id
          };
        });
        setSidekickMessages(prev => [...prev, { sender: 'bot', text: `✨ I've recalibrated your resume and cover letter drafts to reflect the '${userMsg}' direction. You can see the live changes in the Brag Engine preview.` }]);
      }

      // CTO FIX (E16): the Sidekick can add/merge/remove rows in career_assets server-side —
      // refresh the Vault so it stops showing ghost cards (and re-adding them can't duplicate).
      if (data.libraryChanged) {
        const { data: fresh } = await supabase
          .from('career_assets')
          .select('*')
          .order('created_at', { ascending: false });
        if (fresh) setResults(fresh);
      }
    } catch (e: any) {
      setSidekickMessages(prev => [...prev, { sender: 'bot', text: `⚠️ Sidekick Error: ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <NeoCard className="max-w-md w-full" title="Admin Access Required">
          <div className="text-center mb-6">
            <div className="inline-flex p-3 bg-indigo-50 rounded-full mb-4">
              <ShieldCheck className="w-8 h-8 text-indigo-600" />
            </div>
            <p className="text-gray-600 font-medium">Please enter your Admin Secret Key to manage the Career Registry.</p>
          </div>
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <input
              type="password"
              value={secretKey}
              onChange={(e) => setSecretKey(e.target.value)}
              className="w-full p-3 border-2 border-black rounded-lg focus:outline-none focus:shadow-[2px_2px_0px_0px_#000] transition-all font-bold"
              placeholder="Enter Admin Secret Key"
              required
            />
            {authError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-600 text-sm font-bold rounded-lg flex items-center gap-2">
                <AlertCircle size={16} /> {authError}
              </div>
            )}
            <NeoButton type="submit" className="w-full" disabled={loading}>
              {loading ? <Loader2 className="animate-spin" /> : 'Unlock Admin Tools'}
            </NeoButton>
          </form>
        </NeoCard>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <AdminHeader />
      <div className={`container mx-auto px-4 py-12 transition-all duration-500 ${activeTab === 'builder' ? 'max-w-[1600px]' : 'max-w-5xl'}`}>
        <div className="flex items-center gap-4 mb-8">
          <div className="p-3 bg-marketing-gradient rounded-xl shadow-lg">
            <Database className="text-white" size={32} />
          </div>
          <div>
            <h1 className="text-4xl font-bold text-gray-900">Career Registry Manager</h1>
            <p className="text-gray-500">Dump your resumes, links, and talk points here. AI will structure them.</p>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex gap-4 mb-8 border-b border-gray-200">
          <button onClick={() => setActiveTab('pdf')} className={`pb-4 px-2 font-bold text-sm uppercase tracking-widest transition-all ${activeTab === 'pdf' ? 'border-b-4 border-brand-pink text-black' : 'text-gray-400'}`}>
            <div className="flex items-center gap-2"><Upload size={16}/> Ingest Resumes</div>
          </button>
          <button onClick={() => setActiveTab('media')} className={`pb-4 px-2 font-bold text-sm uppercase tracking-widest transition-all ${activeTab === 'media' ? 'border-b-4 border-brand-pink text-black' : 'text-gray-400'}`}> {/* Renamed to Ingest Media */}
            <div className="flex items-center gap-2"><LinkIcon size={16}/> Ingest Media</div>
          </button>
          <button onClick={() => setActiveTab('library')} className={`pb-4 px-2 font-bold text-sm uppercase tracking-widest transition-all ${activeTab === 'library' ? 'border-b-4 border-brand-pink text-black' : 'text-gray-400'}`}>
            <div className="flex items-center gap-2"><Database size={16}/> Library</div>
          </button>
          <button onClick={() => setActiveTab('builder')} className={`pb-4 px-2 font-bold text-sm uppercase tracking-widest transition-all ${activeTab === 'builder' ? 'border-b-4 border-brand-pink text-black' : 'text-gray-400'}`}>
            <div className="flex items-center gap-2"><Wand2 size={16}/> The Brag Engine</div>
          </button>
          <button onClick={() => setActiveTab('published')} className={`pb-4 px-2 font-bold text-sm uppercase tracking-widest transition-all ${activeTab === 'published' ? 'border-b-4 border-brand-pink text-black' : 'text-gray-400'}`}>
            <div className="flex items-center gap-2"><Globe size={16}/> Published</div>
          </button>
        </div>

        <div className={`grid gap-8 ${activeTab === 'builder' ? 'grid-cols-1' : 'lg:grid-cols-12'}`}>
          {/* Left: Active Tab Content */}
          <div className={`${activeTab === 'builder' ? '' : 'lg:col-span-8'} space-y-6`}>
            {(activeTab === 'pdf' || activeTab === 'media' || activeTab === 'library' || activeTab === 'published') && (
              <div className="space-y-6">
                {activeTab === 'pdf' && (
                  <>
                    <MarketingCard className="p-8 border-dashed border-4 border-gray-200 bg-gray-50/30 flex flex-col items-center justify-center text-center">
                       <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" accept=".pdf,.txt,.md" multiple />
                       <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-md mb-4 text-gray-400 cursor-pointer hover:scale-105 transition-transform" onClick={() => fileInputRef.current?.click()}>
                          <Upload size={32} />
                       </div>
                       <h2 className="text-xl font-bold mb-2">Bulk Document Ingestion</h2>
                       <p className="text-gray-500 max-w-sm mb-6 text-sm">Upload your resumes and cover letters. I'll extract strategic points.</p>
                       <div className="w-full space-y-4">
                          {selectedFiles.length > 0 && (
                            <div className="mb-4 text-left">
                              <p className="text-sm font-bold text-gray-700 mb-2">Selected Files:</p>
                              <ul className="list-disc list-inside text-sm text-gray-600">
                                {selectedFiles.map((file, index) => <li key={index}>{file.name}</li>)}
                              </ul>
                            </div>
                          )}
                          <textarea className="w-full h-24 p-4 bg-white border border-gray-200 rounded-xl text-sm" placeholder="Or paste resume text here..." value={chatInput} onChange={(e) => setChatInput(e.target.value)} />
                          <div>
                             <label className="block text-xs font-black uppercase text-gray-400 mb-1">Document Type Hint</label>
                             <select className="w-full p-4 bg-gray-50 border border-gray-200 rounded-xl" value={documentTypeHint} onChange={(e) => setDocumentTypeHint(e.target.value as any)}>
                                <option value="auto">Auto-detect</option>
                                <option value="linkedin_profile">LinkedIn Profile (Ground Truth)</option>
                                <option value="resume">Resume</option>
                                <option value="cover_letter">Cover Letter</option>
                             </select>
                          </div>
                          <NeoButton onClick={handleBulkIngest} disabled={loading} className="bg-marketing-gradient text-white px-12">Extract Strategic Assets</NeoButton>
                        </div>
                    </MarketingCard>

                    {/* Review Queue - Display extracted assets with editing */}
                    {reviewQueue.length > 0 && (
                      <div className="mt-8">
                        <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
                          <FileText className="text-indigo-600" />
                          Review Queue ({reviewQueue.length} assets) - Edit before approving
                        </h3>
                        <div className="grid md:grid-cols-2 gap-4">
                          {reviewQueue.map((asset, index) => (
                            <AssetCard 
                              key={index} 
                              asset={asset} 
                              mode="review" 
                              onUpdate={(id, field, value) => updateReviewAsset(index, field, value)}
                              onAction={(action) => action === 'approve' ? approveAsset(index) : discardAsset(index)} 
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {activeTab === 'media' && (
                  <>
                    <MarketingCard className="p-8">
                      <h2 className="text-xl font-bold mb-6 flex items-center gap-2"><LinkIcon className="text-indigo-600" /> Strategic Media Ingestion</h2>
                      <p className="text-gray-500 text-sm mb-6">Ingest content from URLs like LinkedIn services pages, articles, talks, or project portfolios. Specify the asset type to help categorize correctly.</p>
                      <div className="space-y-4">
                        <div>
                           <label className="block text-xs font-black uppercase text-gray-400 mb-1">Source URL</label>
                           <input type="text" className="w-full p-4 bg-gray-50 border border-gray-200 rounded-xl" placeholder="https://www.linkedin.com/services/page/..." value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                             <label className="block text-xs font-black uppercase text-gray-400 mb-1">Asset Label</label>
                             <input type="text" className="w-full p-4 bg-gray-50 border border-gray-200 rounded-xl" placeholder="e.g., Appic - Marketing Strategy" value={mediaLabel} onChange={(e) => setMediaLabel(e.target.value)} />
                          </div>
                          <div>
                             <label className="block text-xs font-black uppercase text-gray-400 mb-1">Asset Type</label>
                             <select className="w-full p-4 bg-gray-50 border border-gray-200 rounded-xl" value={mediaAssetType} onChange={(e) => setMediaAssetType(e.target.value as any)}>
                                <option value="auto">Auto-detect</option>
                                <option value="work_history">Work Experience</option>
                                <option value="case_study">Case Study</option>
                                <option value="win">Win / ROI</option>
                                <option value="skill">Skill</option>
                                <option value="talk">Talk / Presentation</option>
                                <option value="writing_sample">Writing Sample</option>
                                <option value="recommendation">Recommendation</option>
                             </select>
                          </div>
                        </div>
                        <NeoButton onClick={handleBulkIngest} disabled={loading} className="w-full bg-black text-white py-4 mt-4">Extract Strategic Value</NeoButton>
                      </div>
                    </MarketingCard>

                    {/* Review Queue - Display extracted assets with editing */}
                    {reviewQueue.length > 0 && (
                      <div className="mt-8">
                        <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
                          <FileText className="text-indigo-600" />
                          Review Queue ({reviewQueue.length} assets) - Edit before approving
                        </h3>
                        <div className="grid md:grid-cols-2 gap-4">
                          {reviewQueue.map((asset, index) => (
                            <AssetCard 
                              key={index} 
                              asset={asset} 
                              mode="review" 
                              onUpdate={(id, field, value) => updateReviewAsset(index, field, value)}
                              onAction={(action) => action === 'approve' ? approveAsset(index) : discardAsset(index)} 
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {activeTab === 'library' && (
                  <div className="space-y-6">
                     <div className="flex gap-4">
                        <input type="text" value={librarySearch} onChange={(e) => setLibrarySearch(e.target.value)} className="flex-1 p-4 bg-white border border-gray-200 rounded-2xl shadow-sm" placeholder="Search history..." />
                   <select 
                      value={libraryFilter} 
                      onChange={(e) => setLibraryFilter(e.target.value)}
                      className="p-4 bg-white border border-gray-200 rounded-2xl shadow-sm font-bold text-sm outline-none focus:border-brand-pink"
                   >
                      <option value="all">All Assets</option>
                      <option value="work_history">Professional Experience</option>
                      <option value="case_study">Strategic Case Studies</option>
                      <option value="win">ROI & Major Wins</option>
                      <option value="skill">Expertise Pillars</option>
                      <option value="talk">Talks</option>
                      <option value="writing_sample">Writing</option>
                      <option value="recommendation">Recommendations</option>
                      <option value="narrative_theme">Themes</option>
                   </select>
                        <NeoButton onClick={findDuplicates} variant="secondary" className="h-14 px-6 font-black" disabled={loading}>
                           {loading ? <Loader2 className="animate-spin" /> : 'Find Duplicates'}
                        </NeoButton>
                        {duplicateGroups.length > 0 && (
                          <NeoButton onClick={handleConsolidateWorkHistory} variant="danger" className="h-14 px-6 font-black">
                            Consolidate All ({duplicateGroups.length} groups)
                          </NeoButton>
                        )}
                     </div>

                     {/* Duplicate Groups Display */}
                     {duplicateGroups.length > 0 && (
                       <div className="space-y-6">
                         <h3 className="text-xl font-bold text-red-600 flex items-center gap-2">
                           <AlertCircle className="text-red-600" />
                           Duplicate Groups Found ({duplicateGroups.length})
                         </h3>
                         {duplicateGroups.map((group, groupIdx) => (
                           <div key={groupIdx} className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-6">
                             <div className="flex items-center justify-between mb-4">
                               <h4 className="font-bold text-lg">
                                 {group[0].company} — {group[0].title}
                               </h4>
                               <div className="flex gap-2">
                                 <NeoButton onClick={() => consolidateGroup(groupIdx)} variant="primary" className="h-10 px-4 text-sm">
                                   Combine ({group.length})
                                 </NeoButton>
                                 <button onClick={() => setDuplicateGroups(prev => prev.filter((_, i) => i !== groupIdx))} className="p-2 text-gray-400 hover:text-gray-600">
                                   <X size={18} />
                                 </button>
                               </div>
                             </div>
                             <div className="grid md:grid-cols-2 gap-4">
                               {group.map((asset, idx) => (
                                 <div key={asset.id} className={`p-4 rounded-xl border-2 ${idx === 0 ? 'bg-green-50 border-green-300' : 'bg-white border-gray-200 opacity-70'}`}>
                                   {idx === 0 && <span className="text-xs font-bold text-green-600 uppercase tracking-wider">Master</span>}
                                   <p className="text-sm text-gray-600 mt-1">{asset.description?.length || 0} bullet points, {asset.roi_metrics?.length || 0} metrics</p>
                                 </div>
                               ))}
                             </div>
                           </div>
                         ))}
                       </div>
                     )}

                      <div className="grid md:grid-cols-2 gap-4">
                         {filteredResults.map((asset) => <AssetCard key={asset.id} asset={asset} mode="library" onAction={(_, id) => id && deleteAsset(id)} />)}
                      </div>
                   </div>
                 )}

                {activeTab === 'published' && (
                  <div className="space-y-6">
                    <h2 className="text-2xl font-black mb-6 flex items-center gap-2"><Globe className="text-indigo-600" /> Published Resumes</h2>
                    <div className="grid md:grid-cols-2 gap-4">
                      {publishedResumes.map((resume) => (
                        <div key={resume.id} className="p-6 bg-white border border-gray-100 rounded-2xl shadow-sm hover:shadow-md transition-all group">
                          <div className="flex justify-between items-start mb-4">
                            <div>
                              <p className="text-[10px] font-black text-indigo-500 uppercase tracking-widest mb-1">Tailored For</p>
                              <h3 className="font-bold text-xl text-gray-900 line-clamp-1 mb-1">{resume.target_role}</h3>
                              <p className="text-xs text-gray-500 font-bold uppercase tracking-wider">{resume.mapped_title}</p>
                            </div>
                            <button onClick={() => deleteResume(resume.id)} className="p-2 text-gray-300 hover:text-red-500 transition-colors">
                              <Trash2 size={18} />
                            </button>
                          </div>
                          <div className="flex items-center justify-between mt-6 pt-4 border-t border-gray-50">
                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                              Created: {new Date(resume.created_at).toLocaleDateString()}
                            </span>
                            <div className="flex gap-3">
                               <button 
                                 onClick={() => handleEditPublishedResume(resume)}
                                 className="text-gray-400 hover:text-brand-pink transition-colors"
                                 title="Edit in Builder"
                               >
                                 <Edit size={18} />
                               </button>
                               <button 
                                 onClick={() => {
                                   navigator.clipboard.writeText(`${window.location.origin}/resume/${resume.slug}`);
                                   alert('Link copied to clipboard!');
                                 }} 
                                 className="text-gray-400 hover:text-indigo-600 transition-colors"
                                 title="Copy Link"
                               >
                                 <Copy size={18} />
                               </button>
                               <a 
                                 href={`/resume/${resume.slug}`} 
                                 target="_blank" 
                                 rel="noopener noreferrer" 
                                 className="text-gray-400 hover:text-indigo-600 transition-colors"
                                 title="View Live"
                               >
                                 <ExternalLink size={18} />
                               </a>
                            </div>
                          </div>
                        </div>
                      ))}
                      {publishedResumes.length === 0 && (
                        <div className="col-span-2 py-20 text-center bg-gray-50 rounded-2xl border-2 border-dashed border-gray-200">
                          <p className="text-gray-400 font-bold italic">No published resumes yet. Build one in the Brag Engine!</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'builder' && (
              <div className="grid lg:grid-cols-12 gap-8 items-start animate-fade-in">
                <div className="lg:col-span-7 space-y-6">
                  <MarketingCard className="p-8 bg-black text-white">
                     <h2 className="text-2xl font-black mb-2 flex items-center gap-2 text-brand-pink"><Wand2 /> The Brag Engine</h2>
                     <p className="text-[10px] uppercase tracking-widest text-gray-400 font-bold mb-4">Flow: 1) Paste JD → Consult · 2) Refine with Registry Sidekick · 3) Vault tweaks · 4) Sync → Publish</p>
                     <div className="flex gap-3">
                        <input type="text" value={jdLink} onChange={(e) => setJdLink(e.target.value)} className="flex-1 p-4 bg-gray-900 border-2 border-gray-800 rounded-xl focus:border-brand-pink outline-none" placeholder="Paste JD URL — or the JD text directly..." />
                        <NeoButton onClick={handleGeneratePitch} disabled={loading} className="bg-brand-pink text-black font-bold">
                           {loading ? <Loader2 className="animate-spin" /> : 'Consult Sidekick'}
                        </NeoButton>
                     </div>
                  </MarketingCard>

                  {!pitchPreview ? (
                    <div className="p-24 border-2 border-dashed border-gray-200 rounded-3xl text-center opacity-40 bg-white">
                      <Sparkles size={48} className="mx-auto text-gray-300 mb-4" />
                      <h3 className="text-xl font-bold">Your Draft is Empty</h3>
                      <p className="text-sm">Enter a JD link or add assets from the Vault on the right.</p>
                    </div>
                  ) : (
                    <div className="bg-white border border-gray-100 rounded-3xl p-8 shadow-xl">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
                         {pitchReasoning && (
                           <div className="p-5 bg-indigo-50/50 border border-indigo-100 rounded-2xl">
                             <h4 className="text-[10px] font-black uppercase text-indigo-600 mb-2 flex items-center gap-1"><Sparkles size={12}/> Consultant Logic</h4>
                             <p className="text-xs text-indigo-900 italic">"{pitchReasoning}"</p>
                           </div>
                         )}
                         {pitchGaps.length > 0 && (
                           <div className="p-5 bg-amber-50/50 border border-amber-100 rounded-2xl">
                             <h4 className="text-[10px] font-black uppercase text-amber-600 mb-2 flex items-center gap-1"><ListChecks size={12}/> Logic Gaps</h4>
                             <ul className="space-y-1">
                                {pitchGaps.slice(0, 3).map((gap, i) => (
                                  <li key={i} className="text-[10px] text-amber-900 font-bold flex items-start gap-1"><AlertCircle size={10} className="mt-0.5"/> {gap}</li>
                                ))}
                             </ul>
                           </div>
                         )}
                      </div>
                      <div className="flex justify-between items-center mb-8">
                         <div className="flex bg-gray-100 p-1 rounded-xl">
                            {['resume', 'cover'].map((m) => (
                              <button key={m} onClick={() => setPreviewMode(m as any)} className={`px-4 py-2 text-[10px] font-black uppercase rounded-lg transition-all ${previewMode === m ? 'bg-white text-black shadow-sm' : 'text-gray-400'}`}>{m}</button>
                            ))}
                         </div>
                         <div className="flex gap-2">
                           <button onClick={handleSyncNarrative} disabled={loading} className="p-3 bg-gray-50 text-gray-400 rounded-xl hover:text-indigo-600 transition-all">
                              <RefreshCcw size={18} className={loading ? 'animate-spin' : ''} />
                           </button>
                           <NeoButton onClick={handlePublishResume} disabled={loading} className="bg-marketing-gradient text-white text-xs px-6 font-bold">
                              {loading ? <Loader2 className="animate-spin" /> : 'Publish Live'}
                           </NeoButton>
                         </div>
                      </div>

                      {previewMode === 'resume' ? (
                        <div className="space-y-8 animate-fade-in">
                          {/* Bespoke Header */}
                          <div className="mb-8">
                             <h2 className="text-3xl font-black text-gray-900 mb-2">Jean Kaluza</h2>
                             <div className="flex gap-4 mb-4">
                               <div className="flex-1">
                                 <p className="text-[10px] font-black uppercase text-gray-400 mb-1 tracking-widest">Target Role (parsed from JD)</p>
                                 <input 
                                   type="text"
                                   className="w-full text-lg font-bold bg-white border-2 border-gray-100 focus:border-indigo-200 rounded-xl p-3 outline-none"
                                   value={pitchPreview.targetTitle}
                                   onChange={(e) => setPitchPreview(prev => prev ? ({...prev, targetTitle: e.target.value}) : null)}
                                   placeholder="e.g. Senior Product Designer"
                                 />
                                 {pitchPreview.jdCompany && (
                                   <p className="text-[10px] text-gray-400 font-bold mt-1">Prepared for: {pitchPreview.jdCompany}</p>
                                 )}
                               </div>
                               <div className="flex-1">
                                 <p className="text-[10px] font-black uppercase text-gray-400 mb-1 tracking-widest">Bespoke Professional Title</p>
                                 <input 
                                   type="text"
                                   className="w-full text-lg text-indigo-600 font-bold bg-indigo-50 border-2 border-transparent focus:border-indigo-200 rounded-xl p-3 outline-none"
                                   value={pitchPreview.mappedTitle}
                                   onChange={(e) => setPitchPreview(prev => prev ? ({...prev, mappedTitle: e.target.value}) : null)}
                                   placeholder="Mapped Role Title..."
                                 />
                               </div>
                             </div>
                             <div className="bg-gray-50 p-6 rounded-2xl border border-gray-100 focus-within:border-indigo-200 transition-all">
                                <p className="text-[10px] font-black uppercase text-gray-400 mb-3 tracking-[0.2em] flex items-center gap-2">
                                   <PenTool size={12} className="text-indigo-400" /> Professional Summary (Editable)
                                </p>
                                <textarea 
                                  className="w-full text-xl font-bold text-gray-900 leading-tight italic bg-transparent border-none focus:ring-0 resize-none p-0"
                                  value={pitchPreview.strategicHook}
                                  onChange={(e) => setPitchPreview(prev => prev ? ({...prev, strategicHook: e.target.value}) : null)}
                                  rows={2}
                                />
                             </div>
                          </div>

                          {/* Grouped Draft Sections */}
                          {[
                            { type: 'work_history_strategic', label: 'Selected Strategic Experience (Tier 1)' },
                            { type: 'work_history_foundational', label: 'Earlier Professional Highlights (Tier 2)' },
                            { type: 'case_study', label: 'Strategic Case Studies' },
                            { type: 'win', label: 'ROI & Major Wins' },
                            { type: 'recommendation', label: 'Validation / Testimonials' },
                            { type: 'writing_sample', label: 'Thought Leadership: Articles' },
                            { type: 'talk', label: 'Thought Leadership: Talks' },
                            { type: 'skill', label: 'Expertise Pillars' },
                            { type: 'tooling', label: 'Technical Stack' }
                          ].map(section => {
                            const sectionAssets = (pitchPreview.assets || []).filter(a => {
                              if (section.type === 'work_history_strategic') return a?.type === 'work_history' && !a.is_foundational;
                              if (section.type === 'work_history_foundational') return a?.type === 'work_history' && !!a.is_foundational;
                              return a?.type === section.type;
                            });
                            if (sectionAssets.length === 0) return null;
                            
                            return (
                              <div key={section.type} className="space-y-4">
                                <h3 className="text-[10px] font-black uppercase text-gray-400 tracking-[0.2em] border-b border-gray-100 pb-2 flex items-center gap-2">
                                  {section.label} <span className="bg-gray-100 text-gray-500 px-1.5 rounded-md">{sectionAssets.length}</span>
                                </h3>
                                <div className="space-y-3">
                                  {sectionAssets.map(asset => (
                                    <AssetCard 
                                      key={asset.id} 
                                      asset={asset} 
                                      mode="draft" 
                                      onUpdate={updatePitchAsset}
                                      onAction={() => setPitchPreview(prev => prev ? ({...prev, assets: prev.assets.filter(a => a.id !== asset.id)}) : null)} 
                                    />
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="space-y-4 animate-fade-in">
                          <div className="bg-indigo-50/50 p-6 rounded-2xl border-2 border-dashed border-indigo-100">
                            <p className="text-[10px] font-black uppercase text-indigo-400 mb-4 tracking-[0.2em] flex items-center gap-2">
                               <FileText size={12} className="text-indigo-400" /> ROI Cover Letter (Editable)
                            </p>
                            <textarea
                              className="w-full min-h-[600px] bg-transparent font-medium text-gray-700 leading-relaxed outline-none resize-none"
                              value={pitchPreview.coverLetter || ''}
                              onChange={(e) => setPitchPreview(prev => prev ? ({ ...prev, coverLetter: e.target.value }) : null)}
                              placeholder="Sidekick is generating your cover letter strategy..."
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 space-y-6 sticky top-8">
                  <div className="p-6 bg-gray-900 rounded-3xl shadow-xl h-[800px] flex flex-col">
                    <h3 className="text-white font-black uppercase text-xs mb-4 flex items-center gap-2"><Database size={14} className="text-brand-pink" /> Content Vault</h3>
                    <div className="space-y-2 mb-4">
                      <input type="text" value={librarySearch} onChange={(e) => setLibrarySearch(e.target.value)} className="w-full p-3 bg-gray-800 border-none rounded-xl text-white text-sm focus:ring-1 focus:ring-brand-pink outline-none" placeholder="Search by title, skill, or metric..." />
                      <select 
                        value={libraryFilter} 
                        onChange={(e) => setLibraryFilter(e.target.value)}
                        className="w-full p-3 bg-gray-800 border-none rounded-xl text-gray-400 text-xs font-bold outline-none cursor-pointer"
                      >
                        <option value="all">All Proofs</option>
                      <option value="work_history">Professional Experience</option>
                      <option value="case_study">Strategic Case Studies</option>
                      <option value="win">ROI & Major Wins</option>
                      <option value="recommendation">Validation</option>
                      <option value="skill">Expertise Pillars</option>
                        <option value="talk">Talks</option>
                        <option value="writing_sample">Articles</option>
                      </select>
                    </div>
                    <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar">
                      {filteredResults.map((asset) => <AssetCard key={asset.id} asset={asset} mode="vault" onAction={() => handleAddAssetToPitch(asset)} />)}
                    </div>
                  </div>
                  <MarketingCard className="p-0 overflow-hidden flex flex-col h-[300px]"><SidekickComponent sidekickInput={sidekickInput} setSidekickInput={setSidekickInput} sidekickMessages={sidekickMessages} handleSidekickSend={handleSidekickSend} loading={loading} chatEndRef={chatEndRef} /></MarketingCard>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Global Sidekick (Hidden in Builder mode as it moves into the internal split) */}
          {activeTab !== 'builder' && (
            <div className="lg:col-span-4 space-y-6">
              <MarketingCard className="p-0 overflow-hidden flex flex-col h-[600px] lg:sticky lg:top-8">
                <SidekickComponent sidekickInput={sidekickInput} setSidekickInput={setSidekickInput} sidekickMessages={sidekickMessages} handleSidekickSend={handleSidekickSend} loading={loading} chatEndRef={chatEndRef} />
              </MarketingCard>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const SidekickComponent: React.FC<any> = ({ sidekickInput, setSidekickInput, sidekickMessages, handleSidekickSend, loading, chatEndRef }) => (
  <>
    <div className="p-4 bg-gray-900 text-white flex items-center gap-2">
      <Sparkles size={18} className="text-brand-pink" />
      <span className="font-bold text-xs uppercase tracking-widest">Registry Sidekick</span>
    </div>
    <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50/50">
      {sidekickMessages.map((msg: any, idx: number) => (
        <div key={idx} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
          <div className={`max-w-[90%] p-4 rounded-2xl text-sm ${msg.sender === 'user' ? 'bg-marketing-gradient text-white rounded-tr-none' : 'bg-white border border-gray-100 text-gray-700 shadow-sm rounded-tl-none'}`}>
             {msg.text}
          </div>
        </div>
      ))}
      <div ref={chatEndRef} />
    </div>
    <div className="p-4 bg-white border-t border-gray-100">
      <form onSubmit={handleSidekickSend} className="relative">
        {/* CTO FIX (E18): lock the input while a request is in flight — typing a second
            message mid-flight raced the first response and clobbered the draft merge. */}
        <input value={sidekickInput} onChange={(e) => setSidekickInput(e.target.value)} disabled={loading} className="w-full p-4 pr-12 bg-gray-50 border border-gray-200 rounded-xl text-sm outline-none focus:border-brand-pink disabled:opacity-60" placeholder={loading ? "Sidekick is thinking..." : "Ask Sidekick..."} />
        <button type="submit" disabled={loading} className="absolute right-2 top-2 p-2 bg-gray-900 text-white rounded-lg transition-colors disabled:opacity-50">
           {loading ? <Loader2 className="animate-spin" size={16} /> : <Send size={16} />}
        </button>
      </form>
    </div>
  </>
);

export default CareerAdmin;