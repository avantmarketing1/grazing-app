export interface LandownerUser {
  id: string;
  email: string;
  name: string;
}

export interface UserEntitlement {
  allowed: boolean;
  tier: "big_scrub_free" | "grandfathered_free" | "admin_override" | "active_sub" | "trial" | "expired";
  label: string;
  emailVerified: boolean;
  onboardingComplete: boolean;
  isBigScrubFree: boolean;
  distanceKm: number | null;
  trialDaysLeft: number | null;
  trialEndsAt: string | null;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  canManageBilling: boolean;
}

export interface LandownerPropertySeed {
  address: string;
  lat: number | null;
  lng: number | null;
  lotDp: string;
  boundaryRings: Array<Array<[number, number]>>;
  mappedCreeks: MappedCreekLine[];
}

export type MapZoneType = "paddock" | "risk_hazard" | "riparian_buffer" | "yards_water";

export interface PaddockZone {
  id: string;
  name: string;
  zoneType: MapZoneType;
  coords: Array<[number, number]>;
  areaM2: number;
  perimeterM: number;
  centroid: [number, number];
  pastureType: string;
  waterSource: "trough" | "dam" | "creek_restricted" | "none";
  shadeRating: "high" | "moderate" | "low";
  targetRestDays: number;
  currentCoverKgDmHa?: number;
  notes: string;
}

export type CattleClass =
  | "breeders_dry"
  | "cows_with_calves"
  | "heifers"
  | "steers_growers"
  | "weaners"
  | "bulls"
  | "trade_mixed";

export interface CattleMob {
  id: string;
  name: string;
  cattleClass: CattleClass;
  breed: string;
  headCount: number;
  avgWeightKg: number;
  dsePerHead: number;
  currentPaddockId: string | null;
  enteredCurrentPaddockDate: string | null;
  hgpTreated: boolean;
  notes: string;
}

export interface IndividualAnimal {
  id: string;
  visualTag: string;
  nlisRfid: string;
  name: string;
  mobId: string | null;
  breed: string;
  sex: "female" | "steer" | "bull" | "calf";
  dob: string;
  sire: string;
  dam: string;
  hgpTreated: boolean;
  hgpEarPunchVerified: boolean;
  status: "active" | "sold" | "deceased" | "agisted_out";
  weights: Array<{ date: string; kg: number }>;
  notes: string;
}

export interface GrazingMove {
  id: string;
  mobId: string;
  paddockId: string;
  dateIn: string;
  dateOut: string | null;
  headCount: number;
  dsePerHead: number;
  preCoverKgDmHa: number | null;
  postCoverKgDmHa: number | null;
  stockDaysPerHa: number;
  notes: string;
}

// ── LPA ELEMENT 1: PROPERTY RISK ASSESSMENT ──────────────────────────────────
export interface PropertyRiskItem {
  id: string;
  title: string;
  category: "persistent_chemical" | "physical_hazard" | "recycled_water" | "spray_drift" | "lead_battery_rubbish" | "other";
  riskLevel: "low" | "medium" | "high";
  linkedZoneId: string | null;
  locationDesc: string;
  controlMeasure: string;
  status: "controlled" | "action_required" | "removed";
  lastReviewedDate: string;
}

// ── LPA ELEMENT 2: SAFE & RESPONSIBLE ANIMAL TREATMENTS ──────────────────────
export interface VetChemical {
  id: string;
  productName: string;
  activeIngredient: string;
  apvmaNumber: string;
  batchNumber: string;
  expiryDate: string;
  whpDays: number;
  esiDays: number;
  isHgp: boolean;
  storageLocation: string;
  lockedStorageVerified: boolean;
}

export interface AnimalTreatmentRecord {
  id: string;
  date: string;
  mobId: string | null;
  animalTagOrDesc: string;
  headCount: number;
  chemicalId: string | null;
  productName: string;
  batchNumber: string;
  expiryDate: string;
  doseRate: string;
  routeAndSite: string;
  administeredBy: string;
  whpDays: number;
  esiDays: number;
  whpClearDate: string;
  esiClearDate: string;
  isHgp: boolean;
  hgpEarPunchApplied: boolean;
  equipmentCalibrated: boolean;
  brokenNeedleIncident: boolean;
  notes: string;
}

// ── LPA ELEMENT 3: STOCK FOODS, FODDER, GRAIN & PASTURE TREATMENTS ───────────
export interface PastureTreatmentRecord {
  id: string;
  date: string;
  paddockId: string | null;
  paddockName: string;
  productName: string;
  activeIngredient: string;
  batchNumber: string;
  ratePerHa: string;
  areaTreatedHa: number;
  methodAndWeather: string;
  operator: string;
  grazingWhpDays: number;
  eafiDays: number;
  safeToGrazeDate: string;
  eafiClearDate: string;
  notes: string;
}

export interface StockFoodRecord {
  id: string;
  datePurchased: string;
  dateFed: string;
  supplier: string;
  feedType: "hay_silage" | "grain_pellets" | "lick_block_mineral" | "molasses_liquid" | "byproduct_other";
  productDesc: string;
  quantity: string;
  cvdReference: string;
  ramFreeVerified: boolean;
  fedToMobId: string | null;
  fedToDesc: string;
  whpNotes: string;
}

