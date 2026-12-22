(function (root) {
  const MATERIALS = ["cement", "tmt steel", "bricks", "sand", "aggregate", "ready-mix concrete", "concrete/aac blocks", "other construction material"];
  function parseConstructionSupplierTags(services) {
    const tags = Array.isArray(services) ? services : [];
    return {
      materials: MATERIALS.filter(material => tags.some(tag =>
        String(tag).toLowerCase() === "construction_material:" + material
      )),
      serviceAreas: tags.filter(tag => /^service_area:/i.test(String(tag)))
        .map(tag => String(tag).slice("service_area:".length).trim().replace(/\s+/g, " ")).filter(Boolean)
    };
  }
  function buildConstructionSupplierServices(existingServices, materials, serviceAreas) {
    const existing = (Array.isArray(existingServices) ? existingServices : [])
      .map(value => String(value).trim()).filter(Boolean)
      .filter(value => !/^(construction_material|service_area):/i.test(value));
    const selected = (Array.isArray(materials) ? materials : [])
      .map(value => String(value).trim().toLowerCase().replace(/\\s+/g, " "))
      .filter(value => MATERIALS.includes(value));
    const areas = (Array.isArray(serviceAreas) ? serviceAreas : [])
      .map(value => String(value).trim().replace(/\s+/g, " "))
      .filter(value => value.length >= 2 && value.length <= 120);
    return [...new Set([
      ...existing,
      ...selected.map(value => "construction_material:" + value),
      ...areas.map(value => "service_area:" + value)
    ])];
  }
  function validateConstructionSupplierOptIn({ businessType, niche, services, materials, buyerRequestsEnabled, publicListingEnabled }) {
    const profile = [businessType, niche, ...(Array.isArray(services) ? services : [])]
      .map(value => String(value || "").toLowerCase()).join(" ");
    const isConstruction = /construct|builder|contractor|cement|tmt|bricks|sand|aggregate|building materials?|construction materials?|civil works|ready[ -]?mix|concrete/.test(profile);
    if (!buyerRequestsEnabled) return { valid: true, isConstruction, reason: "" };
    if (!publicListingEnabled) return {
      valid: false, isConstruction,
      reason: "Enable your public business profile before opting in to receive buyer requests."
    };
    const selected = (Array.isArray(materials) ? materials : [])
      .map(value => String(value || "").trim().toLowerCase().replace(/\\s+/g, " "))
      .filter(value => MATERIALS.includes(value));
    if (isConstruction && selected.length === 0) return {
      valid: false, isConstruction,
      reason: "Select at least one construction material you actually stock or supply before opting in."
    };
    return { valid: true, isConstruction, reason: "" };
  }
  root.ConstructionSupplierPolicy = {
    materials: MATERIALS.slice(),
    parseConstructionSupplierTags,
    buildConstructionSupplierServices,
    validateConstructionSupplierOptIn
  };
})(typeof window !== "undefined" ? window : globalThis);
