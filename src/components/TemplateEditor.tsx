import React, { useState, useEffect } from 'react';
import { GameTemplate, Character, PlotPoint, GameState, WorldEventNode, WorldEventCategory, WorldEventArchetype, NarrativeEngineMode } from '../types';
import { modifyTemplate, API_OPTIONS } from '../services/geminiService';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Edit2, MessageSquare, Save, X, Check, RefreshCw, AlertTriangle, 
  User, Users, BookOpen, List, Zap, Coins, Package, 
  Layout, Code, Sparkles, Settings,
  Heart, ShieldAlert, Info, Plus, Trash2, FileText, Globe, Network, Lock, Eye, Compass
} from 'lucide-react';
import Markdown from 'react-markdown';
import { WorldMapModal } from './WorldMapModal';

const EVENT_CATEGORY_LABELS: Record<WorldEventCategory, string> = {
  romance_confession: '表白定情',
  corruption_submit: '调教臣服',
  world_crisis: '大势危机',
  faction_scheme: '势力暗流',
  daily_milestone: '日常节点',
  romance_crisis: '修罗冲突',
  character_arc: '角色宿命',
  dynamic: '动态衍生',
};

const EVENT_ARCHETYPE_LABELS: Record<WorldEventArchetype, string> = {
  general: '常规事件',
  appointment: '约定见面',
  delayed_operation: '延迟调度/筹资',
  daily_routine: '日常考勤/作息',
  ad_hoc_arbitration: '临时裁决',
  branch_conflict: '互斥抉择',
  crisis_alert: '危机突发',
  milestone_check: '节点考核',
  relationship_shift: '关系质变',
  clue_discovery: '线索追踪',
  probabilistic_encounter: '地点偶遇',
  character_personal_arc: '角色专属支线',
};

interface TemplateEditorProps {
  template: GameTemplate;
  onSave: (updatedTemplate: GameTemplate, startNow: boolean) => void;
  onCancel: () => void;
  apiConfig?: any;
  onApiConfigChange?: (key: string, value: string) => void;
}