// ── LPA ELEMENT 4: PREPARATION FOR DISPATCH OF LIVESTOCK ─────────────────────
export interface DispatchRecord {
  id: string;
  date: string;
  nvdSerial: string;
  mobId: string | null;
  livestockDesc: string;
  headCount: number;
  destinationName: string;
  destinationPic: string;
  transporterName: string;
  truckRego: string;
  curfewStartTime: string;
  waterOffTime: string;
  loadingTime: string;
  fitToLoadChecked: boolean;
  whpEsiClearVerified: boolean;
  bobbyCalfCompliant: boolean;
  assessedBy: string;
  notes: string;
}

// ── LPA ELEMENT 5: LIVESTOCK TRANSACTIONS & NLIS MOVEMENTS ───────────────────
export interface LivestockTransaction {
  id: string;
  date: string;
  type: "purchase" | "sale" | "agistment_in" | "agistment_out" | "birth" | "death";
  mobId: string | null;
  description: string;
  headCount: number;
  totalLiveweightKg: number | null;
  priceAud: number | null;
  agentFeesAud: number | null;
  leviesFreightAud: number | null;
  counterpartyName: string;
  counterpartyPic: string;
  nvdSerial: string;
  healthDeclarationRef: string;
  nlisStatus: "not_required" | "pending" | "completed";
  nlisTransferDate: string;
  notes: string;
}

// ── LPA ELEMENT 6: BIOSECURITY ───────────────────────────────────────────────
export interface BiosecurityPlan {
  lastReviewedDate: string;
  farmEntrySignage: boolean;
  visitorCleanDownRequired: boolean;
  incomingStockIsolationDays: number;
  incomingHealthDeclarationRequired: boolean;
  boundaryFencesCheckedDate: string;
  feralAnimalControlNotes: string;
  weedHygieneNotes: string;
  emergencyDiseaseContact: string;
}

export interface PlannedGrazingMove {
  id: string;
  mobId: string;
  paddockId: string;
  plannedIn: string;
  plannedOut: string;
  notes: string;
}

export interface VisitorLogEntry {
  id: string;
  date: string;
  visitorName: string;
  company: string;
  phone?: string;
  vehicleRego: string;
  purpose: string;
  visitedOtherLivestock7d: boolean;
  vehicleWashdownVerified: boolean;
  areasAccessed: string;
  source?: "manual" | "qr_gate";
}

// ── LPA ELEMENT 7: ANIMAL WELFARE ────────────────────────────────────────────
export interface AnimalWelfarePlan {
  standardsCopyHeld: boolean;
  lastReviewedDate: string;
  lowStressHandlingProtocol: boolean;
  shadeAndWaterPlan: string;
  euthanasiaProtocol: string;
  vetClinicContact: string;
}

export interface TrainingRecord {
  id: string;
  personName: string;
  role: string;
  courseName: string;
  completedDate: string;
  certificateRef: string;
  expiryDate: string;
}

export interface HusbandryEvent {
  id: string;
  date: string;
  mobId: string | null;
  mobOrAnimalDesc: string;
  headCount: number;
  procedure: "marking_castration" | "disbudding_dehorning" | "branding_tagging" | "pregnancy_testing" | "weaning" | "euthanasia_mortality" | "vet_inspection";
  painReliefUsed: string;
  operator: string;
  notes: string;
}

// ── BUSINESS EXPENSES & RAINFALL ─────────────────────────────────────────────
export interface FarmExpense {
  id: string;
  date: string;
  category: "vet_chemicals" | "fodder_supplements" | "fencing_water" | "pasture_seed" | "freight_agents" | "agistment" | "fuel_machinery" | "other";
  supplier: string;
  description: string;
  amountAud: number;
  gstIncluded: boolean;
}

export interface RainfallEntry {
  id: string;
  date: string;
  mm: number;
  notes: string;
}

export interface MappedCreekLine {
  name: string;
  perenniality: string;
  coords: Array<[number, number]>;
}

export interface GrazingFarm {
  id: string;
  gateToken?: string;
  name: string;
  pic: string;
  lpaNumber: string;
  lpaExpiryDate: string;
  lotDp: string;
  lga: string;
  address: string;
  ownerName: string;
  centerLat: number;
  centerLng: number;
  propertyBoundaryRings?: Array<Array<[number, number]>>;
  mappedCreeks?: MappedCreekLine[];
  paddocks: PaddockZone[];
  mobs: CattleMob[];
  animals: IndividualAnimal[];
  grazingMoves: GrazingMove[];
  plannedMoves?: PlannedGrazingMove[];
  propertyRisks: PropertyRiskItem[];
  vetChemicals: VetChemical[];
  treatments: AnimalTreatmentRecord[];
  pastureTreatments: PastureTreatmentRecord[];
  stockFoods: StockFoodRecord[];
  dispatches: DispatchRecord[];
  transactions: LivestockTransaction[];
  biosecurityPlan: BiosecurityPlan;
  visitorLogs: VisitorLogEntry[];
  welfarePlan: AnimalWelfarePlan;
  trainingRecords: TrainingRecord[];
  husbandryEvents: HusbandryEvent[];
  expenses: FarmExpense[];
  rainfallLogs: RainfallEntry[];
  updatedAt: string;
}

export type AppTab =
  | "dashboard"
  | "map"
  | "grazing_chart"
  | "herd"
  | "treatments"
  | "feed_pasture"
  | "dispatch_nlis"
  | "biosecurity_welfare"
  | "business";
