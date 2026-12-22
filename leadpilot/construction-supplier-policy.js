(function (root) {
  const MATERIALS = ["cement", "tmt steel", "bricks", "sand", "aggregate"];
  function parseConstructionSupplierTags(services) {
    const tags = Array.isArray(services) ? services : [];
    return {
      materials: MATERIALS.filter(material => tags.some(tag =>
        String(tag).toLowerCase() === "construction_material:" + material
      )),
      serviceAreas: tags.filter(tag => /^service_area:/i.test(String(tag)))
        .map(tag => String(tag).slice("service_area:".length).trim()).filter(Boolean)
    };
  }
  function buildConstructionSupplierServices(existingServices, materials, serviceAreas) {
    const existing = (Array.isArray(existingServices) ? existingServices : [])
      .map(value => String(value).trim()).filter(Boolean)
      .filter(value => !/^(construction_material|service_area):/i.test(value));
    const selected = (Array.isArray(materials) ? materials : [])
      .map(value => String(value).trim().toLowerCase())
      .filter(value => MATERIALS.includes(value));
    const areas = (Array.isArray(serviceAreas) ? serviceAreas : [])
      .map(value => String(value).trim().replace(/\\s+/g, " "))
      .filter(value => value.length >= 2 && value.length <= 120);
    return [...new Set([
      ...existing,
      ...selected.map(value => "construction_material:" + value),
      ...areas.map(value => "service_area:" + value)
    ])];
  }
  root.ConstructionSupplierPolicy = {
    materials: MATERIALS.slice(),
    parseConstructionSupplierTags,
    buildConstructionSupplierServices
  };
})(typeof window !== "undefined" ? window : globalThis);
