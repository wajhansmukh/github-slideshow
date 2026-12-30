export const SERVICE_OPTIONS = [
  { key: "kitchen-wrapping", label: "Kitchen Vinyl Wrapping" },
  { key: "door-wrapping", label: "Door Vinyl Wrapping" },
  { key: "washroom-wrapping", label: "Washroom Vinyl Wrapping" },
  { key: "wardrobe-wrapping", label: "Wardrobe Vinyl Wrapping" },
  { key: "furniture-wrapping", label: "Furniture Vinyl Wrapping" },
  { key: "villa-renovation", label: "Complete Villa Renovation" },
  { key: "electrical", label: "Electrical Works" },
  { key: "plumbing", label: "Plumbing Works" },
  { key: "painting", label: "Painting Works" },
  { key: "landscaping", label: "Landscaping" },
  { key: "pool", label: "Swimming Pool Renovation" },
  { key: "carpentry", label: "Carpentry & Joinery" },
  { key: "other", label: "Something else" },
] as const;
export const serviceLabel = (k: string) => SERVICE_OPTIONS.find((s) => s.key === k)?.label ?? k;

export type Finish = { id: string; name: string; note: string; t?: string; c: string; s: number; r: number };
const F: Record<string, Finish> = {
  walnut: { id: "walnut", name: "Walnut", note: "Warm wood grain", t: "walnut", c: "ffffff", s: 1.3, r: 0.38 },
  oak: { id: "oak", name: "Natural oak", note: "Light wood grain", t: "oak", c: "ffffff", s: 1.2, r: 0.42 },
  smoked: { id: "smoked", name: "Smoked oak", note: "Dark wood grain", t: "smoked", c: "ffffff", s: 1.2, r: 0.4 },
  marble: { id: "marble", name: "White marble effect", note: "Polished stone look", t: "calacatta", c: "ffffff", s: 1.9, r: 0.12 },
  nero: { id: "nero", name: "Black marble effect", note: "Polished stone look", t: "nero", c: "ffffff", s: 1.6, r: 0.12 },
  travertine: { id: "travertine", name: "Travertine effect", note: "Honed stone look", t: "travertine", c: "ffffff", s: 1.5, r: 0.4 },
  sand: { id: "sand", name: "Matte sand", note: "Soft-touch matte", c: "cdbfa8", s: 1, r: 0.6 },
  graphite: { id: "graphite", name: "Matte graphite", note: "Soft-touch matte", c: "3a3a3c", s: 1, r: 0.6 },
  gloss: { id: "gloss", name: "Gloss white", note: "High gloss", c: "f4f2ee", s: 1, r: 0.05 },
};
const pick = (...k: string[]) => k.map((x) => F[x]);

export type Block = { h: string; p: string };
export type Service = {
  slug: string; key: string; nav: string; group: "wrap" | "build"; h1: string; title: string; meta: string; keyword: string;
  headline: string; description: string; cta: string; waName: string; scene: string; still: string; cams: { cam: string; alt: string }[]; path?: "pool";
  finishes: Finish[]; tone: string; before: string; after: string; points: Block[]; options?: { h: string; items: Block[] }; steps: Block[]; faq: Block[]; related: string[]; reel: string;
};

const WRAP_STEPS = (what: string): Block[] => [
  { h: "Send photos", p: `Share a few photos of your ${what} and rough measurements on WhatsApp or through the form.` },
  { h: "Surface check", p: "We look at the condition of each surface and tell you which ones can be wrapped and which need repair first." },
  { h: "Choose a finish", p: "Pick from wood, marble-effect, matte and gloss finishes and receive a written quotation." },
  { h: "Clean, wrap, trim", p: "Surfaces are cleaned and prepared, the film is applied, and edges and handles are finished." },
];
const BUILD_STEPS: Block[] = [
  { h: "Tell us the scope", p: "Send photos, a floor plan if you have one, and what you would like to change." },
  { h: "Site visit", p: "We look at the property with you and agree what stays, what goes and what comes first." },
  { h: "Written quotation", p: "You receive the scope and price in writing before any work begins." },
  { h: "Work and handover", p: "Trades are sequenced so finished work is not disturbed, then we walk through the result together." },
];

