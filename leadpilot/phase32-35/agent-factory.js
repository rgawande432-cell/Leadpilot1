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
      ["CRM leads · all sources", counts.crm_leads],
      ["Consent-based buyer-request leads", counts.consented_buyer_request_leads],
      ["Buyer-request leads with follow-up", counts.buyer_request_leads_with_followup],
      ["Buyer-request leads missing follow-up", counts.buyer_request_leads_missing_followup],
      ["Buyer-request business matches", counts.buyer_request_matches],
      ["Buyer-request leads missing match record", counts.buyer_request_leads_missing_match],
      ["Match records without buyer-request CRM lead", counts.buyer_request_matches_missing_crm_lead],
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
      number.textContent = typeof value === "number" && Number.isFinite(value) ? String(value) : "Unavailable";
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

  const renderOperationalDiagnostics = (output) => {
    const root = byId("agentFactoryResults");
    if (!root) return;
    const heading = document.createElement("h3");
    heading.textContent = "Discovery operations";
    root.append(heading);

    const sourceHeading = document.createElement("strong");
    sourceHeading.textContent = "Source health";
    root.append(sourceHeading);
    const sources = Array.isArray(output.source_health) ? output.source_health : [];
    if (!sources.length) {
      const empty = document.createElement("p");
      empty.className = "small";
      empty.textContent = "No source health checks have been recorded for this workspace yet.";
      root.append(empty);
    }
    for (const source of sources) {
      const row = document.createElement("p");
      row.className = "small";
      const checked = source.last_checked_at ? new Date(source.last_checked_at).toLocaleString() : "Not checked";
      row.textContent = String(source.source_key || "Source") + " · " +
        String(source.status || "unknown") + " · checked " + checked +
        " · consecutive failures: " + (typeof source.consecutive_failures === "number" && Number.isFinite(source.consecutive_failures) ? String(source.consecutive_failures) : "Unavailable");
      root.append(row);
    }

    const runHeading = document.createElement("strong");
    runHeading.textContent = "Recent discovery runs";
    root.append(runHeading);
    const runs = Array.isArray(output.recent_discovery_runs) ? output.recent_discovery_runs : [];
    if (!runs.length) {
      const empty = document.createElement("p");
      empty.className = "small";
      empty.textContent = "No discovery run history is available yet.";
      root.append(empty);
    }
    for (const run of runs) {
      const row = document.createElement("p");
      row.className = "small";
      const when = run.created_at ? new Date(run.created_at).toLocaleString() : "Date unavailable";
      row.textContent = when + " · " + String(run.status || "unknown") +
        " · signals: " + String(Number(run.signals_found || 0)) +
        " · CRM leads created: " + String(Number(run.leads_created || 0)) +
        (run.error_summary ? " · issue: " + String(run.error_summary).slice(0, 180) : "");
      root.append(row);
    }

    const funnelHeading = document.createElement("strong");
    funnelHeading.textContent = "Latest discovery funnel";
    root.append(funnelHeading);
    const funnels = Array.isArray(output.recent_discovery_funnels) ? output.recent_discovery_funnels : [];
    if (!funnels.length) {
      const empty = document.createElement("p");
      empty.className = "small";
      empty.textContent = "No discovery funnel reports are available yet.";
      root.append(empty);
    }
    for (const funnel of funnels) {
      const row = document.createElement("p");
      row.className = "small";
      const stages = [
        ["provider results", funnel.provider_results_returned],
        ["approved public-post URLs", funnel.approved_public_post_urls],
        ["non-post results filtered", funnel.rejected_non_post_results],
        ["customer posts reviewed", funnel.public_customer_posts],
        ["buyer candidates rejected", funnel.qualification_rejected_candidates],
        ["qualified", funnel.qualified_candidates],
        ["signals saved", funnel.qualified_signals_upserted],
        ["new signals", funnel.new_qualified_signals],
        ["prospects", funnel.prospect_records_created],
        ["CRM leads", funnel.crm_leads_created],
        ["source-health write warnings", funnel.source_health_persistence_error_count]
      ].map(([label, value]) => label + ": " + (Number.isFinite(value) ? String(value) : "n/a"));
      row.textContent = (funnel.created_at ? new Date(funnel.created_at).toLocaleString() : "Date unavailable") +
        " · " + String(funnel.status || "unknown") + " · " + stages.join(" · ") +
        (funnel.external_search_status ? " · source: " + String(funnel.external_search_status) : "") +
        (funnel.lead_generation_status ? " · " + String(funnel.lead_generation_status) : "");
      root.append(row);
      const reasons = funnel.qualification_rejection_reasons && typeof funnel.qualification_rejection_reasons === "object"
        ? Object.entries(funnel.qualification_rejection_reasons).filter(([key, value]) => /^[a-z0-9_]{1,64}$/i.test(key) && Number.isFinite(value) && value > 0)
        : [];
      if (reasons.length) {
        const detail = document.createElement("p");
        detail.className = "small";
        detail.textContent = "Qualification rejection reasons: " + reasons
          .sort((a, b) => b[1] - a[1])
          .map(([key, value]) => String(key) + " (" + String(value) + ")").join(" · ");
        root.append(detail);
      }
    }
    const agentHeading = document.createElement("strong");
    agentHeading.textContent = "Agent Factory run history";
    root.append(agentHeading);
    const agentRuns = Array.isArray(output.recent_agent_runs) ? output.recent_agent_runs : [];
    if (!agentRuns.length) {
      const empty = document.createElement("p");
      empty.className = "small";
      empty.textContent = "No previous agent executions are recorded for this workspace.";
      root.append(empty);
    }
    for (const run of agentRuns) {
      const row = document.createElement("p");
      row.className = "small";
      const when = run.created_at ? new Date(run.created_at).toLocaleString() : "Date unavailable";
      row.textContent = when + " · " + String(run.agent_id || "Agent") + " · " +
        String(run.status || "unknown") +
        (run.error_code ? " · error code: " + String(run.error_code) : "");
      root.append(row);
    }
    const note = document.createElement("p");
    note.className = "small";
    note.textContent = "A discovery signal is not a confirmed buyer enquiry. CRM leads are counted separately; buyer contact is shared only through the explicit-consent flow.";
    root.append(note);
  };

  const renderModelCatalog = (payload) => {
    const root = byId("modelFactoryResults");
    if (!root) return;
    root.replaceChildren();
    const models = Array.isArray(payload.models) ? payload.models : [];
    if (!models.length) {
      const empty = document.createElement("p");
      empty.className = "small";
      empty.textContent = "No model catalogue entries are available.";
      root.append(empty);
      return;
    }
    for (const model of models) {
      const card = document.createElement("article");
      card.className = "stat";
      const title = document.createElement("strong");
      title.textContent = model.display_name || model.model_identifier || model.id;
      const detail = document.createElement("span");
      detail.textContent = String(model.model_identifier || "") + " · " + String(model.task_type || "task");
      const license = document.createElement("span");
      license.textContent = "License: " + String(model.license_name || "Not listed");
      const status = document.createElement("span");
      status.textContent = model.execution_enabled && model.lifecycle_status === "available"
        ? "Execution enabled"
        : "Planned · runtime not configured";
      const notes = document.createElement("span");
      notes.textContent = String(model.notes || "No additional runtime notes.");
      card.append(title, detail, license, status, notes);
      if (model.model_card_url && /^https:\/\//i.test(model.model_card_url)) {
        const link = document.createElement("a");
        link.href = model.model_card_url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Open model card";
        card.append(link);
      }
      root.append(card);
    }
    const note = document.createElement("p");
    note.className = "small";
    note.textContent = payload.note || "Catalogue metadata only. No inference runtime is currently enabled.";
    root.append(note);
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
    const historyButton = byId("loadAgentRunHistory");
    const modelButton = byId("loadModelCatalog");
    if (!selector || !runButton || !refreshButton) return;

    let businessLoadSequence = 0;
    async function refreshBusinesses() {
      const requestSequence = ++businessLoadSequence;
      setStatus("Checking your signed-in business workspaces…");
      runButton.disabled = true;
      try {
        const { data: sessionData, error: sessionError } = await db.auth.getSession();
        if (requestSequence !== businessLoadSequence) return;
        const session = sessionData && sessionData.session;
        if (sessionError || !session) {
          selector.replaceChildren(new Option("Sign in to continue", ""));
          setStatus("Sign in to your UrbanLeads account to use AI agents.");
          return;
        }
        const { data, error } = await db.from("businesses")
          .select("id,name")
          .eq("owner_user_id", session.user.id);
        if (requestSequence !== businessLoadSequence) return;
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
      } catch {
        if (requestSequence !== businessLoadSequence) return;
        selector.replaceChildren(new Option("Workspace unavailable", ""));
        setStatus("Could not load business workspaces because of a connection issue. Please retry.");
      }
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
        renderOperationalDiagnostics(data.output);
        setStatus("Audit completed successfully · Run ID: " + String(data.run_id || "recorded"));
      } catch (error) {
        const response = error && error.context;
        const retryAfter = response && response.headers && response.headers.get
          ? Number(response.headers.get("Retry-After")) : 0;
        if (response && response.status === 429) {
          const retryMinutes = Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.ceil(retryAfter / 60) : 60;
          setStatus("Agent run limit reached. Please try again in about " + retryMinutes + " minutes.");
        } else {
          setStatus("Audit could not complete: " + String(error && error.message ? error.message : "Please retry."));
        }
      } finally {
        runButton.disabled = false;
        refreshButton.disabled = false;
      }
    });
    refreshButton.addEventListener("click", refreshBusinesses);
    if (historyButton) historyButton.addEventListener("click", async () => {
      const businessId = selector.value;
      if (!businessId) {
        setStatus("Choose a business workspace first.");
        return;
      }
      historyButton.disabled = true;
      if (runButton) runButton.disabled = true;
      const root = byId("agentFactoryResults");
      if (root) root.replaceChildren();
      setStatus("Loading persisted Agent Factory run history…");
      try {
        const { data, error } = await db.functions.invoke("ai-agent-orchestrator", {
          body: { business_id: businessId, action: "history" }
        });
        if (error) throw error;
        if (!data || data.success !== true || !Array.isArray(data.runs) || !Array.isArray(data.events)) {
          throw new Error((data && data.error) || "Run history response was invalid.");
        }
        const heading = document.createElement("h3");
        heading.textContent = "Agent Factory run history · latest 20";
        root.append(heading);
        const eventMap = new Map();
        for (const event of data.events) {
          if (!eventMap.has(event.run_id)) eventMap.set(event.run_id, []);
          eventMap.get(event.run_id).push(event);
        }
        // The API returns newest-first for bounded retrieval; display each run's
        // events oldest-first so the timeline reads in execution order.
        for (const events of eventMap.values()) {
          events.sort((a, b) => Date.parse(a.created_at || "") - Date.parse(b.created_at || ""));
        }
        if (!data.runs.length) {
          const empty = document.createElement("p");
          empty.className = "small";
          empty.textContent = "No agent executions have been recorded for this workspace.";
          root.append(empty);
        }
        for (const run of data.runs) {
          const row = document.createElement("article");
          row.className = "stat";
          const title = document.createElement("strong");
          title.textContent = String(run.agent_id || "Agent") + " · " + String(run.status || "unknown");
          const detail = document.createElement("span");
          detail.textContent = (run.created_at ? new Date(run.created_at).toLocaleString() : "Date unavailable") +
            " · Run ID: " + String(run.id);
          const events = document.createElement("span");
          events.textContent = "Events: " + ((eventMap.get(run.id) || []).map((event) => String(event.event_type || "event")).join(" → ") || "No event records");
          row.append(title, detail, events);
          if (run.error_code) {
            const error = document.createElement("span");
            error.textContent = "Error code: " + String(run.error_code);
            row.append(error);
          }
          root.append(row);
        }
        const note = document.createElement("p");
        note.className = "small";
        note.textContent = "History is read-only. Event payloads and business data are not exposed in this view.";
        root.append(note);
        setStatus("Loaded " + data.runs.length + " persisted agent run(s).");
      } catch (error) {
        setStatus("Could not load run history: " + String(error && error.message ? error.message : "Please retry."));
      } finally {
        historyButton.disabled = false;
        if (runButton) runButton.disabled = false;
      }
    });
    if (modelButton) modelButton.addEventListener("click", async () => {
      const businessId = selector.value;
      const status = byId("modelFactoryStatus");
      if (!businessId) {
        if (status) status.textContent = "Choose a business workspace first.";
        return;
      }
      modelButton.disabled = true;
      if (status) status.textContent = "Loading Model Factory catalogue…";
      byId("modelFactoryResults").replaceChildren();
      try {
        const { data, error } = await db.functions.invoke("ai-model-catalog", {
          body: { business_id: businessId }
        });
        if (error) throw error;
        if (!data || data.success !== true || !Array.isArray(data.models)) {
          throw new Error((data && data.error) || "Model catalogue response was invalid.");
        }
        renderModelCatalog(data);
        if (status) status.textContent = data.execution_available
          ? "At least one model is marked executable."
          : "Catalogue loaded. No model runtime is currently executable.";
      } catch (error) {
        if (status) status.textContent = "Could not load catalogue: " + String(error && error.message ? error.message : "Please retry.");
      } finally {
        modelButton.disabled = false;
      }
    });

    selector.addEventListener("change", () => {
      byId("agentFactoryResults").replaceChildren();
      setStatus("Selected workspace changed. Run the audit to load current evidence.");
      byId("modelFactoryResults").replaceChildren();
      if (byId("modelFactoryStatus")) byId("modelFactoryStatus").textContent = "Selected workspace changed. Load catalogue metadata to refresh.";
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
