import { GameTemplate, GameState, Character, Protagonist, PlotPoint } from '../types';

/**
 * Template Generation System (Fixed Logic)
 * 
 * This service implements the structured generation flow for new game templates.
 * It uses a "Temporary Data Area" approach to decompose the large task of 
 * generating a full template into manageable steps.
 */

export interface TempGenerationData {
  mode: 'novel' | 'original';
  novelInfo?: { name: string; chapter: string };
  realityMode: boolean;
  names: {
    protagonist: string;
    romanceableFemales: string[];
  };
  protagonist: Partial<Protagonist>;
  romanceableFemales: Character[];
  powerSystem: {
    enabled: boolean;
    systemName?: string;
    details?: any;
  };
  plots: string[];
  secondaryCharacters: any[];
  metadata: {
    name: string;
    description: string;
    intro: string;
  };
  onlineStatus: Record<string, string>;
  bugCheckResults?: string;
}

export class TemplateGenerator {
  private tempData: TempGenerationData | null = null;

  /**
   * Step 1: Initialize the temporary data area and judge mode.
   */
  initialize(mode: 'novel' | 'original', novelName?: string, novelChapter?: string, realityMode: boolean = false) {
    this.tempData = {
      mode,
      novelInfo: novelName ? { name: novelName, chapter: novelChapter || '第一章' } : undefined,
      realityMode,
      names: { protagonist: '', romanceableFemales: [] },
      protagonist: {},
      romanceableFemales: [],
      powerSystem: { enabled: false },
      plots: [],
      secondaryCharacters: [],
      metadata: { name: '', description: '', intro: '' },
      onlineStatus: {}
    };
    return this.tempData;
  }

  getTempData() {
    return this.tempData;
  }