export const SERVICES: Service[] = [
  {
    slug: "kitchen-vinyl-wrapping-dubai", key: "kitchen-wrapping", nav: "Kitchen wrapping", group: "wrap", keyword: "Kitchen Vinyl Wrapping Dubai", waName: "Kitchen Vinyl Wrapping",
    h1: "Kitchen vinyl wrapping in Dubai", title: "Kitchen Vinyl Wrapping Dubai | Cabinet Wrapping", meta: "Give old kitchen cabinets a new wood, marble-effect, matte or gloss finish without replacing them. Kitchen vinyl wrapping across Dubai. Request a quotation.",
    headline: "Keep the kitchen. Change everything you see.", cta: "Get kitchen quotation",
    description: "Give your old kitchen a completely new luxury appearance with professional kitchen vinyl wrapping in Dubai. Transform outdated cabinets with premium wood, marble, matte and glossy finishes without the expense of complete replacement. Enjoy a stylish kitchen transformation with minimal disruption.",
    scene: "kitchen", still: "kitchen-hero", reel: "kitchen", tone: "#4b3527", cams: [{ cam: "detail", alt: "Close view of wrapped kitchen cabinets, marble-effect splashback and brass tap" }, { cam: "b1", alt: "Kitchen tall units and island seen from the window side" }],
    finishes: pick("walnut", "oak", "smoked", "marble", "sand", "graphite", "gloss"), before: "Old, scratched, faded and outdated cabinets", after: "Walnut wood, marble-effect, matte or glossy finishes",
    points: [{ h: "Cabinet doors and drawers", p: "Base units, wall units and tall units, including visible side panels." }, { h: "Islands and end panels", p: "Match the island to the cabinets, or give it a contrasting finish." }, { h: "Handles", p: "Wrapping is a good moment to change handles, because the old fixing holes can be dealt with first." }, { h: "What we check first", p: "Swollen board, lifting edges and grease affect how well film bonds, so these are inspected before we quote." }],
    steps: WRAP_STEPS("kitchen"),
    faq: [{ h: "Can every kitchen be wrapped?", p: "Most flat or gently shaped cabinet doors can be. Water-swollen, crumbling or badly peeling doors usually need repair or a replacement door first. Send photos and we will tell you which yours are." }, { h: "Do I have to empty the cabinets?", p: "The work is on the outside faces, so contents can normally stay. We will ask you to clear worktops and give us room to work." }, { h: "How do I clean wrapped cabinets?", p: "Use a soft cloth with mild soapy water. Avoid abrasive pads, bleach and strong solvents, and keep very hot items away from the film." }],
    related: ["wardrobe-vinyl-wrapping-dubai", "door-vinyl-wrapping-dubai", "carpentry-joinery-dubai"],
  },
  {
    slug: "door-vinyl-wrapping-dubai", key: "door-wrapping", nav: "Door wrapping", group: "wrap", keyword: "Door Vinyl Wrapping Dubai", waName: "Door Vinyl Wrapping",
    h1: "Door vinyl wrapping in Dubai", title: "Door Vinyl Wrapping Dubai | Interior Door Finishes", meta: "Refresh scratched and dated interior doors with wood, marble-effect, matte and gloss vinyl finishes. Door wrapping for villas and apartments in Dubai.",
    headline: "The first thing you touch in every room.", cta: "Transform my doors",
    description: "Transform your old doors with professional door vinyl wrapping in Dubai. Upgrade your interior doors with premium finishes, elegant wood textures and modern designs. Give your property a fresh luxury appearance without replacing every door.",
    scene: "doors", still: "doors-hero", reel: "doors", tone: "#1d1b1c", cams: [{ cam: "detail", alt: "Close view of walnut-effect double doors with slim brass pulls" }, { cam: "b1", alt: "Hallway with wrapped doors, black frames and wall lights" }],
    finishes: pick("walnut", "smoked", "oak", "marble", "nero", "graphite", "gloss"), before: "Old, damaged, scratched and outdated doors", after: "Wooden, marble, matte and glossy door finishes",
    points: [{ h: "Door leaves", p: "Single and double interior doors, both faces and visible edges." }, { h: "Frames and architraves", p: "Wrap the frame to match the door or set it off in a darker tone." }, { h: "Handles and hinges", p: "Hardware comes off before wrapping so the film runs cleanly underneath it." }, { h: "Panelled doors", p: "Deep mouldings limit what film can follow. We will say so if painting would give you a better result." }],
    steps: WRAP_STEPS("doors"),
    faq: [{ h: "Can you wrap only some of my doors?", p: "Yes. Many people start with the doors around the entrance and living area. Keep in mind that mixed finishes are easier to plan at the start than to match later." }, { h: "Can entrance doors be wrapped?", p: "Strong sun and heat are hard on interior films, so exterior doors need to be assessed separately. Send us a photo and tell us which direction the door faces." }, { h: "What about chips and dents?", p: "Small chips are filled and smoothed before wrapping, because film follows whatever is underneath it." }],
    related: ["kitchen-vinyl-wrapping-dubai", "wardrobe-vinyl-wrapping-dubai", "painting-landscaping-dubai"],
  },
  {
    slug: "washroom-vinyl-wrapping-dubai", key: "washroom-wrapping", nav: "Washroom wrapping", group: "wrap", keyword: "Washroom Vinyl Wrapping Dubai", waName: "Washroom Vinyl Wrapping",
    h1: "Washroom vinyl wrapping in Dubai", title: "Washroom Vinyl Wrapping Dubai | Vanity Wrapping", meta: "Modern marble, stone and wood-effect wrapping for washroom vanities, cabinets and suitable surfaces in Dubai. See finishes and request a quotation.",
    headline: "Marble calm, without the demolition.", cta: "Get washroom quotation",
    description: "Upgrade your washroom with professional vinyl wrapping solutions in Dubai. Transform selected cabinets, vanity units and suitable interior surfaces with modern marble, wood and luxury finishes for a fresh and sophisticated look.",
    scene: "washroom", still: "washroom-hero", reel: "washroom", tone: "#6d6152", cams: [{ cam: "detail", alt: "Oak-effect vanity with black marble-effect top, round lit mirrors and brass taps" }, { cam: "b1", alt: "Washroom with marble-effect feature wall and glass shower screen" }],
    finishes: pick("oak", "walnut", "marble", "travertine", "nero", "sand"), before: "Outdated cabinets, faded surfaces and old finishes", after: "Marble-effect surfaces, elegant vanities and contemporary finishes",
    points: [{ h: "Vanity units", p: "Doors, drawers and visible sides of the vanity cabinet." }, { h: "Storage and mirror cabinets", p: "Tie separate cabinets together with one finish." }, { h: "Suitable wall areas", p: "Dry, smooth wall areas can take a marble or stone-effect finish." }, { h: "Where we will say no", p: "Inside showers and constantly wet joints are not suitable for wrapping. We can quote tiling or renovation there instead." }],
    steps: WRAP_STEPS("washroom"),
    faq: [{ h: "Will steam lift the film?", p: "Humidity is manageable on well prepared, well sealed surfaces outside the wet zone. Direct, constant water is not, which is why we check each surface first." }, { h: "Can tiles be wrapped?", p: "Grout lines show through film, so tiles usually need levelling first. In many cases another finish is the better choice, and we will tell you if so." }, { h: "Can plumbing be updated at the same time?", p: "Yes. New taps or basins are best fitted in the same visit plan. See our electrical and plumbing page." }],
    related: ["electrical-plumbing-dubai", "kitchen-vinyl-wrapping-dubai", "villa-renovation-dubai"],
  },
  {
    slug: "wardrobe-vinyl-wrapping-dubai", key: "wardrobe-wrapping", nav: "Wardrobe wrapping", group: "wrap", keyword: "Wardrobe Vinyl Wrapping Dubai", waName: "Wardrobe Vinyl Wrapping",
    h1: "Wardrobe vinyl wrapping in Dubai", title: "Wardrobe Vinyl Wrapping Dubai | Sliding & Hinged", meta: "Upgrade old sliding or hinged wardrobes with walnut, matte and marble-effect finishes. Wardrobe vinyl wrapping in Dubai without full replacement.",
    headline: "A whole wall of your bedroom, renewed.", cta: "Upgrade my wardrobe",
    description: "Give your bedroom a luxury makeover with professional wardrobe vinyl wrapping. Upgrade old wardrobes with stylish finishes, modern textures and elegant designs without the need for complete wardrobe replacement.",
    scene: "wardrobe", still: "wardrobe-hero", reel: "wardrobe", tone: "#7b6a55", cams: [{ cam: "detail", alt: "Sliding wardrobe doors in walnut and matte sand with slim gold edges" }, { cam: "b1", alt: "Bedroom with floor-to-ceiling wrapped wardrobe" }],
    finishes: pick("walnut", "oak", "smoked", "marble", "sand", "graphite"), before: "Old-fashioned, scratched and faded wardrobes", after: "Luxury walnut, modern matte and marble-effect finishes",
    points: [{ h: "Sliding doors", p: "Doors are lifted off their tracks where possible, so edges are wrapped properly." }, { h: "Hinged doors", p: "Faces, edges and matching side panels." }, { h: "Two-tone layouts", p: "Alternate wood with a matte tone to break up a long run of doors." }, { h: "Interior upgrades", p: "Need new shelves, drawers or lighting inside? Our joinery team can add them." }],
    steps: WRAP_STEPS("wardrobe"),
    faq: [{ h: "Can mirrored doors be wrapped?", p: "Yes, glass and mirror are smooth surfaces that take film well, or you can keep some mirrors and wrap the rest." }, { h: "Will the doors still slide properly?", p: "Film is thin, so clearances normally stay the same. Worn rollers are worth replacing while the doors are off." }, { h: "Do I need to empty the wardrobe?", p: "Usually not for wrapping the doors. If interior work is included we will ask you to clear those sections." }],
    related: ["door-vinyl-wrapping-dubai", "furniture-vinyl-wrapping-dubai", "carpentry-joinery-dubai"],
  },
  {
    slug: "furniture-vinyl-wrapping-dubai", key: "furniture-wrapping", nav: "Furniture wrapping", group: "wrap", keyword: "Furniture Vinyl Wrapping Dubai", waName: "Furniture Vinyl Wrapping",
    h1: "Furniture vinyl wrapping in Dubai", title: "Furniture Vinyl Wrapping Dubai | Tables & TV Units", meta: "Refresh dining tables, sideboards, cabinets and TV units with wood and marble-effect vinyl. Furniture wrapping in Dubai. Send photos for a quotation.",
    headline: "The table stays. The scratches do not.", cta: "Transform my furniture",
    description: "Refresh your existing furniture with professional furniture vinyl wrapping in Dubai. Transform suitable furniture surfaces with premium finishes and modern designs, giving old furniture a completely new appearance.",
    scene: "furniture", still: "furniture-hero", reel: "furniture", tone: "#8a7452", cams: [{ cam: "detail", alt: "Dining table top in white marble effect with a gold base" }, { cam: "b1", alt: "Walnut-effect sideboard with marble-effect top and abstract art" }],
    finishes: pick("marble", "nero", "travertine", "walnut", "oak", "graphite"), before: "Old tables, cabinets and worn-out surfaces", after: "Modern wood, marble and luxury finishes",
    points: [{ h: "Dining and coffee tables", p: "Table tops, edges and flat bases." }, { h: "TV units and sideboards", p: "Fronts, tops and visible sides in one or two finishes." }, { h: "Cabinets and shelving", p: "Bring unrelated pieces together with the same finish." }, { h: "What suits wrapping", p: "Flat, solid, smooth surfaces work best. Carved, woven or upholstered parts do not take film." }],
    steps: WRAP_STEPS("furniture"),
    faq: [{ h: "Is a wrapped table heat resistant?", p: "Use coasters and trivets. Hot pans placed straight on the surface can mark or shrink the film." }, { h: "Can you match my kitchen or wardrobe finish?", p: "Yes. Tell us which finish you already have, or wrap both together so they match exactly." }, { h: "Is it worth wrapping cheap furniture?", p: "Only if the piece is solid and you like its shape. If the board is failing we will tell you rather than wrap over the problem." }],
    related: ["kitchen-vinyl-wrapping-dubai", "wardrobe-vinyl-wrapping-dubai", "carpentry-joinery-dubai"],
  },
  {
    slug: "villa-renovation-dubai", key: "villa-renovation", nav: "Villa renovation", group: "build", keyword: "Villa Renovation Dubai", waName: "Complete Villa Renovation",
    h1: "Complete villa renovation in Dubai", title: "Villa Renovation Dubai | Complete Interior & Exterior", meta: "Complete villa renovation in Dubai: electrical, plumbing, painting, joinery, landscaping and pools, planned together by one team. Book a consultation.",
    headline: "From tired villa to finished home.", cta: "Book a villa consultation",
    description: "WRAP2FLOOR provides professional villa renovation services in Dubai, transforming outdated properties into beautiful modern living spaces. From electrical and plumbing works to painting, landscaping, swimming pool renovation, carpentry and complete interior upgrades, we deliver comprehensive renovation solutions.",
    scene: "villa", still: "villa-hero", reel: "villa", tone: "#2c3a52", cams: [{ cam: "landscape", alt: "Renovated villa garden with lawn, pergola and palms at dusk" }, { cam: "b1", alt: "Two-storey villa with timber cladding and pool seen from the garden" }],
    finishes: [], before: "Faded render, empty pool and a dry garden", after: "New cladding, lighting, landscaping and a working pool",
    points: [{ h: "Interior", p: "Layouts, flooring, ceilings, lighting, bathrooms, kitchens and finishing works." }, { h: "Exterior", p: "Facade, paint, terraces, pergolas, garden and pool." }, { h: "One sequence", p: "Pipes and cables before plaster, plaster before paint, paint before joinery." }, { h: "Approvals", p: "Some works need approval from your community, developer or the authorities. We go through what applies to your villa before work starts." }],
    steps: BUILD_STEPS,
    faq: [{ h: "Can we live in the villa during the work?", p: "Sometimes, if the work is planned floor by floor. For full renovations it is usually easier to move out for the noisy stages." }, { h: "Can we renovate in phases?", p: "Yes. It helps to plan the whole villa once, even if you build it in stages, so nothing finished has to be opened up again." }, { h: "How is the price worked out?", p: "After a site visit, from the actual scope and the materials you choose. You receive it in writing before work begins." }],
    related: ["electrical-plumbing-dubai", "painting-landscaping-dubai", "swimming-pool-renovation-dubai"],
  },
  {
    slug: "electrical-plumbing-dubai", key: "electrical", nav: "Electrical & plumbing", group: "build", keyword: "Electrical and Plumbing Dubai", waName: "Electrical and Plumbing Works",
    h1: "Electrical and plumbing works in Dubai", title: "Electrical & Plumbing Works Dubai | Villa Upgrades", meta: "Electrical installation, lighting upgrades, bathroom and kitchen plumbing for villas and apartments in Dubai. Tell us what needs doing.",
    headline: "What sits behind the wall matters most.", cta: "Request an electrical or plumbing visit",
    description: "Professional electrical installation, upgrades, lighting solutions and modern electrical improvements, together with plumbing installations, repairs, bathroom plumbing and kitchen plumbing solutions.",
    scene: "works", still: "works-hero", reel: "works", tone: "#5b4a3a", cams: [{ cam: "electrical", alt: "Living area with pendant lights, wall lights and concealed cove lighting" }, { cam: "plumbing", alt: "Wall-hung vanity with brass wall-mounted tap and lit mirror" }],
    finishes: [], before: "Exposed pipes, loose cables and a single bulb", after: "Concealed services and layered lighting",
    points: [{ h: "Lighting", p: "Downlights, cove lighting, pendants, wall lights and garden lighting." }, { h: "Power", p: "New sockets and switches, circuit changes and appliance connections." }, { h: "Bathroom plumbing", p: "Basins, showers, toilets, concealed mixers and drainage changes." }, { h: "Kitchen plumbing", p: "Sinks, taps, dishwasher and washing machine connections." }],
    steps: BUILD_STEPS,
    faq: [{ h: "Should this be done before painting?", p: "Yes. Any chasing into walls should be finished, tested and plastered before the final coats of paint." }, { h: "I have a leak right now. What should I do?", p: "Close the main water valve, keep away from any wet sockets or switches, and message us on WhatsApp with a photo." }, { h: "Can you only change the lighting?", p: "Yes. Small lighting upgrades are possible on their own, depending on ceiling access and existing wiring." }],
    related: ["villa-renovation-dubai", "painting-landscaping-dubai", "washroom-vinyl-wrapping-dubai"],
  },
  {
    slug: "painting-landscaping-dubai", key: "painting", nav: "Painting & landscaping", group: "build", keyword: "Landscaping Services Dubai", waName: "Painting and Landscaping",
    h1: "Painting and landscaping services in Dubai", title: "Painting & Landscaping Services Dubai | Villas", meta: "Interior and exterior painting, wall preparation, garden design, pathways and outdoor living areas for Dubai villas. Request a quotation.",
    headline: "Colour inside. Green outside.", cta: "Get painting or garden quotation",
    description: "Premium interior and exterior painting, wall preparation and luxury paint finishes, with luxury garden design, outdoor landscaping, greenery, pathways and outdoor living spaces.",
    scene: "villa", still: "villa-landscape", reel: "villa", tone: "#46553a", cams: [{ cam: "hero", alt: "Freshly rendered villa facade with garden, lawn and pool" }],
    finishes: [], before: "Stained walls and a dry, empty garden", after: "Clean render, lawn, planting and a shaded terrace",
    points: [{ h: "Wall preparation", p: "Filling, sanding and priming. This is most of what makes paint look good." }, { h: "Interior finishes", p: "Matte, silk and textured or limewash-style feature walls." }, { h: "Gardens", p: "Lawn, planting and trees chosen for heat, sun direction and watering." }, { h: "Outdoor living", p: "Pathways, pergolas, seating areas and garden lighting." }],
    steps: BUILD_STEPS,
    faq: [{ h: "When is the best time to plant a garden in Dubai?", p: "The cooler months, roughly October to March, give new planting the best start. Hard landscaping can be done at any time." }, { h: "Do you paint occupied homes?", p: "Yes, room by room, with floors and furniture covered." }, { h: "Real or artificial grass?", p: "Real grass is cooler underfoot but needs regular water and care. Artificial grass needs little care but gets hot in summer sun. We can price both." }],
    related: ["villa-renovation-dubai", "swimming-pool-renovation-dubai", "electrical-plumbing-dubai"],
  },
  {
    slug: "swimming-pool-renovation-dubai", key: "pool", nav: "Swimming pools", group: "build", keyword: "Swimming Pool Renovation Dubai", waName: "Swimming Pool Renovation", path: "pool",
    h1: "Swimming pool renovation in Dubai", title: "Swimming Pool Renovation Dubai | Finishes & Decking", meta: "Swimming pool refurbishment in Dubai: new finishes, coping, pool surrounds and lighting. Send photos of your pool for an assessment and quotation.",
    headline: "Bring the water back.", cta: "Get pool quotation",
    description: "Swimming pool refurbishment, modern finishes, pool surroundings and outdoor upgrades for villas in Dubai.",
    scene: "villa", still: "villa-pool", reel: "pool", tone: "#1f5a63", cams: [{ cam: "b1", alt: "Villa pool and terrace seen from the garden at dusk" }],
    finishes: [], before: "Empty, stained and cracked", after: "Clean finish, new surround and evening lighting",
    points: [{ h: "Interior finish", p: "Tile, mosaic and other pool finishes, chosen for look and upkeep." }, { h: "Coping and deck", p: "New edges and slip-aware surfaces around the water." }, { h: "Lighting", p: "Underwater and terrace lighting for evening use." }, { h: "Leaks and equipment", p: "Water loss, pumps and filters are checked before any new finish goes on." }],
    steps: BUILD_STEPS,
    faq: [{ h: "How do I know if my pool is leaking?", p: "Pools lose some water to evaporation, more so in summer. If the level drops noticeably faster than a bucket of water left beside the pool, it is worth having it checked." }, { h: "Can the shape be changed?", p: "Small changes such as steps or a shallow ledge are often possible. Larger changes are construction work and may need approval." }, { h: "Can the deck be renovated without the pool?", p: "Yes, though doing both together avoids cutting into new paving later." }],
    related: ["painting-landscaping-dubai", "villa-renovation-dubai", "electrical-plumbing-dubai"],
  },
  {
    slug: "carpentry-joinery-dubai", key: "carpentry", nav: "Carpentry & joinery", group: "build", keyword: "Carpentry and Joinery Dubai", waName: "Carpentry and Joinery",
    h1: "Carpentry and joinery in Dubai", title: "Carpentry & Joinery Dubai | Wardrobes & TV Units", meta: "Custom wardrobes, TV units, cabinets, feature walls and bespoke wooden interiors in Dubai. Share your measurements and request a quotation.",
    headline: "Built for your wall, not for a showroom.", cta: "Get joinery quotation",
    description: "Custom wardrobes, TV units, cabinets, feature walls, wooden installations and bespoke interior solutions.",
    scene: "living", still: "living-joinery", reel: "living", tone: "#3c2a20", cams: [{ cam: "detail", alt: "Walnut shelving with concealed lighting beside a black marble-effect wall" }, { cam: "hero", alt: "Living room with full-height joinery wall and floating media unit" }],
    finishes: [], before: "A bare wall and loose furniture", after: "Full-height joinery with shelving, slats and light",
    points: [{ h: "TV and media walls", p: "Floating units, slatted panels, shelving and concealed cables." }, { h: "Wardrobes", p: "Sliding, hinged and walk-in layouts made to your room." }, { h: "Cabinets", p: "Kitchens, vanities, shoe storage and study furniture." }, { h: "Feature walls", p: "Timber, stone-effect and upholstered panels with integrated lighting." }],
    steps: BUILD_STEPS,
    faq: [{ h: "New joinery or wrapping?", p: "If the existing carcass is sound and the layout works, wrapping changes the look for less work. If storage or layout is the problem, new joinery is the answer." }, { h: "What do you need for a first price?", p: "Wall width and height, a photo, and one or two reference pictures of what you like." }, { h: "Can lighting be built in?", p: "Yes, and it should be planned before manufacture so cables and drivers have a place." }],
    related: ["wardrobe-vinyl-wrapping-dubai", "furniture-vinyl-wrapping-dubai", "villa-renovation-dubai"],
  },
];
export const bySlug = (s: string) => SERVICES.find((x) => x.slug === s);
export const byKey = (k: string) => SERVICES.find((x) => x.key === k) ?? (k === "plumbing" ? bySlug("electrical-plumbing-dubai") : k === "landscaping" ? bySlug("painting-landscaping-dubai") : undefined);

