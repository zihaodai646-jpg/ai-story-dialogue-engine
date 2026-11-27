import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Crosshair,
  Home,
  Layers,
  MapPin,
  Maximize2,
  Navigation,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  Coords3D,
  GameState,
  GameTemplate,
  WorldEventNode,
  WorldLocation,
  WorldZone,
} from '../types';
import {
  catmullRomClosedSvgPath,
  consolidateWorldLocations,
  distance2D,
  formatCoords3D,
  formatDistanceMeters,
  initializeSpatialFallbackMap,
  resolveLocationInRegistry,
} from '../lib/spatial';

interface WorldMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  gameState?: GameState | null;
  template?: GameTemplate | null;
}

const ZONE_PALETTE = [
  { fill: 'rgba(16, 185, 129, 0.08)', stroke: 'rgba(52, 211, 153, 0.55)', text: '#6ee7b7' },
  { fill: 'rgba(56, 189, 248, 0.08)', stroke: 'rgba(56, 189, 248, 0.50)', text: '#7dd3fc' },
  { fill: 'rgba(245, 158, 11, 0.07)', stroke: 'rgba(245, 158, 11, 0.48)', text: '#fcd34d' },
  { fill: 'rgba(168, 85, 247, 0.07)', stroke: 'rgba(192, 132, 252, 0.45)', text: '#d8b4fe' },
  { fill: 'rgba(244, 63, 94, 0.06)', stroke: 'rgba(251, 113, 133, 0.45)', text: '#fda4af' },
];

function computeCardinalDirection(from: Coords3D, to: Coords3D): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return '原地';
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  // +Y is North (90°), +X is East (0°), -Y is South (-90°), -X is West (±180°)
  if (angleDeg >= 67.5 && angleDeg < 112.5) return '正北';
  if (angleDeg >= 22.5 && angleDeg < 67.5) return '东北';
  if (angleDeg >= -22.5 && angleDeg < 22.5) return '正东';
  if (angleDeg >= -67.5 && angleDeg < -22.5) return '东南';
  if (angleDeg >= -112.5 && angleDeg < -67.5) return '正南';
  if (angleDeg >= -157.5 && angleDeg < -112.5) return '西南';
  if (angleDeg >= 112.5 && angleDeg < 157.5) return '西北';
  return '正西';
}

const MIN_PX_PER_METER = 0.00012;
const MAX_PX_PER_METER = 8;

function chooseNiceScaleMeters(pxPerMeter: number): number {
  const targetPx = 110;
  const rawMeters = targetPx / Math.max(MIN_PX_PER_METER * 0.5, pxPerMeter);
  const candidates = [
    10, 25, 50, 100, 200, 500,
    1000, 2000, 5000, 10000, 20000, 50000,
    100000, 200000, 500000, 1000000,
  ];
  for (const c of candidates) {
    if (c >= rawMeters) return c;
  }
  return 1000000;
}