  /**
   * Step 2: Extract and store names.
   */
  setNames(protagonist: string, females: string[]) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.names = { protagonist, romanceableFemales: females };
  }

  /**
   * Step 3: Set Protagonist Profile.
   */
  setProtagonist(data: Partial<Protagonist>) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.protagonist = { ...this.tempData.protagonist, ...data };
  }

  /**
   * Step 4: Set Romanceable Female Profiles.
   */
  setFemales(females: Character[]) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.romanceableFemales = females;
  }

  /**
   * Step 5: Set Power System.
   */
  setPowerSystem(enabled: boolean, systemName?: string, details?: any) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.powerSystem = { enabled, systemName, details };
  }

  /**
   * Step 6: Set Plots.
   */
  setPlots(plots: string[]) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.plots = plots;
  }

  /**
   * Step 7: Set Secondary Characters.
   */
  setSecondaryCharacters(chars: any[]) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.secondaryCharacters = chars;
  }

  /**
   * Step 8: Set Metadata.
   */
  setMetadata(name: string, description: string, intro: string) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.metadata = { name, description, intro };
  }

  /**
   * Step 9: Set Online Status.
   */
  setOnlineStatus(status: Record<string, string>) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.onlineStatus = status;
  }

  /**
   * Step 10: Set Bug Check Results.
   */
  setBugCheckResults(results: string) {
    if (!this.tempData) throw new Error("Temp data not initialized");
    this.tempData.bugCheckResults = results;
  }

  /**
   * Step 11: Finalize and Export.
   */
  finalize(): GameTemplate {
    if (!this.tempData) throw new Error("Temp data not initialized");
    
    const { metadata, protagonist, romanceableFemales, plots, secondaryCharacters, powerSystem, onlineStatus } = this.tempData;

    // Helper to sanitize character data
    const sanitizeChar = (c: any): Character => {
      if (!c || typeof c !== 'object') {
        c = { Name: "未知角色" };
      }
      
      const sanitizePower = (p: any) => ({
        SystemName: p?.SystemName || "基础能力",
        Rank: p?.Rank || "F",
        Value: Number(p?.Value) || 10,
        MaxValue: Number(p?.MaxValue) || 100,
        CombatPower: Number(p?.CombatPower) || 100,
        Skills: Array.isArray(p?.Skills) ? p.Skills.map((s: any) => ({
          Name: s?.Name || "基础技能",
          Description: s?.Description || "无描述"
        })) : []
      });

      // Helper to map inter-relationships robustly
      const mapRels = (rels: any) => {
        if (!rels) return {};
        if (typeof rels === 'string') return {};
        if (Array.isArray(rels)) {
          return rels.reduce((acc: any, curr: any) => {
            if (curr && typeof curr === 'object' && curr.CharacterName) {
              acc[curr.CharacterName] = curr.Relation || "认识";
            } else if (curr && typeof curr === 'object' && curr.Name) {
              acc[curr.Name] = curr.Relation || curr.Relationship || "认识";
            }
            return acc;
          }, {});
        }
        if (rels && typeof rels === 'object') return rels;
        return {};
      };

      return {
        Name: c.Name || "未知角色",
        Age: Number(c.Age) || 18,
        Bio: c.Bio || "",
        Personality: c.Personality || "",
        Appearance: c.Appearance || "",
        Outfit: c.Outfit || "",
        Relationship: c.Relationship || "陌生",
        Affection: Number(c.Affection) || 0,
        Corruption: Number(c.Corruption) || 0,
        Status: (c.Name && onlineStatus[c.Name]) ? onlineStatus[c.Name] : (c.Status || "Offline"),
        Tension_Level: c.Tension_Level || "平静",
        Current_Status: c.Current_Status || "空闲",
        Known_Secrets: Array.isArray(c.Known_Secrets) ? c.Known_Secrets : [],
        Recent_Experiences: c.Recent_Experiences || "暂无近期经历",
        Important_Experiences: Array.isArray(c.Important_Experiences) ? c.Important_Experiences : [],
        Inventory: Array.isArray(c.Inventory) ? c.Inventory : [],
        Inter_Relationships: mapRels(c.Inter_Relationships),
        Plot_Trajectory: Array.isArray(c.Plot_Trajectory) ? c.Plot_Trajectory : [],
        PowerSystem: sanitizePower(c.PowerSystem),
        Charm: Number(c.Charm) || 50,
        Intelligence: Number(c.Intelligence) || 50,
        Wisdom: Number(c.Wisdom) || 50,
      };
    };

    const finalCharacters = Array.isArray(romanceableFemales) ? romanceableFemales.map(sanitizeChar) : [];
    const finalProtagonist: Protagonist = {
      ...sanitizeChar(protagonist),
      Name: protagonist.Name || "主角",
      Money: Number(protagonist.Money) || 1000,
      Inventory: Array.isArray(protagonist.Inventory) ? protagonist.Inventory : ["智能手机"],
    };

    const templateId = `temp-${Date.now()}`;
    const templateName = metadata?.name || "未命名剧本";
    const templateDesc = metadata?.description || "无简介";

    const template: GameTemplate = {
      id: templateId,
      name: templateName,
      title: templateName,
      description: templateDesc,
      initialNarrative: metadata?.intro || "故事开始了...",
      initialOptions: [
        { id: 'opt-1', text: '开始行动' },
        { id: 'opt-2', text: '观察四周' }
      ],
      mainPlot: Array.isArray(plots) ? plots.map((p, i) => ({ id: `p-${i}`, text: p || "未知剧情", order: i })) : [],
      initialState: {
        Day: 1,
        Time: '上午',
        Hour: 8,
        Minute: 0,
        Weather: '晴',
        Location: '起始地点',
        Money: finalProtagonist.Money || 1000,
        Inventory: finalProtagonist.Inventory || ["智能手机"],
        Characters: finalCharacters,
        SecondaryCharacters: Array.isArray(secondaryCharacters) ? secondaryCharacters : [],
        Main_Plot: Array.isArray(plots) ? plots.map(p => p || "未知剧情") : [],
        Current_Plot_Index: 0,
        Plot_Transition_Detail: '故事开始了。',
        Protagonist_Bio: finalProtagonist.Bio || "",
        Protagonist: finalProtagonist,
        Plot_Flags: {},
        Settings: {
          PlotMode: true,
          RealityMode: this.tempData.realityMode
        },
        Template_Name: templateName,
        Template_Id: templateId,
        Template_Description: templateDesc
      }
    };

    // Clear temp data
    this.tempData = null;
    return template;
  }
}

export const templateGenerator = new TemplateGenerator();
