(() => {
  "use strict";
  const SUPABASE_URL = "https://hbuttmjdlzqwxlqdkgca.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_rHbGO86cBuo3tlGmtKl9DA_fRDlJl-N";
  const byId = (id) => document.getElementById(id);
  const setStatus = (message) => {
    const node = byId("agentFactoryStatus");
    if (node) node.textContent = message;
  };
  const renderCounts = (output) => {
    const root = byId("agentFactoryResults");
    if (!root) return;
    root.replaceChildren();
    const counts = output && output.counts ? output.counts : {};
    const labels = [
      ["CRM leads", counts.crm_leads],
      ["Discovery signals", counts.discovery_signals],
      ["Research prospects", counts.research_prospects],
      ["Source health records", counts.source_health_records]
    ];
    for (const [label, value] of labels) {
      const card = document.createElement("div");
      card.className = "stat";
      const caption = document.createElement("span");
      caption.textContent = label;
      const number = document.createElement("strong");
      number.textContent = Number.isFinite(Number(value)) ? String(Number(value)) : "Unavailable";
      card.append(caption, number);
      root.append(card);
    }
    const note = document.createElement("p");
    note.className = "small";
    note.textContent = output.interpretation || "Stored record counts only; no lead status is inferred.";
    root.append(note);
    const latest = output.latest_discovery_run;
    if (latest) {
      const run = document.createElement("p");
      run.className = "small";
      run.textContent = "Latest discovery run: " + String(latest.status || "unknown") +
        (latest.created_at ? " · " + new Date(latest.created_at).toLocaleString() : "");
      root.append(run);
    }
  };

  const navButton = byId("agentFactoryNav");
  if (navButton) navButton.addEventListener("click", () => byId("agentFactoryPanel")?.scrollIntoView({ behavior: "smooth", block: "start" }));

  async function init() {
    const panel = byId("agentFactoryPanel");
    if (!panel || !window.supabase || typeof window.supabase.createClient !== "function") return;
    const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
    const selector = byId("agentFactoryBusiness");
    const runButton = byId("runLeadQualityAudit");
    const refreshButton = byId("refreshAgentFactory");
    if (!selector || !runButton || !refreshButton) return;

    async function refreshBusinesses() {
      setStatus("Checking your signed-in business workspaces…");
      runButton.disabled = true;
      const { data: sessionData, error: sessionError } = await db.auth.getSession();
      const session = sessionData && sessionData.session;
      if (sessionError || !session) {
        selector.replaceChildren(new Option("Sign in to continue", ""));
        setStatus("Sign in to your UrbanLeads account to use AI agents.");
        return;
      }
      const { data, error } = await db.from("businesses")
        .select("id,name")
        .eq("owner_user_id", session.user.id);
      if (error) {
        selector.replaceChildren(new Option("Workspace unavailable", ""));
        setStatus("Could not load business workspaces. Please refresh or check account access.");
        return;
      }
      selector.replaceChildren();
      for (const business of (data || [])) {
        const option = document.createElement("option");
        option.value = business.id;
        option.textContent = business.name || "Business workspace";
        selector.append(option);
      }
      if (!data || data.length === 0) {
        selector.append(new Option("Create a business profile first", ""));
        setStatus("No business workspace found. Create your business profile before running an agent.");
        return;
      }
      runButton.disabled = false;
      setStatus("Ready. The Lead Quality Audit Agent is read-only and scoped to the selected business.");
    }

    runButton.addEventListener("click", async () => {
      const businessId = selector.value;
      if (!businessId) {
        setStatus("Choose a business workspace first.");
        return;
      }
      runButton.disabled = true;
      refreshButton.disabled = true;
      byId("agentFactoryResults").replaceChildren();
      setStatus("Running read-only Lead Quality Audit…");
      try {
        const { data, error } = await db.functions.invoke("ai-agent-orchestrator", {
          body: { business_id: businessId, agent_id: "lead_quality_audit" }
        });
        if (error) throw error;
        if (!data || data.success !== true || !data.output) {
          throw new Error((data && data.error) || "Agent did not return a valid audit result.");
        }
        renderCounts(data.output);
        setStatus("Audit completed successfully · Run ID: " + String(data.run_id || "recorded"));
      } catch (error) {
        setStatus("Audit could not complete: " + String(error && error.message ? error.message : "Please retry."));
      } finally {
        runButton.disabled = false;
        refreshButton.disabled = false;
      }
    });
    refreshButton.addEventListener("click", refreshBusinesses);
    selector.addEventListener("change", () => {
      byId("agentFactoryResults").replaceChildren();
      setStatus("Selected workspace changed. Run the audit to load current evidence.");
    });
    db.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "TOKEN_REFRESHED") {
        refreshBusinesses();
      }
    });
    await refreshBusinesses();
  }

  window.addEventListener("load", init, { once: true });
})();