export const WorldMapModal: React.FC<WorldMapModalProps> = ({
  isOpen,
  onClose,
  gameState,
  template,
}) => {
  const svgContainerRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 920, height: 620 });
  const [pan, setPan] = useState({ x: 0, y: 0 }); // world center in SVG coords (svgX = x, svgY = -y)
  const [pxPerMeter, setPxPerMeter] = useState(0.9);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCity, setActiveCity] = useState<string>('ALL');
  const [selectedLocId, setSelectedLocId] = useState<string | null>(null);
  const [showZonesLayer, setShowZonesLayer] = useState(true);
  const [showEventsLayer, setShowEventsLayer] = useState(true);
  const [showElevationTags, setShowElevationTags] = useState(true);

  const sourceData = useMemo(() => {
    const activeState = gameState || template?.initialState;
    const rawZones: WorldZone[] =
      (Array.isArray(gameState?.World_Zones) && gameState.World_Zones.length > 0
        ? gameState.World_Zones
        : Array.isArray(template?.worldZones) && template.worldZones.length > 0
        ? template.worldZones
        : Array.isArray(activeState?.World_Zones)
        ? activeState.World_Zones
        : []) as WorldZone[];

    const rawLocations: WorldLocation[] =
      (Array.isArray(gameState?.World_Locations) && gameState.World_Locations.length > 0
        ? gameState.World_Locations
        : Array.isArray(template?.worldLocations) && template.worldLocations.length > 0
        ? template.worldLocations
        : Array.isArray(activeState?.World_Locations)
        ? activeState.World_Locations
        : []) as WorldLocation[];

    const rawEvents: WorldEventNode[] =
      (Array.isArray(gameState?.World_Events)
        ? gameState.World_Events
        : Array.isArray(template?.worldEvents)
        ? template.worldEvents
        : Array.isArray(activeState?.World_Events)
        ? activeState.World_Events
        : []) as WorldEventNode[];

    const isEventMode =
      gameState?.Narrative_Mode === 'event' ||
      template?.narrativeMode === 'event' ||
      activeState?.Narrative_Mode === 'event';
    const isImmersive = Boolean(
      gameState?.Event_Immersive ??
        template?.eventImmersive ??
        activeState?.Event_Immersive ??
        false
    );

    const visibleEvents = isEventMode && !isImmersive
      ? rawEvents.filter((ev) => !(ev.hiddenUntilReady && ev.status === 'latent'))
      : [];

    const knownChars = [
      ...(activeState?.Protagonist?.Name
        ? [{ name: activeState.Protagonist.Name, aliases: (activeState.Protagonist as any).Aliases, relationship: '主角' }]
        : []),
      ...((activeState?.Characters || [])
        .filter((c) => c?.Name)
        .map((c) => ({
          name: c.Name,
          aliases: c.Aliases,
          relationship: [c.Relationship, c.Identity].filter(Boolean).join(' '),
        }))),
      ...((activeState?.SecondaryCharacters || [])
        .filter((s) => s?.Name)
        .map((s) => ({
          name: s.Name,
          aliases: s.Aliases,
          relationship: [s.Relationship, s.Identity].filter(Boolean).join(' '),
        }))),
    ];
    const worldLoreText =
      activeState?.World_Lore ||
      template?.worldLore ||
      activeState?.Plot_Outline ||
      template?.plotOutline ||
      template?.description ||
      '';

    if (rawLocations.length > 0) {
      const consolidated = consolidateWorldLocations({
        zones: rawZones,
        locations: rawLocations,
        events: rawEvents,
        currentLocationName: activeState?.Location,
        currentLocationId: activeState?.Current_Location_Id,
        currentCoords: activeState?.Current_Coords,
        knownCharacters: knownChars,
        worldLore: worldLoreText,
      });
      const cleanZones = consolidated.zones;
      const cleanLocations = consolidated.locations;
      const cleanEvents = consolidated.events;
      const cleanVisibleEvents = isEventMode && !isImmersive
        ? cleanEvents.filter((ev) => !(ev.hiddenUntilReady && ev.status === 'latent'))
        : [];
      const currentName = consolidated.currentLocationName || activeState?.Location || cleanLocations[0]?.name || '初始地点';
      const matchedCurrent =
        (consolidated.currentLocationId &&
          cleanLocations.find((l) => l.id === consolidated.currentLocationId)) ||
        resolveLocationInRegistry(cleanLocations, currentName, { knownCharacters: knownChars });
      const currentCoords: Coords3D =
        consolidated.currentCoords || activeState?.Current_Coords || matchedCurrent?.coords || { x: 0, y: 0, z: 0 };
      return {
        zones: cleanZones,
        locations: cleanLocations,
        currentLoc: matchedCurrent || null,
        currentName,
        currentCoords,
        visibleEvents: cleanVisibleEvents,
        isEventMode,
        isImmersive,
      };
    }

    const fb = initializeSpatialFallbackMap({
      initLocation: activeState?.Location || '初始地点',
      loreOrOutline:
        activeState?.World_Lore ||
        template?.worldLore ||
        activeState?.Plot_Outline ||
        template?.plotOutline ||
        template?.description ||
        '',
      worldEvents: rawEvents,
      mainPlots: activeState?.Main_Plot || [],
    });
    const matchedCurrent = resolveLocationInRegistry(fb.locations, activeState?.Location || fb.locations[0]?.name || '初始地点');
    return {
      zones: fb.zones,
      locations: fb.locations,
      currentLoc: matchedCurrent || fb.locations[0] || null,
      currentName: activeState?.Location || matchedCurrent?.name || '初始地点',
      currentCoords: matchedCurrent?.coords || { x: 0, y: 0, z: 0 },
      visibleEvents,
      isEventMode,
      isImmersive,
    };
  }, [gameState, template]);

  const eventsByLocationId = useMemo(() => {
    const map = new Map<string, WorldEventNode[]>();
    for (const ev of sourceData.visibleEvents) {
      const targetId =
        ev.locationId ||
        ev.conditions?.targetLocationId ||
        (ev.location ? resolveLocationInRegistry(sourceData.locations, ev.location)?.id : undefined);
      if (!targetId) continue;
      const list = map.get(targetId) || [];
      list.push(ev);
      map.set(targetId, list);
    }
    return map;
  }, [sourceData.visibleEvents, sourceData.locations]);

  const availableCities = useMemo(() => {
    const map = new Map<string, { name: string; region?: string; count: number; nearestDist: number }>();
    for (const loc of sourceData.locations) {
      if (!loc.city) continue;
      const d = distance2D(sourceData.currentCoords, loc.coords);
      const prev = map.get(loc.city);
      if (!prev) {
        map.set(loc.city, { name: loc.city, region: loc.region, count: 1, nearestDist: d });
      } else {
        prev.count += 1;
        if (d < prev.nearestDist) prev.nearestDist = d;
      }
    }
    return Array.from(map.values()).sort((a, b) => a.nearestDist - b.nearestDist);
  }, [sourceData.locations, sourceData.currentCoords]);

  const computeSmartZoomForLocation = (loc: WorldLocation): number => {
    let nearest = Infinity;
    for (const other of sourceData.locations) {
      if (other.id === loc.id) continue;
      const d = distance2D(loc.coords, other.coords);
      if (d > 1 && d < nearest) nearest = d;
    }
    if (!Number.isFinite(nearest) || nearest <= 120) return 1.85;
    if (nearest <= 450) return 0.75;
    if (nearest <= 2500) return 0.16;
    if (nearest <= 15000) return 0.045;
    if (nearest <= 60000) return 0.012;
    return 0.004;
  };

  const fitLocations = (
    locationsToFit: WorldLocation[],
    zonesToFit: WorldZone[] = [],
    vp = viewportSize
  ) => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const l of locationsToFit) {
      xs.push(l.coords.x);
      ys.push(-l.coords.y);
    }
    for (const z of zonesToFit) {
      xs.push(z.center.x - z.radiusMeters, z.center.x + z.radiusMeters);
      ys.push(-z.center.y - z.radiusMeters, -z.center.y + z.radiusMeters);
    }
    if (xs.length === 0) {
      setPan({ x: 0, y: 0 });
      setPxPerMeter(1.2);
      return;
    }
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(180, maxX - minX);
    const spanY = Math.max(180, maxY - minY);
    const nextZoom = Math.min(
      3.5,
      Math.max(MIN_PX_PER_METER, Math.min((vp.width * 0.76) / spanX, (vp.height * 0.76) / spanY))
    );
    setPan({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 });
    setPxPerMeter(nextZoom);
  };

  const fitAll = (zones = sourceData.zones, locations = sourceData.locations, vp = viewportSize) => {
    setActiveCity('ALL');
    fitLocations(locations, zones, vp);
  };

  const focusOnCity = (cityName: string) => {
    setActiveCity(cityName);
    if (cityName === 'ALL') {
      fitLocations(sourceData.locations, sourceData.zones);
      return;
    }
    const cityLocs = sourceData.locations.filter((l) => l.city === cityName);
    const cityZones = sourceData.zones.filter((z) => z.city === cityName);
    if (cityLocs.length === 1) {
      setSelectedLocId(cityLocs[0].id);
      setPan({ x: cityLocs[0].coords.x, y: -cityLocs[0].coords.y });
      setPxPerMeter(Math.max(0.08, Math.min(1.5, computeSmartZoomForLocation(cityLocs[0]))));
    } else if (cityLocs.length > 1) {
      setSelectedLocId(cityLocs[0].id);
      fitLocations(cityLocs, cityZones);
    }
  };

  const centerOnCoords = (coords: Coords3D, targetZoom?: number) => {
    setPan({ x: coords.x, y: -coords.y });
    if (targetZoom !== undefined) {
      setPxPerMeter(Math.min(MAX_PX_PER_METER, Math.max(MIN_PX_PER_METER, targetZoom)));
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const measure = () => {
      if (!svgContainerRef.current) return;
      const rect = svgContainerRef.current.getBoundingClientRect();
      if (rect.width > 50 && rect.height > 50) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveCity('ALL');
    const currentLoc = sourceData.currentLoc || sourceData.locations[0] || null;
    setSelectedLocId(currentLoc?.id || null);
    // Focus near current player hub at smart local scale so nearby landmarks/rooms are immediately legible
    setPan({ x: sourceData.currentCoords.x, y: -sourceData.currentCoords.y });
    setPxPerMeter(currentLoc ? computeSmartZoomForLocation(currentLoc) : 1.0);
  }, [isOpen]);

  const filteredLocations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = sourceData.locations.filter((loc) => {
      if (activeCity !== 'ALL' && loc.city !== activeCity) return false;
      if (!q) return true;
      return (
        loc.name.toLowerCase().includes(q) ||
        (loc.city || '').toLowerCase().includes(q) ||
        (loc.region || '').toLowerCase().includes(q) ||
        (loc.zoneName || '').toLowerCase().includes(q) ||
        (loc.floorLabel || '').toLowerCase().includes(q) ||
        (loc.aliases || []).some((a) => a.toLowerCase().includes(q))
      );
    });
    return [...list].sort(
      (a, b) =>
        distance2D(sourceData.currentCoords, a.coords) -
        distance2D(sourceData.currentCoords, b.coords)
    );
  }, [sourceData.locations, sourceData.currentCoords, searchQuery, activeCity]);

  const locationsGroupedByZone = useMemo(() => {
    const groups = new Map<string, WorldLocation[]>();
    for (const loc of filteredLocations) {
      const zName = loc.city && loc.zoneName
        ? `${loc.city} · ${loc.zoneName}`
        : loc.city
          ? loc.city
          : (loc.zoneName || '未分区地带');
      const arr = groups.get(zName) || [];
      arr.push(loc);
      groups.set(zName, arr);
    }
    return Array.from(groups.entries());
  }, [filteredLocations]);

  const selectedLocation = useMemo(
    () =>
      sourceData.locations.find((l) => l.id === selectedLocId) ||
      sourceData.currentLoc ||
      sourceData.locations[0] ||
      null,
    [sourceData.locations, selectedLocId, sourceData.currentLoc]
  );

  if (!isOpen) return null;

  const worldToScreen = (worldX: number, worldY: number) => {
    const svgX = worldX;
    const svgY = -worldY;
    return {
      x: viewportSize.width / 2 + (svgX - pan.x) * pxPerMeter,
      y: viewportSize.height / 2 + (svgY - pan.y) * pxPerMeter,
    };
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!svgContainerRef.current) return;
    const rect = svgContainerRef.current.getBoundingClientRect();
    const pointerX = e.clientX - rect.left;
    const pointerY = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.25 : 0.8;
    const nextZoom = Math.min(MAX_PX_PER_METER, Math.max(MIN_PX_PER_METER, pxPerMeter * factor));
    const worldSvgX = pan.x + (pointerX - viewportSize.width / 2) / pxPerMeter;
    const worldSvgY = pan.y + (pointerY - viewportSize.height / 2) / pxPerMeter;
    setPan({
      x: worldSvgX - (pointerX - viewportSize.width / 2) / nextZoom,
      y: worldSvgY - (pointerY - viewportSize.height / 2) / nextZoom,
    });
    setPxPerMeter(nextZoom);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setIsDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    setPan({
      x: dragStartRef.current.panX - dx / pxPerMeter,
      y: dragStartRef.current.panY - dy / pxPerMeter,
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const scaleMeters = chooseNiceScaleMeters(pxPerMeter);
  const scaleBarPx = Math.max(48, Math.round(scaleMeters * pxPerMeter));
  const gridStepMeters = scaleMeters;
  const minWorldX = pan.x - viewportSize.width / 2 / pxPerMeter;
  const maxWorldX = pan.x + viewportSize.width / 2 / pxPerMeter;
  const minWorldSvgY = pan.y - viewportSize.height / 2 / pxPerMeter;
  const maxWorldSvgY = pan.y + viewportSize.height / 2 / pxPerMeter;

  const vGridLines: number[] = [];
  const startGridX = Math.floor(minWorldX / gridStepMeters) * gridStepMeters;
  for (let gx = startGridX; gx <= maxWorldX; gx += gridStepMeters) {
    vGridLines.push(gx);
    if (vGridLines.length > 40) break;
  }

  const hGridLines: number[] = [];
  const startGridY = Math.floor(minWorldSvgY / gridStepMeters) * gridStepMeters;
  for (let gy = startGridY; gy <= maxWorldSvgY; gy += gridStepMeters) {
    hGridLines.push(gy);
    if (hGridLines.length > 40) break;
  }

  const selectedEvents = selectedLocation ? eventsByLocationId.get(selectedLocation.id) || [] : [];
  const ownedCount = sourceData.locations.filter((l) => l.isOwnedBase).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-3 md:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-7xl h-[90vh] bg-[#09090B] border border-zinc-800 rounded-2xl flex flex-col overflow-hidden shadow-2xl text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <header className="shrink-0 px-5 py-3.5 border-b border-zinc-800 bg-[#0F172A]/80 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Compass className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-sm font-bold text-white whitespace-nowrap">
                  三维世界空间与区域地图
                </h2>
                <span className="text-xs text-zinc-400 font-mono tabular-nums whitespace-nowrap">
                  {availableCities.length > 0 ? `${availableCities.length} 城市 · ` : ''}
                  {sourceData.zones.length} 区域 · {sourceData.locations.length} 地点
                  {ownedCount > 0 ? ` · ${ownedCount} 处根据地` : ''}
                </span>
              </div>
              <p className="text-xs text-zinc-400 font-mono tabular-nums truncate mt-0.5">
                当前位置：{sourceData.currentLoc?.city ? `[${sourceData.currentLoc.city}] ` : ''}{sourceData.currentName} · {formatCoords3D(sourceData.currentCoords)} · 上北(+Y) 下南(-Y) 左西(-X) 右东(+X)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowZonesLayer((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                showZonesLayer
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>区域边界</span>
            </button>
            <button
              type="button"
              onClick={() => setShowElevationTags((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                showElevationTags
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              海拔楼层 Z
            </button>
            {sourceData.isEventMode && !sourceData.isImmersive && (
              <button
                type="button"
                onClick={() => setShowEventsLayer((v) => !v)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showEventsLayer
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                事件坐标锚点
              </button>
            )}
            <div className="h-4 w-px bg-zinc-800 mx-0.5" />
            <button
              type="button"
              onClick={() => setPxPerMeter((z) => Math.min(MAX_PX_PER_METER, z * 1.6))}
              className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors"
              title="放大"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setPxPerMeter((z) => Math.max(MIN_PX_PER_METER, z / 1.6))}
              className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors"
              title="缩小"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => fitAll()}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>全景适配</span>
            </button>
            <button
              type="button"
              onClick={() =>
                centerOnCoords(
                  sourceData.currentCoords,
                  sourceData.currentLoc ? computeSmartZoomForLocation(sourceData.currentLoc) : 1.15
                )
              }
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>定位主角</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
              title="关闭地图"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden flex-col md:flex-row">
          {/* Left Directory */}
          <aside className="w-full md:w-80 shrink-0 border-b md:border-b-0 md:border-r border-zinc-800 bg-[#09090B] flex flex-col max-h-56 md:max-h-none">
            <div className="p-3 border-b border-zinc-800/80 space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="筛选城市、地名、区域、楼层或别名..."
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600"
                />
              </div>
              {availableCities.length >= 2 && (
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => focusOnCity('ALL')}
                    className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                      activeCity === 'ALL'
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    全部城市
                  </button>
                  {availableCities.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => focusOnCity(c.name)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                        activeCity === c.name
                          ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-4 custom-scrollbar">
              {locationsGroupedByZone.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-8">未找到匹配的空间地点</p>
              ) : (
                locationsGroupedByZone.map(([zoneName, locs]) => (
                  <div key={zoneName} className="space-y-1.5">
                    <div className="flex items-center justify-between px-1 text-xs font-semibold text-zinc-400">
                      <span className="truncate">{zoneName}</span>
                      <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                        {locs.length} 处
                      </span>
                    </div>
                    <div className="space-y-1">
                      {locs.map((loc) => {
                        const isSelected = selectedLocation?.id === loc.id;
                        const isCurrent = sourceData.currentLoc?.id === loc.id;
                        const dist = distance2D(sourceData.currentCoords, loc.coords);
                        const evList = eventsByLocationId.get(loc.id) || [];
                        return (
                          <button
                            key={loc.id}
                            type="button"
                            onClick={() => {
                              setSelectedLocId(loc.id);
                              centerOnCoords(loc.coords, computeSmartZoomForLocation(loc));
                            }}
                            className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors ${
                              isSelected
                                ? 'bg-[#0F172A] border-emerald-500/60 text-white'
                                : 'bg-zinc-950/60 border-zinc-900 hover:border-zinc-700 text-zinc-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold truncate flex items-center gap-1.5">
                                {loc.isOwnedBase && <Home className="w-3 h-3 text-emerald-400 shrink-0" />}
                                {!loc.isOwnedBase && loc.isSpawnOrigin && (
                                  <Navigation className="w-3 h-3 text-amber-400 shrink-0" />
                                )}
                                <span className="truncate">{loc.name}</span>
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
                                {isCurrent ? '当前位置' : formatDistanceMeters(dist)}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-zinc-500 font-mono tabular-nums">
                              <span className="truncate">
                                {formatCoords3D(loc.coords)}
                                {loc.floorLabel ? ` · ${loc.floorLabel}` : ''}
                              </span>
                              {evList.length > 0 && showEventsLayer && (
                                <span className="text-amber-400 shrink-0">
                                  {evList.length}事件
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>

          {/* Right Viewport + Selected Inspector */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#05070B]">
            {/* Interactive 2D/3D SVG Map Canvas */}
            <div
              ref={svgContainerRef}
              onWheel={handleWheel}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className={`relative flex-1 overflow-hidden select-none ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              <svg
                width={viewportSize.width}
                height={viewportSize.height}
                className="block w-full h-full"
              >
                {/* Metric Coordinate Grid */}
                {vGridLines.map((gx) => {
                  const sx = viewportSize.width / 2 + (gx - pan.x) * pxPerMeter;
                  const isAxis = Math.abs(gx) < 0.001;
                  return (
                    <line
                      key={`vg-${gx}`}
                      x1={sx}
                      y1={0}
                      x2={sx}
                      y2={viewportSize.height}
                      stroke={isAxis ? 'rgba(148, 163, 184, 0.25)' : 'rgba(148, 163, 184, 0.08)'}
                      strokeWidth={isAxis ? 1.2 : 1}
                    />
                  );
                })}
                {hGridLines.map((gy) => {
                  const sy = viewportSize.height / 2 + (gy - pan.y) * pxPerMeter;
                  const isAxis = Math.abs(gy) < 0.001;
                  return (
                    <line
                      key={`hg-${gy}`}
                      x1={0}
                      y1={sy}
                      x2={viewportSize.width}
                      y2={sy}
                      stroke={isAxis ? 'rgba(148, 163, 184, 0.25)' : 'rgba(148, 163, 184, 0.08)'}
                      strokeWidth={isAxis ? 1.2 : 1}
                    />
                  );
                })}

                {/* 2D Closed-Curve Zones */}
                {showZonesLayer &&
                  sourceData.zones.map((zone, idx) => {
                    const pal = ZONE_PALETTE[idx % ZONE_PALETTE.length];
                    const screenPoly = (zone.boundaryPolygon || []).map((pt) =>
                      worldToScreen(pt.x, pt.y)
                    );
                    const pathD = catmullRomClosedSvgPath(screenPoly);
                    const centerScreen = worldToScreen(zone.center.x, zone.center.y);
                    const radiusPx = zone.radiusMeters * pxPerMeter;
                    return (
                      <g key={zone.id}>
                        {pathD ? (
                          <path
                            d={pathD}
                            fill={pal.fill}
                            stroke={pal.stroke}
                            strokeWidth={1.4}
                            strokeDasharray={zone.densityTier === 'sparse' ? '5 4' : undefined}
                          />
                        ) : (
                          <circle
                            cx={centerScreen.x}
                            cy={centerScreen.y}
                            r={Math.max(18, radiusPx)}
                            fill={pal.fill}
                            stroke={pal.stroke}
                            strokeWidth={1.4}
                          />
                        )}
                        {radiusPx > 28 && (
                          <text
                            x={centerScreen.x}
                            y={centerScreen.y - Math.min(radiusPx * 0.72, 160)}
                            textAnchor="middle"
                            fill={pal.text}
                            fontSize={11}
                            fontWeight={600}
                            opacity={0.85}
                            style={{ pointerEvents: 'none' }}
                          >
                            {zone.name}
                          </text>
                        )}
                      </g>
                    );
                  })}

                {/* Origin Crosshair (0, 0, 0) */}
                {(() => {
                  const o = worldToScreen(0, 0);
                  return (
                    <g opacity={0.45}>
                      <line x1={o.x - 8} y1={o.y} x2={o.x + 8} y2={o.y} stroke="#fbbf24" strokeWidth={1} />
                      <line x1={o.x} y1={o.y - 8} x2={o.x} y2={o.y + 8} stroke="#fbbf24" strokeWidth={1} />
                    </g>
                  );
                })()}

                {/* 3D Location Pins with screen-space label anti-overlap for multi-scale grand worlds */}
                {(() => {
                  const placedLabels: Array<{ x: number; y: number }> = [];
                  // Prioritize selected, current, spawn origin, owned base, and parent landmarks for labels
                  const orderedLocs = [...sourceData.locations].sort((a, b) => {
                    const score = (l: WorldLocation) =>
                      (selectedLocation?.id === l.id ? 100 : 0) +
                      (sourceData.currentLoc?.id === l.id ? 80 : 0) +
                      (l.isSpawnOrigin ? 60 : 0) +
                      (l.isOwnedBase && !l.parentLocationId ? 45 : 0) +
                      (!l.parentLocationId ? 20 : 0);
                    return score(b) - score(a);
                  });

                  return orderedLocs.map((loc) => {
                    const p = worldToScreen(loc.coords.x, loc.coords.y);
                    if (
                      p.x < -80 ||
                      p.x > viewportSize.width + 80 ||
                      p.y < -80 ||
                      p.y > viewportSize.height + 80
                    ) {
                      return null;
                    }
                    const isSelected = selectedLocation?.id === loc.id;
                    const isCurrent = sourceData.currentLoc?.id === loc.id;
                    const locEvents = showEventsLayer ? eventsByLocationId.get(loc.id) || [] : [];
                    const hasTriggered = locEvents.some((e) => e.status === 'triggered' || e.status === 'in_progress');
                    const zOffsetBadge =
                      showElevationTags && (Math.abs(loc.coords.z) >= 2 || loc.floorLabel)
                        ? loc.floorLabel || `${loc.coords.z > 0 ? '+' : ''}${loc.coords.z}m`
                        : null;

                    const overlapsExistingLabel = placedLabels.some(
                      (pl) => Math.abs(pl.x - p.x) < 88 && Math.abs(pl.y - p.y) < 18
                    );
                    const shouldShowLabel = isSelected || isCurrent || !overlapsExistingLabel;
                    if (shouldShowLabel) {
                      placedLabels.push({ x: p.x, y: p.y });
                    }

                    const pinColor = loc.isOwnedBase
                      ? '#10b981'
                      : isCurrent
                      ? '#f59e0b'
                      : loc.isSpawnOrigin
                      ? '#fbbf24'
                      : '#38bdf8';

                    return (
                      <g
                        key={loc.id}
                        transform={`translate(${p.x}, ${p.y})`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLocId(loc.id);
                          // Double-useful: when zoomed far out at grand-world macro scale, clicking a pin zooms comfortably into that area
                          if (pxPerMeter < 0.005) {
                            centerOnCoords(loc.coords, Math.min(0.18, computeSmartZoomForLocation(loc)));
                          }
                        }}
                        style={{ cursor: 'pointer' }}
                      >
                        {/* Selection halo */}
                        {isSelected && (
                          <circle
                            r={14}
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth={1.5}
                            opacity={0.85}
                          />
                        )}

                        {/* Current Protagonist Reticle */}
                        {isCurrent && (
                          <g>
                            <circle r={11} fill="none" stroke="#f59e0b" strokeWidth={1.5} />
                            <line x1={-15} y1={0} x2={-9} y2={0} stroke="#f59e0b" strokeWidth={1.5} />
                            <line x1={9} y1={0} x2={15} y2={0} stroke="#f59e0b" strokeWidth={1.5} />
                            <line x1={0} y1={-15} x2={0} y2={-9} stroke="#f59e0b" strokeWidth={1.5} />
                            <line x1={0} y1={9} x2={0} y2={15} stroke="#f59e0b" strokeWidth={1.5} />
                          </g>
                        )}

                        {/* Pin shape */}
                        {loc.isOwnedBase ? (
                          <rect
                            x={-5.5}
                            y={-5.5}
                            width={11}
                            height={11}
                            rx={2}
                            fill={pinColor}
                            stroke="#09090B"
                            strokeWidth={1.5}
                          />
                        ) : loc.isSpawnOrigin ? (
                          <polygon
                            points="0,-7 7,0 0,7 -7,0"
                            fill={pinColor}
                            stroke="#09090B"
                            strokeWidth={1.5}
                          />
                        ) : (
                          <circle
                            r={isSelected ? 6 : 4.8}
                            fill={pinColor}
                            stroke="#09090B"
                            strokeWidth={1.5}
                          />
                        )}

                        {/* Event Anchor Marker */}
                        {locEvents.length > 0 && (
                          <circle
                            cx={7}
                            cy={-7}
                            r={3.5}
                            fill={hasTriggered ? '#f43f5e' : '#f59e0b'}
                            stroke="#09090B"
                            strokeWidth={1}
                          />
                        )}

                        {/* Label */}
                        {shouldShowLabel && (
                          <text
                            x={9}
                            y={3}
                            fill={isSelected || isCurrent ? '#ffffff' : '#cbd5e1'}
                            fontSize={11}
                            fontWeight={isSelected || isCurrent ? 700 : 500}
                            style={{
                              paintOrder: 'stroke',
                              stroke: '#05070B',
                              strokeWidth: 3,
                              strokeLinejoin: 'round',
                            }}
                          >
                            {pxPerMeter < 0.002 && loc.city ? `${loc.city}·${loc.name}` : loc.name}
                            {zOffsetBadge && pxPerMeter >= 0.005 ? ` [${zOffsetBadge}]` : ''}
                          </text>
                        )}
                      </g>
                    );
                  });
                })()}
              </svg>

              {/* Compass Rose Overlay (Top-Right) */}
              <div className="pointer-events-none absolute top-4 right-4 w-20 h-20 rounded-xl bg-[#09090B]/85 border border-zinc-800 flex flex-col items-center justify-between py-1.5 px-2 text-[10px] font-mono text-zinc-400">
                <span className="text-emerald-400 font-bold">北 +Y</span>
                <div className="w-full flex items-center justify-between">
                  <span>西 -X</span>
                  <Compass className="w-3.5 h-3.5 text-zinc-500" />
                  <span>东 +X</span>
                </div>
                <span>南 -Y</span>
              </div>

              {/* Scale Bar & Legend (Bottom-Left) */}
              <div className="pointer-events-none absolute bottom-4 left-4 bg-[#09090B]/90 border border-zinc-800 rounded-xl px-3.5 py-2.5 space-y-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className="h-1.5 border-b-2 border-l-2 border-r-2 border-zinc-300"
                    style={{ width: `${scaleBarPx}px` }}
                  />
                  <span className="text-[11px] font-mono tabular-nums text-zinc-200">
                    {formatDistanceMeters(scaleMeters)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                  <span className="flex items-center gap-1">
                    <span className="inline-block w-2.5 h-2.5 rounded-full border border-amber-400" />
                    主角当前点
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block w-2.5 h-2.5 bg-amber-400 rotate-45" />
                    出生原点(0,0,0)
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block w-2.5 h-2.5 bg-emerald-500 rounded-[2px]" />
                    自有根据地
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block w-2 h-2 bg-sky-400 rounded-full" />
                    已登记地点
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Inspector Panel */}
            {selectedLocation && (
              <div className="shrink-0 border-t border-zinc-800 bg-[#0F172A]/75 px-5 py-3.5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <MapPin className="w-4 h-4 text-sky-400 shrink-0" />
                      <h3 className="text-sm font-bold text-white">{selectedLocation.name}</h3>
                      <span className="text-xs text-zinc-400">
                        {selectedLocation.region ? `${selectedLocation.region} · ` : ''}
                        {selectedLocation.city ? `${selectedLocation.city} · ` : ''}
                        {selectedLocation.zoneName || '独立区域'}
                        {selectedLocation.floorLabel ? ` · ${selectedLocation.floorLabel}` : ''}
                        {selectedLocation.isSpawnOrigin ? ' · 出生原点' : ''}
                        {selectedLocation.isOwnedBase ? ' · 玩家根据地' : ''}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {selectedLocation.description || '已收录三维坐标空间地点。'}
                      {selectedLocation.aliases && selectedLocation.aliases.length > 0
                        ? ` · 别名/识别符：${selectedLocation.aliases.join('、')}`
                        : ''}
                    </p>
                    {selectedEvents.length > 0 && showEventsLayer && (
                      <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        <span className="text-amber-400 font-medium">关联事件：</span>
                        {selectedEvents.map((ev) => (
                          <span key={ev.id} className="text-zinc-300">
                            {ev.title} ({ev.status})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 text-right space-y-1 font-mono tabular-nums">
                    <div className="text-xs text-zinc-200">
                      {formatCoords3D(selectedLocation.coords)}
                    </div>
                    <div className="text-xs text-zinc-400">
                      距当前位置：
                      {computeCardinalDirection(sourceData.currentCoords, selectedLocation.coords)}{' '}
                      {formatDistanceMeters(
                        distance2D(sourceData.currentCoords, selectedLocation.coords)
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