/** Villa page: every trade shown individually. */
export const VILLA_TRADES = [
  { key: "electrical", h: "Electrical works", p: "Professional electrical installation, upgrades, lighting solutions and modern electrical improvements.", still: "works-electrical", href: "/electrical-plumbing-dubai", alt: "Room with pendant, wall and cove lighting after electrical works" },
  { key: "plumbing", h: "Plumbing works", p: "Professional plumbing installations, repairs, bathroom plumbing and kitchen plumbing solutions.", still: "works-plumbing", href: "/electrical-plumbing-dubai", alt: "New basin with concealed pipework and brass tap" },
  { key: "painting", h: "Painting works", p: "Premium interior and exterior painting, wall preparation and luxury paint finishes.", still: "works-painting", href: "/painting-landscaping-dubai", alt: "Freshly painted warm neutral living room wall" },
  { key: "landscaping", h: "Landscaping", p: "Luxury garden design, outdoor landscaping, greenery, pathways and outdoor living spaces.", still: "villa-landscape", href: "/painting-landscaping-dubai", alt: "Villa garden with lawn, palms and pergola" },
  { key: "pool", h: "Swimming pool renovation", p: "Swimming pool refurbishment, modern finishes, pool surroundings and outdoor upgrades.", still: "villa-pool", href: "/swimming-pool-renovation-dubai", alt: "Renovated villa swimming pool at dusk" },
  { key: "villa-renovation", h: "Complete villa renovation", p: "Complete interior and exterior renovation, modern layouts, flooring, ceilings, lighting, bathrooms, kitchens and finishing works.", still: "living-hero", href: "/quote?service=villa-renovation", alt: "Renovated villa living room at sunset" },
  { key: "carpentry", h: "Carpentry and joinery", p: "Custom wardrobes, TV units, cabinets, feature walls, wooden installations and bespoke interior solutions.", still: "living-joinery", href: "/carpentry-joinery-dubai", alt: "Custom walnut media wall with lit shelving" },
];