export const TemplateEditor: React.FC<TemplateEditorProps> = ({ 
  template, 
  onSave, 
  onCancel, 
  apiConfig,
  onApiConfigChange
}) => {
  const [editedTemplate, setEditedTemplate] = useState<GameTemplate>(() => {
    const newTemplate = JSON.parse(JSON.stringify(template));
    
    // Ensure initial state structures exist
    if (!newTemplate.initialState) {
      newTemplate.initialState = {
        Template_Name: newTemplate.name,
        Characters: [],
        Main_Plot: [],
        Inventory: [],
        Money: 0,
        Protagonist_Bio: '',
        Protagonist: {
          Name: '主角',
          Money: 0,
          Inventory: [],
          Bio: '',
          Appearance: '',
          Outfit: '',
          Personality: '',
          PowerSystem: { SystemName: '基础能力', Rank: 'F', Value: 10, MaxValue: 100, CombatPower: 100, Skills: [] }
        }
      };
    }

    // Ensure nested structures exist
    if (!newTemplate.initialState.Characters) newTemplate.initialState.Characters = [];
    if (!newTemplate.initialState.Main_Plot) newTemplate.initialState.Main_Plot = [];
    if (!newTemplate.initialState.Inventory) newTemplate.initialState.Inventory = [];
    if (!newTemplate.initialState.SecondaryCharacters) newTemplate.initialState.SecondaryCharacters = [];
    const syncedOutline = newTemplate.plotOutline || newTemplate.initialState.Plot_Outline || '';
    newTemplate.plotOutline = syncedOutline;
    newTemplate.initialState.Plot_Outline = syncedOutline;

    const syncedMode: NarrativeEngineMode =
      newTemplate.narrativeMode === 'event' ||
      newTemplate.initialState.Narrative_Mode === 'event' ||
      newTemplate.initialState.Settings?.NarrativeMode === 'event'
        ? 'event'
        : 'linear';
    const syncedImmersive = Boolean(
      newTemplate.eventImmersive ??
      newTemplate.initialState.Event_Immersive ??
      newTemplate.initialState.Settings?.EventImmersive
    );
    const syncedLore = newTemplate.worldLore || newTemplate.initialState.World_Lore || '';
    const syncedEvents = Array.isArray(newTemplate.worldEvents) && newTemplate.worldEvents.length > 0
      ? newTemplate.worldEvents
      : (Array.isArray(newTemplate.initialState.World_Events) ? newTemplate.initialState.World_Events : []);
    const syncedZones = Array.isArray(newTemplate.worldZones) && newTemplate.worldZones.length > 0
      ? newTemplate.worldZones
      : (Array.isArray(newTemplate.initialState.World_Zones) ? newTemplate.initialState.World_Zones : []);
    const syncedLocations = Array.isArray(newTemplate.worldLocations) && newTemplate.worldLocations.length > 0
      ? newTemplate.worldLocations
      : (Array.isArray(newTemplate.initialState.World_Locations) ? newTemplate.initialState.World_Locations : []);

    newTemplate.narrativeMode = syncedMode;
    newTemplate.eventImmersive = syncedMode === 'event' ? syncedImmersive : false;
    newTemplate.worldLore = syncedLore;
    newTemplate.worldEvents = syncedEvents;
    if (syncedZones.length > 0) newTemplate.worldZones = syncedZones;
    if (syncedLocations.length > 0) newTemplate.worldLocations = syncedLocations;
    newTemplate.initialState.Narrative_Mode = syncedMode;
    newTemplate.initialState.Event_Immersive = newTemplate.eventImmersive;
    newTemplate.initialState.World_Lore = syncedLore;
    newTemplate.initialState.World_Events = syncedEvents;
    if (syncedZones.length > 0) newTemplate.initialState.World_Zones = syncedZones;
    if (syncedLocations.length > 0) newTemplate.initialState.World_Locations = syncedLocations;
    newTemplate.initialState.Settings = {
      ...(newTemplate.initialState.Settings || {}),
      NarrativeMode: syncedMode,
      EventImmersive: newTemplate.eventImmersive,
      PlotMode: syncedMode === 'event' ? false : newTemplate.initialState.Settings?.PlotMode,
    };

    if (!newTemplate.initialState.Protagonist) {
      newTemplate.initialState.Protagonist = {
        Name: '主角',
        Money: 0,
        Inventory: [],
        Bio: '',
        Appearance: '',
        Outfit: '',
        Personality: '',
        PowerSystem: { SystemName: '基础能力', Rank: 'F', Value: 10, MaxValue: 100, CombatPower: 100, Skills: [] },
        Inter_Relationships: {},
        Important_Experiences: [],
        Status: 'Active'
      };
    }

    // Initialize mainPlot from initialState.Main_Plot if it's missing or empty
    const hasEmptyPlot = (!newTemplate.mainPlot || newTemplate.mainPlot.length === 0 || newTemplate.mainPlot.every((p: any) => !p || typeof p !== 'object' || !p.text)) && 
                         newTemplate.initialState?.Main_Plot?.some((t: any) => t);
    
    if (hasEmptyPlot && Array.isArray(newTemplate.initialState?.Main_Plot) && newTemplate.initialState.Main_Plot.length > 0) {
      newTemplate.mainPlot = newTemplate.initialState.Main_Plot.map((text: string, i: number) => ({
        id: `p-${i}-${Date.now()}`,
        text: text || ''
      }));
    } else if (newTemplate.mainPlot && newTemplate.mainPlot.length > 0) {
      // Ensure all items are objects with text
      newTemplate.mainPlot = newTemplate.mainPlot.map((p: any, i: number) => {
        if (typeof p === 'string') {
          return { id: `p-${i}-${Date.now()}`, text: p };
        }
        return p;
      });
    }

    return newTemplate;
  });
  const [aiInstruction, setAiInstruction] = useState('');
  const [isModifying, setIsModifying] = useState(false);
  const [showSpatialPreviewModal, setShowSpatialPreviewModal] = useState(false);
  const [activeView, setActiveView] = useState<'narrative' | 'characters' | 'secondary_characters' | 'protagonist' | 'plot' | 'outline' | 'world_lore' | 'events' | 'ai'>('narrative');
  const [selectedCharIndex, setSelectedCharIndex] = useState(0);
  const [selectedSecondaryCharIndex, setSelectedSecondaryCharIndex] = useState(0);
  const [showJson, setShowJson] = useState(false);
  const [plotSearch, setPlotSearch] = useState('');
  const [eventCategoryFilter, setEventCategoryFilter] = useState<string>('all');

  // Ensure initial state structures exist and reset when template changes
  useEffect(() => {
    const newTemplate = JSON.parse(JSON.stringify(template));
    let changed = false;

    if (!newTemplate.initialState) {
      newTemplate.initialState = {
        Template_Name: newTemplate.name,
        Characters: [],
        Main_Plot: [],
        Inventory: [],
        Money: 0,
        Protagonist_Bio: '',
        Protagonist: {
          Name: '主角',
          Money: 0,
          Inventory: [],
          Bio: '',
          Appearance: '',
          Outfit: '',
          Personality: '',
          PowerSystem: { SystemName: '基础能力', Rank: 'F', Value: 10, MaxValue: 100, CombatPower: 100, Skills: [] }
        }
      };
      changed = true;
    }

    // Ensure nested structures exist
    if (!newTemplate.initialState.Characters) {
      newTemplate.initialState.Characters = [];
      changed = true;
    }
    if (!newTemplate.initialState.Main_Plot) {
      newTemplate.initialState.Main_Plot = [];
      changed = true;
    }
    if (!newTemplate.initialState.Inventory) {
      newTemplate.initialState.Inventory = [];
      changed = true;
    }
    if (!newTemplate.initialState.SecondaryCharacters) {
      newTemplate.initialState.SecondaryCharacters = [];
      changed = true;
    }
    const hydratedOutline = newTemplate.plotOutline || newTemplate.initialState.Plot_Outline || '';
    if (newTemplate.plotOutline !== hydratedOutline || newTemplate.initialState.Plot_Outline !== hydratedOutline) {
      newTemplate.plotOutline = hydratedOutline;
      newTemplate.initialState.Plot_Outline = hydratedOutline;
      changed = true;
    }

    const syncedMode: NarrativeEngineMode =
      newTemplate.narrativeMode === 'event' ||
      newTemplate.initialState.Narrative_Mode === 'event' ||
      newTemplate.initialState.Settings?.NarrativeMode === 'event'
        ? 'event'
        : 'linear';
    const syncedImmersive = Boolean(
      newTemplate.eventImmersive ??
      newTemplate.initialState.Event_Immersive ??
      newTemplate.initialState.Settings?.EventImmersive
    );
    const syncedLore = newTemplate.worldLore || newTemplate.initialState.World_Lore || '';
    const syncedEvents = Array.isArray(newTemplate.worldEvents) && newTemplate.worldEvents.length > 0
      ? newTemplate.worldEvents
      : (Array.isArray(newTemplate.initialState.World_Events) ? newTemplate.initialState.World_Events : []);

    newTemplate.narrativeMode = syncedMode;
    newTemplate.eventImmersive = syncedMode === 'event' ? syncedImmersive : false;
    newTemplate.worldLore = syncedLore;
    newTemplate.worldEvents = syncedEvents;
    newTemplate.initialState.Narrative_Mode = syncedMode;
    newTemplate.initialState.Event_Immersive = newTemplate.eventImmersive;
    newTemplate.initialState.World_Lore = syncedLore;
    newTemplate.initialState.World_Events = syncedEvents;
    newTemplate.initialState.Settings = {
      ...(newTemplate.initialState.Settings || {}),
      NarrativeMode: syncedMode,
      EventImmersive: newTemplate.eventImmersive,
      PlotMode: syncedMode === 'event' ? false : newTemplate.initialState.Settings?.PlotMode,
    };

    if (!newTemplate.initialState.Protagonist) {
      newTemplate.initialState.Protagonist = {
        Name: '女主角',
        Age: 20,
        Affection: 0,
        Corruption: 0,
        Relationship: '自己',
        Status: 'Active',
        Tension_Level: 'Normal',
        Known_Secrets: [],
        Current_Status: '准备开始冒险',
        Appearance: '普通女性',
        Outfit: '便服',
        Personality: '温柔',
        Important_Experiences: [],
        Recent_Experiences: '',
        Inventory: [],
        Money: 1000,
        PowerSystem: { SystemName: '基础能力', Rank: 'F', Value: 10, MaxValue: 100, CombatPower: 100, Skills: [] },
        Inter_Relationships: {},
        Bio: '待设定'
      };
      changed = true;
    } else {
      // Ensure all fields exist in existing protagonist
      const p = newTemplate.initialState.Protagonist;
      if (!p.Inter_Relationships) { p.Inter_Relationships = {}; changed = true; }
      if (!p.Important_Experiences) { p.Important_Experiences = []; changed = true; }
      if (!p.PowerSystem) { p.PowerSystem = { SystemName: '基础能力', Rank: 'F', Value: 10, MaxValue: 100, CombatPower: 100, Skills: [] }; changed = true; }
      if (!p.Status) { p.Status = 'Active'; changed = true; }
    }

    // Crucial: Initialize mainPlot from initialState.Main_Plot if it's missing or empty
    // Also handle the case where mainPlot exists but items have empty text while initialState has values
    const hasEmptyPlot = (!newTemplate.mainPlot || newTemplate.mainPlot.length === 0 || newTemplate.mainPlot.every((p: any) => !p || typeof p !== 'object' || !p.text)) && 
                         newTemplate.initialState?.Main_Plot?.some((t: any) => t);
    
    if (hasEmptyPlot && Array.isArray(newTemplate.initialState?.Main_Plot) && newTemplate.initialState.Main_Plot.length > 0) {
      newTemplate.mainPlot = newTemplate.initialState.Main_Plot.map((text: string, i: number) => ({
        id: `p-${i}-${Date.now()}`,
        text: text || ''
      }));
      changed = true;
    } else if (newTemplate.mainPlot && newTemplate.mainPlot.length > 0) {
      // Ensure all items are objects with text
      const originalPlot = [...newTemplate.mainPlot];
      newTemplate.mainPlot = newTemplate.mainPlot.map((p: any, i: number) => {
        if (typeof p === 'string') {
          changed = true;
          return { id: `p-${i}-${Date.now()}`, text: p };
        }
        return p;
      });
    }

    setEditedTemplate(newTemplate);
  }, [template]);

  const handleManualChange = (path: string, value: any) => {
    setEditedTemplate(prev => {
      const keys = path.split('.');
      const newTemplate = JSON.parse(JSON.stringify(prev));
      let current: any = newTemplate;
      
      for (let i = 0; i < keys.length - 1; i++) {
        const key = keys[i];
        if (!current[key]) {
          current[key] = {};
        }
        current = current[key];
      }
      
      current[keys[keys.length - 1]] = value;
      return newTemplate;
    });
  };

  const updatePlotPoint = (idx: number, text: string) => {
    setEditedTemplate(prev => {
      if (!prev.mainPlot) return prev;
      const newPlot = [...prev.mainPlot];
      newPlot[idx] = { ...newPlot[idx], text };
      const newTemplate = { ...prev, mainPlot: newPlot };
      if (newTemplate.initialState) {
        newTemplate.initialState = {
          ...newTemplate.initialState,
          Main_Plot: newPlot.map(p => p.text)
        };
      }
      return newTemplate;
    });
  };

  const updatePlot = (newPlot: PlotPoint[]) => {
    setEditedTemplate(prev => {
      const newTemplate = { ...prev, mainPlot: newPlot };
      if (newTemplate.initialState) {
        newTemplate.initialState = {
          ...newTemplate.initialState,
          Main_Plot: newPlot.map(p => p.text)
        };
      }
      return newTemplate;
    });
  };

  const handleOutlineChange = (value: string) => {
    setEditedTemplate(prev => ({
      ...prev,
      plotOutline: value,
      initialState: {
        ...prev.initialState,
        Plot_Outline: value
      }
    }));
  };

  const handleWorldLoreChange = (value: string) => {
    setEditedTemplate(prev => ({
      ...prev,
      worldLore: value,
      initialState: {
        ...prev.initialState,
        World_Lore: value
      }
    }));
  };

  const updateWorldEvents = (nextEvents: WorldEventNode[]) => {
    setEditedTemplate(prev => ({
      ...prev,
      worldEvents: nextEvents,
      initialState: {
        ...prev.initialState,
        World_Events: nextEvents
      }
    }));
  };

  const handleSetNarrativeMode = (mode: NarrativeEngineMode) => {
    setEditedTemplate(prev => ({
      ...prev,
      narrativeMode: mode,
      eventImmersive: mode === 'event' ? Boolean(prev.eventImmersive) : false,
      initialState: {
        ...prev.initialState,
        Narrative_Mode: mode,
        Event_Immersive: mode === 'event' ? Boolean(prev.eventImmersive) : false,
        Settings: {
          ...(prev.initialState?.Settings || {}),
          NarrativeMode: mode,
          EventImmersive: mode === 'event' ? Boolean(prev.eventImmersive) : false,
          PlotMode: mode === 'event' ? false : prev.initialState?.Settings?.PlotMode,
        }
      }
    }));
    if (mode === 'event' && (activeView === 'plot' || activeView === 'outline')) {
      setActiveView('events');
    } else if (mode === 'linear' && (activeView === 'events' || activeView === 'world_lore')) {
      setActiveView('plot');
    }
  };

  const handleToggleEventImmersive = (immersive: boolean) => {
    setEditedTemplate(prev => ({
      ...prev,
      eventImmersive: immersive,
      initialState: {
        ...prev.initialState,
        Event_Immersive: immersive,
        Settings: {
          ...(prev.initialState?.Settings || {}),
          EventImmersive: immersive,
        }
      }
    }));
  };

  const handleAiModify = async (overrideInstruction?: string) => {
    const instructionToRun = (overrideInstruction ?? aiInstruction).trim();
    if (!instructionToRun) return;
    setIsModifying(true);
    try {
      const updated = await modifyTemplate(editedTemplate, instructionToRun, apiConfig?.templateModifyModel || 'gemini-4-hydrogen');
      
      // Ensure mainPlot is initialized in the updated template
      if ((!updated.mainPlot || updated.mainPlot.length === 0 || updated.mainPlot.every((p: any) => typeof p !== 'object')) && 
          Array.isArray(updated.initialState?.Main_Plot) && updated.initialState.Main_Plot.length > 0) {
        updated.mainPlot = updated.initialState.Main_Plot.map((text: string, i: number) => ({
          id: `p-${i}-${Date.now()}`,
          text: text || ''
        }));
      } else if (updated.mainPlot && updated.mainPlot.length > 0) {
        // Ensure all items are objects with text
        updated.mainPlot = updated.mainPlot.map((p: any, i: number) => {
          if (typeof p === 'string') {
            return { id: `p-${i}-${Date.now()}`, text: p };
          }
          return p;
        });
      }

      const syncedOutline = updated.plotOutline || updated.initialState?.Plot_Outline || editedTemplate.plotOutline || editedTemplate.initialState?.Plot_Outline || '';
      updated.plotOutline = syncedOutline;
      if (updated.initialState) {
        updated.initialState.Plot_Outline = syncedOutline;
      }

      const modeOut: NarrativeEngineMode =
        updated.narrativeMode === 'event' || updated.initialState?.Narrative_Mode === 'event'
          ? 'event'
          : (editedTemplate.narrativeMode === 'event' ? 'event' : 'linear');
      const immersiveOut = Boolean(editedTemplate.eventImmersive);
      const loreOut = updated.worldLore || updated.initialState?.World_Lore || editedTemplate.worldLore || '';
      const eventsOut = Array.isArray(updated.worldEvents) && updated.worldEvents.length > 0
        ? updated.worldEvents
        : (Array.isArray(updated.initialState?.World_Events) && updated.initialState.World_Events.length > 0
            ? updated.initialState.World_Events
            : (editedTemplate.worldEvents || []));
      const zonesOut = Array.isArray(updated.worldZones) && updated.worldZones.length > 0
        ? updated.worldZones
        : (Array.isArray(updated.initialState?.World_Zones) && updated.initialState.World_Zones.length > 0
            ? updated.initialState.World_Zones
            : (editedTemplate.worldZones || editedTemplate.initialState?.World_Zones || []));
      const locsOut = Array.isArray(updated.worldLocations) && updated.worldLocations.length > 0
        ? updated.worldLocations
        : (Array.isArray(updated.initialState?.World_Locations) && updated.initialState.World_Locations.length > 0
            ? updated.initialState.World_Locations
            : (editedTemplate.worldLocations || editedTemplate.initialState?.World_Locations || []));
      updated.narrativeMode = modeOut;
      updated.eventImmersive = modeOut === 'event' ? immersiveOut : false;
      updated.worldLore = loreOut;
      updated.worldEvents = eventsOut;
      if (zonesOut.length > 0) updated.worldZones = zonesOut;
      if (locsOut.length > 0) updated.worldLocations = locsOut;
      if (updated.initialState) {
        updated.initialState.Narrative_Mode = modeOut;
        updated.initialState.Event_Immersive = updated.eventImmersive;
        updated.initialState.World_Lore = loreOut;
        updated.initialState.World_Events = eventsOut;
        if (zonesOut.length > 0) updated.initialState.World_Zones = zonesOut;
        if (locsOut.length > 0) updated.initialState.World_Locations = locsOut;
        updated.initialState.Settings = {
          ...(updated.initialState.Settings || {}),
          NarrativeMode: modeOut,
          EventImmersive: updated.eventImmersive,
          PlotMode: modeOut === 'event' ? false : updated.initialState.Settings?.PlotMode,
        };
      }
      
      setEditedTemplate(updated);
      if (!overrideInstruction) {
        setAiInstruction('');
      }
    } catch (error) {
      console.error("Modification failed:", error);
      alert("AI 修改失败，请重试。");
    } finally {
      setIsModifying(false);
    }
  };

  const addOption = () => {
    setEditedTemplate(prev => {
      const newOptions = [...(prev.initialOptions || [])];
      const nextId = String.fromCharCode(65 + newOptions.length);
      newOptions.push({ id: nextId, text: '新选项' });
      return { ...prev, initialOptions: newOptions };
    });
  };

  const removeOption = (idx: number) => {
    setEditedTemplate(prev => {
      const newOptions = (prev.initialOptions || []).filter((_, i) => i !== idx);
      return { ...prev, initialOptions: newOptions };
    });
  };

  const addPlotPoint = () => {
    setEditedTemplate(prev => {
      const newPlot = [...(prev.mainPlot || [])];
      newPlot.push({ id: `p-${Date.now()}`, text: '新剧情点描述...' });
      const newTemplate = { ...prev, mainPlot: newPlot };
      if (newTemplate.initialState) {
        newTemplate.initialState = {
          ...newTemplate.initialState,
          Main_Plot: newPlot.map(p => p.text)
        };
      }
      return newTemplate;
    });
  };

  const removePlotPoint = (idx: number) => {
    setEditedTemplate(prev => {
      const newPlot = (prev.mainPlot || []).filter((_, i) => i !== idx);
      const newTemplate = { ...prev, mainPlot: newPlot };
      if (newTemplate.initialState) {
        newTemplate.initialState = {
          ...newTemplate.initialState,
          Main_Plot: newPlot.map(p => p.text)
        };
      }
      return newTemplate;
    });
  };

  const syncFinalTemplate = (): GameTemplate => {
    const finalTemplate = JSON.parse(JSON.stringify(editedTemplate));
    const isEvMode = finalTemplate.narrativeMode === 'event' || finalTemplate.initialState?.Narrative_Mode === 'event';

    if (finalTemplate.mainPlot) {
      finalTemplate.initialState.Main_Plot = finalTemplate.mainPlot.map((p: any) => p.text);
    }

    const syncedOutline = finalTemplate.plotOutline || finalTemplate.initialState?.Plot_Outline || '';
    finalTemplate.plotOutline = syncedOutline;
    finalTemplate.initialState.Plot_Outline = syncedOutline;

    finalTemplate.narrativeMode = isEvMode ? 'event' : 'linear';
    finalTemplate.eventImmersive = isEvMode ? Boolean(finalTemplate.eventImmersive) : false;
    finalTemplate.worldLore = finalTemplate.worldLore || finalTemplate.initialState?.World_Lore || '';
    finalTemplate.worldEvents = Array.isArray(finalTemplate.worldEvents)
      ? finalTemplate.worldEvents
      : (finalTemplate.initialState?.World_Events || []);
    const finalZones = Array.isArray(finalTemplate.worldZones) && finalTemplate.worldZones.length > 0
      ? finalTemplate.worldZones
      : (finalTemplate.initialState?.World_Zones || []);
    const finalLocations = Array.isArray(finalTemplate.worldLocations) && finalTemplate.worldLocations.length > 0
      ? finalTemplate.worldLocations
      : (finalTemplate.initialState?.World_Locations || []);
    if (finalZones.length > 0) finalTemplate.worldZones = finalZones;
    if (finalLocations.length > 0) finalTemplate.worldLocations = finalLocations;

    finalTemplate.initialState.Narrative_Mode = finalTemplate.narrativeMode;
    finalTemplate.initialState.Event_Immersive = finalTemplate.eventImmersive;
    finalTemplate.initialState.World_Lore = finalTemplate.worldLore;
    finalTemplate.initialState.World_Events = finalTemplate.worldEvents;
    if (finalZones.length > 0) finalTemplate.initialState.World_Zones = finalZones;
    if (finalLocations.length > 0) finalTemplate.initialState.World_Locations = finalLocations;
    if (isEvMode) {
      finalTemplate.initialState.Completed_Events = finalTemplate.initialState.Completed_Events || [];
      finalTemplate.initialState.Abolished_Events = finalTemplate.initialState.Abolished_Events || [];
    }
    finalTemplate.initialState.Settings = {
      ...(finalTemplate.initialState.Settings || {}),
      NarrativeMode: finalTemplate.narrativeMode,
      EventImmersive: finalTemplate.eventImmersive,
      PlotMode: isEvMode ? false : finalTemplate.initialState.Settings?.PlotMode,
    };

    if (finalTemplate.initialState.Protagonist) {
      finalTemplate.initialState.Money = finalTemplate.initialState.Protagonist.Money;
      finalTemplate.initialState.Inventory = finalTemplate.initialState.Protagonist.Inventory;
      finalTemplate.initialState.Protagonist_Bio = finalTemplate.initialState.Protagonist.Bio;
    }

    return finalTemplate;
  };

  const handleSave = () => {
    onSave(syncFinalTemplate(), false);
  };

  const handleStart = async () => {
    await onSave(syncFinalTemplate(), true);
  };

  const isEventModeTemplate = editedTemplate.narrativeMode === 'event';

  const renderSidebar = () => (
    <aside className="w-72 border-r border-zinc-900 bg-black flex flex-col h-full overflow-hidden">
      <div className="p-6 border-b border-zinc-900 space-y-4">
        <div>
          <h2 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500 mb-3">Engine & Immersion</h2>
          <div className="grid grid-cols-2 gap-1.5 bg-zinc-950 p-1 rounded-xl border border-zinc-900">
            <button
              type="button"
              onClick={() => handleSetNarrativeMode('linear')}
              className={`py-1.5 px-2 rounded-lg text-[10px] font-black transition-all whitespace-nowrap ${
                !isEventModeTemplate ? 'bg-white text-black' : 'text-zinc-500 hover:text-white'
              }`}
            >
              线性剧情
            </button>
            <button
              type="button"
              onClick={() => handleSetNarrativeMode('event')}
              className={`py-1.5 px-2 rounded-lg text-[10px] font-black transition-all whitespace-nowrap ${
                isEventModeTemplate ? 'bg-white text-black' : 'text-zinc-500 hover:text-white'
              }`}
            >
              事件触发
            </button>
          </div>
          {isEventModeTemplate && (
            <div className="mt-2.5 p-2.5 rounded-xl border border-zinc-800/80 bg-zinc-950/70 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-zinc-300 flex items-center gap-1.5">
                  {editedTemplate.eventImmersive ? <Lock className="w-3 h-3 text-amber-400" /> : <Eye className="w-3 h-3 text-emerald-400" />}
                  {editedTemplate.eventImmersive ? '完全沉浸式（锁定）' : '情报辅助模式（锁定）'}
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleEventImmersive(!editedTemplate.eventImmersive)}
                  className={`w-8 h-4 rounded-full relative transition-all ${
                    editedTemplate.eventImmersive ? 'bg-amber-500' : 'bg-zinc-700'
                  }`}
                >
                  <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${
                    editedTemplate.eventImmersive ? 'left-4.5' : 'left-0.5'
                  }`} />
                </button>
              </div>
              <p className="text-[9px] text-zinc-500 leading-snug">
                {editedTemplate.eventImmersive
                  ? '进入游玩后不可更改：隐藏所有未来事件与触发条件，仅保留世界观与已发生历史。'
                  : '进入游玩后不可更改：可在情报面板查看暗流线索、前置因果树、互斥与废除原因。'}
              </p>
            </div>
          )}
        </div>

        <div>
          <h2 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500 mb-3">Editor Menu</h2>
          <nav className="space-y-1">
            {[
              { id: 'narrative', icon: BookOpen, label: '开场剧情' },
              { id: 'protagonist', icon: User, label: '主角设定' },
              { id: 'characters', icon: Users, label: '女性角色' },
              { id: 'secondary_characters', icon: Users, label: '次要角色' },
              ...(isEventModeTemplate
                ? [
                    { id: 'world_lore', icon: Globe, label: '世界观设定' },
                    { id: 'events', icon: Network, label: '事件网络' },
                  ]
                : [
                    { id: 'plot', icon: List, label: '主线规划' },
                    { id: 'outline', icon: FileText, label: '剧情大纲' },
                  ]),
              { id: 'ai', icon: Sparkles, label: 'AI 修正' },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id as any)}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all ${
                  activeView === item.id 
                  ? 'bg-white text-black font-bold shadow-[0_0_20px_rgba(255,255,255,0.1)]' 
                  : 'text-zinc-500 hover:text-white hover:bg-zinc-900'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="text-sm">{item.label}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 custom-scrollbar space-y-6">
        {activeView === 'characters' && (
          <div className="space-y-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Character List</p>
            <div className="space-y-2">
              {editedTemplate.initialState.Characters.map((char, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedCharIndex(idx)}
                  className={`w-full p-3 border rounded-xl text-left transition-all ${
                    selectedCharIndex === idx 
                    ? 'border-zinc-700 bg-zinc-900 shadow-lg' 
                    : 'border-zinc-900 bg-zinc-950/30 opacity-60 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <div className={`w-1.5 h-1.5 rounded-full ${selectedCharIndex === idx ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-800'}`} />
                    <span className="text-xs font-bold text-zinc-300">{char.Name}</span>
                  </div>
                  <div className="flex gap-2 text-[8px] text-zinc-600 uppercase font-bold">
                    <span>Aff: {char.Affection}%</span>
                    <span>Cor: {char.Corruption}%</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {activeView === 'secondary_characters' && (
          <div className="space-y-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Secondary Character List</p>
            <div className="space-y-2">
              {editedTemplate.initialState.SecondaryCharacters?.map((char, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedSecondaryCharIndex(idx)}
                  className={`w-full p-3 border rounded-xl text-left transition-all ${
                    selectedSecondaryCharIndex === idx 
                    ? 'border-zinc-700 bg-zinc-900 shadow-lg' 
                    : 'border-zinc-900 bg-zinc-950/30 opacity-60 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <div className={`w-1.5 h-1.5 rounded-full ${selectedSecondaryCharIndex === idx ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-800'}`} />
                    <span className="text-xs font-bold text-zinc-300">{char.Name}</span>
                  </div>
                  <div className="text-[8px] text-zinc-600 uppercase font-bold">
                    {char.Status || 'Active'}
                  </div>
                </button>
              ))}
              <button 
                onClick={() => {
                  setEditedTemplate(prev => {
                    const newChars = [...(prev.initialState.SecondaryCharacters || [])];
                    newChars.push({ Name: '新角色', Bio: '简介...', Status: 'Active' });
                    return { ...prev, initialState: { ...prev.initialState, SecondaryCharacters: newChars } };
                  });
                }}
                className="w-full py-3 border border-dashed border-zinc-800 rounded-xl text-[10px] text-zinc-600 hover:text-zinc-400 hover:border-zinc-600 transition-all"
              >
                + 添加次要角色
              </button>
            </div>
          </div>
        )}

        {activeView === 'plot' && (
          <div className="space-y-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Plot Summary</p>
            <div className="p-4 border border-zinc-900 bg-zinc-950/30 rounded-xl space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span className="text-[10px] font-black uppercase text-emerald-500 tracking-widest">Total Points: {editedTemplate.mainPlot?.length || 0}</span>
              </div>
              <p className="text-[10px] text-zinc-500 italic leading-relaxed">
                主线剧情共包含 {editedTemplate.mainPlot?.length || 0} 个关键节点。
              </p>
            </div>
          </div>
        )}

        {/* System Configuration Section */}
        {apiConfig && onApiConfigChange && (
          <div className="p-4 border border-zinc-900 bg-zinc-950/30 rounded-xl space-y-4">
            <div className="flex items-center gap-2 text-zinc-500">
              <Settings className="w-3 h-3" />
              <span className="text-[9px] uppercase font-black tracking-widest">系统模型配置</span>
            </div>
            
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-[8px] font-black uppercase tracking-widest text-zinc-600 flex items-center gap-1.5">
                  <Edit2 className="w-2.5 h-2.5 text-orange-500" />
                  模板修改模型
                </label>
                <select 
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-[10px] text-zinc-300 focus:outline-none focus:border-zinc-700"
                  value={apiConfig.templateModifyModel}
                  onChange={(e) => onApiConfigChange('templateModifyModel', e.target.value)}
                >
                  {API_OPTIONS.text.map(opt => (
                    <option key={opt.id} value={opt.id}>{opt.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[8px] font-black uppercase tracking-widest text-zinc-600 flex items-center gap-1.5">
                  <Layout className="w-2.5 h-2.5 text-purple-500" />
                  结算系统模型
                </label>
                <select 
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-[10px] text-zinc-300 focus:outline-none focus:border-zinc-700"
                  value={apiConfig.settlementModel}
                  onChange={(e) => onApiConfigChange('settlementModel', e.target.value)}
                >
                  {API_OPTIONS.text.map(opt => (
                    <option key={opt.id} value={opt.id}>{opt.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        <div className="p-4 border border-zinc-900 bg-zinc-950/30 rounded-xl space-y-2">
          <div className="flex items-center gap-2 text-zinc-500">
            <Info className="w-3 h-3" />
            <span className="text-[9px] uppercase font-black tracking-widest">Editor Info</span>
          </div>
          <p className="text-[10px] text-zinc-600 leading-relaxed">
            正在编辑: <span className="text-zinc-400">{editedTemplate.name}</span>
          </p>
        </div>
      </div>
    </aside>
  );

  const renderNarrativeView = () => (
    <div className="flex-1 flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto p-8 md:p-16 custom-scrollbar">
        <div className="max-w-3xl mx-auto space-y-12">
          <section className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">Opening Narrative</h3>
              <span className="text-[10px] text-zinc-600 font-mono">Length: {editedTemplate.initialNarrative?.length || 0} chars</span>
            </div>
            <textarea
              className="w-full bg-transparent border-none text-xl md:text-2xl font-serif text-zinc-300 leading-relaxed focus:outline-none resize-none min-h-[500px] custom-scrollbar"
              value={editedTemplate.initialNarrative}
              onChange={(e) => {
                const val = e.target.value;
                setEditedTemplate(prev => ({ ...prev, initialNarrative: val }));
              }}
              placeholder="输入开场白内容..."
            />
          </section>

          <section className="space-y-6 pt-12 border-t border-zinc-900">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">Initial Options</h3>
              <button onClick={addOption} className="p-2 hover:bg-zinc-900 rounded-full text-zinc-500 hover:text-white transition-all">
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {editedTemplate.initialOptions?.map((opt, idx) => (
                <div key={idx} className="group relative flex items-center gap-4 p-4 border border-zinc-800 rounded-xl bg-zinc-950/50">
                  <span className="text-[10px] font-black text-zinc-600">[{opt.id}]</span>
                  <input 
                    className="flex-1 bg-transparent border-none text-sm font-medium focus:outline-none text-zinc-300"
                    value={opt.text}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditedTemplate(prev => {
                        const newOpts = [...(prev.initialOptions || [])];
                        newOpts[idx] = { ...newOpts[idx], text: val };
                        return { ...prev, initialOptions: newOpts };
                      });
                    }}
                  />
                  <button onClick={() => removeOption(idx)} className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-500 transition-all">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );

  const renderCharacterView = () => {
    const char = editedTemplate.initialState.Characters[selectedCharIndex];
    if (!char) return null;

    return (
      <div className="flex-1 overflow-y-auto p-8 md:p-12 custom-scrollbar">
        <div className="max-w-4xl mx-auto space-y-12">
          <div className="flex items-end gap-8 pb-8 border-b border-zinc-900">
            <div className="w-32 h-32 bg-zinc-900 rounded-2xl flex items-center justify-center border border-zinc-800">
              <Users className="w-12 h-12 text-zinc-700" />
            </div>
            <div className="flex-1 space-y-4">
              <div className="flex items-center gap-4">
                <input 
                  className="text-4xl font-black bg-transparent border-none focus:outline-none text-white w-full"
                  value={char.Name}
                  onChange={(e) => {
                    const oldName = char.Name;
                    const newName = e.target.value;
                    setEditedTemplate(prev => {
                      const newChars = [...prev.initialState.Characters];
                      
                      // Update the character's own name
                      newChars[selectedCharIndex] = { ...newChars[selectedCharIndex], Name: newName };
                      
                      // Update all other characters' Inter_Relationships that point to this character
                      newChars.forEach(c => {
                        if (c.Inter_Relationships && c.Inter_Relationships[oldName]) {
                          const rel = c.Inter_Relationships[oldName];
                          const nextRels = { ...c.Inter_Relationships };
                          delete nextRels[oldName];
                          nextRels[newName] = rel;
                          c.Inter_Relationships = nextRels;
                        }
                      });

                      // Update protagonist's Inter_Relationships if it points to this character
                      let nextProtagonist = prev.initialState.Protagonist;
                      if (nextProtagonist?.Inter_Relationships?.[oldName]) {
                        const rel = nextProtagonist.Inter_Relationships[oldName];
                        const nextRels = { ...nextProtagonist.Inter_Relationships };
                        delete nextRels[oldName];
                        nextRels[newName] = rel;
                        nextProtagonist = { ...nextProtagonist, Inter_Relationships: nextRels };
                      }

                      return {
                        ...prev,
                        initialState: {
                          ...prev.initialState,
                          Characters: newChars,
                          Protagonist: nextProtagonist
                        }
                      };
                    });
                  }}
                />
              </div>
              <div className="flex gap-6">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Relationship</label>
                  <input 
                    className="block bg-transparent border-none text-sm font-bold text-emerald-500 focus:outline-none"
                    value={char.Relationship || ''}
                    placeholder="陌生"
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditedTemplate(prev => {
                        const newChars = [...prev.initialState.Characters];
                        newChars[selectedCharIndex] = { ...newChars[selectedCharIndex], Relationship: val };
                        return {
                          ...prev,
                          initialState: {
                            ...prev.initialState,
                            Characters: newChars
                          }
                        };
                      });
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Age</label>
                  <input 
                    type="number"
                    className="block bg-transparent border-none text-sm font-bold text-zinc-300 focus:outline-none w-16 tabular-nums"
                    value={char.Age || 18}
                    onChange={(e) => {
                      const val = parseInt(e.target.value);
                      setEditedTemplate(prev => {
                        const newChars = [...prev.initialState.Characters];
                        newChars[selectedCharIndex] = { ...newChars[selectedCharIndex], Age: Number.isFinite(val) ? val : 18 };
                        return {
                          ...prev,
                          initialState: {
                            ...prev.initialState,
                            Characters: newChars
                          }
                        };
                      });
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Birthday</label>
                  <input 
                    className="block bg-transparent border-none text-sm font-bold text-zinc-300 focus:outline-none w-24 tabular-nums"
                    value={char.Birthday || (char.Birth_Month && char.Birth_Day ? `${char.Birth_Month}月${char.Birth_Day}日` : '')}
                    placeholder="如 5月18日"
                    onChange={(e) => {
                      const val = e.target.value;
                      const mMatch = val.match(/(\d{1,2})\s*[月\-/.]\s*(\d{1,2})/);
                      const parsedM = mMatch ? Math.max(1, Math.min(12, parseInt(mMatch[1]))) : undefined;
                      const parsedD = mMatch ? Math.max(1, Math.min(31, parseInt(mMatch[2]))) : undefined;
                      setEditedTemplate(prev => {
                        const newChars = [...prev.initialState.Characters];
                        newChars[selectedCharIndex] = {
                          ...newChars[selectedCharIndex],
                          Birthday: val,
                          ...(parsedM && parsedD ? { Birth_Month: parsedM, Birth_Day: parsedD } : {})
                        };
                        return {
                          ...prev,
                          initialState: {
                            ...prev.initialState,
                            Characters: newChars
                          }
                        };
                      });
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Status</label>
                  <select 
                    className="block bg-transparent border-none text-sm font-bold text-zinc-300 focus:outline-none appearance-none cursor-pointer"
                    value={char.Status || 'Active'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditedTemplate(prev => {
                        const newChars = [...prev.initialState.Characters];
                        newChars[selectedCharIndex] = { ...newChars[selectedCharIndex], Status: val };
                        return {
                          ...prev,
                          initialState: {
                            ...prev.initialState,
                            Characters: newChars
                          }
                        };
                      });
                    }}
                  >
                    <option value="Active" className="bg-zinc-950 text-emerald-500">在线 (Active)</option>
                    <option value="Offline" className="bg-zinc-950 text-zinc-500">离线 (Offline)</option>
                    <option value="Busy" className="bg-zinc-950 text-amber-500">忙碌 (Busy)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Charm</label>
                  <input 
                    type="number"
                    className="block bg-transparent border-none text-sm font-bold text-zinc-300 focus:outline-none w-16"
                    value={char.Charm || 0}
                    onChange={(e) => {
                      const val = parseInt(e.target.value);
                      setEditedTemplate(prev => {
                        const newChars = [...prev.initialState.Characters];
                        newChars[selectedCharIndex] = { ...newChars[selectedCharIndex], Charm: val };
                        return {
                          ...prev,
                          initialState: {
                            ...prev.initialState,
                            Characters: newChars
                          }
                        };
                      });
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Int</label>
                  <input 
                    type="number"
                    className="block bg-transparent border-none text-sm font-bold text-zinc-300 focus:outline-none w-16"
                    value={char.Intelligence || 0}
                    onChange={(e) => {
                      const val = parseInt(e.target.value);
                      setEditedTemplate(prev => {
                        const newChars = [...prev.initialState.Characters];
                        newChars[selectedCharIndex] = { ...newChars[selectedCharIndex], Intelligence: val };
                        return {
                          ...prev,
                          initialState: {
                            ...prev.initialState,
                            Characters: newChars
                          }
                        };
                      });
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Wis</label>
                  <input 
                    type="number"
                    className="block bg-transparent border-none text-sm font-bold text-zinc-300 focus:outline-none w-16"
                    value={char.Wisdom || 0}
                    onChange={(e) => {
                      const val = parseInt(e.target.value);
                      setEditedTemplate(prev => {
                        const newChars = [...prev.initialState.Characters];
                        newChars[selectedCharIndex] = { ...newChars[selectedCharIndex], Wisdom: val };
                        return {
                          ...prev,
                          initialState: {
                            ...prev.initialState,
                            Characters: newChars
                          }
                        };
                      });
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
            <div className="space-y-8">
              <section className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500 flex items-center gap-2">
                  <Heart className="w-3 h-3 text-pink-500" />
                  Initial Stats
                </h3>
                <div className="grid grid-cols-2 gap-6 p-6 border border-zinc-900 bg-zinc-950/30 rounded-2xl">
                  <div className="space-y-2">
                    <div className="flex justify-between text-[10px] font-black uppercase text-zinc-500">
                      <span>Affection</span>
                      <span>{char.Affection}%</span>
                    </div>
                    <input 
                      type="range" min="0" max="100" step="0.1"
                      className="w-full accent-white"
                      value={char.Affection}
                      onChange={(e) => {
                        const newChars = [...editedTemplate.initialState.Characters];
                        newChars[selectedCharIndex].Affection = parseFloat(e.target.value);
                        handleManualChange('initialState.Characters', newChars);
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between text-[10px] font-black uppercase text-rose-900">
                      <span>Corruption</span>
                      <span>{char.Corruption}%</span>
                    </div>
                    <input 
                      type="range" min="0" max="100" step="0.1"
                      className="w-full accent-rose-500"
                      value={char.Corruption}
                      onChange={(e) => {
                        const newChars = [...editedTemplate.initialState.Characters];
                        newChars[selectedCharIndex].Corruption = parseFloat(e.target.value);
                        handleManualChange('initialState.Characters', newChars);
                      }}
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500 flex items-center gap-2">
                  <Zap className="w-3 h-3 text-yellow-500" />
                  Power System
                </h3>
                <div className="p-6 border border-zinc-900 bg-zinc-950/30 rounded-2xl space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-zinc-600">System Name</label>
                      <input 
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        value={char.PowerSystem?.SystemName || ''}
                        placeholder="无"
                        onChange={(e) => {
                          const newChars = [...editedTemplate.initialState.Characters];
                          if (!newChars[selectedCharIndex].PowerSystem) {
                            newChars[selectedCharIndex].PowerSystem = { SystemName: '', Rank: '', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                          }
                          newChars[selectedCharIndex].PowerSystem.SystemName = e.target.value;
                          handleManualChange('initialState.Characters', newChars);
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-zinc-600">Current Rank</label>
                      <input 
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        value={char.PowerSystem?.Rank || ''}
                        placeholder="普通人"
                        onChange={(e) => {
                          const newChars = [...editedTemplate.initialState.Characters];
                          if (!newChars[selectedCharIndex].PowerSystem) {
                            newChars[selectedCharIndex].PowerSystem = { SystemName: '', Rank: '', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                          }
                          newChars[selectedCharIndex].PowerSystem.Rank = e.target.value;
                          handleManualChange('initialState.Characters', newChars);
                        }}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-zinc-600">Value</label>
                      <input 
                        type="number"
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        value={char.PowerSystem?.Value || 0}
                        onChange={(e) => {
                          const newChars = [...editedTemplate.initialState.Characters];
                          if (!newChars[selectedCharIndex].PowerSystem) {
                            newChars[selectedCharIndex].PowerSystem = { SystemName: '', Rank: '', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                          }
                          newChars[selectedCharIndex].PowerSystem.Value = parseFloat(e.target.value);
                          handleManualChange('initialState.Characters', newChars);
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-zinc-600">Max Value</label>
                      <input 
                        type="number"
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        value={char.PowerSystem?.MaxValue || 100}
                        onChange={(e) => {
                          const newChars = [...editedTemplate.initialState.Characters];
                          if (!newChars[selectedCharIndex].PowerSystem) {
                            newChars[selectedCharIndex].PowerSystem = { SystemName: '', Rank: '', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                          }
                          newChars[selectedCharIndex].PowerSystem.MaxValue = parseFloat(e.target.value);
                          handleManualChange('initialState.Characters', newChars);
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-zinc-600">Combat Power</label>
                      <input 
                        type="number"
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        value={char.PowerSystem?.CombatPower || 0}
                        onChange={(e) => {
                          const newChars = [...editedTemplate.initialState.Characters];
                          if (!newChars[selectedCharIndex].PowerSystem) {
                            newChars[selectedCharIndex].PowerSystem = { SystemName: '', Rank: '', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                          }
                          newChars[selectedCharIndex].PowerSystem.CombatPower = parseFloat(e.target.value);
                          handleManualChange('initialState.Characters', newChars);
                        }}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[9px] font-black uppercase text-zinc-600">Skills</label>
                    <div className="space-y-3">
                      {char.PowerSystem?.Skills?.map((skill, sIdx) => (
                        <div key={sIdx} className="p-3 bg-zinc-950/50 border border-zinc-900 rounded-xl space-y-2">
                          <div className="flex gap-2">
                            <input 
                              className="flex-1 bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 font-bold focus:border-zinc-700 outline-none"
                              value={skill.Name}
                              placeholder="技能名称"
                              onChange={(e) => {
                                const newChars = [...editedTemplate.initialState.Characters];
                                const targetChar = { ...newChars[selectedCharIndex] };
                                if (!targetChar.PowerSystem) {
                                  targetChar.PowerSystem = { SystemName: '', Rank: '', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                                }
                                const newSkills = [...(targetChar.PowerSystem.Skills || [])];
                                newSkills[sIdx] = { ...newSkills[sIdx], Name: e.target.value };
                                targetChar.PowerSystem.Skills = newSkills;
                                newChars[selectedCharIndex] = targetChar;
                                handleManualChange('initialState.Characters', newChars);
                              }}
                            />
                            <input
                              type="number"
                              min={1}
                              max={10}
                              title="技能等级 (Lv.1~10)"
                              className="w-16 bg-zinc-950 border border-zinc-900 rounded-lg px-2 py-2 text-xs text-amber-400 font-mono text-center focus:border-amber-500/60 outline-none"
                              value={skill.Level ?? 1}
                              onChange={(e) => {
                                const lv = Math.max(1, Math.min(10, Math.round(Number(e.target.value) || 1)));
                                const newChars = [...editedTemplate.initialState.Characters];
                                const targetChar = { ...newChars[selectedCharIndex] };
                                if (!targetChar.PowerSystem) {
                                  targetChar.PowerSystem = { SystemName: '', Rank: '', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                                }
                                const newSkills = [...(targetChar.PowerSystem.Skills || [])];
                                newSkills[sIdx] = { ...newSkills[sIdx], Level: lv };
                                targetChar.PowerSystem.Skills = newSkills;
                                newChars[selectedCharIndex] = targetChar;
                                handleManualChange('initialState.Characters', newChars);
                              }}
                            />
                            <button 
                              onClick={() => {
                                const newChars = [...editedTemplate.initialState.Characters];
                                const targetChar = { ...newChars[selectedCharIndex] };
                                if (targetChar.PowerSystem) {
                                  targetChar.PowerSystem.Skills = (targetChar.PowerSystem.Skills || []).filter((_, i) => i !== sIdx);
                                  newChars[selectedCharIndex] = targetChar;
                                  handleManualChange('initialState.Characters', newChars);
                                }
                              }}
                              className="p-2 text-zinc-700 hover:text-red-500"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                          <textarea 
                            className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-[10px] text-zinc-500 focus:border-zinc-700 outline-none h-16 resize-none"
                            value={skill.Description}
                            placeholder="技能描述..."
                            onChange={(e) => {
                              const newChars = [...editedTemplate.initialState.Characters];
                              const targetChar = { ...newChars[selectedCharIndex] };
                              if (!targetChar.PowerSystem) {
                                targetChar.PowerSystem = { SystemName: '', Rank: '', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                              }
                              const newSkills = [...(targetChar.PowerSystem.Skills || [])];
                              newSkills[sIdx] = { ...newSkills[sIdx], Description: e.target.value };
                              targetChar.PowerSystem.Skills = newSkills;
                              newChars[selectedCharIndex] = targetChar;
                              handleManualChange('initialState.Characters', newChars);
                            }}
                          />
                        </div>
                      ))}
                      <button 
                        onClick={() => {
                          const newChars = [...editedTemplate.initialState.Characters];
                          const targetChar = { ...newChars[selectedCharIndex] };
                          if (!targetChar.PowerSystem) {
                            targetChar.PowerSystem = { SystemName: '', Rank: '', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                          }
                          const newSkills = [...(targetChar.PowerSystem.Skills || [])];
                          newSkills.push({ Name: '新技能', Description: '描述...' });
                          targetChar.PowerSystem.Skills = newSkills;
                          newChars[selectedCharIndex] = targetChar;
                          handleManualChange('initialState.Characters', newChars);
                        }}
                        className="w-full py-2 border border-dashed border-zinc-800 rounded-lg text-[10px] text-zinc-600 hover:text-zinc-400 hover:border-zinc-600 transition-all"
                      >
                        + 添加技能
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">Appearance & Outfit</h3>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[9px] font-black uppercase text-zinc-600">Appearance</label>
                    <textarea 
                      className="w-full bg-zinc-950 border border-zinc-900 rounded-xl p-4 text-sm text-zinc-300 focus:border-zinc-700 outline-none h-24 resize-none"
                      value={char.Appearance}
                      onChange={(e) => {
                        const newChars = [...editedTemplate.initialState.Characters];
                        const targetChar = { ...newChars[selectedCharIndex] };
                        targetChar.Appearance = e.target.value;
                        newChars[selectedCharIndex] = targetChar;
                        handleManualChange('initialState.Characters', newChars);
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[9px] font-black uppercase text-zinc-600">Outfit</label>
                    <textarea 
                      className="w-full bg-zinc-950 border border-zinc-900 rounded-xl p-4 text-sm text-zinc-300 focus:border-zinc-700 outline-none h-24 resize-none"
                      value={char.Outfit}
                      onChange={(e) => {
                        const newChars = [...editedTemplate.initialState.Characters];
                        const targetChar = { ...newChars[selectedCharIndex] };
                        targetChar.Outfit = e.target.value;
                        newChars[selectedCharIndex] = targetChar;
                        handleManualChange('initialState.Characters', newChars);
                      }}
                    />
                  </div>
                </div>
              </section>
            </div>

            <div className="space-y-8">
              <section className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500 flex items-center gap-2">
                  <ShieldAlert className="w-3 h-3 text-purple-500" />
                  Secrets & Personality
                </h3>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[9px] font-black uppercase text-zinc-600">Personality</label>
                    <textarea 
                      className="w-full bg-zinc-950 border border-zinc-900 rounded-xl p-4 text-sm text-zinc-300 focus:border-zinc-700 outline-none h-24 resize-none"
                      value={char.Personality}
                      onChange={(e) => {
                        const newChars = [...editedTemplate.initialState.Characters];
                        const targetChar = { ...newChars[selectedCharIndex] };
                        targetChar.Personality = e.target.value;
                        newChars[selectedCharIndex] = targetChar;
                        handleManualChange('initialState.Characters', newChars);
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[9px] font-black uppercase text-zinc-600">Inner Secrets</label>
                    <div className="space-y-2">
                      {char.Known_Secrets?.map((secret, sIdx) => (
                        <div key={sIdx} className="flex gap-2">
                          <input 
                            className="flex-1 bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-400 focus:border-zinc-700 outline-none"
                            value={secret}
                            onChange={(e) => {
                              const newChars = [...editedTemplate.initialState.Characters];
                              const targetChar = { ...newChars[selectedCharIndex] };
                              const newSecrets = [...(Array.isArray(targetChar.Known_Secrets) ? targetChar.Known_Secrets : [])];
                              newSecrets[sIdx] = e.target.value;
                              targetChar.Known_Secrets = newSecrets;
                              newChars[selectedCharIndex] = targetChar;
                              handleManualChange('initialState.Characters', newChars);
                            }}
                          />
                          <button 
                            onClick={() => {
                              const newChars = [...editedTemplate.initialState.Characters];
                              const targetChar = { ...newChars[selectedCharIndex] };
                              targetChar.Known_Secrets = (Array.isArray(targetChar.Known_Secrets) ? targetChar.Known_Secrets : []).filter((_, i) => i !== sIdx);
                              newChars[selectedCharIndex] = targetChar;
                              handleManualChange('initialState.Characters', newChars);
                            }}
                            className="p-2 text-zinc-700 hover:text-red-500"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                      <button 
                        onClick={() => {
                          const newChars = [...editedTemplate.initialState.Characters];
                          const targetChar = { ...newChars[selectedCharIndex] };
                          const newSecrets = [...(Array.isArray(targetChar.Known_Secrets) ? targetChar.Known_Secrets : [])];
                          newSecrets.push('新秘密...');
                          targetChar.Known_Secrets = newSecrets;
                          newChars[selectedCharIndex] = targetChar;
                          handleManualChange('initialState.Characters', newChars);
                        }}
                        className="w-full py-2 border border-dashed border-zinc-800 rounded-lg text-[10px] text-zinc-600 hover:text-zinc-400 hover:border-zinc-600 transition-all"
                      >
                        + 添加秘密
                      </button>
                    </div>
                  </div>

                  {/* Optional Dual-Track Anchor & Agenda Slots */}
                  <div className="space-y-3 pt-3 border-t border-zinc-900">
                    <p className="text-[9px] font-black uppercase tracking-widest text-amber-500/80">
                      底层锚点与表层议程（可选 · 开局锁定）
                    </p>
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black uppercase text-zinc-600">底层动机 (Core Motivation · 只读锚点)</label>
                      <input
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        placeholder="留空则开局自动由人设推导并锁定..."
                        value={char.Core_Motivation || ''}
                        onChange={(e) => {
                          const newChars = [...editedTemplate.initialState.Characters];
                          const targetChar = { ...newChars[selectedCharIndex] };
                          targetChar.Core_Motivation = e.target.value;
                          newChars[selectedCharIndex] = targetChar;
                          handleManualChange('initialState.Characters', newChars);
                        }}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black uppercase text-zinc-600">底层唯一底牌 (Core Secret · 仅当面揭穿后解锁)</label>
                      <input
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        placeholder="如：隐忍或联合他人背后的唯一真实底牌..."
                        value={char.Core_Secret || ''}
                        onChange={(e) => {
                          const newChars = [...editedTemplate.initialState.Characters];
                          const targetChar = { ...newChars[selectedCharIndex] };
                          targetChar.Core_Secret = e.target.value;
                          newChars[selectedCharIndex] = targetChar;
                          handleManualChange('initialState.Characters', newChars);
                        }}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black uppercase text-zinc-600">初始表层议程 (Active Agenda · 随阶段追加)</label>
                      <input
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        placeholder="如：表面试探男主能力..."
                        value={char.Active_Agenda || ''}
                        onChange={(e) => {
                          const newChars = [...editedTemplate.initialState.Characters];
                          const targetChar = { ...newChars[selectedCharIndex] };
                          targetChar.Active_Agenda = e.target.value;
                          newChars[selectedCharIndex] = targetChar;
                          handleManualChange('initialState.Characters', newChars);
                        }}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[9px] font-black uppercase text-zinc-600">Important Experiences</label>
                    <div className="space-y-2">
                      {(Array.isArray(char.Important_Experiences) ? char.Important_Experiences : []).map((exp, eIdx) => (
                        <div key={eIdx} className="flex gap-2">
                          <input 
                            className="flex-1 bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-400 focus:border-zinc-700 outline-none"
                            value={exp}
                            onChange={(e) => {
                              const newChars = [...editedTemplate.initialState.Characters];
                              const targetChar = { ...newChars[selectedCharIndex] };
                              const newExps = [...(Array.isArray(targetChar.Important_Experiences) ? targetChar.Important_Experiences : [])];
                              newExps[eIdx] = e.target.value;
                              targetChar.Important_Experiences = newExps;
                              newChars[selectedCharIndex] = targetChar;
                              handleManualChange('initialState.Characters', newChars);
                            }}
                          />
                          <button 
                            onClick={() => {
                              const newChars = [...editedTemplate.initialState.Characters];
                              const targetChar = { ...newChars[selectedCharIndex] };
                              targetChar.Important_Experiences = (Array.isArray(targetChar.Important_Experiences) ? targetChar.Important_Experiences : []).filter((_, i) => i !== eIdx);
                              newChars[selectedCharIndex] = targetChar;
                              handleManualChange('initialState.Characters', newChars);
                            }}
                            className="p-2 text-zinc-700 hover:text-red-500"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                      <button 
                        onClick={() => {
                          const newChars = [...editedTemplate.initialState.Characters];
                          const targetChar = { ...newChars[selectedCharIndex] };
                          const newExps = [...(Array.isArray(targetChar.Important_Experiences) ? targetChar.Important_Experiences : [])];
                          newExps.push('新经历...');
                          targetChar.Important_Experiences = newExps;
                          newChars[selectedCharIndex] = targetChar;
                          handleManualChange('initialState.Characters', newChars);
                        }}
                        className="w-full py-2 border border-dashed border-zinc-800 rounded-lg text-[10px] text-zinc-600 hover:text-zinc-400 hover:border-zinc-600 transition-all"
                      >
                        + 添加经历
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 pt-4 border-t border-zinc-900">
                    <label className="text-[9px] font-black uppercase text-zinc-600">Inter-Relationships</label>
                    <div className="space-y-2">
                      {editedTemplate.initialState.Characters.map((otherChar, oIdx) => {
                        if (oIdx === selectedCharIndex) return null;
                        const rel = char.Inter_Relationships?.[otherChar.Name] || '陌生';
                        return (
                          <div key={oIdx} className="flex items-center gap-3 p-3 bg-zinc-950/50 border border-zinc-900 rounded-xl">
                            <span className="text-[10px] font-bold text-zinc-500 w-20 truncate">{otherChar.Name}</span>
                            <input 
                              className="flex-1 bg-transparent border-none text-xs text-emerald-500 font-bold focus:outline-none"
                              value={char.Inter_Relationships?.[otherChar.Name] || ''}
                              placeholder="陌生"
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditedTemplate(prev => {
                                  const newChars = [...prev.initialState.Characters];
                                  const targetChar = { ...newChars[selectedCharIndex] };
                                  targetChar.Inter_Relationships = { 
                                    ...(targetChar.Inter_Relationships || {}),
                                    [otherChar.Name]: val 
                                  };
                                  newChars[selectedCharIndex] = targetChar;
                                  return {
                                    ...prev,
                                    initialState: {
                                      ...prev.initialState,
                                      Characters: newChars
                                    }
                                  };
                                });
                              }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderProtagonistView = () => {
    const p = editedTemplate.initialState.Protagonist;
    if (!p) return null;

    return (
      <div className="flex-1 overflow-y-auto p-8 md:p-12 custom-scrollbar">
        <div className="max-w-4xl mx-auto space-y-12">
          <div className="flex items-end gap-8 pb-8 border-b border-zinc-900">
            <div className="w-32 h-32 bg-zinc-900 rounded-2xl flex items-center justify-center border border-zinc-800">
              <User className="w-12 h-12 text-blue-500" />
            </div>
            <div className="flex-1 space-y-4">
              <div className="flex items-center gap-4">
                <input 
                  className="text-4xl font-black bg-transparent border-none focus:outline-none text-white w-full"
                  value={p.Name}
                  onChange={(e) => {
                    const oldName = p.Name;
                    const newName = e.target.value;
                    const nextProtagonist = { ...p, Name: newName };
                    
                    // Update all other characters' Inter_Relationships that point to the protagonist
                    const newChars = [...editedTemplate.initialState.Characters];
                    newChars.forEach(c => {
                      if (c.Inter_Relationships && c.Inter_Relationships[oldName]) {
                        const rel = c.Inter_Relationships[oldName];
                        const nextRels = { ...c.Inter_Relationships };
                        delete nextRels[oldName];
                        nextRels[newName] = rel;
                        c.Inter_Relationships = nextRels;
                      }
                    });

                    if (newChars.length > 0) {
                      handleManualChange('initialState.Characters', newChars);
                    }
                    handleManualChange('initialState.Protagonist', nextProtagonist);
                  }}
                />
              </div>
              <div className="flex gap-8">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Age</label>
                  <input 
                    type="number"
                    className="block bg-transparent border-none text-sm font-bold text-zinc-300 focus:outline-none w-16 tabular-nums"
                    value={p.Age || 18}
                    onChange={(e) => handleManualChange('initialState.Protagonist.Age', parseInt(e.target.value) || 18)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Birthday</label>
                  <input 
                    className="block bg-transparent border-none text-sm font-bold text-zinc-300 focus:outline-none w-24 tabular-nums"
                    value={p.Birthday || (p.Birth_Month && p.Birth_Day ? `${p.Birth_Month}月${p.Birth_Day}日` : '')}
                    placeholder="如 6月12日"
                    onChange={(e) => {
                      const val = e.target.value;
                      const mMatch = val.match(/(\d{1,2})\s*[月\-/.]\s*(\d{1,2})/);
                      const parsedM = mMatch ? Math.max(1, Math.min(12, parseInt(mMatch[1]))) : undefined;
                      const parsedD = mMatch ? Math.max(1, Math.min(31, parseInt(mMatch[2]))) : undefined;
                      setEditedTemplate(prev => ({
                        ...prev,
                        initialState: {
                          ...prev.initialState,
                          Protagonist: {
                            ...prev.initialState.Protagonist,
                            Birthday: val,
                            ...(parsedM && parsedD ? { Birth_Month: parsedM, Birth_Day: parsedD } : {})
                          }
                        }
                      }));
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Initial Funds</label>
                  <div className="flex items-center gap-2 text-emerald-500">
                    <Coins className="w-4 h-4" />
                    <input 
                      type="number"
                      className="bg-transparent border-none text-xl font-black focus:outline-none w-24"
                      value={p.Money}
                      onChange={(e) => handleManualChange('initialState.Protagonist.Money', parseInt(e.target.value))}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Status</label>
                  <select 
                    className="block bg-transparent border-none text-sm font-bold text-emerald-500 focus:outline-none"
                    value={p.Status || 'Active'}
                    onChange={(e) => handleManualChange('initialState.Protagonist.Status', e.target.value)}
                  >
                    <option value="Active" className="bg-zinc-950">Active (在线)</option>
                    <option value="Offline" className="bg-zinc-950">Offline (离线)</option>
                    <option value="Busy" className="bg-zinc-950">Busy (忙碌)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Charm</label>
                  <input 
                    type="number"
                    className="block bg-transparent border-none text-sm font-bold text-emerald-500 focus:outline-none w-16"
                    value={p.Charm || 0}
                    onChange={(e) => handleManualChange('initialState.Protagonist.Charm', parseInt(e.target.value))}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Int</label>
                  <input 
                    type="number"
                    className="block bg-transparent border-none text-sm font-bold text-emerald-500 focus:outline-none w-16"
                    value={p.Intelligence || 0}
                    onChange={(e) => handleManualChange('initialState.Protagonist.Intelligence', parseInt(e.target.value))}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Wis</label>
                  <input 
                    type="number"
                    className="block bg-transparent border-none text-sm font-bold text-emerald-500 focus:outline-none w-16"
                    value={p.Wisdom || 0}
                    onChange={(e) => handleManualChange('initialState.Protagonist.Wisdom', parseInt(e.target.value))}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
            <div className="space-y-8">
              <section className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500 flex items-center gap-2">
                  <Heart className="w-3 h-3 text-rose-500" />
                  Inter-Relationships
                </h3>
                <div className="p-4 border border-zinc-900 bg-zinc-950/30 rounded-2xl space-y-2">
                  {editedTemplate.initialState.Characters.map((otherChar, oIdx) => (
                    <div key={oIdx} className="flex items-center gap-3 p-3 bg-zinc-950/50 border border-zinc-900 rounded-xl">
                      <span className="text-[10px] font-bold text-zinc-500 w-20 truncate">{otherChar.Name}</span>
                      <input 
                        className="flex-1 bg-transparent border-none text-xs text-emerald-500 font-bold focus:outline-none"
                        value={p.Inter_Relationships?.[otherChar.Name] || ''}
                        placeholder="陌生"
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditedTemplate(prev => {
                            const newP = { ...prev.initialState.Protagonist };
                            newP.Inter_Relationships = {
                              ...(newP.Inter_Relationships || {}),
                              [otherChar.Name]: val
                            };
                            return {
                              ...prev,
                              initialState: {
                                ...prev.initialState,
                                Protagonist: newP
                              }
                            };
                          });
                        }}
                      />
                    </div>
                  ))}
                  {editedTemplate.initialState.Characters.length === 0 && (
                    <p className="text-[10px] text-zinc-700 italic p-2">暂无其他角色...</p>
                  )}
                </div>
              </section>
              <section className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500 flex items-center gap-2">
                  <Zap className="w-3 h-3 text-yellow-500" />
                  Power System
                </h3>
                <div className="p-6 border border-zinc-900 bg-zinc-950/30 rounded-2xl space-y-4">
                  <div className="space-y-2 pb-2 border-b border-zinc-900/80">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[9px] font-black uppercase text-zinc-500">世界观体系快捷切换（自动同步全体角色体系名）</span>
                      <div className="flex items-center gap-1">
                        {(['core', 'minor'] as const).map((imp) => {
                          const activeImp = (p.PowerSystem?.Importance || (p.PowerSystem?.SystemName === '体质' ? 'minor' : 'core')) === imp;
                          return (
                            <button
                              key={imp}
                              type="button"
                              onClick={() => {
                                setEditedTemplate((prev) => ({
                                  ...prev,
                                  initialState: {
                                    ...prev.initialState,
                                    Protagonist: {
                                      ...prev.initialState.Protagonist,
                                      PowerSystem: {
                                        ...(prev.initialState.Protagonist.PowerSystem || { SystemName: '体质', Rank: '普通体质', Value: 30, MaxValue: 100, CombatPower: 95, Skills: [] }),
                                        Importance: imp,
                                      },
                                    },
                                    Characters: (prev.initialState.Characters || []).map((ch) => ({
                                      ...ch,
                                      PowerSystem: ch.PowerSystem ? { ...ch.PowerSystem, Importance: imp } : ch.PowerSystem,
                                    })),
                                  },
                                }));
                              }}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-all ${activeImp ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'}`}
                            >
                              {imp === 'core' ? '核心战力' : '现实次要(体质)'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {['魂力', '内力', '灵气', '魔力', '异能', '体质'].map((presetSys) => (
                        <button
                          key={presetSys}
                          type="button"
                          onClick={() => {
                            const nextImp = presetSys === '体质' ? 'minor' : 'core';
                            setEditedTemplate((prev) => ({
                              ...prev,
                              initialState: {
                                ...prev.initialState,
                                Protagonist: {
                                  ...prev.initialState.Protagonist,
                                  PowerSystem: {
                                    ...(prev.initialState.Protagonist.PowerSystem || { SystemName: presetSys, Rank: '普通', Value: 20, MaxValue: 100, CombatPower: 100, Skills: [] }),
                                    SystemName: presetSys,
                                    Importance: nextImp,
                                  },
                                },
                                Characters: (prev.initialState.Characters || []).map((ch) => ({
                                  ...ch,
                                  PowerSystem: ch.PowerSystem ? { ...ch.PowerSystem, SystemName: presetSys, Importance: nextImp } : ch.PowerSystem,
                                })),
                              },
                            }));
                          }}
                          className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-all ${p.PowerSystem?.SystemName === presetSys ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-white'}`}
                        >
                          {presetSys}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-zinc-600">System Name</label>
                      <input 
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        value={p.PowerSystem?.SystemName || '体质'}
                        onChange={(e) => handleManualChange('initialState.Protagonist.PowerSystem.SystemName', e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-zinc-600">Current Rank</label>
                      <input 
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        value={p.PowerSystem?.Rank || '普通体质'}
                        onChange={(e) => handleManualChange('initialState.Protagonist.PowerSystem.Rank', e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-zinc-600">Value</label>
                      <input 
                        type="number"
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        value={p.PowerSystem?.Value || 0}
                        onChange={(e) => handleManualChange('initialState.Protagonist.PowerSystem.Value', parseFloat(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-zinc-600">Max Value</label>
                      <input 
                        type="number"
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        value={p.PowerSystem?.MaxValue || 100}
                        onChange={(e) => handleManualChange('initialState.Protagonist.PowerSystem.MaxValue', parseFloat(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase text-zinc-600">Combat Power</label>
                      <input 
                        type="number"
                        className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none"
                        value={p.PowerSystem?.CombatPower || 0}
                        onChange={(e) => handleManualChange('initialState.Protagonist.PowerSystem.CombatPower', parseFloat(e.target.value))}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[9px] font-black uppercase text-zinc-600">Skills</label>
                    <div className="space-y-3">
                      {p.PowerSystem?.Skills?.map((skill, idx) => (
                        <div key={idx} className="p-3 bg-zinc-950/50 border border-zinc-900 rounded-xl space-y-2">
                          <div className="flex gap-2">
                            <input 
                              className="flex-1 bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-300 font-bold focus:border-zinc-700 outline-none"
                              value={skill.Name}
                              placeholder="技能名称"
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditedTemplate(prev => {
                                  const protagonist = prev.initialState.Protagonist;
                                  const powerSystem = protagonist.PowerSystem || { SystemName: '体质', Rank: '普通体质', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                                  const newSkills = [...(powerSystem.Skills || [])];
                                  newSkills[idx] = { ...newSkills[idx], Name: val };
                                  return {
                                    ...prev,
                                    initialState: {
                                      ...prev.initialState,
                                      Protagonist: {
                                        ...protagonist,
                                        PowerSystem: {
                                          ...powerSystem,
                                          Skills: newSkills
                                        }
                                      }
                                    }
                                  };
                                });
                              }}
                            />
                            <input
                              type="number"
                              min={1}
                              max={10}
                              title="技能等级 (Lv.1~10)"
                              className="w-16 bg-zinc-950 border border-zinc-900 rounded-lg px-2 py-2 text-xs text-amber-400 font-mono text-center focus:border-amber-500/60 outline-none"
                              value={skill.Level ?? 1}
                              onChange={(e) => {
                                const lv = Math.max(1, Math.min(10, Math.round(Number(e.target.value) || 1)));
                                setEditedTemplate(prev => {
                                  const protagonist = prev.initialState.Protagonist;
                                  const powerSystem = protagonist.PowerSystem || { SystemName: '体质', Rank: '普通体质', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                                  const newSkills = [...(powerSystem.Skills || [])];
                                  newSkills[idx] = { ...newSkills[idx], Level: lv };
                                  return {
                                    ...prev,
                                    initialState: {
                                      ...prev.initialState,
                                      Protagonist: {
                                        ...protagonist,
                                        PowerSystem: {
                                          ...powerSystem,
                                          Skills: newSkills
                                        }
                                      }
                                    }
                                  };
                                });
                              }}
                            />
                            <button 
                              onClick={() => {
                                setEditedTemplate(prev => {
                                  const protagonist = prev.initialState.Protagonist;
                                  const powerSystem = protagonist.PowerSystem || { SystemName: '无', Rank: '普通人', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                                  const newSkills = (powerSystem.Skills || []).filter((_, i) => i !== idx);
                                  return {
                                    ...prev,
                                    initialState: {
                                      ...prev.initialState,
                                      Protagonist: {
                                        ...protagonist,
                                        PowerSystem: {
                                          ...powerSystem,
                                          Skills: newSkills
                                        }
                                      }
                                    }
                                  };
                                });
                              }}
                              className="p-2 text-zinc-700 hover:text-red-500"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                          <textarea 
                            className="w-full bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-[10px] text-zinc-500 focus:border-zinc-700 outline-none h-16 resize-none"
                            value={skill.Description}
                            placeholder="技能描述..."
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditedTemplate(prev => {
                                const protagonist = prev.initialState.Protagonist;
                                const powerSystem = protagonist.PowerSystem || { SystemName: '无', Rank: '普通人', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                                const newSkills = [...(powerSystem.Skills || [])];
                                newSkills[idx] = { ...newSkills[idx], Description: val };
                                return {
                                  ...prev,
                                  initialState: {
                                    ...prev.initialState,
                                    Protagonist: {
                                      ...protagonist,
                                      PowerSystem: {
                                        ...powerSystem,
                                        Skills: newSkills
                                      }
                                    }
                                  }
                                };
                              });
                            }}
                          />
                        </div>
                      ))}
                      <button 
                        onClick={() => {
                          setEditedTemplate(prev => {
                            const protagonist = prev.initialState.Protagonist;
                            const powerSystem = protagonist.PowerSystem || { SystemName: '无', Rank: '普通人', Value: 0, MaxValue: 100, CombatPower: 0, Skills: [] };
                            const newSkills = [...(powerSystem.Skills || [])];
                            newSkills.push({ Name: '新技能', Description: '描述...' });
                            return {
                              ...prev,
                              initialState: {
                                ...prev.initialState,
                                Protagonist: {
                                  ...protagonist,
                                  PowerSystem: {
                                    ...powerSystem,
                                    Skills: newSkills
                                  }
                                }
                              }
                            };
                          });
                        }}
                        className="w-full py-2 border border-dashed border-zinc-800 rounded-lg text-[10px] text-zinc-600 hover:text-zinc-400 hover:border-zinc-600 transition-all"
                      >
                        + 添加技能
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500 flex items-center gap-2">
                  <Package className="w-3 h-3 text-blue-500" />
                  Initial Inventory
                </h3>
                <div className="p-4 border border-zinc-900 bg-zinc-950/30 rounded-2xl space-y-2">
                  {p.Inventory?.map((item, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input 
                        className="flex-1 bg-zinc-950 border border-zinc-900 rounded-lg px-3 py-2 text-xs text-zinc-400 focus:border-zinc-700 outline-none"
                        value={typeof item === 'string' ? item : item.Name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditedTemplate(prev => {
                            const newInv = [...prev.initialState.Protagonist.Inventory];
                            newInv[idx] = val;
                            return {
                              ...prev,
                              initialState: {
                                ...prev.initialState,
                                Protagonist: {
                                  ...prev.initialState.Protagonist,
                                  Inventory: newInv
                                }
                              }
                            };
                          });
                        }}
                      />
                      <button 
                        onClick={() => {
                          setEditedTemplate(prev => {
                            const newInv = prev.initialState.Protagonist.Inventory.filter((_: any, i: number) => i !== idx);
                            return {
                              ...prev,
                              initialState: {
                                ...prev.initialState,
                                Protagonist: {
                                  ...prev.initialState.Protagonist,
                                  Inventory: newInv
                                }
                              }
                            };
                          });
                        }}
                        className="p-2 text-zinc-700 hover:text-red-500"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  <button 
                    onClick={() => {
                      setEditedTemplate(prev => {
                        const newInv = [...(prev.initialState.Protagonist.Inventory || [])];
                        newInv.push('新物品');
                        return {
                          ...prev,
                          initialState: {
                            ...prev.initialState,
                            Protagonist: {
                              ...prev.initialState.Protagonist,
                              Inventory: newInv
                            }
                          }
                        };
                      });
                    }}
                    className="w-full py-2 border border-dashed border-zinc-800 rounded-lg text-[10px] text-zinc-600 hover:text-zinc-400 hover:border-zinc-600 transition-all"
                  >
                    + 添加物品
                  </button>
                </div>
              </section>
            </div>

            <div className="space-y-8">
              <section className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">Protagonist Bio</h3>
                <textarea 
                  className="w-full bg-zinc-950 border border-zinc-900 rounded-2xl p-6 text-sm text-zinc-300 focus:border-zinc-700 outline-none h-64 resize-none leading-relaxed"
                  value={p.Bio || ''}
                  onChange={(e) => handleManualChange('initialState.Protagonist.Bio', e.target.value)}
                  placeholder="输入主角背景简介..."
                />
              </section>
              <section className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">Appearance Details</h3>
                <textarea 
                  className="w-full bg-zinc-950 border border-zinc-900 rounded-2xl p-6 text-sm text-zinc-300 focus:border-zinc-700 outline-none h-40 resize-none leading-relaxed"
                  value={p.Appearance || ''}
                  onChange={(e) => handleManualChange('initialState.Protagonist.Appearance', e.target.value)}
                  placeholder="输入主角外貌描写..."
                />
              </section>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderPlotView = () => {
    const filteredPlot = (editedTemplate.mainPlot || []).map((p, i) => ({ p, i }))
      .filter(item => !plotSearch || (item.p && item.p.text && item.p.text.toLowerCase().includes(plotSearch.toLowerCase())));

    return (
      <div className="flex-1 overflow-y-auto p-8 md:p-12 custom-scrollbar">
        <div className="max-w-4xl mx-auto space-y-12">
          <div className="flex items-center justify-between pb-8 border-b border-zinc-900">
            <div>
              <h2 className="text-3xl font-black text-white uppercase tracking-tighter">Main Plotline</h2>
              <p className="text-zinc-500 text-sm mt-1">规划剧本的核心剧情节点，共 {editedTemplate.mainPlot?.length || 0} 条。</p>
            </div>
            <div className="flex items-center gap-4">
              <div className="relative">
                <input 
                  className="bg-zinc-950 border border-zinc-900 rounded-full px-6 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none w-64"
                  placeholder="搜索剧情点..."
                  value={plotSearch}
                  onChange={(e) => setPlotSearch(e.target.value)}
                />
              </div>
              <button 
                onClick={addPlotPoint}
                className="px-6 py-2 bg-white text-black rounded-full text-xs font-black uppercase tracking-widest hover:bg-zinc-200 transition-all flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                添加剧情点
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {filteredPlot.map(({ p: point, i: idx }) => (
              <div key={`${point.id || 'plot'}-${idx}`} className="group flex gap-6 p-6 border border-zinc-900 bg-zinc-950/30 rounded-2xl hover:border-zinc-700 transition-all">
                <span className="text-xs font-mono text-zinc-700 font-black pt-1">{String(idx + 1).padStart(3, '0')}</span>
                <textarea 
                  className="flex-1 bg-transparent border-none text-sm text-zinc-300 focus:outline-none resize-none min-h-[100px] leading-relaxed"
                  value={point.text || ''}
                  onChange={(e) => updatePlotPoint(idx, e.target.value)}
                />
                <button 
                  onClick={() => removePlotPoint(idx)}
                  className="opacity-0 group-hover:opacity-100 p-2 text-zinc-700 hover:text-red-500 transition-all"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            {filteredPlot.length === 0 && (
              <div className="text-center py-20 border border-dashed border-zinc-900 rounded-3xl">
                <p className="text-zinc-600 text-sm italic">未找到匹配的剧情点。</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderOutlineView = () => {
    const outlineText = editedTemplate.plotOutline || editedTemplate.initialState?.Plot_Outline || '';
    const charCount = outlineText.replace(/[\s#*`>~_\[\]()]/g, '').length;

    return (
      <div className="flex-1 overflow-y-auto p-8 md:p-12 custom-scrollbar">
        <div className="max-w-5xl mx-auto space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-zinc-900">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-3xl font-black text-white uppercase tracking-tighter">Plot Outline</h2>
                <span className={`px-3 py-1 rounded-full text-[10px] font-mono border ${
                  charCount >= 8000
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                }`}>
                  {charCount.toLocaleString()} 字
                </span>
              </div>
              <p className="text-zinc-500 text-sm mt-1">
                约 10,000 字长篇主控剧情大纲（含完整人物关系网、分阶段剧情走向与叙事密疏节奏，剧情模式下将实时参照此大纲推进）。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isModifying}
                onClick={() => handleAiModify('请结合当前角色档案与主线剧情点，同步修订剧情大纲，保持万字完整篇幅与人物关系连贯')}
                className="px-4 py-2 border border-zinc-800 rounded-full text-xs font-bold text-zinc-300 hover:text-white hover:bg-zinc-900 transition-all disabled:opacity-30 flex items-center gap-2"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isModifying ? 'animate-spin' : ''}`} />
                AI 同步主线与人物
              </button>
              <button
                type="button"
                disabled={isModifying}
                onClick={() => handleAiModify('生成万字完整剧情大纲：包含详细人物关系网、分幕剧情走向与叙事节奏控制')}
                className="px-5 py-2 bg-white text-black rounded-full text-xs font-black uppercase tracking-wider hover:bg-zinc-200 transition-all disabled:opacity-30 flex items-center gap-2"
              >
                <Sparkles className="w-3.5 h-3.5" />
                AI 生成/重构万字大纲
              </button>
            </div>
          </div>

          <div className="p-4 border border-zinc-900 bg-zinc-950/50 rounded-2xl flex items-start gap-3 text-xs text-zinc-400 leading-relaxed">
            <Info className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div>
              建议大纲结构包含：<span className="text-zinc-200 font-semibold">第一部分：世界观格局与完整人物关系网</span>；<span className="text-zinc-200 font-semibold">第二部分：前半程分幕走向与密疏节奏（对应节点 #1-#50）</span>；<span className="text-zinc-200 font-semibold">第三部分：后半程走向、伏笔回收与终局收敛</span>。修改后点击底部保存即可生效。
            </div>
          </div>

          <textarea
            className="w-full min-h-[580px] bg-zinc-950 border border-zinc-900 rounded-3xl p-8 text-sm text-zinc-200 focus:border-zinc-700 outline-none resize-y leading-relaxed custom-scrollbar font-sans"
            value={outlineText}
            onChange={(e) => handleOutlineChange(e.target.value)}
            placeholder="此处显示或编辑约 10,000 字剧情大纲（含人物关系、分幕剧情走向与节奏规划）。如旧模板暂无大纲，可点击右上角「AI 生成/重构万字大纲」一键补全..."
          />
        </div>
      </div>
    );
  };

  const renderSecondaryCharactersView = () => {
    const char = editedTemplate.initialState.SecondaryCharacters?.[selectedSecondaryCharIndex];
    if (!char) return (
      <div className="flex-1 flex items-center justify-center p-12 bg-black">
        <p className="text-zinc-600 italic">请在左侧选择或添加次要角色。</p>
      </div>
    );

    return (
      <div className="flex-1 overflow-y-auto p-8 md:p-12 custom-scrollbar">
        <div className="max-w-4xl mx-auto space-y-12">
          <div className="flex items-end gap-8 pb-8 border-b border-zinc-900">
            <div className="w-32 h-32 bg-zinc-900 rounded-2xl flex items-center justify-center border border-zinc-800">
              <Users className="w-12 h-12 text-zinc-700" />
            </div>
            <div className="flex-1 space-y-4">
              <div className="flex items-center gap-4">
                <input 
                  className="text-4xl font-black bg-transparent border-none focus:outline-none text-white w-full"
                  value={char.Name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditedTemplate(prev => {
                      const newChars = [...(prev.initialState.SecondaryCharacters || [])];
                      newChars[selectedSecondaryCharIndex] = { ...newChars[selectedSecondaryCharIndex], Name: val };
                      return { ...prev, initialState: { ...prev.initialState, SecondaryCharacters: newChars } };
                    });
                  }}
                />
              </div>
              <div className="flex gap-6">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Status</label>
                  <select 
                    className="block bg-transparent border-none text-sm font-bold text-zinc-300 focus:outline-none appearance-none cursor-pointer"
                    value={char.Status || 'Active'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditedTemplate(prev => {
                        const newChars = [...(prev.initialState.SecondaryCharacters || [])];
                        newChars[selectedSecondaryCharIndex] = { ...newChars[selectedSecondaryCharIndex], Status: val };
                        return { ...prev, initialState: { ...prev.initialState, SecondaryCharacters: newChars } };
                      });
                    }}
                  >
                    <option value="Active" className="bg-zinc-950 text-emerald-500">在线 (Active)</option>
                    <option value="Offline" className="bg-zinc-950 text-zinc-500">离线 (Offline)</option>
                    <option value="Busy" className="bg-zinc-950 text-amber-500">忙碌 (Busy)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <section className="space-y-4">
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-zinc-500">Biography / Description</h3>
            <textarea 
              className="w-full bg-zinc-950 border border-zinc-900 rounded-2xl p-6 text-sm text-zinc-300 focus:border-zinc-700 outline-none h-40 resize-none leading-relaxed"
              value={char.Bio || ''}
              onChange={(e) => {
                const val = e.target.value;
                setEditedTemplate(prev => {
                  const newChars = [...(prev.initialState.SecondaryCharacters || [])];
                  newChars[selectedSecondaryCharIndex] = { ...newChars[selectedSecondaryCharIndex], Bio: val };
                  return { ...prev, initialState: { ...prev.initialState, SecondaryCharacters: newChars } };
                });
              }}
              placeholder="输入次要角色简介..."
            />
          </section>

          <button 
            onClick={() => {
              setEditedTemplate(prev => {
                const newChars = (prev.initialState.SecondaryCharacters || []).filter((_, i) => i !== selectedSecondaryCharIndex);
                return { ...prev, initialState: { ...prev.initialState, SecondaryCharacters: newChars } };
              });
              setSelectedSecondaryCharIndex(0);
            }}
            className="px-6 py-3 border border-red-900/50 text-red-500 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-red-500/10 transition-all flex items-center gap-2"
          >
            <Trash2 className="w-4 h-4" />
            删除角色
          </button>
        </div>
      </div>
    );
  };

  const renderWorldLoreView = () => {
    const loreText = editedTemplate.worldLore || editedTemplate.initialState?.World_Lore || '';
    const charCount = loreText.replace(/[\s#*`>~_\[\]()]/g, '').length;

    return (
      <div className="flex-1 overflow-y-auto p-8 md:p-12 custom-scrollbar">
        <div className="max-w-5xl mx-auto space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-zinc-900">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-3xl font-black text-white uppercase tracking-tighter">World Lore</h2>
                <span className="text-xs font-mono text-emerald-400">
                  {charCount.toLocaleString()} 字
                </span>
              </div>
              <p className="text-zinc-500 text-sm mt-1">
                事件触发模式的世界观法则、势力版图、人物底牌与全局伏笔总览（独立于单线结局，供所有触发事件参照）。
              </p>
            </div>
            <button
              type="button"
              disabled={isModifying}
              onClick={() => handleAiModify('请结合当前角色档案与事件网络，同步润色世界观设定，丰富势力冲突与因果规则')}
              className="px-5 py-2 bg-white text-black rounded-full text-xs font-black uppercase tracking-wider hover:bg-zinc-200 transition-all disabled:opacity-30 flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isModifying ? 'animate-spin' : ''}`} />
              AI 同步世界观与事件
            </button>
          </div>

          <textarea
            className="w-full min-h-[560px] bg-zinc-950 border border-zinc-900 rounded-3xl p-8 text-sm text-zinc-200 focus:border-zinc-700 outline-none resize-y leading-relaxed custom-scrollbar font-sans"
            value={loreText}
            onChange={(e) => handleWorldLoreChange(e.target.value)}
            placeholder="此处显示或编辑事件触发模式世界观（地理势力、力量法则、阵营冲突与隐线危机）..."
          />
        </div>
      </div>
    );
  };

  const renderEventsView = () => {
    const events: WorldEventNode[] = editedTemplate.worldEvents || editedTemplate.initialState?.World_Events || [];
    const filteredEvents = events
      .map((ev, i) => ({ ev, i }))
      .filter(({ ev }) => {
        if (eventCategoryFilter !== 'all' && ev.category !== eventCategoryFilter) return false;
        if (plotSearch) {
          const q = plotSearch.toLowerCase();
          return (
            ev.id.toLowerCase().includes(q) ||
            ev.title.toLowerCase().includes(q) ||
            ev.summary.toLowerCase().includes(q) ||
            (ev.mutexGroup || '').toLowerCase().includes(q)
          );
        }
        return true;
      });

    const addNewEvent = () => {
      const nextNum = events.length + 1;
      const newEv: WorldEventNode = {
        id: `evt_${String(nextNum).padStart(2, '0')}`,
        title: `新增因果事件 ${nextNum}`,
        category: 'daily_milestone',
        eventArchetype: 'general',
        summary: '写出具体的时间、地点、涉事人物与触发后发生的可感知变动。',
        foreshadowHint: '周边隐约传来的暗流风声。',
        status: 'latent',
        priority: 60,
        conditions: { minDay: 1 },
      };
      updateWorldEvents([...events, newEv]);
    };

    const patchEvent = (idx: number, patch: Partial<WorldEventNode>) => {
      const next = [...events];
      next[idx] = { ...next[idx], ...patch };
      updateWorldEvents(next);
    };

    const patchEventCond = (idx: number, condPatch: Partial<WorldEventNode['conditions']>) => {
      const next = [...events];
      next[idx] = {
        ...next[idx],
        conditions: {
          ...(next[idx].conditions || {}),
          ...condPatch,
        },
      };
      updateWorldEvents(next);
    };

    return (
      <div className="flex-1 overflow-y-auto p-8 md:p-12 custom-scrollbar">
        <div className="max-w-5xl mx-auto space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-zinc-900">
            <div>
              <h2 className="text-3xl font-black text-white uppercase tracking-tighter">Causal Event Network</h2>
              <p className="text-zinc-500 text-sm mt-1">
                树网状事件池共 {events.length} 个事件（推荐 30–60 个，涵盖表白、臣服、危机、互斥抉择与多条件联动）。
              </p>
            </div>
            <div className="flex items-center gap-3">
              <input
                className="bg-zinc-950 border border-zinc-900 rounded-full px-5 py-2 text-xs text-zinc-300 focus:border-zinc-700 outline-none w-56"
                placeholder="搜索事件ID/标题/互斥组..."
                value={plotSearch}
                onChange={(e) => setPlotSearch(e.target.value)}
              />
              <button
                type="button"
                onClick={addNewEvent}
                className="px-5 py-2 bg-white text-black rounded-full text-xs font-black uppercase tracking-wider hover:bg-zinc-200 transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                添加事件
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-b border-zinc-900 pb-4">
            <button
              type="button"
              onClick={() => setEventCategoryFilter('all')}
              className={`px-3 py-1.5 text-xs font-bold border-b-2 transition-all ${
                eventCategoryFilter === 'all' ? 'border-white text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              全部 ({events.length})
            </button>
            {(Object.keys(EVENT_CATEGORY_LABELS) as WorldEventCategory[]).map((cat) => {
              const cnt = events.filter(e => e.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setEventCategoryFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-bold border-b-2 transition-all ${
                    eventCategoryFilter === cat ? 'border-emerald-400 text-emerald-300' : 'border-transparent text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {EVENT_CATEGORY_LABELS[cat]} ({cnt})
                </button>
              );
            })}
          </div>

          <div className="space-y-4">
            {filteredEvents.map(({ ev, i: idx }) => (
              <div key={`${ev.id}-${idx}`} className="p-6 border border-zinc-900 bg-zinc-950/40 rounded-2xl space-y-4 hover:border-zinc-700 transition-all">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                    <span className="text-xs font-mono font-bold text-emerald-400 shrink-0">{ev.id}</span>
                    <input
                      className="flex-1 bg-zinc-900/60 border border-zinc-800 rounded-lg px-3 py-1.5 text-sm font-bold text-white focus:border-zinc-600 outline-none"
                      value={ev.title}
                      onChange={(e) => patchEvent(idx, { title: e.target.value })}
                    />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-300 outline-none"
                      value={ev.category}
                      onChange={(e) => patchEvent(idx, { category: e.target.value as WorldEventCategory })}
                    >
                      {(Object.keys(EVENT_CATEGORY_LABELS) as WorldEventCategory[]).map((cat) => (
                        <option key={cat} value={cat}>{EVENT_CATEGORY_LABELS[cat]}</option>
                      ))}
                    </select>
                    <select
                      title="事件机制原型"
                      className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-sky-300 outline-none"
                      value={ev.eventArchetype || 'general'}
                      onChange={(e) => patchEvent(idx, { eventArchetype: e.target.value as WorldEventArchetype })}
                    >
                      {(Object.keys(EVENT_ARCHETYPE_LABELS) as WorldEventArchetype[]).map((arch) => (
                        <option key={arch} value={arch}>{EVENT_ARCHETYPE_LABELS[arch]}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      title="优先级 1-100"
                      className="w-16 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-300 text-center tabular-nums outline-none"
                      value={ev.priority}
                      onChange={(e) => patchEvent(idx, { priority: Number(e.target.value) || 50 })}
                    />
                    <input
                      className="w-32 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-amber-300 placeholder:text-zinc-600 outline-none"
                      placeholder="互斥组(可选)"
                      value={ev.mutexGroup || ''}
                      onChange={(e) => patchEvent(idx, { mutexGroup: e.target.value || undefined })}
                    />
                    <button
                      type="button"
                      onClick={() => updateWorldEvents(events.filter((_, j) => j !== idx))}
                      className="p-1.5 text-zinc-600 hover:text-red-500 transition-colors"
                      title="删除事件"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-zinc-500">事件具体内容 (Summary)</label>
                    <textarea
                      className="w-full bg-black/50 border border-zinc-900 rounded-xl p-3 text-xs text-zinc-300 focus:border-zinc-700 outline-none h-24 resize-none leading-relaxed"
                      value={ev.summary}
                      onChange={(e) => patchEvent(idx, { summary: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-zinc-500">暗流前兆提示 (Foreshadow Hint)</label>
                    <textarea
                      className="w-full bg-black/50 border border-zinc-900 rounded-xl p-3 text-xs text-zinc-400 focus:border-zinc-700 outline-none h-24 resize-none leading-relaxed"
                      value={ev.foreshadowHint || ''}
                      placeholder="当条件逼近时展示给玩家的传闻/征兆线索..."
                      onChange={(e) => patchEvent(idx, { foreshadowHint: e.target.value })}
                    />
                  </div>
                </div>

                {(() => {
                  const c = ev.conditions || {};
                  const summaryTags: string[] = [];
                  summaryTags.push(ev.requiresProtagonistAction === false ? '触发方式：世界自主发生' : '触发方式：需主角在场/正面参与');
                  if (ev.timeWindowText) summaryTags.push(`时间：${ev.timeWindowText}`);
                  else if (c.minDay !== undefined || c.maxDay !== undefined || c.startHour !== undefined || c.dueHour !== undefined || c.timePeriod) {
                    const hrPart = c.startHour !== undefined && (c.endHour !== undefined || c.dueHour !== undefined)
                      ? ` ${String(c.startHour).padStart(2, '0')}:00-${String(c.endHour ?? c.dueHour).padStart(2, '0')}:00`
                      : c.dueHour !== undefined ? ` ${String(c.dueHour).padStart(2, '0')}:00前` : '';
                    summaryTags.push(`时间：第${c.minDay ?? 1}~${c.maxDay ?? '∞'}天${c.timePeriod ? ` ${c.timePeriod}` : ''}${hrPart}`);
                  }
                  if (ev.location || c.requiredLocationKeywords?.length) {
                    summaryTags.push(`地点：${ev.location || c.requiredLocationKeywords?.join('/')}`);
                  }
                  if (c.requiredPresentCharacters?.length) {
                    summaryTags.push(`需同场：${c.requiredPresentCharacters.join('、')}`);
                  }
                  if (c.minAffection?.length) {
                    summaryTags.push(`好感：${c.minAffection.map(a => `${a.name}≥${a.value}`).join('，')}`);
                  }
                  if (c.minCorruption?.length) {
                    summaryTags.push(`调教：${c.minCorruption.map(a => `${a.name}≥${a.value}`).join('，')}`);
                  }
                  if (c.minCharactersAffectionCount) {
                    summaryTags.push(`群体好感：${c.minCharactersAffectionCount.count}人≥${c.minCharactersAffectionCount.value}`);
                  }
                  if (c.minCharactersCorruptionCount) {
                    summaryTags.push(`群体调教：${c.minCharactersCorruptionCount.count}人≥${c.minCharactersCorruptionCount.value}`);
                  }
                  if (c.minProtagonistPower !== undefined) summaryTags.push(`武力≥${c.minProtagonistPower}`);
                  if (c.minIntelligence !== undefined) summaryTags.push(`智力≥${c.minIntelligence}`);
                  if (c.minCharm !== undefined) summaryTags.push(`魅力≥${c.minCharm}`);
                  if (c.minStamina !== undefined) summaryTags.push(`精力≥${c.minStamina}`);
                  if (c.minStatus !== undefined) summaryTags.push(`状态≥${c.minStatus}`);
                  if (c.minMoney !== undefined) summaryTags.push(`资金≥${c.minMoney}`);
                  if (c.requiredItems?.length) summaryTags.push(`关键物品：${c.requiredItems.join('、')}`);
                  if (c.requiredFlags?.length) summaryTags.push(`前置标记：${c.requiredFlags.join('、')}`);
                  return (
                    <div className="p-3 rounded-xl bg-zinc-900/40 border border-zinc-800/80 space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400/90">判定条件总览</div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-300 leading-relaxed">
                        {summaryTags.map((tag, ti) => (
                          <span key={`stag-${ev.id}-${ti}`} className="text-zinc-300">· {tag}</span>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">发生地点 (location)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
                      value={ev.location || ''}
                      placeholder="具体地图地名"
                      onChange={(e) => patchEvent(idx, { location: e.target.value || undefined })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">地点关键词 (逗号分隔)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
                      value={(ev.conditions?.requiredLocationKeywords || []).join(',')}
                      placeholder="王府,皇宫"
                      onChange={(e) => {
                        const arr = e.target.value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
                        patchEventCond(idx, { requiredLocationKeywords: arr.length ? arr : undefined });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">具体时间说明 (timeWindowText)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
                      value={ev.timeWindowText || ''}
                      placeholder="如 第3天 18:00-20:00"
                      onChange={(e) => patchEvent(idx, { timeWindowText: e.target.value || undefined })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">主角在场触发模式</label>
                    <select
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
                      value={ev.requiresProtagonistAction === false ? 'autonomous' : ev.requiresProtagonistAction === true ? 'protagonist' : 'auto'}
                      onChange={(e) => patchEvent(idx, {
                        requiresProtagonistAction: e.target.value === 'protagonist' ? true : e.target.value === 'autonomous' ? false : undefined,
                      })}
                    >
                      <option value="auto">自动按事件类型判定</option>
                      <option value="protagonist">必须主角正面参与</option>
                      <option value="autonomous">无需主角可自主发生</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1 border-t border-zinc-900/80">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">最低武力/内力 (minPower)</label>
                    <input
                      type="number"
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-amber-300 tabular-nums outline-none"
                      value={ev.conditions?.minProtagonistPower ?? ''}
                      placeholder="不限"
                      onChange={(e) => patchEventCond(idx, { minProtagonistPower: e.target.value ? Number(e.target.value) : undefined })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">最低智力 (minIntelligence)</label>
                    <input
                      type="number"
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-sky-300 tabular-nums outline-none"
                      value={ev.conditions?.minIntelligence ?? ''}
                      placeholder="不限"
                      onChange={(e) => patchEventCond(idx, { minIntelligence: e.target.value ? Number(e.target.value) : undefined })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">最低魅力 (minCharm)</label>
                    <input
                      type="number"
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-pink-300 tabular-nums outline-none"
                      value={ev.conditions?.minCharm ?? ''}
                      placeholder="不限"
                      onChange={(e) => patchEventCond(idx, { minCharm: e.target.value ? Number(e.target.value) : undefined })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">最低资金 (minMoney)</label>
                    <input
                      type="number"
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-emerald-300 tabular-nums outline-none"
                      value={ev.conditions?.minMoney ?? ''}
                      placeholder="不限"
                      onChange={(e) => patchEventCond(idx, { minMoney: e.target.value ? Number(e.target.value) : undefined })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1 border-t border-zinc-900/80">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">最低好感度 (姓名:分值, 逗号分隔)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-pink-200 outline-none"
                      value={(ev.conditions?.minAffection || []).map(a => `${a.name}:${a.value}`).join(',')}
                      placeholder="如 钟灵:20,木婉清:40"
                      onChange={(e) => {
                        const arr = e.target.value
                          .split(/[,，]/)
                          .map(s => s.trim())
                          .filter(Boolean)
                          .map(pair => {
                            const [n, v] = pair.split(/[:：]/);
                            const num = Number(v);
                            return n && Number.isFinite(num) ? { name: n.trim(), value: num } : null;
                          })
                          .filter((x): x is { name: string; value: number } => Boolean(x));
                        patchEventCond(idx, { minAffection: arr.length ? arr : undefined });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">最低调教度 (姓名:分值, 逗号分隔)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-purple-200 outline-none"
                      value={(ev.conditions?.minCorruption || []).map(a => `${a.name}:${a.value}`).join(',')}
                      placeholder="如 康敏:50"
                      onChange={(e) => {
                        const arr = e.target.value
                          .split(/[,，]/)
                          .map(s => s.trim())
                          .filter(Boolean)
                          .map(pair => {
                            const [n, v] = pair.split(/[:：]/);
                            const num = Number(v);
                            return n && Number.isFinite(num) ? { name: n.trim(), value: num } : null;
                          })
                          .filter((x): x is { name: string; value: number } => Boolean(x));
                        patchEventCond(idx, { minCorruption: arr.length ? arr : undefined });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">群体调教门槛 (人数:分值)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-purple-300 outline-none"
                      value={ev.conditions?.minCharactersCorruptionCount ? `${ev.conditions.minCharactersCorruptionCount.count}:${ev.conditions.minCharactersCorruptionCount.value}` : ''}
                      placeholder="如 10:70 (10人调教≥70)"
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (!raw) { patchEventCond(idx, { minCharactersCorruptionCount: undefined }); return; }
                        const [cnt, val] = raw.split(/[:：]/).map(Number);
                        if (Number.isFinite(cnt) && cnt > 0 && Number.isFinite(val)) {
                          patchEventCond(idx, { minCharactersCorruptionCount: { count: Math.round(cnt), value: Math.round(val) } });
                        }
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">群体好感门槛 (人数:分值)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-pink-300 outline-none"
                      value={ev.conditions?.minCharactersAffectionCount ? `${ev.conditions.minCharactersAffectionCount.count}:${ev.conditions.minCharactersAffectionCount.value}` : ''}
                      placeholder="如 8:75 (8人好感≥75)"
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (!raw) { patchEventCond(idx, { minCharactersAffectionCount: undefined }); return; }
                        const [cnt, val] = raw.split(/[:：]/).map(Number);
                        if (Number.isFinite(cnt) && cnt > 0 && Number.isFinite(val)) {
                          patchEventCond(idx, { minCharactersAffectionCount: { count: Math.round(cnt), value: Math.round(val) } });
                        }
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1 border-t border-zinc-900/80">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">必备关键物品 (逗号分隔)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-amber-200 outline-none"
                      value={(ev.conditions?.requiredItems || []).join(',')}
                      placeholder="如 北冥神功帛卷,门禁卡"
                      onChange={(e) => {
                        const arr = e.target.value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
                        patchEventCond(idx, { requiredItems: arr.length ? arr : undefined });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">需同场角色 (逗号分隔)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
                      value={(ev.conditions?.requiredPresentCharacters || []).join(',')}
                      placeholder="告白/对质时需在场人物"
                      onChange={(e) => {
                        const arr = e.target.value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
                        patchEventCond(idx, { requiredPresentCharacters: arr.length ? arr : undefined });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">必备前置ID (AND 逗号分隔)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-300 outline-none"
                      value={(ev.conditions?.requiredCompletedEvents || []).join(',')}
                      placeholder="evt_01,evt_02"
                      onChange={(e) => {
                        const arr = e.target.value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
                        patchEventCond(idx, { requiredCompletedEvents: arr.length ? arr : undefined });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-500">任一前置ID (OR 逗号分隔)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-300 outline-none"
                      value={(ev.conditions?.anyCompletedEvents || []).join(',')}
                      placeholder="evt_03,evt_04"
                      onChange={(e) => {
                        const arr = e.target.value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
                        patchEventCond(idx, { anyCompletedEvents: arr.length ? arr : undefined });
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1 border-t border-zinc-900/80">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-600">最早第几天 (minDay)</label>
                    <input
                      type="number"
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-300 outline-none"
                      value={ev.conditions?.minDay ?? ''}
                      placeholder="不限"
                      onChange={(e) => patchEventCond(idx, { minDay: e.target.value ? Number(e.target.value) : undefined })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-600">截止第几天 (maxDay过期废除)</label>
                    <input
                      type="number"
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-300 outline-none"
                      value={ev.conditions?.maxDay ?? ''}
                      placeholder="无期限"
                      onChange={(e) => patchEventCond(idx, { maxDay: e.target.value ? Number(e.target.value) : undefined })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-600">开始/截止小时与时段</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={23}
                        className="w-16 bg-zinc-900/50 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-300 tabular-nums outline-none"
                        value={ev.conditions?.startHour ?? ''}
                        placeholder="起时"
                        onChange={(e) => patchEventCond(idx, { startHour: e.target.value !== '' ? Number(e.target.value) : undefined })}
                      />
                      <input
                        type="number"
                        min={0}
                        max={23}
                        className="w-16 bg-zinc-900/50 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-300 tabular-nums outline-none"
                        value={ev.conditions?.dueHour ?? ''}
                        placeholder="止时"
                        onChange={(e) => patchEventCond(idx, { dueHour: e.target.value !== '' ? Number(e.target.value) : undefined })}
                      />
                      <input
                        className="flex-1 min-w-0 bg-zinc-900/50 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-300 outline-none"
                        value={ev.conditions?.timePeriod || ev.conditions?.dueTimePeriod || ''}
                        placeholder="时段"
                        onChange={(e) => patchEventCond(idx, { timePeriod: e.target.value || undefined })}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-600">经办人 / 需要标记</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        className="w-24 bg-zinc-900/50 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-300 outline-none"
                        value={ev.handlerName || ''}
                        placeholder="经办人"
                        onChange={(e) => patchEvent(idx, { handlerName: e.target.value || undefined })}
                      />
                      <input
                        className="flex-1 min-w-0 bg-zinc-900/50 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-300 outline-none"
                        value={(ev.conditions?.requiredFlags || []).join(',')}
                        placeholder="需要标记(逗号)"
                        onChange={(e) => {
                          const arr = e.target.value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
                          patchEventCond(idx, { requiredFlags: arr.length ? arr : undefined });
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 border-t border-zinc-900/80">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-600">成功结果摘要 (onSuccess)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-emerald-300/90 placeholder:text-zinc-600 outline-none"
                      value={ev.outcomes?.onSuccess?.summary || ''}
                      placeholder="达成后收益/影响描述..."
                      onChange={(e) => patchEvent(idx, {
                        outcomes: {
                          ...(ev.outcomes || {}),
                          onSuccess: { ...(ev.outcomes?.onSuccess || {}), summary: e.target.value || undefined },
                        },
                      })}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-zinc-600">超时/失约惩罚摘要 (onTimeout)</label>
                    <input
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-rose-300/90 placeholder:text-zinc-600 outline-none"
                      value={ev.outcomes?.onTimeout?.summary || ''}
                      placeholder="失约或逾期后果（如好感下滑）..."
                      onChange={(e) => patchEvent(idx, {
                        outcomes: {
                          ...(ev.outcomes || {}),
                          onTimeout: { ...(ev.outcomes?.onTimeout || {}), summary: e.target.value || undefined },
                        },
                      })}
                    />
                  </div>
                </div>
              </div>
            ))}
            {filteredEvents.length === 0 && (
              <div className="text-center py-16 border border-dashed border-zinc-900 rounded-3xl">
                <p className="text-zinc-600 text-sm italic">暂无匹配事件。</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderAiView = () => (
    <div className="flex-1 flex flex-col items-center justify-center p-12 bg-black overflow-y-auto custom-scrollbar">
      <div className="max-w-2xl w-full space-y-12">
        <div className="text-center space-y-6">
          <div className="w-24 h-24 bg-zinc-900 rounded-3xl flex items-center justify-center mx-auto border border-zinc-800 shadow-2xl">
            <Sparkles className="w-12 h-12 text-white animate-pulse" />
          </div>
          <div className="space-y-2">
            <h3 className="text-3xl font-black text-white uppercase tracking-tighter">AI Refinement System</h3>
            <p className="text-zinc-500 text-sm">
              使用自然语言描述您的修改需求，AI 将自动重构模板逻辑。
            </p>
          </div>
        </div>

        <div className="space-y-6">
          <textarea 
            className="w-full bg-zinc-950 border border-zinc-900 rounded-3xl p-8 text-lg text-white focus:border-zinc-700 outline-none h-48 resize-none shadow-2xl"
            placeholder={isEventModeTemplate
              ? "例如：新增魔族先锋攻城前置事件链，以及两位女主关系未调和时二选一的互斥结局事件..."
              : "例如：让明日香的性格更傲娇一些，并增加一段她童年阴影的秘密..."}
            value={aiInstruction}
            onChange={(e) => setAiInstruction(e.target.value)}
          />
          <button 
            onClick={() => handleAiModify()}
            disabled={isModifying || !aiInstruction.trim()}
            className="w-full py-5 bg-white text-black font-black uppercase tracking-[0.2em] rounded-2xl hover:bg-zinc-200 transition-all flex items-center justify-center gap-4 disabled:opacity-20 shadow-xl"
          >
            {isModifying ? (
              <>
                <RefreshCw className="w-6 h-6 animate-spin" />
                {isEventModeTemplate ? '正在重构世界观与因果事件网...' : '正在重构剧本与万字大纲...'}
              </>
            ) : (
              <>
                <Zap className="w-6 h-6 fill-current" />
                执行 AI 修正 (TMP)
              </>
            )}
          </button>
        </div>

        <div className="p-6 border border-zinc-900 bg-zinc-950/50 rounded-2xl flex gap-4 items-start">
          <ShieldAlert className="w-5 h-5 text-zinc-700 shrink-0 mt-1" />
          <p className="text-xs text-zinc-600 leading-relaxed">
            注意：AI 修正会根据您的指令全局调整模板，包括人物档案、秘密、关系以及{isEventModeTemplate ? '世界观与因果事件网络' : '剧情点'}。修正后建议在手动编辑模式下进行最终核对。
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white font-sans overflow-hidden">
      {/* Top Header */}
      <header className="h-16 border-b border-zinc-900 flex items-center justify-between px-8 bg-black/80 backdrop-blur-xl z-10">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-white rounded-lg flex items-center justify-center">
              <Edit2 className="w-5 h-5 text-black" />
            </div>
            <div>
              <h1 className="text-sm font-black uppercase tracking-widest">Template Editor</h1>
              <p className="text-[9px] text-zinc-500 uppercase tracking-widest">Refining Game Dimensions</p>
            </div>
          </div>
          <div className="h-4 w-px bg-zinc-800" />
          <div className="flex items-center gap-4">
            <input 
              className="bg-transparent border-none text-sm font-bold text-zinc-300 focus:outline-none focus:text-white transition-colors w-64"
              value={editedTemplate.name}
              onChange={(e) => handleManualChange('name', e.target.value)}
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowSpatialPreviewModal(true)}
            className="flex items-center gap-2 px-4 py-2 border border-zinc-800 rounded-full text-[10px] font-black uppercase tracking-widest text-sky-400 hover:text-sky-300 hover:border-sky-500/40 transition-all whitespace-nowrap shrink-0"
          >
            <Compass className="w-3 h-3" />
            预览世界地图 ({(editedTemplate.worldLocations || editedTemplate.initialState?.World_Locations || []).length})
          </button>
          <button 
            onClick={() => setShowJson(!showJson)}
            className="flex items-center gap-2 px-4 py-2 border border-zinc-900 rounded-full text-[10px] font-black uppercase tracking-widest text-zinc-500 hover:text-white transition-all whitespace-nowrap shrink-0"
          >
            {showJson ? <Layout className="w-3 h-3" /> : <Code className="w-3 h-3" />}
            {showJson ? 'Visual Editor' : 'Source Code'}
          </button>
          <button 
            onClick={onCancel}
            className="p-2 hover:bg-zinc-900 rounded-full text-zinc-500 hover:text-white transition-all"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 flex overflow-hidden relative">
        {showJson ? (
          <div className="flex-1 p-8 bg-black">
            <textarea
              className="w-full h-full bg-zinc-950 text-emerald-500 font-mono text-xs p-8 rounded-3xl border border-zinc-900 focus:outline-none focus:border-emerald-500/30 resize-none custom-scrollbar"
              value={JSON.stringify(editedTemplate, null, 2)}
              onChange={(e) => {
                try {
                  setEditedTemplate(JSON.parse(e.target.value));
                } catch (err) {}
              }}
            />
          </div>
        ) : (
          <>
            {renderSidebar()}
            <main className="flex-1 bg-[#050505] relative overflow-y-auto flex flex-col custom-scrollbar">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeView}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.3 }}
                  className="flex-1 flex flex-col min-h-full"
                >
                  {activeView === 'narrative' && renderNarrativeView()}
                  {activeView === 'characters' && renderCharacterView()}
                  {activeView === 'protagonist' && renderProtagonistView()}
                  {activeView === 'secondary_characters' && renderSecondaryCharactersView()}
                  {activeView === 'plot' && renderPlotView()}
                  {activeView === 'outline' && renderOutlineView()}
                  {activeView === 'world_lore' && renderWorldLoreView()}
                  {activeView === 'events' && renderEventsView()}
                  {activeView === 'ai' && renderAiView()}
                </motion.div>
              </AnimatePresence>
            </main>
          </>
        )}
      </div>

      {/* Footer Controls */}
      <footer className="h-20 border-t border-zinc-900 bg-black flex items-center justify-between px-8 z-10">
        <div className="flex items-center gap-4 text-zinc-600">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-zinc-800" />
            <span className="text-[10px] font-black uppercase tracking-widest">Status: Editing</span>
          </div>
          <div className="w-1 h-1 rounded-full bg-zinc-800" />
          <span className="text-[10px] font-mono tracking-widest">ID: {editedTemplate.id}</span>
        </div>

        <div className="flex items-center gap-4">
          <button 
            onClick={onCancel}
            className="px-6 py-2 text-[10px] font-black uppercase tracking-widest text-zinc-500 hover:text-white transition-all"
          >
            Discard Changes
          </button>
          <button 
            onClick={handleSave}
            className="px-6 py-2 border border-zinc-900 rounded-full text-[10px] font-black uppercase tracking-widest text-zinc-300 hover:text-white hover:bg-zinc-900 transition-all"
          >
            Save Template
          </button>
          <button 
            onClick={handleStart}
            className="px-8 py-3 bg-white text-black rounded-full text-[10px] font-black uppercase tracking-[0.2em] hover:bg-zinc-200 transition-all flex items-center gap-3 shadow-[0_0_30px_rgba(255,255,255,0.1)]"
          >
            <Save className="w-4 h-4" />
            Save & Start Game
          </button>
        </div>
      </footer>
      <WorldMapModal
        isOpen={showSpatialPreviewModal}
        onClose={() => setShowSpatialPreviewModal(false)}
        template={editedTemplate}
      />
    </div>
  );
};
