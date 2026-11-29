import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import {
  AlertTriangle,
  ArrowRightLeft,
  Compass,
  Layers,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Sprout,
  Trash2,
} from "lucide-react";
import { api } from "../api";
import {
  computePolygonMetrics,
  daysBetween,
  getPaddockLiveStatus,
  MAP_ZONE_META,
  todayIso,
} from "../engine/lpaEngine";
import type { GrazingFarm, GrazingMove, MapZoneType, PaddockZone, PropertyRiskItem } from "../types";

interface Props {
  farm: GrazingFarm;
  onUpdateFarm: (updater: (f: GrazingFarm) => GrazingFarm) => void;
  onFlash: (msg: string) => void;
}

const RISK_CATEGORIES: Record<PropertyRiskItem["category"], string> = {
  persistent_chemical: "Persistent Chemical (OC/OP/Dip)",
  physical_hazard: "Physical Hazard (Wire/Glass/Metal)",
  lead_battery_rubbish: "Old Rubbish Tip / Lead Batteries",
  spray_drift: "Neighbour / Spray Drift Buffer",
  recycled_water: "Recycled Water / Effluent Area",
  other: "Other Contamination Risk",
};

export function GrazingMapView({ farm, onUpdateFarm, onFlash }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const zoneLayerRef = useRef<L.LayerGroup | null>(null);
  const parcelLayerRef = useRef<L.LayerGroup | null>(null);
  const satTileRef = useRef<L.TileLayer | null>(null);
  const osmTileRef = useRef<L.TileLayer | null>(null);

  const [basemap, setBasemap] = useState<"satellite" | "topo">("satellite");
  const [drawType, setDrawType] = useState<MapZoneType>("paddock");
  const [drawing, setDrawing] = useState(false);
  const [lotInput, setLotInput] = useState("");
  const [dpInput, setDpInput] = useState("");
  const [showCreeks, setShowCreeks] = useState(true);
  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(farm.paddocks[0]?.id ?? null);
  const [sideTab, setSideTab] = useState<"paddock" | "risks" | "moves">("paddock");

  // Move Mob form state
  const [moveMobId, setMoveMobId] = useState<string>(farm.mobs[0]?.id ?? "");
  const [moveDate, setMoveDate] = useState<string>(todayIso());
  const [preCover, setPreCover] = useState<string>("2800");
  const [prevPostCover, setPrevPostCover] = useState<string>("1600");
  const [moveNotes, setMoveNotes] = useState<string>("");

  // New Element 1 Risk Item form state
  const [showRiskForm, setShowRiskForm] = useState(false);
  const [riskForm, setRiskForm] = useState<Omit<PropertyRiskItem, "id">>({
    title: "",
    category: "persistent_chemical",
    riskLevel: "medium",
    linkedZoneId: null,
    locationDesc: "",
    controlMeasure: "",
    status: "controlled",
    lastReviewedDate: todayIso(),
  });

  const drawTypeRef = useRef<MapZoneType>(drawType);
  drawTypeRef.current = drawType;

  const farmRef = useRef(farm);
  farmRef.current = farm;

  const statuses = useMemo(
    () => farm.paddocks.map((p) => getPaddockLiveStatus(farm, p)),
    [farm],
  );
  const statusMap = useMemo(() => new Map(statuses.map((s) => [s.paddock.id, s])), [statuses]);

  const selectedPaddock = useMemo(
    () => farm.paddocks.find((p) => p.id === selectedId) ?? farm.paddocks[0] ?? null,
    [farm.paddocks, selectedId],
  );
  const selectedStatus = selectedPaddock ? statusMap.get(selectedPaddock.id) ?? null : null;

  useEffect(() => {
    if (!moveMobId && farm.mobs.length > 0) setMoveMobId(farm.mobs[0].id);
  }, [farm.mobs, moveMobId]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [farm.centerLat, farm.centerLng],
      zoom: 16,
      maxZoom: 19,
      zoomControl: true,
    });

    const sat = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { attribution: "Tiles © Esri & NSW Imagery", maxZoom: 19 },
    ).addTo(map);

    const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
      maxZoom: 19,
    });

    satTileRef.current = sat;
    osmTileRef.current = osm;
    parcelLayerRef.current = L.layerGroup().addTo(map);
    zoneLayerRef.current = L.layerGroup().addTo(map);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pm = (map as any).pm;
    if (pm) {
      pm.addControls({
        position: "topleft",
        drawMarker: false,
        drawCircleMarker: false,
        drawPolyline: false,
        drawRectangle: true,
        drawPolygon: true,
        drawCircle: false,
        drawText: false,
        editMode: true,
        dragMode: false,
        cutPolygon: false,
        removalMode: false,
        rotateMode: false,
      });

      map.on("pm:drawstart", () => setDrawing(true));
      map.on("pm:drawend", () => setDrawing(false));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      map.on("pm:create", (e: any) => {
        const layer = e.layer as L.Polygon;
        const latlngs = (layer.getLatLngs()[0] as L.LatLng[]) || [];
        const coords: Array<[number, number]> = latlngs.map((ll) => [
          Number(ll.lat.toFixed(6)),
          Number(ll.lng.toFixed(6)),
        ]);
        map.removeLayer(layer);
        if (coords.length < 3) return;
        const metrics = computePolygonMetrics(coords);
        const zt = drawTypeRef.current;
        const count = farmRef.current.paddocks.filter((p) => p.zoneType === zt).length + 1;
        const defaultName =
          zt === "paddock"
            ? `Paddock ${count}`
            : zt === "risk_hazard"
              ? `LPA Risk Zone ${count}`
              : zt === "riparian_buffer"
                ? `Riparian Buffer ${count}`
                : `Yards / Water ${count}`;

        const newZone: PaddockZone = {
          id: `pad_${crypto.randomUUID().slice(0, 8)}`,
          name: defaultName,
          zoneType: zt,
          coords,
          areaM2: metrics.areaM2,
          perimeterM: metrics.perimeterM,
          centroid: metrics.centroid,
          pastureType: zt === "paddock" ? "Kikuyu / Setaria / Clover" : "",
          waterSource: "trough",
          shadeRating: "moderate",
          targetRestDays: 45,
          currentCoverKgDmHa: 2800,
          notes: "",
        };

        onUpdateFarm((f) => ({
          ...f,
          centerLat: metrics.centroid[0],
          centerLng: metrics.centroid[1],
          paddocks: [...f.paddocks, newZone],
          propertyRisks:
            zt === "risk_hazard"
              ? [
                  ...f.propertyRisks,
                  {
                    id: `risk_${crypto.randomUUID().slice(0, 8)}`,
                    title: defaultName,
                    category: "persistent_chemical",
                    riskLevel: "medium",
                    linkedZoneId: newZone.id,
                    locationDesc: `Mapped on satellite (${(metrics.areaM2 / 10000).toFixed(2)} ha)`,
                    controlMeasure: "Fenced exclusion from livestock access",
                    status: "controlled",
                    lastReviewedDate: todayIso(),
                  },
                ]
              : f.propertyRisks,
        }));
        setSelectedId(newZone.id);
        setSideTab(zt === "risk_hazard" ? "risks" : "paddock");
        onFlash(`Added ${defaultName} (${(metrics.areaM2 / 10000).toFixed(2)} ha)`);
      });
    }

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !satTileRef.current || !osmTileRef.current) return;
    if (basemap === "satellite") {
      if (map.hasLayer(osmTileRef.current)) map.removeLayer(osmTileRef.current);
      if (!map.hasLayer(satTileRef.current)) satTileRef.current.addTo(map);
    } else {
      if (map.hasLayer(satTileRef.current)) map.removeLayer(satTileRef.current);
      if (!map.hasLayer(osmTileRef.current)) osmTileRef.current.addTo(map);
    }
  }, [basemap]);

  // Render persisted NSW Spatial Property Boundaries & Mapped Creeks
  useEffect(() => {
    const group = parcelLayerRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    const rings = farm.propertyBoundaryRings ?? [];
    for (const ring of rings) {
      if (ring.length < 3) continue;
      L.polygon(ring, {
        color: "#f59e0b",
        weight: 3,
        dashArray: "8 6",
        fillColor: "#f59e0b",
        fillOpacity: 0.04,
        interactive: false,
      }).addTo(group);
    }

    if (showCreeks) {
      for (const creek of farm.mappedCreeks ?? []) {
        if (creek.coords.length < 2) continue;
        // Soft riparian halo + crisp NSW Hydrography blue line
        L.polyline(creek.coords, {
          color: "#38bdf8",
          weight: 9,
          opacity: 0.24,
          interactive: false,
        }).addTo(group);
        const line = L.polyline(creek.coords, {
          color: creek.perenniality === "Perennial" ? "#0284c7" : "#38bdf8",
          weight: creek.perenniality === "Perennial" ? 3 : 2,
          dashArray: creek.perenniality === "Perennial" ? undefined : "5 4",
        });
        line.bindTooltip(`${creek.name} (${creek.perenniality})`, { sticky: true });
        line.addTo(group);
      }
    }
  }, [farm.propertyBoundaryRings, farm.mappedCreeks, showCreeks]);

  // Render polygons with live grazing / rest / WHP / Element 1 Risk colours
  useEffect(() => {
    const group = zoneLayerRef.current;
    if (!group) return;
    group.clearLayers();

    for (const st of statuses) {
      const p = st.paddock;
      if (p.coords.length < 3) continue;
      const isSel = p.id === selectedPaddock?.id;
      const isRisk = p.zoneType === "risk_hazard" || st.status === "chemical_hold";

      const poly = L.polygon(p.coords, {
        color: isSel ? "#f59e0b" : st.mapColor,
        weight: isSel ? 3.5 : isRisk ? 2.5 : 2,
        dashArray: p.zoneType === "risk_hazard" ? "7 5" : undefined,
        fillColor: st.mapColor,
        fillOpacity: isSel ? 0.38 : st.status === "grazing" ? 0.34 : 0.24,
      });

      const label =
        p.zoneType === "paddock"
          ? `${p.name} · ${st.areaHa.toFixed(2)} ha · ${st.statusLabel}`
          : `${p.name} (${MAP_ZONE_META[p.zoneType].label.split(" /")[0]})`;

      poly.bindTooltip(label, {
        permanent: true,
        direction: "center",
        className: isRisk ? "grazing-hazard-tooltip" : "grazing-paddock-tooltip",
      });

      poly.on("click", () => {
        setSelectedId(p.id);
        setSideTab(p.zoneType === "risk_hazard" ? "risks" : "paddock");
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      poly.on("pm:edit", (ev: any) => {
        const edited = ev.target as L.Polygon;
        const ring = (edited.getLatLngs()[0] as L.LatLng[]) || [];
        const nextCoords: Array<[number, number]> = ring.map((ll) => [
          Number(ll.lat.toFixed(6)),
          Number(ll.lng.toFixed(6)),
        ]);
        if (nextCoords.length >= 3) {
          const metrics = computePolygonMetrics(nextCoords);
          onUpdateFarm((f) => ({
            ...f,
            paddocks: f.paddocks.map((item) =>
              item.id === p.id
                ? { ...item, coords: nextCoords, areaM2: metrics.areaM2, perimeterM: metrics.perimeterM, centroid: metrics.centroid }
                : item,
            ),
          }));
        }
      });

      poly.addTo(group);
    }
  }, [statuses, selectedPaddock?.id, onUpdateFarm]);

  const startDraw = (zt: MapZoneType) => {
    setDrawType(zt);
    drawTypeRef.current = zt;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pm = (mapRef.current as any)?.pm;
    if (!pm) return;
    if (drawing) {
      pm.disableDraw();
      setDrawing(false);
    } else {
      pm.enableDraw("Polygon", {
        snappable: true,
        snapDistance: 15,
        pathOptions: {
          color: MAP_ZONE_META[zt].color,
          fillColor: MAP_ZONE_META[zt].color,
          fillOpacity: 0.3,
        },
      });
    }
  };

  const handleLotLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const lot = lotInput.trim();
    const dp = dpInput.trim();
    if (!lot || !dp || !mapRef.current) return;
    setSearching(true);
    setSearchMsg(null);
    try {
      const res = await api.lookupLotDp({ lot, dp });
      onUpdateFarm((f) => ({
        ...f,
        lotDp: res.lotDp,
        centerLat: res.center[0],
        centerLng: res.center[1],
        propertyBoundaryRings: res.boundaryRings,
        mappedCreeks: res.creeks,
      }));
      const validRings = res.boundaryRings.filter((r) => r.length >= 3);
      if (validRings.length > 0) {
        const bounds = L.featureGroup(validRings.map((r) => L.polygon(r))).getBounds();
        mapRef.current.fitBounds(bounds, { padding: [36, 36] });
      } else {
        mapRef.current.setView(res.center, 16);
      }
      const totalAreaHa = (
        validRings.reduce((sum, r) => sum + computePolygonMetrics(r).areaM2, 0) / 10000
      ).toFixed(2);
      const sectionNote = validRings.length > 1 ? ` across ${validRings.length} sections` : "";
      const msg = `Mapped NSW ${res.lotDp} (${totalAreaHa} ha${sectionNote}) + ${res.creeks.length} mapped creek/watercourse segment(s)!`;
      setSearchMsg(msg);
      onFlash(msg);
    } catch (err) {
      setSearchMsg((err as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const createPaddockFromBoundary = () => {
    const validRings = (farm.propertyBoundaryRings ?? []).filter((r) => r.length >= 3);
    if (validRings.length === 0) return;

    const multi = validRings.length > 1;
    const createdZones: PaddockZone[] = validRings.map((ring, idx) => {
      const metrics = computePolygonMetrics(ring);
      const baseName = farm.lotDp || "Property";
      const name = multi ? `${baseName} Section ${idx + 1}` : `${baseName} Main`;
      return {
        id: `pad_${crypto.randomUUID().slice(0, 8)}`,
        name,
        zoneType: "paddock",
        coords: ring,
        areaM2: metrics.areaM2,
        perimeterM: metrics.perimeterM,
        centroid: metrics.centroid,
        pastureType: "Kikuyu / Setaria / Clover",
        waterSource: "trough",
        shadeRating: "moderate",
        targetRestDays: 45,
        currentCoverKgDmHa: 2800,
        notes: multi
          ? `Imported from NSW Spatial Cadastre boundary (Section ${idx + 1} of ${validRings.length})`
          : "Imported from NSW Spatial Cadastre boundary",
      };
    });

    const totalHa = (createdZones.reduce((s, z) => s + z.areaM2, 0) / 10000).toFixed(2);
    onUpdateFarm((f) => ({
      ...f,
      paddocks: [...f.paddocks, ...createdZones],
    }));
    setSelectedId(createdZones[0].id);
    onFlash(
      multi
        ? `Created ${createdZones.length} paddocks from NSW Lot/DP sections (${totalHa} ha total).`
        : `Created paddock from NSW boundary (${totalHa} ha).`,
    );
  };

  const locateMe = () => {
    if (!navigator.geolocation || !mapRef.current) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => mapRef.current?.setView([pos.coords.latitude, pos.coords.longitude], 17),
      () => setSearchMsg("Could not read GPS location."),
    );
  };

  const handleMoveMobHere = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPaddock || !moveMobId) return;
    const mob = farm.mobs.find((m) => m.id === moveMobId);
    if (!mob) return;
    const targetSt = statusMap.get(selectedPaddock.id);
    if (targetSt?.activeChemicalHold) {
      if (
        !confirm(
          `WARNING (LPA Element 3): "${selectedPaddock.name}" is on a Grazing Withholding Period hold until ${targetSt.activeChemicalHold.safeToGrazeDate} (${targetSt.activeChemicalHold.productName}). Move anyway?`,
        )
      ) {
        return;
      }
    }

    onUpdateFarm((f) => {
      // Close any open grazing move for this mob
      const updatedMoves = f.grazingMoves.map((gm) => {
        if (gm.mobId === mob.id && !gm.dateOut) {
          const prevPad = f.paddocks.find((p) => p.id === gm.paddockId);
          const prevHa = prevPad ? Math.max(0.01, prevPad.areaM2 / 10000) : 1;
          const daysIn = Math.max(1, daysBetween(gm.dateIn, moveDate));
          const sdh = Math.round(((gm.headCount * gm.dsePerHead) * daysIn) / prevHa);
          return {
            ...gm,
            dateOut: moveDate,
            postCoverKgDmHa: prevPostCover ? Number(prevPostCover) : gm.postCoverKgDmHa,
            stockDaysPerHa: sdh,
          };
        }
        return gm;
      });

      const newMove: GrazingMove = {
        id: `move_${crypto.randomUUID().slice(0, 8)}`,
        mobId: mob.id,
        paddockId: selectedPaddock.id,
        dateIn: moveDate,
        dateOut: null,
        headCount: mob.headCount,
        dsePerHead: mob.dsePerHead,
        preCoverKgDmHa: preCover ? Number(preCover) : null,
        postCoverKgDmHa: null,
        stockDaysPerHa: 0,
        notes: moveNotes.trim(),
      };

      return {
        ...f,
        mobs: f.mobs.map((m) =>
          m.id === mob.id
            ? { ...m, currentPaddockId: selectedPaddock.id, enteredCurrentPaddockDate: moveDate }
            : m,
        ),
        paddocks: f.paddocks.map((p) =>
          p.id === selectedPaddock.id && preCover
            ? { ...p, currentCoverKgDmHa: Number(preCover) }
            : p,
        ),
        grazingMoves: [newMove, ...updatedMoves],
      };
    });

    setMoveNotes("");
    onFlash(`Moved ${mob.name} (${mob.headCount} head) into ${selectedPaddock.name}`);
  };

  const addRiskItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!riskForm.title.trim()) return;
    onUpdateFarm((f) => ({
      ...f,
      propertyRisks: [{ ...riskForm, id: `risk_${crypto.randomUUID().slice(0, 8)}` }, ...f.propertyRisks],
    }));
    setRiskForm({
      title: "",
      category: "persistent_chemical",
      riskLevel: "medium",
      linkedZoneId: null,
      locationDesc: "",
      controlMeasure: "",
      status: "controlled",
      lastReviewedDate: todayIso(),
    });
    setShowRiskForm(false);
    onFlash("Added LPA Element 1 property risk record.");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left: Interactive Satellite Grazing & Risk Map */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-3">
        {/* NSW Spatial ArcGIS REST Lot & DP Boundary + Creek Mapper Bar */}
        <form
          onSubmit={handleLotLookup}
          className="ftf-card p-3 flex flex-wrap items-center gap-2 text-xs"
        >
          <span className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] inline-flex items-center gap-1.5 mr-1">
            <Search className="w-3.5 h-3.5 text-[#c8892f]" /> NSW Spatial Map (Lot &amp; DP):
          </span>
          <input
            value={lotInput}
            onChange={(e) => setLotInput(e.target.value)}
            placeholder="Lot # (e.g. 12)"
            className="ftf-input !w-28 !py-1.5 !text-xs"
          />
          <input
            value={dpInput}
            onChange={(e) => setDpInput(e.target.value)}
            placeholder="DP # (e.g. 755684)"
            className="ftf-input !w-36 !py-1.5 !text-xs"
          />
          <button
            type="submit"
            disabled={searching || !lotInput.trim() || !dpInput.trim()}
            className="ftf-btn ftf-btn-primary !py-1.5 !px-3.5 !text-xs disabled:opacity-45"
          >
            {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
            Map Boundaries &amp; Creeks
          </button>
          {(farm.mappedCreeks?.length ?? 0) > 0 ? (
            <label className="inline-flex items-center gap-1.5 ml-1 text-[#1f3a2e] dark:text-[#a8d8ba] font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={showCreeks}
                onChange={(e) => setShowCreeks(e.target.checked)}
                className="accent-sky-600"
              />
              NSW Creeks ({farm.mappedCreeks?.length})
            </label>
          ) : null}
          {(farm.propertyBoundaryRings?.length ?? 0) > 0 ? (
            <button
              type="button"
              onClick={createPaddockFromBoundary}
              className="ftf-btn ftf-btn-outline !py-1 !px-2.5 !text-[11px] ml-auto"
              title="Create a grazing paddock for each mapped NSW Lot/DP boundary section"
            >
              {(farm.propertyBoundaryRings?.length ?? 0) > 1
                ? `+ Paddocks from Lot (${farm.propertyBoundaryRings?.length} Sections)`
                : "+ Paddock from Lot Boundary"}
            </button>
          ) : null}
        </form>

        <div className="relative h-full min-h-[460px] lg:min-h-[600px] rounded-2xl overflow-hidden border border-[#dfd5c2] dark:border-[#26382f] shadow-sm">
          {/* Floating Draw & Layer Controls */}
          <div className="absolute top-3 left-14 right-3 z-[400] flex flex-wrap items-center gap-2 pointer-events-none">
            <button
              type="button"
              onClick={() => startDraw("paddock")}
              className={`pointer-events-auto ftf-btn shadow-md !py-2 !px-3 !text-xs ${
                drawing && drawType === "paddock" ? "bg-amber-600 text-white animate-pulse" : "ftf-btn-ochre"
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              {drawing && drawType === "paddock" ? "Click corners (1st point to finish)" : "+ Draw Paddock"}
            </button>

            <button
              type="button"
              onClick={() => startDraw("risk_hazard")}
              className={`pointer-events-auto ftf-btn shadow-md !py-2 !px-3 !text-xs ${
                drawing && drawType === "risk_hazard"
                  ? "bg-red-700 text-white animate-pulse"
                  : "bg-red-600/95 text-white hover:bg-red-700"
              }`}
              title="Draw LPA Element 1 Contamination / Physical Hazard Zone"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              + LPA Risk Zone
            </button>

            <button
              type="button"
              onClick={() => startDraw("riparian_buffer")}
              className="pointer-events-auto ftf-btn bg-teal-700/95 text-white hover:bg-teal-800 shadow-md !py-2 !px-3 !text-xs"
              title="Draw Fenced Riparian / Big Scrub Buffer"
            >
              + Riparian Buffer
            </button>

            <button
              type="button"
              onClick={() => setBasemap((b) => (b === "satellite" ? "topo" : "satellite"))}
              className="pointer-events-auto ftf-btn bg-white/95 dark:bg-[#141f1a]/95 text-[#1f3a2e] dark:text-[#eef3ec] border border-[#dcd2be] dark:border-[#2f453a] shadow-md !py-2 !px-3 !text-xs"
            >
              <Layers className="w-3.5 h-3.5" />
              {basemap === "satellite" ? "Satellite" : "Topo"}
            </button>

            <button
              type="button"
              onClick={locateMe}
              className="pointer-events-auto ftf-btn bg-white/95 dark:bg-[#141f1a]/95 text-[#1f3a2e] dark:text-[#eef3ec] border border-[#dcd2be] dark:border-[#2f453a] shadow-md !p-2"
              title="Zoom to my GPS location"
            >
              <Compass className="w-4 h-4" />
            </button>
          </div>

          {searchMsg ? (
            <div className="absolute bottom-3 left-3 z-[400] bg-[#1f3a2e]/95 text-[#fbf8f2] text-xs px-3 py-1.5 rounded-full shadow flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#e2b46b]" />
              {searchMsg}
            </div>
          ) : null}

          <div ref={containerRef} className="w-full h-full min-h-[460px] lg:min-h-[600px]" />
        </div>

        {/* Live Map Legend */}
        <div className="ftf-card px-4 py-2.5 flex flex-wrap items-center gap-4 text-xs text-[#4f4b43] dark:text-[#c4cfc5]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-3 h-1 bg-amber-500 border border-dashed border-amber-500" /> NSW Lot Boundary
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-3 h-1 bg-sky-500" /> Mapped NSW Creeks
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-3 h-3 rounded-full bg-blue-600" /> Grazing Now
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-3 h-3 rounded-full bg-green-600" /> Ready
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-3 h-3 rounded-full bg-amber-600" /> Resting
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-3 h-3 rounded-full bg-red-600" /> WHP / LPA Risk
          </span>
        </div>
      </div>

      {/* Right: Paddock Inspector, Rotational Move & LPA Element 1 Property Risks */}
      <div className="lg:col-span-5 xl:col-span-4 space-y-3">
        {/* Sub-tabs */}
        <div className="grid grid-cols-3 gap-1 bg-[#f5efe3] dark:bg-[#141f1a] border border-[#e6decb] dark:border-[#26382f] p-1 rounded-xl text-xs font-semibold">
          {(
            [
              ["paddock", `Paddocks (${farm.paddocks.length})`],
              ["risks", `LPA Risks (${farm.propertyRisks.length})`],
              ["moves", `Moves (${farm.grazingMoves.length})`],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSideTab(k)}
              className={`py-1.5 rounded-lg transition ${
                sideTab === k ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white" : "text-[#4c4840] dark:text-[#9eb0a3]"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {sideTab === "paddock" ? (
          <div className="space-y-3">
            {farm.paddocks.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {statuses.map((st) => (
                  <button
                    key={st.paddock.id}
                    onClick={() => setSelectedId(st.paddock.id)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition inline-flex items-center gap-1.5 ${
                      selectedPaddock?.id === st.paddock.id
                        ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white border-[#1f3a2e]"
                        : "bg-white dark:bg-[#141f1a] text-[#1f3a2e] dark:text-[#d5e1d7] border-[#dcd2be] dark:border-[#2a3f34]"
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: st.mapColor }} />
                    {st.paddock.name}
                  </button>
                ))}
              </div>
            ) : null}

            {selectedPaddock && selectedStatus ? (
              <div className="ftf-card p-4 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1">
                    <input
                      value={selectedPaddock.name}
                      onChange={(e) =>
                        onUpdateFarm((f) => ({
                          ...f,
                          paddocks: f.paddocks.map((p) => (p.id === selectedPaddock.id ? { ...p, name: e.target.value } : p)),
                        }))
                      }
                      className="font-display font-semibold text-lg text-[#1f3a2e] dark:text-[#eef3ec] bg-transparent border-b border-transparent hover:border-[#d5cab4] focus:border-[#1f3a2e] focus:outline-none w-full"
                    />
                    <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] flex flex-wrap gap-x-3 mt-0.5">
                      <span>
                        <strong>{selectedStatus.areaHa.toFixed(2)} ha</strong> ({selectedPaddock.perimeterM.toLocaleString()} m fence)
                      </span>
                      <span className="font-semibold" style={{ color: selectedStatus.mapColor }}>
                        {selectedStatus.statusLabel}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`Delete "${selectedPaddock.name}"?`)) {
                        onUpdateFarm((f) => ({
                          ...f,
                          paddocks: f.paddocks.filter((p) => p.id !== selectedPaddock.id),
                          mobs: f.mobs.map((m) =>
                            m.currentPaddockId === selectedPaddock.id ? { ...m, currentPaddockId: null } : m,
                          ),
                        }));
                        setSelectedId(null);
                      }
                    }}
                    className="text-neutral-400 hover:text-red-600 p-1"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {selectedStatus.activeChemicalHold ? (
                  <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-700 p-3 text-xs text-red-900 dark:text-red-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                    <div>
                      <strong>LPA Element 3 Grazing WHP Active!</strong> Treated with{" "}
                      <strong>{selectedStatus.activeChemicalHold.productName}</strong> on {selectedStatus.activeChemicalHold.date}. Safe to
                      graze: <strong>{selectedStatus.activeChemicalHold.safeToGrazeDate}</strong> (EAFI:{" "}
                      {selectedStatus.activeChemicalHold.eafiClearDate}).
                    </div>
                  </div>
                ) : null}

                {/* Paddock Grazing Metrics */}
                {selectedPaddock.zoneType === "paddock" ? (
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-2.5">
                      <div className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">Stocking</div>
                      <div className="font-bold text-sm text-[#1f3a2e] dark:text-[#eef3ec]">
                        {selectedStatus.dsePerHa > 0 ? `${selectedStatus.dsePerHa.toFixed(1)}` : "0"} DSE/ha
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-2.5">
                      <div className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">Rested</div>
                      <div className="font-bold text-sm text-[#1f3a2e] dark:text-[#eef3ec]">
                        {selectedStatus.daysRested !== null ? `${selectedStatus.daysRested}d` : "Fresh"}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-2.5">
                      <div className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">Target Rest</div>
                      <div className="font-bold text-sm text-[#c8892f] dark:text-[#e2a94c]">
                        {selectedPaddock.targetRestDays}d
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Paddock Attributes */}
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Zone Type</label>
                    <select
                      className="ftf-input !text-xs"
                      value={selectedPaddock.zoneType}
                      onChange={(e) =>
                        onUpdateFarm((f) => ({
                          ...f,
                          paddocks: f.paddocks.map((p) =>
                            p.id === selectedPaddock.id ? { ...p, zoneType: e.target.value as MapZoneType } : p,
                          ),
                        }))
                      }
                    >
                      {Object.entries(MAP_ZONE_META).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Target Rest (days)</label>
                    <input
                      type="number"
                      min="1"
                      className="ftf-input !text-xs"
                      value={selectedPaddock.targetRestDays}
                      onChange={(e) =>
                        onUpdateFarm((f) => ({
                          ...f,
                          paddocks: f.paddocks.map((p) =>
                            p.id === selectedPaddock.id ? { ...p, targetRestDays: Math.max(1, Number(e.target.value || 45)) } : p,
                          ),
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Pasture Species</label>
                    <input
                      className="ftf-input !text-xs"
                      value={selectedPaddock.pastureType}
                      onChange={(e) =>
                        onUpdateFarm((f) => ({
                          ...f,
                          paddocks: f.paddocks.map((p) => (p.id === selectedPaddock.id ? { ...p, pastureType: e.target.value } : p)),
                        }))
                      }
                      placeholder="Kikuyu, Setaria, Clover..."
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Water &amp; Shade</label>
                    <select
                      className="ftf-input !text-xs"
                      value={selectedPaddock.waterSource}
                      onChange={(e) =>
                        onUpdateFarm((f) => ({
                          ...f,
                          paddocks: f.paddocks.map((p) =>
                            p.id === selectedPaddock.id ? { ...p, waterSource: e.target.value as PaddockZone["waterSource"] } : p,
                          ),
                        }))
                      }
                    >
                      <option value="trough">Reticulated Trough (Clean)</option>
                      <option value="dam">Farm Dam</option>
                      <option value="creek_restricted">Hardened Creek Point</option>
                      <option value="none">No Water</option>
                    </select>
                  </div>
                </div>

                {/* 1-Click Rotational Move Form */}
                {selectedPaddock.zoneType === "paddock" ? (
                  <form
                    onSubmit={handleMoveMobHere}
                    className="rounded-xl bg-[#f5efe3] dark:bg-[#1a2821] border border-[#e3d7be] dark:border-[#2a3e34] p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-1.5">
                      <ArrowRightLeft className="w-3.5 h-3.5 text-[#c8892f]" /> Move Mob Into {selectedPaddock.name}
                    </div>
                    {farm.mobs.length === 0 ? (
                      <p className="text-[#6e6a60] dark:text-[#9eb0a3]">
                        Create a cattle mob in the <strong>Herd &amp; Mobs</strong> tab first, then move it onto paddocks here.
                      </p>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-[#5e5a52] dark:text-[#9eb0a3] mb-0.5">Select Mob</label>
                            <select className="ftf-input !py-1.5 !text-xs" value={moveMobId} onChange={(e) => setMoveMobId(e.target.value)}>
                              {farm.mobs.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} ({m.headCount} hd)
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#5e5a52] dark:text-[#9eb0a3] mb-0.5">Move Date</label>
                            <input type="date" className="ftf-input !py-1.5 !text-xs" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#5e5a52] dark:text-[#9eb0a3] mb-0.5">Pre-Graze (kg DM/ha)</label>
                            <input type="number" className="ftf-input !py-1.5 !text-xs" value={preCover} onChange={(e) => setPreCover(e.target.value)} />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#5e5a52] dark:text-[#9eb0a3] mb-0.5">Prev Residual (kg DM/ha)</label>
                            <input type="number" className="ftf-input !py-1.5 !text-xs" value={prevPostCover} onChange={(e) => setPrevPostCover(e.target.value)} />
                          </div>
                        </div>
                        <input
                          className="ftf-input !py-1.5 !text-xs"
                          placeholder="Pasture / dung beetle / water notes…"
                          value={moveNotes}
                          onChange={(e) => setMoveNotes(e.target.value)}
                        />
                        <button type="submit" className="ftf-btn ftf-btn-primary w-full !py-2 !text-xs">
                          Record Rotational Move →
                        </button>
                      </>
                    )}
                  </form>
                ) : null}
              </div>
            ) : (
              <div className="ftf-card p-6 text-center space-y-3">
                <Sprout className="w-10 h-10 text-[#c8892f] mx-auto" />
                <h3 className="text-lg font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Map Your Grazing Cells &amp; LPA Risks</h3>
                <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">
                  Search your NSW Lot/DP or road address above, then click <strong>+ Draw Paddock</strong> to outline grazing cells,{" "}
                  <strong>+ LPA Risk Zone</strong> for Element 1 hazards (old dips, tips, sheds), or <strong>+ Riparian Buffer</strong> for fenced creeks.
                </p>
              </div>
            )}
          </div>
        ) : null}

        {sideTab === "risks" ? (
          <div className="ftf-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] text-sm flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" /> LPA Element 1 · Property Risk Register
                </h3>
                <p className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">
                  Document persistent chemical sites, physical hazards, recycled water &amp; controls.
                </p>
              </div>
              <button type="button" onClick={() => setShowRiskForm((v) => !v)} className="ftf-btn ftf-btn-primary !py-1.5 !px-3 !text-xs">
                <Plus className="w-3.5 h-3.5" /> Add Risk
              </button>
            </div>

            {showRiskForm ? (
              <form onSubmit={addRiskItem} className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#e3d7be] dark:border-[#2a3e34] p-3 space-y-2 text-xs">
                <input
                  required
                  className="ftf-input !text-xs"
                  placeholder="Hazard title (e.g. Historic Tick Dip Site, Old Machinery Dump)"
                  value={riskForm.title}
                  onChange={(e) => setRiskForm({ ...riskForm, title: e.target.value })}
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    className="ftf-input !text-xs"
                    value={riskForm.category}
                    onChange={(e) => setRiskForm({ ...riskForm, category: e.target.value as PropertyRiskItem["category"] })}
                  >
                    {Object.entries(RISK_CATEGORIES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select
                    className="ftf-input !text-xs"
                    value={riskForm.riskLevel}
                    onChange={(e) => setRiskForm({ ...riskForm, riskLevel: e.target.value as PropertyRiskItem["riskLevel"] })}
                  >
                    <option value="low">Low Risk</option>
                    <option value="medium">Medium Risk</option>
                    <option value="high">High Risk</option>
                  </select>
                </div>
                <input
                  className="ftf-input !text-xs"
                  placeholder="Location description (e.g. NW corner near creek)"
                  value={riskForm.locationDesc}
                  onChange={(e) => setRiskForm({ ...riskForm, locationDesc: e.target.value })}
                />
                <input
                  required
                  className="ftf-input !text-xs"
                  placeholder="Control measure (e.g. Double-fenced stock exclusion, batteries removed)"
                  value={riskForm.controlMeasure}
                  onChange={(e) => setRiskForm({ ...riskForm, controlMeasure: e.target.value })}
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowRiskForm(false)} className="ftf-btn ftf-btn-outline !py-1 !px-3 !text-xs">
                    Cancel
                  </button>
                  <button type="submit" className="ftf-btn ftf-btn-primary !py-1 !px-3 !text-xs">
                    Save Risk
                  </button>
                </div>
              </form>
            ) : null}

            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {farm.propertyRisks.map((r) => (
                <div key={r.id} className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-3 text-xs space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase mr-1.5 ${
                          r.riskLevel === "high"
                            ? "bg-red-100 dark:bg-red-500/20 text-red-800 dark:text-red-300"
                            : r.riskLevel === "medium"
                              ? "bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300"
                              : "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300"
                        }`}
                      >
                        {r.riskLevel}
                      </span>
                      <strong className="text-[#1f3a2e] dark:text-[#eef3ec]">{r.title}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateFarm((f) => ({ ...f, propertyRisks: f.propertyRisks.filter((x) => x.id !== r.id) }))
                      }
                      className="text-neutral-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">
                    {RISK_CATEGORIES[r.category]} · {r.locationDesc}
                  </div>
                  <div className="text-[#4f4b43] dark:text-[#c4cfc5]">
                    <strong>Control:</strong> {r.controlMeasure}
                  </div>
                  <div className="text-[10px] text-[#7c7669] dark:text-[#84998b]">Reviewed: {r.lastReviewedDate}</div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {sideTab === "moves" ? (
          <div className="ftf-card p-4 space-y-2.5">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] text-sm">Rotational Grazing History</h3>
            {farm.grazingMoves.length === 0 ? (
              <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">No rotational moves logged yet.</p>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {farm.grazingMoves.map((gm) => {
                  const mob = farm.mobs.find((m) => m.id === gm.mobId);
                  const pad = farm.paddocks.find((p) => p.id === gm.paddockId);
                  return (
                    <div key={gm.id} className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-2.5 text-xs space-y-0.5">
                      <div className="flex items-center justify-between font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">
                        <span>
                          {mob?.name || "Mob"} → {pad?.name || "Paddock"}
                        </span>
                        <span className="font-mono-code text-[#c8892f] dark:text-[#e2a94c]">
                          {gm.dateOut ? `${gm.stockDaysPerHa} SDH` : "ACTIVE"}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">
                        In: {gm.dateIn} {gm.dateOut ? `· Out: ${gm.dateOut}` : "· Currently grazing"} · {gm.headCount} head
                      </div>
                      {gm.preCoverKgDmHa ? (
                        <div className="text-[11px] text-[#5e5a52] dark:text-[#b6c6ba]">
                          Pre: {gm.preCoverKgDmHa} kg DM/ha{gm.postCoverKgDmHa ? ` → Residual: ${gm.postCoverKgDmHa} kg DM/ha` : ""}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
